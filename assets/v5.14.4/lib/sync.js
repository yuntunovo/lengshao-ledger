/* 零知识端到端加密账号云同步模块（v4.0.2）
   - 账号 + 密码在客户端分别派生 authHash（服务端校验）与 encSecret（仅留本机加密）
   - 账本备份使用 PBKDF2-SHA256 (100,000 次) + AES-256-GCM 加密，服务端只存密文
   - 新增快捷指令收件箱密钥管理与拉取接口（getInboxToken / pullInbox） */
var LedgerSync=(function(){
  var SESSION_KEY='pink-ledger-cloud-session';
  function ensureCrypto(){
    if(typeof crypto==='undefined'||!crypto.subtle){
      throw new Error('当前环境不支持 Web Crypto 加密，请在 HTTPS 页面中使用。');
    }
  }
  function b64Enc(bytes){
    var s=''; for(var i=0;i<bytes.length;i++) s+=String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function b64Dec(str){
    var s=atob(str); var out=new Uint8Array(s.length);
    for(var i=0;i<s.length;i++) out[i]=s.charCodeAt(i);
    return out;
  }
  function toHex(buf){
    return Array.from(new Uint8Array(buf)).map(function(b){ return b.toString(16).padStart(2,'0'); }).join('');
  }
  async function sha256Hex(text){
    ensureCrypto();
    var buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return toHex(buf);
  }
  function normalizeUser(user){
    var u=String(user||'').trim().toLowerCase();
    if(!/^[a-z0-9_.@-]{3,32}$/.test(u)){
      throw new Error('账号需为 3–32 位字母、数字、点、下划线、短横线或 @。');
    }
    return u;
  }
  function validatePass(pass){
    var p=String(pass||'').trim();
    if(p.length<6) throw new Error('密码至少 6 位，请换一个更安全的密码。');
    return p;
  }
  async function deriveCreds(user,password){
    var u=normalizeUser(user);
    var p=validatePass(password);
    var authHash=await sha256Hex('pink-ledger-v4-auth:'+u+':'+p);
    var encSecret=await sha256Hex('pink-ledger-v4-enc:'+u+':'+p);
    return {user:u,authHash:authHash,encSecret:encSecret};
  }
  async function deriveAesKey(secret,salt){
    ensureCrypto();
    var base=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey(
      {name:'PBKDF2',salt:salt,iterations:100000,hash:'SHA-256'},
      base,
      {name:'AES-GCM',length:256},
      false,
      ['encrypt','decrypt']
    );
  }
  async function encryptText(plaintext,secret){
    ensureCrypto();
    var salt=crypto.getRandomValues(new Uint8Array(16));
    var iv=crypto.getRandomValues(new Uint8Array(12));
    var key=await deriveAesKey(secret,salt);
    var ct=await crypto.subtle.encrypt({name:'AES-GCM',iv:iv},key,new TextEncoder().encode(String(plaintext||'')));
    return {v:1,salt:b64Enc(salt),iv:b64Enc(iv),ct:b64Enc(new Uint8Array(ct))};
  }
  async function decryptText(envelope,secret){
    ensureCrypto();
    if(!envelope||envelope.v!==1||!envelope.salt||!envelope.iv||!envelope.ct){
      throw new Error('云端备份格式异常，无法解密。');
    }
    var key=await deriveAesKey(secret,b64Dec(envelope.salt));
    try{
      var plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64Dec(envelope.iv)},key,b64Dec(envelope.ct));
      return new TextDecoder().decode(plain);
    }catch(e){
      throw new Error('解密失败：密码不匹配或备份数据已损坏。');
    }
  }
  function loadSession(){
    try{
      if(typeof localStorage==='undefined') return null;
      var s=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');
      if(s&&s.user&&s.authHash&&s.encSecret) return s;
    }catch(e){}
    return null;
  }
  function saveSession(s){
    try{
      if(typeof localStorage==='undefined') return;
      if(!s) localStorage.removeItem(SESSION_KEY);
      else localStorage.setItem(SESSION_KEY,JSON.stringify(s));
    }catch(e){}
  }
  async function postApi(endpoint,payload){
    var url=(endpoint||'/api/sync').trim()||'/api/sync';
    var ctrl=(typeof AbortController!=='undefined')?new AbortController():null;
    var timer=ctrl?setTimeout(function(){ ctrl.abort(); },20000):null;
    var res;
    try{
      res=await fetch(url,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(payload),
        signal:ctrl?ctrl.signal:undefined
      });
    }catch(e){
      if(e&&e.name==='AbortError') throw new Error('网络超时，请检查连接后重试。');
      throw new Error('连不上云同步服务，请检查网络或代理后重试。');
    }finally{
      if(timer) clearTimeout(timer);
    }
    var data=null;
    try{ data=await res.json(); }catch(e){}
    if(!res.ok){
      var msg=(data&&data.message)||('云同步接口返回 '+res.status);
      if(res.status===404&&(!data||!data.error)) msg='当前站点尚未开通云同步服务。';
      var err=new Error(msg);
      err.status=res.status;
      err.code=(data&&data.error)||'HTTP_'+res.status;
      throw err;
    }
    return data;
  }
  async function register(endpoint,user,password){
    var c=await deriveCreds(user,password);
    var res=await postApi(endpoint,{action:'register',user:c.user,authHash:c.authHash});
    var sess={user:c.user,authHash:c.authHash,encSecret:c.encSecret,auto:true,lastSync:''};
    saveSession(sess);
    return {session:sess,snapshots:res.snapshots||[]};
  }
  function b64uEnc(buf){
    var bytes=buf instanceof Uint8Array?buf:new Uint8Array(buf);
    var bin=''; for(var i=0;i<bytes.length;i++) bin+=String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function b64uDec(str){
    var s=String(str||'').replace(/-/g,'+').replace(/_/g,'/');
    while(s.length%4) s+='=';
    var bin=atob(s), out=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) out[i]=bin.charCodeAt(i);
    return out;
  }
  async function login(endpoint,user,password,extra2fa){
    var c=await deriveCreds(user,password);
    var payload={action:'login',user:c.user,authHash:c.authHash};
    if(extra2fa&&extra2fa.totpCode) payload.totpCode=String(extra2fa.totpCode).trim();
    if(extra2fa&&extra2fa.passkeyAssertion) payload.passkeyAssertion=extra2fa.passkeyAssertion;
    var res=await postApi(endpoint,payload);
    if(res&&res.require2fa){
      return {
        require2fa:true,
        methods:res.methods||[],
        challenge:res.challenge||'',
        allowCredentials:res.allowCredentials||[],
        message:res.message||'请完成二级验证。'
      };
    }
    var sess={user:c.user,authHash:c.authHash,encSecret:c.encSecret,auto:true,lastSync:''};
    saveSession(sess);
    return {session:sess,snapshots:res.snapshots||[],security:res.security||null};
  }
  async function securityStatus(endpoint,sess){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    var res=await postApi(endpoint,{action:'security_status',user:sess.user,authHash:sess.authHash});
    return res.security||{totp:false,passkeys:[]};
  }
  async function totpSetup(endpoint,sess){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    return await postApi(endpoint,{action:'totp_setup',user:sess.user,authHash:sess.authHash});
  }
  async function totpEnable(endpoint,sess,code){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    var res=await postApi(endpoint,{action:'totp_enable',user:sess.user,authHash:sess.authHash,code:String(code||'').trim()});
    return res.security||{totp:true,passkeys:[]};
  }
  async function totpDisable(endpoint,sess){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    var res=await postApi(endpoint,{action:'totp_disable',user:sess.user,authHash:sess.authHash});
    return res.security||{totp:false,passkeys:[]};
  }
  function passkeySupported(){
    return typeof window!=='undefined' && !!window.PublicKeyCredential && !!navigator.credentials && location.protocol==='https:';
  }
  async function passkeyRegister(endpoint,sess,label){
    if(!passkeySupported()) throw new Error('当前环境不支持通行密钥（需 HTTPS 及支持 WebAuthn 的浏览器）。');
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    var ch=await postApi(endpoint,{action:'passkey_challenge',user:sess.user,authHash:sess.authHash});
    var userBytes=new TextEncoder().encode(sess.user);
    var cred=await navigator.credentials.create({
      publicKey:{
        challenge:b64uDec(ch.challenge),
        rp:{name:'私房账本',id:location.hostname},
        user:{id:userBytes,name:sess.user,displayName:sess.user},
        pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
        authenticatorSelection:{userVerification:'preferred',residentKey:'preferred'},
        timeout:60000
      }
    });
    if(!cred||!cred.response||typeof cred.response.getPublicKey!=='function'){
      throw new Error('浏览器未返回通行密钥公钥，请升级浏览器或改用验证器应用。');
    }
    var pubKeyBuf=cred.response.getPublicKey();
    var alg=(typeof cred.response.getPublicKeyAlgorithm==='function')?cred.response.getPublicKeyAlgorithm():-7;
    var res=await postApi(endpoint,{
      action:'passkey_register',user:sess.user,authHash:sess.authHash,
      credId:cred.id||b64uEnc(cred.rawId),
      pubKey:b64uEnc(pubKeyBuf),
      alg:alg,
      label:label||(/iPhone|iPad|Mac/i.test(navigator.userAgent)?'本机 Apple 通行密钥':'本机通行密钥')
    });
    return res.security||{totp:false,passkeys:[]};
  }
  async function passkeyVerify(challenge,allowCredentials){
    if(!passkeySupported()) throw new Error('当前环境不支持通行密钥。');
    var allow=(allowCredentials||[]).map(function(id){ return {type:'public-key',id:b64uDec(id)}; });
    var assertion=await navigator.credentials.get({
      publicKey:{
        challenge:b64uDec(challenge),
        rpId:location.hostname,
        allowCredentials:allow.length?allow:undefined,
        userVerification:'preferred',
        timeout:60000
      }
    });
    if(!assertion||!assertion.response) throw new Error('通行密钥验证已取消。');
    return {
      id:assertion.id||b64uEnc(assertion.rawId),
      clientDataJSON:b64uEnc(assertion.response.clientDataJSON),
      authenticatorData:b64uEnc(assertion.response.authenticatorData),
      signature:b64uEnc(assertion.response.signature)
    };
  }
  async function passkeyRemove(endpoint,sess,credId){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    var res=await postApi(endpoint,{action:'passkey_remove',user:sess.user,authHash:sess.authHash,credId:credId});
    return res.security||{totp:false,passkeys:[]};
  }
  async function changePassword(endpoint,sess,oldPassword,newPassword){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    if(String(newPassword||'').length<6) throw new Error('新密码至少需要 6 位。');
    var oldC=await deriveCreds(sess.user,oldPassword);
    if(oldC.authHash!==sess.authHash) throw new Error('原密码不正确，请重新输入。');
    var newC=await deriveCreds(sess.user,newPassword);
    var snaps=await listSnapshots(endpoint,sess);
    var reEncrypted=[];
    /* 任何一份解不开就中止：否则改完密码，那份旧密文就永远打不开了 */
    for(var i=0;i<snaps.length;i++){
      var pulled;
      try{
        pulled=await pullSnapshot(endpoint,sess,snaps[i].id);
      }catch(e){
        throw new Error('第 '+(i+1)+' 份云端备份取不下来（'+String(e&&e.message||e)+'），已中止改密，原密码仍然有效。');
      }
      var env;
      try{
        env=await encryptText(pulled.text,newC.encSecret);
      }catch(e){
        throw new Error('第 '+(i+1)+' 份云端备份重新加密失败，已中止改密，原密码仍然有效。');
      }
      reEncrypted.push({id:snaps[i].id,envelope:env});
    }
    var res=await postApi(endpoint,{
      action:'change_password',
      user:sess.user,
      authHash:oldC.authHash,
      newAuthHash:newC.authHash,
      reEncrypted:reEncrypted
    });
    var nextSess={user:sess.user,authHash:newC.authHash,encSecret:newC.encSecret,auto:sess.auto!==false,lastSync:sess.lastSync||''};
    saveSession(nextSess);
    return {session:nextSess,updatedSnaps:res.updatedSnaps||0};
  }
  async function deleteAccount(endpoint,opts){
    opts=opts||{};
    var payload={action:'delete_account',user:String(opts.user||'').trim().toLowerCase()};
    if(opts.authHash) payload.authHash=opts.authHash;
    if(opts.totpCode) payload.totpCode=String(opts.totpCode).trim();
    if(opts.passkeyAssertion) payload.passkeyAssertion=opts.passkeyAssertion;
    return await postApi(endpoint,payload);
  }
  async function listSnapshots(endpoint,sess){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    var res=await postApi(endpoint,{action:'list',user:sess.user,authHash:sess.authHash});
    return res.snapshots||[];
  }
  async function pushSnapshot(endpoint,sess,plaintext,itemsCount,source){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    var env=await encryptText(plaintext,sess.encSecret);
    var res=await postApi(endpoint,{
      action:'push',user:sess.user,authHash:sess.authHash,
      envelope:env,itemsCount:itemsCount||0,source:source||'manual'
    });
    sess.lastSync=(res.snapshot&&res.snapshot.createdAt)||new Date().toISOString();
    saveSession(sess);
    return {snapshot:res.snapshot,snapshots:res.snapshots||[],pruned:res.pruned||0};
  }
  async function pullSnapshot(endpoint,sess,snapId){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    var res=await postApi(endpoint,{action:'pull',user:sess.user,authHash:sess.authHash,snapId:snapId||''});
    var text=await decryptText(res.envelope,sess.encSecret);
    return {text:text,meta:res.meta||{},snapshots:res.snapshots||[]};
  }
  async function getInboxToken(endpoint,sess,reset){
    sess=sess||loadSession();
    if(!sess) throw new Error('请先登录云同步账号。');
    var res=await postApi(endpoint,{action:'inbox_token',user:sess.user,authHash:sess.authHash,reset:!!reset});
    return res.token||'';
  }
  async function pullInbox(endpoint,sess,clear,ackIds){
    sess=sess||loadSession();
    if(!sess) return [];
    var payload={action:'inbox_pull',user:sess.user,authHash:sess.authHash};
    if(Array.isArray(ackIds)&&ackIds.length) payload.ack=ackIds;
    var res=await postApi(endpoint,payload);
    return Array.isArray(res.items)?res.items:[];
  }
  async function deriveRoom(roomName,passphrase){
    var rn=String(roomName||'').trim();
    var pp=String(passphrase||'').trim();
    if(rn.length<2||pp.length<6) throw new Error('房间名至少 2 字，共享口令至少 6 位。');
    var roomHash=await sha256Hex('pink-ledger-shared-id:'+rn+':'+pp);
    var encSecret=await sha256Hex('pink-ledger-shared-enc:'+rn+':'+pp);
    return {roomName:rn,roomHash:roomHash,encSecret:encSecret};
  }
  async function sharedPull(endpoint,roomName,passphrase){
    var url=(endpoint||'/api/shared').trim()||'/api/shared';
    var r=await deriveRoom(roomName,passphrase);
    var res=await postApi(url,{action:'pull',roomHash:r.roomHash});
    if(res.empty||!res.envelope) return {empty:true,data:null};
    var txt=await decryptText(res.envelope,r.encSecret);
    return {empty:false,data:JSON.parse(txt),updatedAt:res.envelope.updatedAt||''};
  }
  async function sharedPush(endpoint,roomName,passphrase,dataObj,baseUpdatedAt){
    var url=(endpoint||'/api/shared').trim()||'/api/shared';
    var r=await deriveRoom(roomName,passphrase);
    var env=await encryptText(JSON.stringify(dataObj),r.encSecret);
    return await postApi(url,{action:'push',roomHash:r.roomHash,envelope:env,baseUpdatedAt:baseUpdatedAt||''});
  }
  return {
    deriveCreds:deriveCreds,
    encryptText:encryptText,
    decryptText:decryptText,
    loadSession:loadSession,
    saveSession:saveSession,
    register:register,
    login:login,
    listSnapshots:listSnapshots,
    pushSnapshot:pushSnapshot,
    pullSnapshot:pullSnapshot,
    getInboxToken:getInboxToken,
    pullInbox:pullInbox,
    sharedPull:sharedPull,
    sharedPush:sharedPush,
    securityStatus:securityStatus,
    totpSetup:totpSetup,
    totpEnable:totpEnable,
    totpDisable:totpDisable,
    passkeySupported:passkeySupported,
    passkeyRegister:passkeyRegister,
    passkeyVerify:passkeyVerify,
    passkeyRemove:passkeyRemove,
    changePassword:changePassword,
    deleteAccount:deleteAccount
  };
})();
if(typeof module!=='undefined'&&module.exports){module.exports=LedgerSync;}

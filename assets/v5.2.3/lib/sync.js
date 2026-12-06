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
    var res=await fetch(url,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload)
    });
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
  async function login(endpoint,user,password){
    var c=await deriveCreds(user,password);
    var res=await postApi(endpoint,{action:'login',user:c.user,authHash:c.authHash});
    var sess={user:c.user,authHash:c.authHash,encSecret:c.encSecret,auto:true,lastSync:''};
    saveSession(sess);
    return {session:sess,snapshots:res.snapshots||[]};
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
  async function pullInbox(endpoint,sess,clear){
    sess=sess||loadSession();
    if(!sess) return [];
    var res=await postApi(endpoint,{action:'inbox_pull',user:sess.user,authHash:sess.authHash,clear:clear!==false});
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
    sharedPush:sharedPush
  };
})();
if(typeof module!=='undefined'&&module.exports){module.exports=LedgerSync;}

/**
 * Cloudflare Pages Advanced Mode Worker (`_worker.js`) — v5.10.2
 * - POST /api/shared: 双人共享房间，优先走 SHARED_ROOMS Durable Object；旧 KV 房间首次访问自动迁移
 * - POST /api/sync  : 账号注册/登录/快照列表/上传(最多保留3份自动删过期)/拉取/快捷指令密钥与收件箱拉取
 * - POST /api/inbox : iOS 快捷指令静默入账接口（文字记账 / 背点三下截图直连 DeepSeek 识图入队，零网页跳转）
 * - GET/PUT /api/sync : 保留旧版单口令 (X-Vault-Id) 兼容
 * - 屏蔽 /functions/* 防止旧源码泄露，其余请求交由 env.ASSETS.fetch 静态资源服务
 */
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_INBOX_BYTES = 6 * 1024 * 1024;
const MAX_SNAPSHOTS = 3;
const MAX_INBOX_ITEMS = 30;
const USER_RE = /^[a-z0-9_.@-]{3,32}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const VAULT_RE = /^[0-9a-f]{32,64}$/;
const SNAP_RE = /^[a-z0-9_-]{6,48}$/;
const TOKEN_RE = /^[a-f0-9]{24,64}$/;

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Vault-Id, X-Inbox-Token, Authorization',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store'
  };
}

function jsonResp(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(request) }
  });
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function randomHex(bytesLen) {
  const arr = new Uint8Array(bytesLen);
  crypto.getRandomValues(arr);
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

async function getIndex(kv, user) {
  const raw = await kv.get('idx:' + user);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

async function getInbox(kv, user) {
  const raw = await kv.get('inbox:' + user);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

async function callDeepSeekVision(apiKey, base64Img, model) {
  let raw = String(base64Img || '').trim();
  if (!raw) throw new Error('未收到截图内容');
  const dataUrl = raw.startsWith('data:image/')
    ? raw
    : 'data:image/jpeg;base64,' + raw.replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  const today = now.toISOString().slice(0, 10);
  const sysPrompt =
    '你是精准的中文账单截图识图助手。今天是 ' + today + '。' +
    '请从用户提供的支付凭证、订单截图或账单列表中提取真实已完成的交易，严格忽略已取消、已退款、未支付、待付款或余额汇总行。' +
    '只输出纯 JSON，不要任何多余说明，格式：' +
    '{"items":[{"type":"exp|inc|tr","amt":18.5,"title":"商户或品名(2-14字)","cat":"分类ID","ch":"wx|ali|bank|cash","date":"YYYY-MM-DD"}]}。' +
    'cat 规则：支出按商户/商品语义必选最贴近的分类ID：breakfast(早餐/包子/糯米饭/饭团/粥), takeout(外卖/快餐/盖饭/米饭/面), milktea(奶茶/咖啡/饮料), grocery(买菜/水果/超市), meal(聚餐/火锅/烧烤/下馆子/小吃), snack(零食/烤肠), express(网购/快递), goods(日用/便利店), clothes(服饰鞋包), beauty(美妆护肤), digital(数码家电), bus(地铁/公交), taxi(打车/油费/停车), travel(车票/机票), hotel(酒店/住宿), rent(房租), utility(水电燃气), phone(话费/宽带), doctor(看病), drug(买药), checkup(体检), movie(会员/订阅/影音), game(游戏), show(演出/展览), social(社保/医保), gift(礼物), redpack(随礼份子), party(聚会), treat(请客), course(课程/学习), book(书籍), exam(考试报名), stationery(文具), insurance(保险), repair(维修), fee(手续费), interest(利息), csrepay(还信用账单), 实在无法判断才填 other；收入选 salary/bonus/reimburse/refund/otherin。' +
    'ch 规则：微信/财付通=wx，支付宝/花呗=ali，银行卡/云闪付/信用卡=bank，现金=cash，无法判断填 wx。' +
    '若截图无有效账单返回 {"items":[]}。';
  const res = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey
    },
    body: JSON.stringify({
      model: model || 'deepseek-flash',
      temperature: 0.1,
      max_tokens: 1200,
      thinking: { type: 'disabled' },
      messages: [
        { role: 'system', content: sysPrompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: '请识别这张截图中的所有有效账单，按 JSON 格式返回。' },
            { type: 'image_url', image_url: { url: dataUrl } }
          ]
        }
      ]
    })
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = 'DeepSeek 识图返回 ' + res.status;
    try {
      const j = JSON.parse(text);
      if (j && j.error && j.error.message) msg = j.error.message;
    } catch (e) {}
    throw new Error(msg);
  }
  let content = '';
  try {
    const j = JSON.parse(text);
    content = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  } catch (e) {
    throw new Error('识图返回解析异常');
  }
  const m = content.match(/\{[\s\S]*\}/);
  if (!m) return [];
  try {
    const parsed = JSON.parse(m[0]);
    const list = Array.isArray(parsed.items) ? parsed.items : [];
    return list
      .map(it => {
        const amt = Math.round((parseFloat(it && it.amt) || 0) * 100) / 100;
        const type = (it && (it.type === 'inc' || it.type === 'tr')) ? it.type : 'exp';
        const ch = (it && /^(wx|ali|bank|cash)$/.test(String(it.ch || ''))) ? String(it.ch) : 'wx';
        const title = String((it && it.title) || '截图入账').trim().slice(0, 24) || '截图入账';
        const date = (it && /^\d{4}-\d{2}-\d{2}$/.test(String(it.date || ''))) ? String(it.date) : today;
        const cat = (it && /^[a-z0-9_]{2,20}$/.test(String(it.cat || ''))) ? String(it.cat) : '';
        return { type, amt, title, cat, ch, date };
      })
      .filter(it => it.amt > 0);
  } catch (e) {
    return [];
  }
}

function inboxReply(payload, status, request, wantJson) {
  if (wantJson) return jsonResp(payload, status, request);
  const msg = String((payload && payload.message) || '已完成');
  return new Response(msg, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...corsHeaders(request) }
  });
}

async function handleInbox(request, env) {
  const url = new URL(request.url);
  const accept = request.headers.get('Accept') || '';
  let wantJson = url.searchParams.get('format') === 'json' || accept.includes('application/json');

  if (request.method !== 'POST') {
    return inboxReply({ error: 'METHOD_NOT_ALLOWED', message: '请用 POST 方式发送请求。' }, 405, request, wantJson);
  }
  const rawText = await request.text();
  if (!rawText || rawText.length > MAX_INBOX_BYTES) {
    return inboxReply({ error: 'PAYLOAD_TOO_LARGE', message: '截图太大啦，请把调整大小设为 1024 再试。' }, 413, request, wantJson);
  }
  let body;
  try { body = JSON.parse(rawText); } catch (e) {
    return inboxReply({ error: 'INVALID_JSON', message: '请求格式不对，请检查快捷指令的 JSON 字段。' }, 400, request, wantJson);
  }
  if (body && body.format === 'json') wantJson = true;

  const authHeader = request.headers.get('Authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = String(body.token || request.headers.get('X-Inbox-Token') || bearer || '').trim().toLowerCase();
  if (!TOKEN_RE.test(token)) {
    return inboxReply({ error: 'INVALID_TOKEN', message: '还没填好专属密钥（token），去账本设置里复制填进去吧。' }, 401, request, wantJson);
  }
  const user = await env.LEDGER_KV.get('tok:' + token);
  if (!user || !USER_RE.test(user)) {
    return inboxReply({ error: 'TOKEN_EXPIRED', message: '专属密钥已失效或已重置，去账本设置里重新复制一下吧。' }, 401, request, wantJson);
  }
  if (await rateLimited(env, 'rl:inbox:' + user, 60, 60)) {
    return inboxReply({ error: 'RATE_LIMITED', message: '入账太频繁了，等一分钟再试。' }, 429, request, wantJson);
  }

  const now = new Date().toISOString();
  const prev = await getInbox(env.LEDGER_KV, user);
  const added = [];

  if (body.image) {
    const apiKey = String(body.apiKey || body.deepseekKey || '').trim();
    if (!apiKey || apiKey.length < 10) {
      return inboxReply({ error: 'NO_API_KEY', message: '还没填 DeepSeek 密钥（apiKey），在快捷指令里补上就能识图啦。' }, 400, request, wantJson);
    }
    let items;
    try {
      items = await callDeepSeekVision(apiKey, body.image, body.model);
    } catch (err) {
      return inboxReply({ error: 'VISION_FAILED', message: '识图没成功：' + String(err && err.message || err) }, 502, request, wantJson);
    }
    if (!items.length) {
      return inboxReply({ ok: true, count: 0, items: [], message: '这张图里没看到有效账单，没有入账哦。' }, 200, request, wantJson);
    }
    for (const it of items) {
      added.push({
        id: 'ib' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        kind: 'structured',
        item: it,
        createdAt: now,
        source: 'shortcut-vision'
      });
    }
    const next = prev.concat(added).slice(-MAX_INBOX_ITEMS);
    await env.LEDGER_KV.put('inbox:' + user, JSON.stringify(next));
    const summary = items.map(x => x.title + ' ¥' + x.amt.toFixed(2)).join('、');
    return inboxReply({
      ok: true,
      count: items.length,
      items,
      summary,
      message: '已记好 ' + items.length + ' 笔：' + summary + '（打开账本会自动入账）'
    }, 200, request, wantJson);
  }

  const text = String(body.text || '').trim().slice(0, 300);
  if (!text) {
    return inboxReply({ error: 'EMPTY_INPUT', message: '没收到记账内容，检查一下快捷指令里的 text 或 image 字段吧。' }, 400, request, wantJson);
  }
  added.push({
    id: 'ib' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    kind: 'text',
    text,
    createdAt: now,
    source: 'shortcut-text'
  });
  const next = prev.concat(added).slice(-MAX_INBOX_ITEMS);
  await env.LEDGER_KV.put('inbox:' + user, JSON.stringify(next));
  return inboxReply({
    ok: true,
    count: 1,
    text,
    message: '已记好：' + text + '（打开账本会自动入账）'
  }, 200, request, wantJson);
}


/* ==================== v5.4.1 二级验证（TOTP + WebAuthn 通行密钥） ==================== */
const B32_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(bytes) {
  let bits = 0, val = 0, out = '';
  for (let i = 0; i < bytes.length; i++) {
    val = (val << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += B32_ALPHA[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32_ALPHA[(val << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, val = 0;
  const out = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = B32_ALPHA.indexOf(clean[i]);
    if (idx < 0) continue;
    val = (val << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((val >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

function b64uEncode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64uDecode(str) {
  let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBase32(lenBytes = 20) {
  const b = new Uint8Array(lenBytes);
  crypto.getRandomValues(b);
  return base32Encode(b);
}

function randomChallenge() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return b64uEncode(b);
}

async function computeTotpAt(secretBytes, counter) {
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);
  const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
  const off = sig[sig.length - 1] & 0x0f;
  const bin = ((sig[off] & 0x7f) << 24) | ((sig[off + 1] & 0xff) << 16) | ((sig[off + 2] & 0xff) << 8) | (sig[off + 3] & 0xff);
  return String(bin % 1000000).padStart(6, '0');
}

async function verifyTotpCode(secretBase32, code) {
  const step = await totpStepFor(secretBase32, code);
  return step > 0;
}
/* 返回命中的时间步，用于防重放；0 表示不匹配 */
async function totpStepFor(secretBase32, code) {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean) || !secretBase32) return 0;
  const secretBytes = base32Decode(secretBase32);
  if (!secretBytes.length) return 0;
  const step = Math.floor(Date.now() / 30000);
  for (let d = -1; d <= 1; d++) {
    const expected = await computeTotpAt(secretBytes, step + d);
    if (safeEqual(expected, clean)) return step + d;
  }
  return 0;
}

function derToRawP256(der) {
  if (!der || der.length < 8 || der[0] !== 0x30) return null;
  let pos = 2;
  if (der[1] & 0x80) pos += (der[1] & 0x7f);
  if (der[pos] !== 0x02) return null;
  const rLen = der[pos + 1];
  const rBytes = der.slice(pos + 2, pos + 2 + rLen);
  pos += 2 + rLen;
  if (der[pos] !== 0x02) return null;
  const sLen = der[pos + 1];
  const sBytes = der.slice(pos + 2, pos + 2 + sLen);
  const out = new Uint8Array(64);
  const rTrim = rBytes.length > 32 ? rBytes.slice(rBytes.length - 32) : rBytes;
  const sTrim = sBytes.length > 32 ? sBytes.slice(sBytes.length - 32) : sBytes;
  out.set(rTrim, 32 - rTrim.length);
  out.set(sTrim, 64 - sTrim.length);
  return out;
}

async function verifyWebAuthnAssertion(passkeys, assertion, expectedChallenge) {
  if (!assertion || !expectedChallenge || !Array.isArray(passkeys) || !passkeys.length) return false;
  const pk = passkeys.find(p => p && p.id === assertion.id);
  if (!pk || !pk.pubKey) return false;
  try {
    const cdBytes = b64uDecode(assertion.clientDataJSON);
    const cd = JSON.parse(new TextDecoder().decode(cdBytes));
    if (cd.type !== 'webauthn.get' || cd.challenge !== expectedChallenge) return false;
    const authData = b64uDecode(assertion.authenticatorData);
    if (authData.length < 37 || !(authData[32] & 0x01)) return false;
    const cdHash = new Uint8Array(await crypto.subtle.digest('SHA-256', cdBytes));
    const signedData = new Uint8Array(authData.length + cdHash.length);
    signedData.set(authData, 0);
    signedData.set(cdHash, authData.length);
    const sigDer = b64uDecode(assertion.signature);
    const spki = b64uDecode(pk.pubKey);
    const alg = Number(pk.alg) || -7;
    if (alg === -7) {
      const rawSig = derToRawP256(sigDer);
      if (!rawSig) return false;
      const key = await crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, rawSig, signedData);
    }
    if (alg === -257) {
      const key = await crypto.subtle.importKey('spki', spki, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sigDer, signedData);
    }
    return false;
  } catch (e) {
    return false;
  }
}

function accountSecurityView(acc) {
  return {
    totp: !!(acc && acc.totp && acc.totp.enabled),
    passkeys: ((acc && Array.isArray(acc.passkeys)) ? acc.passkeys : []).map(p => ({
      id: p.id,
      label: p.label || '通行密钥',
      createdAt: p.createdAt || ''
    }))
  };
}

async function verifySecondFactor(env, user, acc, body) {
  const hasTotp = !!(acc && acc.totp && acc.totp.enabled && acc.totp.secret);
  const hasPasskey = !!(acc && Array.isArray(acc.passkeys) && acc.passkeys.length);
  if (!hasTotp && !hasPasskey) return { required: false, ok: true };
  if (hasTotp && body.totpCode) {
    const step = await totpStepFor(acc.totp.secret, body.totpCode);
    /* 同一个动态码只能用一次：比上次记录的时间步旧就直接拒绝 */
    if (step > 0 && acc.totp.lastStep && step <= Number(acc.totp.lastStep)) {
      return { required: true, ok: false, method: 'totp', replay: true };
    }
    return { required: true, ok: step > 0, method: 'totp', step };
  }
  if (hasPasskey && body.passkeyAssertion) {
    const chalKey = 'chal:' + user;
    const expected = await env.LEDGER_KV.get(chalKey);
    const ok = await verifyWebAuthnAssertion(acc.passkeys, body.passkeyAssertion, expected);
    if (ok) { try { await env.LEDGER_KV.delete(chalKey); } catch (e) {} }
    return { required: true, ok, method: 'passkey' };
  }
  const methods = [];
  if (hasTotp) methods.push('totp');
  if (hasPasskey) methods.push('passkey');
  let challenge = null;
  if (hasPasskey) {
    challenge = randomChallenge();
    await env.LEDGER_KV.put('chal:' + user, challenge, { expirationTtl: 180 });
  }
  return {
    required: true,
    ok: false,
    prompt: true,
    methods,
    challenge,
    allowCredentials: hasPasskey ? acc.passkeys.map(p => p.id) : []
  };
}

async function purgeUserAccount(env, user) {
  const snaps = await getIndex(env.LEDGER_KV, user);
  for (const s of snaps) {
    if (s && s.id && SNAP_RE.test(s.id)) {
      try { await env.LEDGER_KV.delete('snap:' + user + ':' + s.id); } catch (e) {}
    }
  }
  const utokKey = 'utok:' + user;
  try {
    const tok = await env.LEDGER_KV.get(utokKey);
    if (tok && TOKEN_RE.test(tok)) await env.LEDGER_KV.delete('tok:' + tok);
  } catch (e) {}
  for (const k of ['acc:' + user, 'idx:' + user, 'inbox:' + user, utokKey, 'chal:' + user]) {
    try { await env.LEDGER_KV.delete(k); } catch (e) {}
  }
}

/* 简易滑动限流：KV 计数 + TTL。返回 true 表示已超限。 */
async function rateLimited(env, key, limit, ttlSec) {
  try {
    const raw = await env.LEDGER_KV.get(key);
    const n = (Number(raw) || 0) + 1;
    await env.LEDGER_KV.put(key, String(n), { expirationTtl: Math.max(60, ttlSec || 600) });
    return n > limit;
  } catch (e) {
    return false;
  }
}
function clientIp(request) {
  return String(request.headers.get('CF-Connecting-IP') || request.headers.get('X-Real-IP') || 'na').slice(0, 40);
}

async function handleAccountSync(request, env) {
  const rawText = await request.text();
  if (!rawText || rawText.length > MAX_BYTES) {
    return jsonResp({ error: 'PAYLOAD_TOO_LARGE', message: '请求数据超过 ' + Math.round(MAX_BYTES / 1024) + ' KB 上限。' }, 413, request);
  }
  let body;
  try { body = JSON.parse(rawText); } catch (e) {
    return jsonResp({ error: 'INVALID_JSON', message: '请求体格式错误。' }, 400, request);
  }
  const action = String(body.action || '').trim();
  const user = String(body.user || '').trim().toLowerCase();
  const authHash = String(body.authHash || '').trim().toLowerCase();

  if (!USER_RE.test(user)) {
    return jsonResp({ error: 'INVALID_USER', message: '账号需为 3–32 位字母、数字、点、下划线、短横线或 @。' }, 400, request);
  }
  /* 登录与验证码按 IP + 账号限流，挡住穷举 */
  if (action === 'login' || action === 'register') {
    if (await rateLimited(env, 'rl:login:' + clientIp(request) + ':' + user, 12, 600)) {
      return jsonResp({ error: 'RATE_LIMITED', message: '尝试次数过多，请 10 分钟后再试。' }, 429, request);
    }
  }
  if (action === 'login' && body.totpCode) {
    if (await rateLimited(env, 'rl:totp:' + clientIp(request) + ':' + user, 8, 600)) {
      return jsonResp({ error: 'RATE_LIMITED', message: '验证码尝试过多，请 10 分钟后再试。' }, 429, request);
    }
  }
  if (action === 'delete_account') {
    if (await rateLimited(env, 'rl:del:' + clientIp(request) + ':' + user, 5, 3600)) {
      return jsonResp({ error: 'RATE_LIMITED', message: '注销尝试过多，请一小时后再试。' }, 429, request);
    }
  }
  if (!HASH_RE.test(authHash)) {
    return jsonResp({ error: 'INVALID_AUTH', message: '凭证格式不正确。' }, 400, request);
  }

  const accKey = 'acc:' + user;
  const existingRaw = await env.LEDGER_KV.get(accKey);

  if (action === 'register') {
    if (existingRaw) {
      return jsonResp({ error: 'USER_EXISTS', message: '该账号已被注册，请直接登录或更换账号名。' }, 409, request);
    }
    const createdAt = new Date().toISOString();
    await env.LEDGER_KV.put(accKey, JSON.stringify({ authHash, createdAt }));
    return jsonResp({ ok: true, user, createdAt, snapshots: [] }, 200, request);
  }

  if (!existingRaw) {
    return jsonResp({ error: 'USER_NOT_FOUND', message: '账号不存在，请先注册或检查拼写。' }, 404, request);
  }
  let acc;
  try { acc = JSON.parse(existingRaw); } catch (e) {
    return jsonResp({ error: 'ACCOUNT_CORRUPT', message: '账号数据异常。' }, 500, request);
  }
  if (action === 'delete_account') {
    /* 注销必须带当前密码；开了二级验证的还要再过一次动态码/通行密钥 */
    if (!safeEqual(acc.authHash, authHash)) {
      return jsonResp({ error: 'WRONG_PASSWORD', message: '请输入当前密码后再注销。' }, 401, request);
    }
    const v2d = await verifySecondFactor(env, user, acc, body);
    if (v2d.required && !v2d.ok) {
      return jsonResp({ error: 'INVALID_2FA', message: '二级验证未通过，无法注销。' }, 401, request);
    }
    await purgeUserAccount(env, user);
    return jsonResp({ ok: true, deleted: true, user }, 200, request);
  }

  if (!safeEqual(acc.authHash, authHash)) {
    return jsonResp({ error: 'WRONG_PASSWORD', message: '账号或密码不正确。' }, 401, request);
  }

  if (action === 'login') {
    const v2 = await verifySecondFactor(env, user, acc, body);
    if (v2.required && v2.prompt) {
      return jsonResp({
        ok: false,
        require2fa: true,
        methods: v2.methods,
        challenge: v2.challenge,
        allowCredentials: v2.allowCredentials,
        message: '请完成二级验证以继续登录。'
      }, 200, request);
    }
    if (v2.required && !v2.ok) {
      return jsonResp({ error: 'INVALID_2FA', message: v2.replay ? '这个验证码刚用过，等下一组再试。' : '二级验证未通过，请重试。' }, 401, request);
    }
    if (v2.required && v2.ok && v2.step) {
      /* 记下已用时间步，防同一个码重复登录 */
      if (acc.totp) acc.totp.lastStep = v2.step;
      try { await env.LEDGER_KV.put(accKey, JSON.stringify(acc)); } catch (e) {}
    }
    const snapshots = await getIndex(env.LEDGER_KV, user);
    return jsonResp({ ok: true, user, snapshots, security: accountSecurityView(acc) }, 200, request);
  }

  if (action === 'list') {
    const snapshots = await getIndex(env.LEDGER_KV, user);
    return jsonResp({ ok: true, user, snapshots, security: accountSecurityView(acc) }, 200, request);
  }

  if (action === 'security_status') {
    return jsonResp({ ok: true, user, security: accountSecurityView(acc) }, 200, request);
  }

  if (action === 'totp_setup') {
    const secret = randomBase32(20);
    acc.totpPending = secret;
    await env.LEDGER_KV.put(accKey, JSON.stringify(acc));
    const label = encodeURIComponent('私房账本:' + user);
    const otpauth = 'otpauth://totp/' + label + '?secret=' + secret + '&issuer=' + encodeURIComponent('私房账本') + '&digits=6&period=30';
    return jsonResp({ ok: true, secret, otpauth }, 200, request);
  }

  if (action === 'totp_enable') {
    const pending = acc.totpPending;
    if (!pending) return jsonResp({ error: 'NO_PENDING_TOTP', message: '请先生成验证器密钥。' }, 400, request);
    const ok = await verifyTotpCode(pending, body.code);
    if (!ok) return jsonResp({ error: 'INVALID_TOTP', message: '6 位动态码不正确，请检查手机时间后重试。' }, 401, request);
    acc.totp = { enabled: true, secret: pending, verifiedAt: new Date().toISOString() };
    delete acc.totpPending;
    await env.LEDGER_KV.put(accKey, JSON.stringify(acc));
    return jsonResp({ ok: true, security: accountSecurityView(acc) }, 200, request);
  }

  if (action === 'totp_disable') {
    delete acc.totp;
    delete acc.totpPending;
    await env.LEDGER_KV.put(accKey, JSON.stringify(acc));
    return jsonResp({ ok: true, security: accountSecurityView(acc) }, 200, request);
  }

  if (action === 'passkey_challenge') {
    const challenge = randomChallenge();
    await env.LEDGER_KV.put('chal:' + user, challenge, { expirationTtl: 180 });
    return jsonResp({ ok: true, challenge, user }, 200, request);
  }

  if (action === 'passkey_register') {
    const credId = String(body.credId || '').trim();
    const pubKey = String(body.pubKey || '').trim();
    const alg = Number(body.alg) || -7;
    const label = String(body.label || '本机通行密钥').trim().slice(0, 24);
    if (!credId || !pubKey) return jsonResp({ error: 'BAD_PASSKEY', message: '通行密钥参数不完整。' }, 400, request);
    if (!Array.isArray(acc.passkeys)) acc.passkeys = [];
    acc.passkeys = acc.passkeys.filter(p => p && p.id !== credId).slice(0, 4);
    acc.passkeys.unshift({ id: credId, pubKey, alg, label, createdAt: new Date().toISOString() });
    await env.LEDGER_KV.put(accKey, JSON.stringify(acc));
    return jsonResp({ ok: true, security: accountSecurityView(acc) }, 200, request);
  }

  if (action === 'passkey_remove') {
    const credId = String(body.credId || '').trim();
    acc.passkeys = (Array.isArray(acc.passkeys) ? acc.passkeys : []).filter(p => p && p.id !== credId);
    await env.LEDGER_KV.put(accKey, JSON.stringify(acc));
    return jsonResp({ ok: true, security: accountSecurityView(acc) }, 200, request);
  }

  if (action === 'change_password') {
    const newAuthHash = String(body.newAuthHash || '').trim().toLowerCase();
    if (!HASH_RE.test(newAuthHash)) {
      return jsonResp({ error: 'INVALID_NEW_AUTH', message: '新密码凭证格式不正确。' }, 400, request);
    }
    const now = new Date().toISOString();
    acc.authHash = newAuthHash;
    acc.updatedAt = now;
    await env.LEDGER_KV.put(accKey, JSON.stringify(acc));
    let updatedSnaps = 0;
    if (Array.isArray(body.reEncrypted)) {
      for (const item of body.reEncrypted) {
        if (!item || !SNAP_RE.test(String(item.id || ''))) continue;
        const envObj = item.envelope;
        if (!envObj || envObj.v !== 1 || typeof envObj.salt !== 'string' || typeof envObj.iv !== 'string' || typeof envObj.ct !== 'string') continue;
        const stored = JSON.stringify({ v: 1, salt: envObj.salt, iv: envObj.iv, ct: envObj.ct, updatedAt: now });
        await env.LEDGER_KV.put('snap:' + user + ':' + item.id, stored);
        updatedSnaps++;
      }
    }
    return jsonResp({ ok: true, user, updatedSnaps }, 200, request);
  }

  if (action === 'inbox_token') {
    const utokKey = 'utok:' + user;
    let tok = await env.LEDGER_KV.get(utokKey);
    if (!tok || body.reset) {
      if (tok && TOKEN_RE.test(tok)) {
        try { await env.LEDGER_KV.delete('tok:' + tok); } catch (e) {}
      }
      tok = randomHex(18);
      await env.LEDGER_KV.put(utokKey, tok);
      await env.LEDGER_KV.put('tok:' + tok, user);
    }
    return jsonResp({ ok: true, token: tok }, 200, request);
  }

  if (action === 'inbox_pull') {
    /* 只拉不删：客户端入账成功后再回传 id 确认，解析失败的那条留在队列里 */
    const items = await getInbox(env.LEDGER_KV, user);
    if (Array.isArray(body.ack) && body.ack.length) {
      const done = new Set(body.ack.map(x => String(x)));
      const keep = items.filter(x => x && !done.has(String(x.id)));
      try { await env.LEDGER_KV.put('inbox:' + user, JSON.stringify(keep.slice(-MAX_INBOX_ITEMS))); } catch (e) {}
      return jsonResp({ ok: true, items: keep, acked: items.length - keep.length }, 200, request);
    }
    return jsonResp({ ok: true, items }, 200, request);
  }

  if (action === 'push') {
    const envObj = body.envelope;
    if (!envObj || envObj.v !== 1 || typeof envObj.salt !== 'string' || typeof envObj.iv !== 'string' || typeof envObj.ct !== 'string') {
      return jsonResp({ error: 'BAD_ENVELOPE', message: '加密数据格式不正确。' }, 400, request);
    }
    const now = new Date().toISOString();
    const snapId = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const stored = JSON.stringify({
      v: 1,
      salt: envObj.salt,
      iv: envObj.iv,
      ct: envObj.ct,
      updatedAt: now
    });
    const meta = {
      id: snapId,
      createdAt: now,
      itemsCount: Math.max(0, parseInt(body.itemsCount, 10) || 0),
      source: body.source === 'auto' ? 'auto' : 'manual',
      bytes: stored.length
    };
    await env.LEDGER_KV.put('snap:' + user + ':' + snapId, stored);

    const prev = await getIndex(env.LEDGER_KV, user);
    const next = [meta].concat(prev);
    const kept = next.slice(0, MAX_SNAPSHOTS);
    const expired = next.slice(MAX_SNAPSHOTS);
    await env.LEDGER_KV.put('idx:' + user, JSON.stringify(kept));

    for (const old of expired) {
      if (old && old.id && SNAP_RE.test(old.id)) {
        try { await env.LEDGER_KV.delete('snap:' + user + ':' + old.id); } catch (e) {}
      }
    }
    return jsonResp({ ok: true, snapshot: meta, snapshots: kept, pruned: expired.length }, 200, request);
  }

  if (action === 'pull') {
    const snapshots = await getIndex(env.LEDGER_KV, user);
    if (!snapshots.length) {
      return jsonResp({ error: 'NO_SNAPSHOTS', message: '云端暂无备份记录。' }, 404, request);
    }
    const wantId = String(body.snapId || snapshots[0].id || '').trim();
    if (!SNAP_RE.test(wantId)) {
      return jsonResp({ error: 'INVALID_SNAP', message: '备份编号无效。' }, 400, request);
    }
    const raw = await env.LEDGER_KV.get('snap:' + user + ':' + wantId);
    if (!raw) {
      return jsonResp({ error: 'SNAP_NOT_FOUND', message: '该备份已过期或已被清理。' }, 404, request);
    }
    let envelope;
    try { envelope = JSON.parse(raw); } catch (e) {
      return jsonResp({ error: 'SNAP_CORRUPT', message: '云端备份内容损坏。' }, 500, request);
    }
    const meta = snapshots.find(s => s.id === wantId) || { id: wantId, createdAt: envelope.updatedAt || '' };
    return jsonResp({ ok: true, envelope, meta, snapshots }, 200, request);
  }

  return jsonResp({ error: 'UNKNOWN_ACTION', message: '不支持的同步操作。' }, 400, request);
}

async function handleLegacySync(request, env) {
  const url = new URL(request.url);
  const vault = (request.headers.get('X-Vault-Id') || url.searchParams.get('vault') || '').trim().toLowerCase();
  if (!VAULT_RE.test(vault)) {
    return jsonResp({ error: 'INVALID_VAULT', message: '无效的同步标识。' }, 400, request);
  }
  const key = 'vault:' + vault;
  if (request.method === 'GET') {
    const raw = await env.LEDGER_KV.get(key);
    if (!raw) return jsonResp({ error: 'NOT_FOUND', message: '云端暂无该口令对应的备份。' }, 404, request);
    return new Response(raw, {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(request) }
    });
  }
  if (request.method === 'PUT') {
    const bodyText = await request.text();
    if (!bodyText || bodyText.length > MAX_BYTES) {
      return jsonResp({ error: 'PAYLOAD_TOO_LARGE', message: '加密数据超过 ' + Math.round(MAX_BYTES / 1024) + ' KB 上限。' }, 413, request);
    }
    let obj;
    try { obj = JSON.parse(bodyText); } catch (e) {
      return jsonResp({ error: 'INVALID_JSON', message: '请求体必须为有效 JSON。' }, 400, request);
    }
    if (!obj || obj.v !== 1 || typeof obj.salt !== 'string' || typeof obj.iv !== 'string' || typeof obj.ct !== 'string') {
      return jsonResp({ error: 'INVALID_ENVELOPE', message: '加密数据格式不正确。' }, 400, request);
    }
    const stored = JSON.stringify({ v: 1, salt: obj.salt, iv: obj.iv, ct: obj.ct, updatedAt: new Date().toISOString() });
    await env.LEDGER_KV.put(key, stored);
    return jsonResp({ ok: true, updatedAt: JSON.parse(stored).updatedAt, bytes: stored.length }, 200, request);
  }
  return jsonResp({ error: 'METHOD_NOT_ALLOWED', message: '不支持的请求方法。' }, 405, request);
}


function validSharedEnvelope(obj) {
  return !!obj && obj.v === 1 && typeof obj.salt === 'string' && typeof obj.iv === 'string' && typeof obj.ct === 'string';
}

async function readSharedRequest(request) {
  if (request.method !== 'POST') {
    return { response: jsonResp({ error: 'METHOD_NOT_ALLOWED', message: '请使用 POST 请求。' }, 405, request) };
  }
  const rawText = await request.text();
  if (!rawText || rawText.length > MAX_BYTES) {
    return { response: jsonResp({ error: 'PAYLOAD_TOO_LARGE', message: '共享账本数据超过 512 KB 上限。' }, 413, request) };
  }
  let body;
  try { body = JSON.parse(rawText); } catch (e) {
    return { response: jsonResp({ error: 'INVALID_JSON', message: '请求体格式错误。' }, 400, request) };
  }
  const action = String(body.action || '').trim();
  const roomHash = String(body.roomHash || '').trim().toLowerCase();
  if (!HASH_RE.test(roomHash)) {
    return { response: jsonResp({ error: 'INVALID_ROOM', message: '共享房间标识无效。' }, 400, request) };
  }
  return { body, action, roomHash };
}

async function readLegacyShared(env, roomHash) {
  if (!env.LEDGER_KV) return null;
  const raw = await env.LEDGER_KV.get('shared:' + roomHash);
  if (!raw) return null;
  try {
    const envelope = JSON.parse(raw);
    return validSharedEnvelope(envelope) ? envelope : null;
  } catch (e) {
    return null;
  }
}

async function callSharedDO(env, roomHash, payload) {
  try {
    const id = env.SHARED_ROOMS.idFromName(roomHash);
    const stub = env.SHARED_ROOMS.get(id);
    const res = await stub.fetch(new Request('https://shared-room.internal/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }));
    let data = null;
    try { data = await res.json(); } catch (e) {}
    return {
      status: res.status,
      data: data || { error: 'DO_BAD_RESPONSE', message: '共享房间服务返回异常。' }
    };
  } catch (e) {
    return {
      status: 503,
      data: { error: 'DO_UNAVAILABLE', message: '共享房间服务暂时不可用，请稍后重试。' }
    };
  }
}

async function ensureSharedDO(env, roomHash) {
  const current = await callSharedDO(env, roomHash, { action: 'pull' });
  if (current.status !== 200 || !current.data || !current.data.empty) return current;

  const legacy = await readLegacyShared(env, roomHash);
  if (!legacy) return current;

  const seeded = await callSharedDO(env, roomHash, {
    action: 'seed',
    envelope: legacy,
    updatedAt: legacy.updatedAt || ''
  });
  if (seeded.status >= 400) return seeded;
  return {
    status: 200,
    data: { ok: true, empty: false, envelope: legacy }
  };
}

async function handleSharedRoomDO(request, env) {
  const parsed = await readSharedRequest(request);
  if (parsed.response) return parsed.response;
  const { body, action, roomHash } = parsed;

  if (action === 'pull') {
    const current = await ensureSharedDO(env, roomHash);
    if (current.status >= 400) return jsonResp(current.data, current.status, request);
    if (!current.data || current.data.empty || !current.data.envelope) {
      return jsonResp({ ok: true, empty: true, envelope: null }, 200, request);
    }
    return jsonResp({ ok: true, empty: false, envelope: current.data.envelope }, 200, request);
  }

  if (action === 'push') {
    const envObj = body.envelope;
    if (!validSharedEnvelope(envObj)) {
      return jsonResp({ error: 'BAD_ENVELOPE', message: '加密信封格式不正确。' }, 400, request);
    }
    // 旧房间第一次被访问时，先把 KV 里的密文懒迁移到 DO，再处理本次写入。
    const seeded = await ensureSharedDO(env, roomHash);
    if (seeded.status >= 400) return jsonResp(seeded.data, seeded.status, request);
    const out = await callSharedDO(env, roomHash, {
      action: 'push',
      envelope: envObj,
      baseUpdatedAt: String(body.baseUpdatedAt || '').trim()
    });
    return jsonResp(out.data, out.status, request);
  }

  return jsonResp({ error: 'UNKNOWN_ACTION', message: '不支持的共享操作。' }, 400, request);
}

async function handleSharedRoomKV(request, env) {
  const parsed = await readSharedRequest(request);
  if (parsed.response) return parsed.response;
  const { body, action, roomHash } = parsed;
  const key = 'shared:' + roomHash;

  if (action === 'pull') {
    const raw = await env.LEDGER_KV.get(key);
    if (!raw) return jsonResp({ ok: true, empty: true, envelope: null }, 200, request);
    let envelope;
    try { envelope = JSON.parse(raw); } catch (e) {
      return jsonResp({ error: 'CORRUPT', message: '共享数据损坏。' }, 500, request);
    }
    return jsonResp({ ok: true, empty: false, envelope }, 200, request);
  }

  if (action === 'push') {
    const envObj = body.envelope;
    if (!validSharedEnvelope(envObj)) {
      return jsonResp({ error: 'BAD_ENVELOPE', message: '加密信封格式不正确。' }, 400, request);
    }
    const now = new Date().toISOString();
    const prevRaw = await env.LEDGER_KV.get(key);
    let prev = null;
    if (prevRaw) {
      try { prev = JSON.parse(prevRaw); } catch (e) { prev = null; }
    }
    const base = String(body.baseUpdatedAt || '').trim();
    if (prev && base && prev.updatedAt && base !== prev.updatedAt) {
      return jsonResp({
        error: 'CONFLICT',
        message: '共享账本已被对方更新，请先同步合并。',
        updatedAt: prev.updatedAt
      }, 409, request);
    }
    const stored = JSON.stringify({ v: 1, salt: envObj.salt, iv: envObj.iv, ct: envObj.ct, updatedAt: now });
    await env.LEDGER_KV.put(key, stored);
    return jsonResp({ ok: true, updatedAt: now, bytes: stored.length }, 200, request);
  }

  return jsonResp({ error: 'UNKNOWN_ACTION', message: '不支持的共享操作。' }, 400, request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/functions/')) {
      return new Response('Not Found', { status: 404 });
    }
    if (url.pathname === '/api/sync' || url.pathname === '/api/sync/') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
      if (!env || !env.LEDGER_KV) {
        return jsonResp({ error: 'KV_NOT_BOUND', message: '未绑定 LEDGER_KV 命名空间，请在 Cloudflare Pages 设置中绑定。' }, 503, request);
      }
      if (request.method === 'POST') return handleAccountSync(request, env);
      return handleLegacySync(request, env);
    }
    if (url.pathname === '/api/shared' || url.pathname === '/api/shared/') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
      if (!env || (!env.SHARED_ROOMS && !env.LEDGER_KV)) {
        return jsonResp({ error: 'DO_NOT_BOUND', message: '未绑定共享房间 Durable Object（SHARED_ROOMS），请在 Cloudflare Pages 设置中绑定。' }, 503, request);
      }
      if (env.SHARED_ROOMS) return handleSharedRoomDO(request, env);
      return handleSharedRoomKV(request, env);
    }
    if (url.pathname === '/api/inbox' || url.pathname === '/api/inbox/') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
      if (!env || !env.LEDGER_KV) {
        return jsonResp({ error: 'KV_NOT_BOUND', message: '未绑定 LEDGER_KV 命名空间，请在 Cloudflare Pages 设置中绑定。' }, 503, request);
      }
      return handleInbox(request, env);
    }
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not Found', { status: 404 });
  }
};

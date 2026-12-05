/* 缓存优先秒开（Cache-First + 后台静默更新）：
   - 统一以 './' 作为首页缓存键（避免 Cloudflare Pages 对 /index.html 的 308 重定向导致 Safari 报错）
   - cleanResponse 彻底剥离 redirected 标记，杜绝 Safari "Response served by service worker has redirections"
   - 只清理本应用自己的 ledger-* 缓存，不动同源其它站点数据。 */
var CACHE='ledger-v5.2.0';
var VERSION=CACHE.replace('ledger-v','');
var INDEX='./';
var BASE='./assets/v'+VERSION+'/';
var ASSETS=[
  './',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  BASE+'style.css',
  BASE+'ui.css',
  BASE+'app.js',
  BASE+'lib/catalog.js',
  BASE+'lib/parse.js',
  BASE+'lib/calc.js',
  BASE+'lib/theme.js',
  BASE+'lib/sync.js',
  BASE+'lib/features.js',
  BASE+'lib/shared.js',
  BASE+'lib/backup.js',
  BASE+'lib/ui.js',
  BASE+'changelog.json'
];

function cleanResponse(res){
  if(!res||!res.redirected) return Promise.resolve(res);
  return res.arrayBuffer().then(function(buf){
    var headers=new Headers(res.headers);
    return new Response(buf,{status:res.status,statusText:res.statusText,headers:headers});
  });
}

function offlineHtml(){
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
    +'<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    +'<title>账本</title><style>'
    +'html,body{margin:0;height:100%;background:#FBF2F1;color:#3B2B32;'
    +'font-family:"PingFang SC","HarmonyOS Sans SC",system-ui,sans-serif}'
    +'.bf{height:100%;display:flex;align-items:center;justify-content:center;padding:24px}'
    +'.bfc{width:min(340px,100%);background:#FFFBFB;border:1px solid #EAD6D9;border-radius:16px;'
    +'padding:22px 20px 18px;box-shadow:0 18px 44px rgba(122,79,90,.12)}'
    +'.bfc b{display:block;font-size:16px;letter-spacing:.02em}'
    +'.bfc p{margin:8px 0 16px;font-size:12.5px;line-height:1.75;color:#6E555C}'
    +'.bfc button{width:100%;min-height:44px;border:0;border-radius:11px;background:#C25A6E;color:#FFF8F9;'
    +'font:inherit;font-size:13.5px;font-weight:600;letter-spacing:.04em}'
    +'@media (prefers-color-scheme:dark){html,body{background:#2E2228;color:#F3E7E9}'
    +'.bfc{background:#3A2B31;border-color:#4A3A40}.bfc p{color:#C7AEB4}}'
    +'</style></head><body><div class="bf"><div class="bfc">'
    +'<b>网络没接上，页面先没打开</b>'
    +'<p>账本数据存在这台设备里，没有丢。联网后点下面重试；一直打不开就把这个页面关掉重新进一次。</p>'
    +'<button type="button" onclick="location.reload()">重新加载</button>'
    +'</div></div></body></html>';
}
function offlineResponse(){
  return new Response(offlineHtml(),{
    status:200,
    headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}
  });
}

self.addEventListener('install', function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(ASSETS.map(function(u){
      return fetch(u,{cache:'reload'}).then(function(res){
        if(!res||!res.ok) return;
        return cleanResponse(res).then(function(clean){ return c.put(u,clean); });
      }).catch(function(){});
    }));
  }));
});

self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){
      return k.indexOf('ledger-')===0 && k!==CACHE;
    }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});

self.addEventListener('message', function(e){
  if(e.data && e.data.type==='SKIP_WAITING'){ self.skipWaiting(); }
});

self.addEventListener('fetch', function(e){
  var req=e.request;
  if(req.method!=='GET') return;
  var url;
  try{ url=new URL(req.url); }catch(err){ return; }
  if(url.origin!==self.location.origin) return;
  if(url.pathname.indexOf('/api/')===0) return;

  if(req.mode==='navigate'){
    e.respondWith(caches.match(INDEX).then(function(hit){
      var net=fetch(INDEX,{cache:'no-cache'}).then(function(res){
        if(!res||!res.ok) return null;
        return cleanResponse(res).then(function(clean){
          var copy=clean.clone();
          caches.open(CACHE).then(function(c){ c.put(INDEX,copy); }).catch(function(){});
          return clean;
        });
      }).catch(function(){ return null; });
      if(hit){
        e.waitUntil(net);
        return cleanResponse(hit);
      }
      return net.then(function(res){ return res||offlineResponse(); });
    }));
    return;
  }

  e.respondWith(caches.match(req).then(function(hit){
    if(hit) return hit;
    return fetch(req).then(function(res){
      if(res&&res.ok){
        var copy=res.clone();
        caches.open(CACHE).then(function(c){ c.put(req,copy); }).catch(function(){});
      }
      return res;
    }).catch(function(){
      return new Response('',{status:504,statusText:'Offline'});
    });
  }));
});

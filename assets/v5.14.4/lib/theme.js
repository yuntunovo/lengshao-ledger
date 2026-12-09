/* LedgerTheme v3.1.0 — 独立主题、六套纸墨配色、默认账户与预算配置渲染引擎 */
var LedgerTheme=(function(){
/* 六套低饱和纸墨预设：名称、主色、键、描述。改这里即同时影响设置页、账房工具与提示词。 */
var ACCENT_PRESETS=[
  ['墨灰','#5a5f6b','ink','极简素笺底 · 克制画册'],
  ['玫瑰','#c25a6e','rose','淡绯花笺底 · 温润经典'],
  ['茶金','#a8813f','tea','暖米信笺横纹 · 书卷宋体'],
  ['青蓝','#3e7c8a','blue','清浅点阵手账 · 冰瓷利落'],
  ['松绿','#4f7b62','sage','青松竹纸竖纹 · 舒展护眼'],
  ['暮紫','#7c6394','plum','烟霞星砂织纹 · 柔雅圆角']
];
function create(ctx){
  var $=ctx.$||function(id){return document.getElementById(id);};
  var esc=ctx.esc, money=ctx.money, toast=ctx.toast, render=ctx.render;
  var CH=ctx.CH, CHMAP=ctx.CHMAP, DEFCH=ctx.DEFCH, saveDefaultCh=ctx.saveDefaultCh;
  var getState=ctx.getState;
var THEME_KEY='pink-ledger-theme';
/* ===== 主题色：六套低饱和预设，不再开放自定义色 ===== */
var ACCENT_KEY='pink-ledger-accent';
var ACCENT_DEFAULT='#5a5f6b';
function accentKeyFor(hex){
  for(var i=0;i<ACCENT_PRESETS.length;i++) if(ACCENT_PRESETS[i][1]===hex) return ACCENT_PRESETS[i][2];
  return 'ink';
}
function presetAccent(hex){
  var h=String(hex||'').toLowerCase();
  for(var i=0;i<ACCENT_PRESETS.length;i++) if(ACCENT_PRESETS[i][1]===h) return h;
  return '';
}
function normalizeAccentInput(input){
  var s=String(input||'').trim().toLowerCase();
  if(!s) return null;
  var m=s.match(/#([0-9a-f]{3}|[0-9a-f]{6})\b/i);
  if(m){
    var h=m[1];
    if(h.length===3) h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    return presetAccent('#'+h.toLowerCase())||null;
  }
  var raw=s.match(/^(?:0x)?([0-9a-f]{6})$/i);
  if(raw) return presetAccent('#'+raw[1].toLowerCase())||null;
  if(/玫瑰|粉|红|rose|pink|red/.test(s)) return '#c25a6e';
  if(/茶金|金|黄|gold|amber|yellow/.test(s)) return '#a8813f';
  if(/青蓝|青|蓝|teal|blue|cyan/.test(s)) return '#3e7c8a';
  if(/松绿|绿|竹|森|sage|green/.test(s)) return '#4f7b62';
  if(/暮紫|紫|薰|plum|purple|violet/.test(s)) return '#7c6394';
  if(/墨灰|墨|灰|黑|极简|ink|gray|grey|mono/.test(s)) return ACCENT_DEFAULT;
  return null;
}
function accentPref(){
  try{
    var v=localStorage.getItem(ACCENT_KEY);
    return presetAccent(v||'');
  }catch(e){return '';}
}
function hexToRgb(hex){
  var m=String(hex||'').replace('#','').match(/^[0-9a-fA-F]{6}$/);
  if(!m) return null;
  return [parseInt(m[0].slice(0,2),16),parseInt(m[0].slice(2,4),16),parseInt(m[0].slice(4,6),16)];
}
function rgbToHex(rgb){
  return '#'+rgb.map(function(v){var n=Math.max(0,Math.min(255,Math.round(v)));return (n<16?'0':'')+n.toString(16);}).join('');
}
function syncThemeColor(){
  var m=document.querySelector('meta[name="theme-color"]');
  if(!m) return;
  var cs=getComputedStyle(document.documentElement);
  var paper=(cs&&cs.getPropertyValue('--paper')||'').trim();
  var hx=/^#[0-9a-fA-F]{6}$/.test(paper)?paper:cssColorToHex(paper||(document.body?getComputedStyle(document.body).backgroundColor:''));
  if(hx) m.setAttribute('content',hx);
  var sb=document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if(sb) sb.setAttribute('content',document.documentElement.getAttribute('data-theme')==='dark'?'black-translucent':'default');
}
function cssColorToHex(c){
  var m=String(c||'').match(/^rgba?\(([^)]+)\)/i);
  if(m){ var p=m[1].split(','); if(p.length>=3) return rgbToHex([parseFloat(p[0]),parseFloat(p[1]),parseFloat(p[2])]); }
  var s=String(c||'').match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
  if(s) return rgbToHex([parseFloat(s[1])*255,parseFloat(s[2])*255,parseFloat(s[3])*255]);
  return '';
}

function paintAccent(color){
  var cur=presetAccent(color||'');
  var isDef=!cur||cur===ACCENT_DEFAULT;
  var row=document.getElementById('accentRow');
  if(row){
    Array.prototype.forEach.call(row.querySelectorAll('.swatch[data-accent]'),function(btn){
      var v=(btn.getAttribute('data-accent')||'').toLowerCase();
      var on=isDef?!v:(v&&v===cur);
      btn.classList.toggle('on',!!on);
      btn.setAttribute('aria-pressed',on?'true':'false');
    });
  }
  var tip=document.getElementById('accentTip');
  if(tip){
    var name='墨灰', desc='极简素笺底 · 克制画册';
    for(var i=0;i<ACCENT_PRESETS.length;i++) if(ACCENT_PRESETS[i][1]===cur){ name=ACCENT_PRESETS[i][0]; desc=ACCENT_PRESETS[i][3]||''; }
    tip.textContent='当前：'+name+'（'+desc+'），浅色与深色模式自动适配。';
  }
}
function clearSurfaceTint(){
  var root=document.documentElement;
  ['--paper','--paper-2','--sheet','--line','--line-2','--rose','--rose-deep','--rose-soft','--rose-rgb','--rose-soft-rgb'].forEach(function(k){ root.style.removeProperty(k); });
}
function applyAccent(color,persist){
  var root=document.documentElement;
  var cur=presetAccent(String(color||'').toLowerCase());
  var akey=accentKeyFor(cur);
  root.setAttribute('data-accent-key',cur?akey:'ink');
  clearSurfaceTint();
  if(persist){
    try{ if(!cur||cur===ACCENT_DEFAULT) localStorage.removeItem(ACCENT_KEY); else localStorage.setItem(ACCENT_KEY,cur); }catch(e){}
  }
  paintAccent(cur===ACCENT_DEFAULT?'':cur);
  syncThemeColor();
}
function runThemeTransition(fn){
  var reduce=false;
  try{ reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){}
  if(!reduce&&document.startViewTransition){
    try{ document.startViewTransition(fn); return; }catch(e){}
  }
  if(!reduce){
    var root=document.documentElement;
    root.classList.add('theme-switching');
    fn();
    clearTimeout(runThemeTransition._t);
    runThemeTransition._t=setTimeout(function(){ root.classList.remove('theme-switching'); },520);
    return;
  }
  fn();
}
function setAccent(color){
  var cur=normalizeAccentInput(color);
  if(color&&!cur){ toast('目前支持玫瑰、茶金、青蓝、松绿、暮紫、墨灰六套主题','warn'); return; }
  runThemeTransition(function(){ applyAccent(cur,true); });
  toast(cur?'已切换主题风格':'已恢复墨灰默认主题','ok');
}
function paintDefaultCh(){
  ['exp','inc'].forEach(function(kind){
    var row=document.getElementById(kind==='exp'?'defExpRow':'defIncRow');
    if(!row) return;
    row.innerHTML='';
    CH.forEach(function(c){
      var b=document.createElement('button');
      b.type='button'; b.className='chbtn'+(DEFCH[kind]===c.id?' on':'');
      b.setAttribute('data-ch',c.id);
      b.setAttribute('aria-pressed',DEFCH[kind]===c.id?'true':'false');
      b.innerHTML='<i style="--ch:'+esc(c.color)+'"></i>'+esc(c.name);
      b.addEventListener('click',function(){ setDefaultCh(kind,c.id); });
      row.appendChild(b);
    });
  });
  var tip=document.getElementById('defChTip');
  if(tip){
    var en2=((CHMAP[DEFCH.exp]||{}).name||'银行卡'), in2=((CHMAP[DEFCH.inc]||{}).name||'银行卡');
    tip.textContent=(en2===in2)?('当前：收支均默认使用'+en2+'。'):('当前：支出默认使用'+en2+'，收入默认使用'+in2+'。');
  }
  var hint=document.getElementById('parseHint');
  if(hint){
    var en=((CHMAP[DEFCH.exp]||{}).name||'银行卡'), inc=((CHMAP[DEFCH.inc]||{}).name||'银行卡');
    var acctTxt=(en===inc)?('收支均默认使用'+en):('支出默认使用'+en+'，收入默认使用'+inc);
    hint.textContent='未指定账户时，'+acctTxt+'。支持自然语言记账（如「奶茶 15 微信」「餐饮 火锅 120」）、补记旧账（「11/3 午饭 26」）、余额校准（「微信还有 320」）以及设置免费提现额度（「微信免费提现余额 1000」）。';
  }
}
function paintBudgetCfg(){
  var bi=$('budgetIn'), sw=$('budgetSw'), tip=$('budgetTip'), row=$('budgetScopeRow');
  if(bi&&document.activeElement!==bi) bi.value=getState().budget?String(getState().budget):'';
  if(sw){ sw.classList.toggle('on',!!getState().budgetWarn); sw.setAttribute('aria-checked',getState().budgetWarn?'true':'false'); }
  if(row) Array.prototype.forEach.call(row.querySelectorAll('[data-bscope]'),function(b){
    var on=b.getAttribute('data-bscope')===(getState().budgetScope||'local');
    b.classList.toggle('on',on); b.setAttribute('aria-pressed',on?'true':'false');
  });
  if(tip){
    if(!getState().budget) tip.textContent='尚未设置月度预算。填写后，看板会显示预算进度和预警状态。';
    else if(!getState().budgetWarn) tip.textContent='月度预算 ¥'+money(getState().budget)+' 已设置，预算预警已关闭；开启后 80% 黄色提示、100% 红色警示。';
    else tip.textContent='月度预算 ¥'+money(getState().budget)+'，80% 黄色提示、100% 红色警示；当前为「'+(getState().budgetScope==='global'?'整页':'仅金额')+'变色」。';
  }
}
function setDefaultCh(kind,id){
  if(!CHMAP[id]) return;
  DEFCH[kind]=id;
  saveDefaultCh();
  paintDefaultCh();
  toast((kind==='exp'?'默认支出账户：':'默认收入账户：')+CHMAP[id].name+'。');
}

function themePref(){
  try{
    var v=localStorage.getItem(THEME_KEY);
    return (v==='dark'||v==='light'||v==='auto')?v:'auto';
  }catch(e){return 'auto';}
}
function systemDark(){
  return !!(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);
}
function themeIsDark(p){
  return p==='dark'||(p==='auto'&&systemDark());
}
function themeLabel(p){
  if(p==='auto') return '跟随系统（现在'+(systemDark()?'深色':'浅色')+'）';
  return p==='dark'?'深色':'浅色';
}
function paintTheme(){
  var p=themePref(), dark=themeIsDark(p);
  if(dark) document.documentElement.setAttribute('data-theme','dark');
  else document.documentElement.removeAttribute('data-theme');
  var b=document.getElementById('themeBtn');
  if(b){
    b.setAttribute('data-mode',p);
    b.setAttribute('aria-label','主题：'+themeLabel(p)+'，点开选择');
    b.setAttribute('title','主题：'+themeLabel(p));
  }
  var m=document.querySelector('meta[name="theme-color"]');
  if(m) m.setAttribute('content',dark?'#2E2228':'#FBF3F2');
  var sb=document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if(sb) sb.setAttribute('content',dark?'black-translucent':'default');
  var cs=document.querySelector('meta[name="color-scheme"]');
  if(cs) cs.setAttribute('content',dark?'dark light':'light dark');
  var pop=document.getElementById('themePop');
  var hint=document.getElementById('themeSysHint');
  if(hint) hint.textContent='系统'+(systemDark()?'深色':'浅色');
  if(pop){
    Array.prototype.forEach.call(pop.querySelectorAll('[data-mode]'),function(btn){
      var on=btn.getAttribute('data-mode')===p;
      btn.classList.toggle('on',on);
      btn.setAttribute('aria-checked',on?'true':'false');
    });
  }
  applyAccent(accentPref(),false);
  if(m){ var bg=getComputedStyle(document.documentElement).backgroundColor; var hx=cssColorToHex(bg); if(hx) m.setAttribute('content',hx); }
}
function setThemeMode(p){
  if(p!=='auto'&&p!=='light'&&p!=='dark') return;
  try{localStorage.setItem(THEME_KEY,p);}catch(e){}
  runThemeTransition(function(){ paintTheme(); });
  toast(p==='auto'?('主题已设为跟随系统（当前'+(systemDark()?'深色':'浅色')+'）。'):(p==='dark'?'已切换为深色模式。':'已切换为浅色模式。'));
}
function closeThemeMenu(){
  var pop=document.getElementById('themePop'), b=document.getElementById('themeBtn');
  if(pop) pop.classList.remove('on');
  if(b) b.setAttribute('aria-expanded','false');
}
function openThemeMenu(){
  var pop=document.getElementById('themePop'), b=document.getElementById('themeBtn');
  if(!pop) return;
  pop.classList.add('on');
  if(b) b.setAttribute('aria-expanded','true');
}
var themeMq=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
function themeSysChanged(){
  if(themePref()==='auto') paintTheme();
}

  return {
    THEME_KEY:THEME_KEY,ACCENT_KEY:ACCENT_KEY,ACCENT_DEFAULT:ACCENT_DEFAULT,ACCENT_PRESETS:ACCENT_PRESETS,
    accentKeyFor:accentKeyFor,presetAccent:presetAccent,normalizeAccentInput:normalizeAccentInput,
    accentPref:accentPref,applyAccent:applyAccent,setAccent:setAccent,paintAccent:paintAccent,
    paintDefaultCh:paintDefaultCh,paintBudgetCfg:paintBudgetCfg,setDefaultCh:setDefaultCh,
    themePref:themePref,systemDark:systemDark,themeIsDark:themeIsDark,themeLabel:themeLabel,
    paintTheme:paintTheme,setThemeMode:setThemeMode,closeThemeMenu:closeThemeMenu,
    openThemeMenu:openThemeMenu,themeSysChanged:themeSysChanged,syncThemeColor:syncThemeColor,themeMq:themeMq
  };
}
return {create:create,ACCENT_PRESETS:ACCENT_PRESETS};
})();
if(typeof module!=='undefined'&&module.exports){module.exports=LedgerTheme;}

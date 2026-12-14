/* LedgerFeatures v3.0.0
 * 独立功能模块：
 * 1) 冷静期沙盒 & 「忍住了」成就墙
 * 2) 人情往来卡片 & 一键核销
 * 3) 月底现金流预测 SVG 曲线
 * 4) URL Scheme / iOS 快捷指令无感记账
 * 5) DeepSeek 多模态截图/小票识图批量入账
 */
var LedgerFeatures=(function(){
function create(ctx){
  var $=ctx.$, esc=ctx.esc, money=ctx.money, round2=ctx.round2, sgn=ctx.sgn;
  var ymd=ctx.ymd, today=ctx.today, toast=ctx.toast, buzz=ctx.buzz;
  var getState=ctx.getState, save=ctx.save, render=ctx.render;
  var getAICfg=ctx.getAICfg, getAIEndpoint=ctx.getAIEndpoint;
  var getViewM=ctx.getViewM, getThisMonth=ctx.getThisMonth;
  var CATALL=ctx.CATALL, CHMAP=ctx.CHMAP;
  var CAT_FIX={cloth:'clothes',commute:'bus',car:'taxi',daily:'goods',medical:'doctor',bill:'phone',sub:'movie',pet:'other',edu:'course',fun:'movie',parttime:'otherin'};
  function fixCatId(id){ id=String(id||''); return CATALL[id]?id:(CAT_FIX[id]||''); }

  /* ==================== 1. 冷静期沙盒 ==================== */
  var COOL_MS=72*3600*1000;
  function ensureWishes(){
    var st=getState();
    if(!Array.isArray(st.wishes)) st.wishes=[];
    return st.wishes;
  }
  function parseWishInput(raw){
    raw=(raw||'').trim();
    if(!raw) return null;
    var m=raw.match(/(?:[¥￥]\s*)?(\d+(?:\.\d+)?)\s*(?:元|块|rmb)?/i);
    if(!m) return null;
    var amt=round2(parseFloat(m[1]));
    if(!isFinite(amt)||amt<=0) return null;
    var name=raw.replace(m[0],' ').replace(/\s+/g,' ').trim().slice(0,18)||'想买的东西';
    return {name:name,amount:amt};
  }
  function renderWishPreview(){
    var inp=$('wishInput'), prev=$('wishPreview');
    if(!inp||!prev) return;
    var p=parseWishInput(inp.value);
    if(!p){ prev.hidden=true; prev.innerHTML=''; return; }
    var snap=ctx.getAvailSnapshot();
    var afterAvail=round2(snap.avail - p.amount);
    var afterDaily=snap.daysLeft>0?round2(Math.max(0,afterAvail)/snap.daysLeft):0;
    var cls=afterAvail<0?'warn':'';
    prev.hidden=false;
    prev.innerHTML='<span class="'+cls+'">如果现在买「'+esc(p.name)+'」：本月可用 <b>'+sgn(snap.avail)+'</b> → <b>'+sgn(afterAvail)+'</b>'
      +(snap.daysLeft>0?('，日均 <b>¥'+money(snap.daily)+'</b> → <b>¥'+money(afterDaily)+'</b>'):'')+'</span>';
  }
  function renderWishes(){
    var listEl=$('wishList'), savedEl=$('wishSaved'), emptyEl=$('wishEmpty');
    if(!listEl) return;
    var wishes=ensureWishes();
    var ym=getThisMonth();
    var savedSum=0, savedCnt=0;
    var active=[];
    wishes.forEach(function(w){
      if(w.status==='resisted'){
        if((w.doneDate||'').slice(0,7)===ym){ savedSum+=w.amount; savedCnt++; }
      }else if(w.status==='cooling'){
        active.push(w);
      }
    });
    savedSum=round2(savedSum);
    if(savedEl){
      savedEl.hidden=(savedSum<=0);
      savedEl.innerHTML='本月已忍住 <b>'+savedCnt+'</b> 次，省下 <b>¥'+money(savedSum)+'</b>';
    }
    if(!active.length){
      listEl.innerHTML='';
      if(emptyEl) emptyEl.hidden=false;
      return;
    }
    if(emptyEl) emptyEl.hidden=true;
    var now=Date.now();
    listEl.innerHTML=active.map(function(w){
      var rem=Math.max(0,(w.at||now)+COOL_MS-now);
      var hrs=Math.ceil(rem/3600000);
      var badge=rem<=0?'冷静期已满':'还剩 '+hrs+' 小时';
      return '<li class="witem" data-wid="'+esc(w.id)+'">'
        +'<div class="witem-main"><b>'+esc(w.name)+'</b><em>¥'+money(w.amount)+'</em><span class="wbadge'+(rem<=0?' done':'')+'">'+badge+'</span></div>'
        +'<div class="witem-act">'
        +'<button type="button" class="wbtn good" data-wact="resist" data-wid="'+esc(w.id)+'">忍住了</button>'
        +'<button type="button" class="wbtn" data-wact="buy" data-wid="'+esc(w.id)+'">还是买了</button>'
        +'<button type="button" class="wbtn del" data-wact="del" data-wid="'+esc(w.id)+'" aria-label="删除">×</button>'
        +'</div></li>';
    }).join('');
  }
  function addWish(raw,quiet){
    var p=parseWishInput(raw);
    if(!p){ if(!quiet) toast('写上想买的东西和价格即可，如「耳机 899」'); return false; }
    var wishes=ensureWishes();
    wishes.unshift({id:'w'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
      name:p.name,amount:p.amount,at:Date.now(),status:'cooling',doneDate:''});
    if(wishes.length>40) wishes.length=40;
    save(); renderWishes();
    if($('wishInput')){ $('wishInput').value=''; renderWishPreview(); }
    if(!quiet){ buzz(10); toast('已放进 72 小时冷静期，先看看预算变化'); }
    return true;
  }

  /* ==================== 2. 人情往来卡片 ==================== */
  function renderDebtCard(){
    var box=$('debtCard'), list=$('debtList'), sumEl=$('debtCardSum');
    if(!box||!list) return;
    var rows=ctx.getDebtSummary();
    if(!rows.length){ box.hidden=true; list.innerHTML=''; return; }
    box.hidden=false;
    var oweMe=0, iOwe=0;
    rows.forEach(function(r){ if(r.net>0) oweMe+=r.net; else iOwe+=(-r.net); });
    if(sumEl){
      var parts=[];
      if(oweMe>0) parts.push('待收 ¥'+money(oweMe));
      if(iOwe>0) parts.push('待还 ¥'+money(iOwe));
      sumEl.textContent=parts.join(' · ');
    }
    list.innerHTML=rows.slice(0,8).map(function(r){
      var pos=r.net>0;
      return '<li class="drow">'
        +'<span class="dname">'+esc(r.name)+'</span>'
        +'<span class="dval '+(pos?'in':'out')+'">'+(pos?'欠我 ':'我欠 ')+'<b>¥'+money(Math.abs(r.net))+'</b></span>'
        +'<button type="button" class="dsettle" data-dname="'+esc(r.name)+'" data-dnet="'+r.net+'">已还清</button>'
        +'</li>';
    }).join('');
  }

  /* ==================== 3. 月底现金流预测 SVG ==================== */
  function renderForecast(){
    var wrap=$('forecastWrap');
    if(!wrap) return;
    var f=ctx.getForecast();
    if(!f||!f.isNow||(f.spent<=0&&f.pendingBillsSum<=0)){
      wrap.hidden=true; return;
    }
    wrap.hidden=false;
    var W=320, H=96, padL=8, padR=8, padT=12, padB=18;
    var maxY=Math.max(f.projectedSpend, f.budget||0, 100);
    var xOf=function(dayIdx){
      if(f.daysTotal<=1) return padL;
      return padL + (dayIdx/(f.daysTotal-1))*(W-padL-padR);
    };
    var yOf=function(val){
      return padT + (1 - Math.min(val,maxY*1.08)/(maxY*1.08))*(H-padT-padB);
    };
    var actPts=f.actualCum.map(function(v,i){ return xOf(i).toFixed(1)+','+yOf(v).toFixed(1); }).join(' ');
    var projPts=[];
    for(var i=Math.max(0,f.dayNow-1);i<f.projectedCum.length;i++){
      projPts.push(xOf(i).toFixed(1)+','+yOf(f.projectedCum[i]).toFixed(1));
    }
    var budgetLine='';
    if(f.budget>0){
      var by=yOf(f.budget).toFixed(1);
      budgetLine='<line x1="'+padL+'" y1="'+by+'" x2="'+(W-padR)+'" y2="'+by+'" class="fc-budget"/>'
        +'<text x="'+(W-padR)+'" y="'+(Math.max(10,parseFloat(by)-3))+'" text-anchor="end" class="fc-blab">预算 ¥'+money(f.budget)+'</text>';
    }
    var todayX=xOf(f.dayNow-1).toFixed(1), todayY=yOf(f.spent).toFixed(1);
    var nearStart=f.dayNow<=4, nearEnd=f.dayNow>=f.daysTotal-3;
    var axisLabels='';
    if(!nearStart) axisLabels+='<text x="'+padL+'" y="'+(H-3)+'" text-anchor="start" class="fc-axis">1日</text>';
    if(nearStart){
      axisLabels+='<text x="'+padL+'" y="'+(H-3)+'" text-anchor="start" class="fc-axis fc-axis-now">今天 '+f.dayNow+'日</text>';
    }else if(nearEnd){
      axisLabels+='<text x="'+(W-padR)+'" y="'+(H-3)+'" text-anchor="end" class="fc-axis fc-axis-now">今天 '+f.dayNow+'日</text>';
    }else{
      axisLabels+='<text x="'+todayX+'" y="'+(H-3)+'" text-anchor="middle" class="fc-axis fc-axis-now">今天 '+f.dayNow+'日</text>';
    }
    if(!nearEnd) axisLabels+='<text x="'+(W-padR)+'" y="'+(H-3)+'" text-anchor="end" class="fc-axis">'+f.daysTotal+'日</text>';
    var svg='<svg class="fc-svg" viewBox="0 0 '+W+' '+H+'" aria-hidden="true">'
      +budgetLine
      +(projPts.length>1?'<polyline points="'+projPts.join(' ')+'" class="fc-proj"/>':'')
      +(actPts?'<polyline points="'+actPts+'" class="fc-act"/>':'')
      +'<circle cx="'+todayX+'" cy="'+todayY+'" r="3.8" class="fc-dot"/>'
      +axisLabels
      +'</svg>';

    var msg='按当前日均 <b>¥'+money(f.dailyRate)+'</b>';
    if(f.pendingBillsSum>0) msg+=' ＋ 待付周期账单 <b>¥'+money(f.pendingBillsSum)+'</b>';
    msg+='，预计月底总支出 <b>¥'+money(f.projectedSpend)+'</b>，月底结余 <b>'+sgn(f.projectedEndBalance)+'</b>。';
    if(f.breachDay) msg+=' 按此节奏预计 <b>'+f.breachDay+' 号</b>触及预算红线。';
    if(f.daysRem>0) msg+=' 接下来日均控制在 <b>¥'+money(f.safeDaily)+'</b> 内可保住储蓄目标。';

    $('forecastChart').innerHTML=svg;
    $('forecastText').innerHTML=msg;
  }

  /* ==================== 4. URL Scheme 无感记账 ==================== */
  function handleUrlParams(){
    if(typeof location==='undefined'||!location.search) return;
    var sp;
    try{ sp=new URLSearchParams(location.search); }catch(e){ return; }
    var addRaw=(sp.get('add')||sp.get('text')||'').trim();
    var wishRaw=(sp.get('wish')||'').trim();
    if(!addRaw && !wishRaw) return;
    /* 立即清除 URL 参数，避免刷新重复记账 */
    try{
      var cleanUrl=location.pathname+(location.hash||'');
      history.replaceState(null,'',cleanUrl);
    }catch(e){}
    if(addRaw){
      ctx.addQuickEntry(addRaw,false,null,{trustType:true});
    }
    if(wishRaw){
      addWish(wishRaw,false);
    }
  }

  /* ==================== 5. DeepSeek 多模态截图/小票入账（长图分段、分级防重、取消保护） ==================== */
  var scanItems=[];
  var scanRunId=0, scanAbort=null, scanTimer=null;
  var SCAN_MAX_TOKENS=6000;

  function cancelScanRequest(){
    scanRunId++;
    if(scanTimer){ clearTimeout(scanTimer); scanTimer=null; }
    if(scanAbort){ try{ scanAbort.abort(); }catch(e){} scanAbort=null; }
  }

  /* 长图按高度分段，保留少量重叠，避免整张缩得太小导致底部文字识别不到 */
  function prepareScanImages(file){
    return new Promise(function(resolve,reject){
      var reader=new FileReader();
      reader.onerror=function(){ reject(new Error('图片读取失败')); };
      reader.onload=function(){
        var img=new Image();
        img.onerror=function(){ reject(new Error('无法解析该图片格式')); };
        img.onload=function(){
          var maxW=1280, chunkH=3200, overlap=180, maxParts=4;
          var scale=Math.min(1,maxW/img.width);
          var sw=Math.max(1,Math.round(img.width*scale));
          var sh=Math.max(1,Math.round(img.height*scale));
          function cut(y,h){
            var cv=document.createElement('canvas');
            cv.width=sw; cv.height=Math.max(1,h);
            var g=cv.getContext('2d');
            g.fillStyle='#FFFFFF';
            g.fillRect(0,0,cv.width,cv.height);
            var sy=Math.max(0,Math.round(y/scale));
            var srcH=Math.max(1,Math.round(h/scale));
            g.drawImage(img,0,sy,img.width,srcH,0,0,sw,cv.height);
            return cv.toDataURL('image/jpeg',0.85);
          }
          if(sh<=chunkH){ resolve({images:[cut(0,sh)],clipped:false}); return; }
          var images=[], y=0, clipped=true;
          while(y<sh && images.length<maxParts){
            var h=Math.min(chunkH,sh-y);
            images.push(cut(y,h));
            if(y+h>=sh){ clipped=false; break; }
            y+=chunkH-overlap;
          }
          resolve({images:images,clipped:clipped});
        };
        img.src=reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* 截断容错 JSON 解析：即使超长账单触发 token 上限，也尽量抢救已完整的明细对象 */
  function parseScanJson(raw){
    var s=String(raw||'').trim();
    var m=s.match(/\[[\s\S]*\]/);
    if(m){
      try{ var arr=JSON.parse(m[0]); if(Array.isArray(arr)) return arr; }catch(e){}
    }
    var start=s.indexOf('[');
    if(start>=0){
      var sub=s.slice(start);
      var lastObj=sub.lastIndexOf('}');
      if(lastObj>0){
        try{
          var fixed=sub.slice(0,lastObj+1)+']';
          var arr2=JSON.parse(fixed);
          if(Array.isArray(arr2)) return arr2;
        }catch(e){}
      }
    }
    return null;
  }

  /* 从可编辑行里取最后一个数字作为金额；用户改金额后汇总也能跟着变 */
  function parseLineAmount(txt){
    var s=String(txt||'').replace(/^\d{4}-\d{2}-\d{2}\s*/,'').replace(/,/g,'');
    var nums=s.match(/[0-9]+(?:\.[0-9]{1,2})?/g);
    if(!nums||!nums.length) return NaN;
    var v=parseFloat(nums[nums.length-1]);
    return isFinite(v)?round2(v):NaN;
  }
  function normTxt(s){ return String(s||'').replace(/[\s·•\-—_]/g,'').slice(0,20); }
  function genericTitle(s){ return /^(消费|支出|收入|转账|付款|收款|交易)$/.test(s); }

  /* 分级防重：同商户/同账户多字段吻合才算强重复；仅同日同额只提示，不默认取消勾选 */
  function dupLevel(item){
    var st=getState();
    var existing=(st&&st.items)||[];
    var level='';
    existing.forEach(function(ex){
      if(!ex) return;
      var exType=ex.type||'exp';
      if(exType!==item.type) return;
      if(Math.abs(Number(ex.amount)-Number(item.amount))>0.004) return;
      if(!ex.date||!item.date||ex.date!==item.date) return;
      var a=normTxt(ex.note||ex.title), b=normTxt(item.title);
      var sameTitle=!!(a&&b&&!genericTitle(a)&&!genericTitle(b)&&(a===b||a.indexOf(b)>=0||b.indexOf(a)>=0));
      var sameAcct=false;
      if(item.type==='transfer'){
        sameAcct=!!(ex.from&&ex.to&&item.from&&item.to&&ex.from===item.from&&ex.to===item.to);
      }else{
        sameAcct=!!(ex.ch&&item.ch&&ex.ch===item.ch);
      }
      if(sameTitle||sameAcct) level='strong';
      else if(!level) level='weak';
    });
    return level;
  }
  function isLikelyDup(item){ return dupLevel(item)==='strong'; }

  function updateScanSummary(){
    var body=$('scanBody'), confirmBtn=$('scanConfirm'), allBtn=$('scanToggleAll');
    if(!body||!confirmBtn) return;
    var cks=Array.prototype.slice.call(body.querySelectorAll('.scan-ck'));
    var checkedCnt=0, validCnt=0, totalAmt=0;
    cks.forEach(function(ck){
      if(!ck.checked) return;
      checkedCnt++;
      var idx=parseInt(ck.getAttribute('data-idx'),10);
      var inp=body.querySelector('.scan-txt[data-idx="'+idx+'"]');
      var amt=parseLineAmount(inp?inp.value:'');
      var it=scanItems[idx];
      if(it&&isFinite(amt)&&amt>0){
        it.amount=amt;
        validCnt++;
        totalAmt+=amt;
      }
    });
    confirmBtn.disabled=(validCnt===0);
    confirmBtn.textContent=validCnt>0
      ? ('记入账本 ('+validCnt+' 笔 · ¥'+money(round2(totalAmt))+')')
      : (checkedCnt>0?'所选记录金额无法识别':'请勾选要入账的明细');
    if(allBtn){
      var allOn=(cks.length>0 && checkedCnt===cks.length);
      allBtn.textContent=allOn?'取消全选':'全选';
    }
  }

  function openScanModal(items,errMsg,loading,opts){
    var m=$('scanModal'), body=$('scanBody'), confirmBtn=$('scanConfirm');
    if(!m||!body) return;
    m.classList.add('on');
    m.setAttribute('aria-hidden','false');
    if(loading){
      scanItems=[];
      body.innerHTML='<div class="scan-loading">正在用 DeepSeek 识别账单截图，请稍候…</div>';
      if(confirmBtn){ confirmBtn.disabled=true; confirmBtn.textContent='识别中…'; }
      return;
    }
    if(errMsg){
      scanItems=[];
      body.innerHTML='<div class="scan-err">'+esc(errMsg)+'</div>';
      if(confirmBtn){ confirmBtn.disabled=true; confirmBtn.textContent='无法入账'; }
      return;
    }
    scanItems=items||[];
    if(!scanItems.length){
      body.innerHTML='<div class="scan-err">未在图片中识别出有效收支记录，请换一张清晰的支付截图或小票。</div>';
      if(confirmBtn){ confirmBtn.disabled=true; confirmBtn.textContent='无记录'; }
      return;
    }
    var dupCnt=scanItems.filter(function(x){return x.dup;}).length;
    var weakCnt=scanItems.filter(function(x){return x.dupWeak&&!x.dup;}).length;
    var typeLabel={exp:'支出',inc:'收入',transfer:'内部转账'};
    var warning=(opts&&opts.warning)?'<div class="scan-warn">'+esc(opts.warning)+'</div>':'';
    var bar='<div class="scan-bar"><span>共识别 <b>'+scanItems.length+'</b> 笔'
      +(dupCnt?'（'+dupCnt+' 笔疑似已记过，已默认取消勾选）':'')
      +(weakCnt?'（'+weakCnt+' 笔同日同额，已保留勾选，请核对）':'')
      +'</span><button type="button" class="scan-all" id="scanToggleAll">取消全选</button></div>';
    body.innerHTML=warning+bar+'<ul class="scan-list">'+scanItems.map(function(it,idx){
      var rowCls='scan-row'+(it.dup?' is-dup':'')+(it.dupWeak&&!it.dup?' is-dup-weak':'');
      var dupTag=it.dup?'<em class="scan-dup">疑似已记过</em>':(it.dupWeak?'<em class="scan-weak">同日同额，请核对</em>':'');
      return '<li class="'+rowCls+'">'
        +'<input type="checkbox" class="scan-ck" data-idx="'+idx+'"'+(it.dup?'':' checked')+'>'
        +'<div class="scan-info">'
        +'<input type="text" class="scan-txt" data-idx="'+idx+'" value="'+esc(it.line)+'">'
        +'<span class="scan-meta">'+(it.date?esc(it.date)+' · ':'')+(typeLabel[it.type]||'支出')+dupTag+'</span>'
        +'</div></li>';
    }).join('')+'</ul>';
    Array.prototype.forEach.call(body.querySelectorAll('.scan-ck'),function(ck){
      ck.addEventListener('change',updateScanSummary);
    });
    Array.prototype.forEach.call(body.querySelectorAll('.scan-txt'),function(inp){
      inp.addEventListener('input',function(){ updateScanSummary(); });
    });
    var allBtn=$('scanToggleAll');
    if(allBtn){
      allBtn.addEventListener('click',function(){
        var cks=Array.prototype.slice.call(body.querySelectorAll('.scan-ck'));
        var allOn=cks.length>0 && cks.every(function(c){return c.checked;});
        cks.forEach(function(c){ c.checked=!allOn; });
        updateScanSummary();
      });
    }
    updateScanSummary();
  }

  function closeScanModal(){
    cancelScanRequest();
    var m=$('scanModal');
    if(!m) return;
    m.classList.remove('on');
    m.setAttribute('aria-hidden','true');
    scanItems=[];
  }

  function setScanLoading(msg){
    var body=$('scanBody');
    if(body) body.innerHTML='<div class="scan-loading">'+esc(msg)+'</div>';
  }

  /* 从「支付方式」原文再判一次账户：模型常被收单机构（财付通等）带偏，
     这里以原文里的银行/钱包关键字为准，模型结果只在原文没有线索时兜底。 */
  var PAY_CH_RULES=[
    {id:'wechat',re:/(微信|零钱|零钱通|wechat|wxpay)/i},
    {id:'alipay',re:/(支付宝|余额宝|花呗|alipay)/i},
    {id:'bank',  re:/(银行|农商|农信|信用社|村镇|储蓄卡|借记卡|信用卡|银联|尾号\s*\(?\d{3,4}\)?)/},
    {id:'cash',  re:/(现金)/},
    {id:'gift',  re:/(礼品卡|购物卡|储值卡)/}
  ];
  function chFromPayText(txt){
    var s=String(txt||'');
    if(!s) return '';
    for(var i=0;i<PAY_CH_RULES.length;i++){
      if(PAY_CH_RULES[i].re.test(s)) return PAY_CH_RULES[i].id;
    }
    /* 原文直接写了钱包名字（如「微信支付」已在上面命中），再退到别名表 */
    var hit='';
    Object.keys(CHMAP).forEach(function(k){
      if(hit) return;
      var al=(CHMAP[k]&&CHMAP[k].alias)||[];
      for(var j=0;j<al.length;j++){ if(al[j].length>=2&&s.indexOf(al[j])>=0){ hit=k; break; } }
    });
    return hit;
  }
  async function requestScanChunk(dataUrl,partNo,partTotal,signal,todayStr,chDesc){
    var cfg=getAICfg();
    var partNote=partTotal>1
      ? ('这是同一张长账单截图的第 '+partNo+'/'+partTotal+' 段，相邻段可能有一两笔重叠；请只识别本段可见的明细。')
      : '';
    var prompt='请逐条识别这张支付截图、多笔账单列表或购物小票中的所有有效收支明细，不要遗漏。'
      +'严格遵守以下规则：'
      +'1) 若有满减、优惠券或立减金，只提取最终「实付金额」；'
      +'2) 忽略「交易关闭、已取消、待付款、支付失败、已全额退款」的无效订单，忽略广告、余额展示与无关数字；'
      +'3) 零钱提现、银行卡转微信/支付宝、余额宝转入等属于内部转账，type 填 "transfer" 并填写 from 和 to 账户；'
      +'4) 账户字段仅限以下标识：'+chDesc+'，看不出则留空字符串；'
      +'5) 为每笔收支选择最准确的分类ID填入 cat。支出可用：breakfast早餐/包子/糯米饭/饭团、takeout外卖/快餐/盖饭/米饭/面、milktea奶茶/咖啡/饮料、grocery买菜/超市/水果、meal下馆子/聚餐/火锅/烧烤、snack零食/烤肠、express网购/快递、goods日用/便利店、clothes服饰鞋包、beauty美妆护肤、digital数码家电、bus公交地铁、taxi打车/油费停车、travel车票/机票、hotel酒店住宿、rent房租、utility水电燃气、phone话费宽带、doctor看病、drug买药、checkup体检、movie影音会员/订阅、game游戏、show演出展览、social社保医保、gift礼物、redpack随礼份子、party聚会、treat请客、course课程/学习、book书籍、exam考试报名、stationery文具、insurance保险、repair维修、fee手续费、interest利息、csrepay还信用账单、other其他。收入可用：salary工资、bonus奖金/红包、reimburse报销、refund退款、otherin其他收入。'
      +'6) 账户判断只看「支付方式 / 付款方式 / 支付渠道」那一行，并把原文照抄进 pay 字段；'
      +'「收单机构」「商户单号」「交易单号」「商户简称」都不是付款账户，绝不能拿来判断 ch；'
      +'7) 支付方式里出现银行字样（含农商银行、农村信用社、村镇银行、储蓄卡、借记卡、尾号）一律 ch 填 "bank"；'
      +'出现微信 / 零钱 / 零钱通才是 "wechat"，出现支付宝 / 余额宝 / 花呗是 "alipay"，现金才是 "cash"；'
      +'8) 仅输出纯 JSON 数组，不要 Markdown 代码块或任何解释，格式为：'
      +'[{"date":"YYYY-MM-DD","type":"exp或inc或transfer","amount":18.5,"cat":"breakfast","ch":"bank","pay":"江西农商联合银行储蓄卡(2503)","from":"","to":"","title":"商品或商户简短名称"}]。'
      +'如图片中无日期则填 "'+todayStr+'"。'+partNote;
    var res=await fetch(getAIEndpoint(),{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.key},
      body:JSON.stringify({
        model:(cfg&&cfg.model)||'deepseek-flash',
        thinking:{type:'disabled'},
        temperature:0.1,
        max_tokens:SCAN_MAX_TOKENS,
        stream:false,
        messages:[{
          role:'user',
          content:[
            {type:'text',text:prompt},
            {type:'image_url',image_url:{url:dataUrl}}
          ]
        }]
      }),
      signal:signal
    });
    if(!res.ok){
      var errTxt='';
      try{ errTxt=(await res.text()).slice(0,140); }catch(e){}
      throw new Error('DeepSeek 接口返回 '+res.status+'：'+errTxt);
    }
    var data=await res.json();
    var choice=(data&&data.choices&&data.choices[0])||{};
    var raw=(choice.message&&choice.message.content)||'';
    var arr=parseScanJson(raw);
    if(!arr) throw new Error('未能解析出有效账单列表，请换一张更清晰的截图重试。');
    var cleanRaw=String(raw).trim().replace(/```\s*$/,'').trim();
    var truncated=choice.finish_reason==='length'||(cleanRaw.slice(-1)!==']');
    var parsed=arr.filter(function(x){
      return x && isFinite(parseFloat(x.amount)) && parseFloat(x.amount)>0;
    }).map(function(x){
      var amt=round2(parseFloat(x.amount));
      var typ=(x.type==='inc'||x.type==='transfer')?x.type:'exp';
      var title=String(x.title||'消费').replace(/\s+/g,' ').trim().slice(0,16);
      var dt=/^\d{4}-\d{2}-\d{2}$/.test(String(x.date||''))?x.date:'';
      var dtPref=(dt&&dt!==todayStr)?(dt+' '):'';
      var catId=fixCatId(x.cat);
      var pay=String(x.pay||'');
      var payCh=(typ==='transfer')?'':chFromPayText(pay);
      var chId=payCh||String(x.ch||'');
      if(typ!=='transfer'&&!CHMAP[chId]) chId='';
      var line='';
      if(typ==='transfer'){
        var fn=(CHMAP[x.from]&&CHMAP[x.from].name)||'';
        var tn=(CHMAP[x.to]&&CHMAP[x.to].name)||'';
        if(fn&&tn&&fn!==tn) line=dtPref+fn+'转'+tn+' '+amt;
        else line=dtPref+(fn||tn||'微信')+'提现 '+amt;
      }else{
        var chNm=(CHMAP[chId]&&CHMAP[chId].name)||'';
        var prefix=typ==='inc'?'收到 ':'';
        line=dtPref+prefix+title+' '+amt+(chNm?(' '+chNm):'');
      }
      var rec={line:line.trim(),date:dt||todayStr,type:typ,amount:amt,cat:catId,title:title,ch:chId,pay:pay,from:x.from||'',to:x.to||'',part:partNo};
      var lvl=dupLevel(rec);
      rec.dup=(lvl==='strong');
      rec.dupWeak=(lvl==='weak');
      return rec;
    });
    return {items:parsed,truncated:truncated};
  }

  async function scanReceiptFile(file){
    if(!file) return;
    var cfg=getAICfg();
    if(!cfg||!cfg.key){
      toast('识图需要先填好 DeepSeek 密钥，已帮你打开设置');
      if(ctx.openAISettings) ctx.openAISettings('ai');
      return;
    }
    cancelScanRequest();
    var runId=scanRunId;
    openScanModal([],'',true);
    var ctrl=null;
    if(typeof AbortController!=='undefined'){
      ctrl=new AbortController();
      scanAbort=ctrl;
    }
    try{
      var prep=await prepareScanImages(file);
      if(runId!==scanRunId) return;
      var parts=prep.images||[];
      if(!parts.length) throw new Error('图片没有可识别的内容，请换一张截图重试。');
      if(ctrl){
        var limit=parts.length>1?120000:45000;
        scanTimer=setTimeout(function(){ try{ ctrl.abort(); }catch(e){} },limit);
      }
      var todayStr=ymd(today());
      /* 动态收集全部可用账户（含用户自定义账户）传给模型 */
      var chKeys=Object.keys(CHMAP||{});
      var chDesc=chKeys.map(function(k){ return k+'('+CHMAP[k].name+')'; }).join('、');
      var all=[], warnings=[], truncated=false, failed=0;
      for(var pi=0;pi<parts.length;pi++){
        if(runId!==scanRunId) return;
        if(parts.length>1) setScanLoading('正在识别长图第 '+(pi+1)+'/'+parts.length+' 段…');
        try{
          var r=await requestScanChunk(parts[pi],pi+1,parts.length,ctrl?ctrl.signal:undefined,todayStr,chDesc);
          all=all.concat(r.items||[]);
          if(r.truncated) truncated=true;
        }catch(err){
          if(runId!==scanRunId) return;
          if(err&&err.name==='AbortError') throw err;
          failed++;
          warnings.push('第 '+(pi+1)+' 段识别失败');
        }
      }
      if(runId!==scanRunId) return;
      if(!all.length) throw new Error(warnings.length?warnings.join('；'):'未在图片中识别出有效收支记录，请换一张清晰的截图或小票。');
      /* 只去掉相邻分段重叠造成的完全重复项，同一段内的多笔相同记录保留 */
      var seen={}, merged=[];
      all.forEach(function(it){
        var sig=[it.date,it.type,it.amount,it.title,it.ch,it.from,it.to].join('|');
        if(seen[sig]&&seen[sig]!==it.part) return;
        seen[sig]=it.part;
        merged.push(it);
      });
      var warn='';
      if(truncated) warn='识别结果可能不完整：模型输出达到长度上限，建议把长图裁成两段后重试。';
      if(failed) warn=(warn?warn+' ':'')+'有 '+failed+' 段识别失败，结果可能不完整。';
      if(prep.clipped) warn=(warn?warn+' ':'')+'图片过长，仅识别了前 '+parts.length+' 段，建议分段上传。';
      openScanModal(merged,'',false,{warning:warn});
    }catch(err){
      if(runId!==scanRunId) return;
      var msg=(err&&err.name==='AbortError')?'识别超时，请检查网络或把长图裁成两段后重试。':String(err&&err.message||err);
      openScanModal([],msg,false);
    }finally{
      if(runId===scanRunId){
        if(scanTimer){ clearTimeout(scanTimer); scanTimer=null; }
        scanAbort=null;
      }
    }
  }


  /* ==================== 1B. 心愿攒钱罐（与冷静期联动） ==================== */
  function ensureJars(){
    var st=getState();
    if(!Array.isArray(st.jars)) st.jars=[];
    return st.jars;
  }
  function renderJars(){
    var listEl=$('jarList'), emptyEl=$('jarEmpty');
    if(!listEl) return;
    var jars=ensureJars();
    if(!jars.length){
      listEl.innerHTML='';
      if(emptyEl) emptyEl.hidden=false;
      return;
    }
    if(emptyEl) emptyEl.hidden=true;
    listEl.innerHTML=jars.map(function(j){
      var pct=j.target>0?Math.min(100,Math.round((j.saved||0)/j.target*100)):0;
      var done=pct>=100;
      return '<li class="jar-item'+(done?' done':'')+'" data-jid="'+esc(j.id)+'">'
        +'<div class="jar-top"><b>'+esc(j.name)+'</b><span>¥'+money(j.saved||0)+' / ¥'+money(j.target)+'<em>'+pct+'%</em></span></div>'
        +'<div class="jar-bar"><i style="width:'+pct+'%"></i></div>'
        +'<div class="jar-act">'
        +(done?'<span class="jar-done-tag">心愿达成</span>':'<button type="button" class="wbtn good" data-jact="add" data-jid="'+esc(j.id)+'">攒一笔</button>')
        +'<button type="button" class="wbtn del" data-jact="del" data-jid="'+esc(j.id)+'" aria-label="删除">×</button>'
        +'</div></li>';
    }).join('');
  }
  function addJar(raw){
    var p=parseWishInput(raw);
    if(!p){ toast('写上心愿和目标金额即可，如「换耳机 1200」'); return false; }
    var jars=ensureJars();
    jars.unshift({id:'j'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),name:p.name,target:p.amount,saved:0,at:Date.now()});
    if(jars.length>12) jars.length=12;
    save(); renderJars();
    if($('jarInput')) $('jarInput').value='';
    buzz(10);
    toast('已建好心愿罐「'+p.name+'」，冷静期忍住省下的钱会自动攒进来');
    return true;
  }

  /* ==================== 6. 本地手账月度/年度长图 ==================== */
  var _posterMode='month', _posterDataUrl='';
  function drawPoster(mode){
    _posterMode=mode==='year'?'year':'month';
    var img=$('posterImg'), canvas=$('posterCanvas');
    if(!canvas) return;
    var st=getState();
    var ym=getViewM()||getThisMonth();
    var year=ym.slice(0,4);
    var items=(st.items||[]).filter(function(it){
      if(!it||!it.date) return false;
      return _posterMode==='year'?(it.date.slice(0,4)===year):(ctx.inActivePeriod?ctx.inActivePeriod(it.date,ym):(it.date.slice(0,7)===ym));
    });
    var spent=0, inc=0, byCat={}, maxExp=null;
    items.forEach(function(it){
      if(it.type==='inc'){ inc+=it.amount; return; }
      if((it.type||'exp')!=='exp') return;
      spent+=it.amount;
      byCat[it.cat]=(byCat[it.cat]||0)+it.amount;
      if(!maxExp||it.amount>maxExp.amount) maxExp=it;
    });
    spent=round2(spent); inc=round2(inc);
    var net=round2(inc-spent);
    var topCats=Object.keys(byCat).map(function(k){
      return {name:(CATALL[k]&&CATALL[k].name)||'其他',val:round2(byCat[k])};
    }).sort(function(a,b){ return b.val-a.val; }).slice(0,5);

    var wishes=ensureWishes(), resistedSum=0, resistedCnt=0;
    wishes.forEach(function(w){
      if(w.status==='resisted'&&w.doneDate){
        var hit=_posterMode==='year'?(w.doneDate.slice(0,4)===year):(w.doneDate.slice(0,7)===ym);
        if(hit){ resistedSum+=w.amount; resistedCnt++; }
      }
    });
    resistedSum=round2(resistedSum);
    var jars=ensureJars();

    var cs=typeof getComputedStyle==='function'?getComputedStyle(document.documentElement):null;
    var paper=(cs&&cs.getPropertyValue('--paper').trim())||'#FBF2F1';
    var sheet=(cs&&cs.getPropertyValue('--sheet').trim())||'#FFFBFB';
    var ink=(cs&&cs.getPropertyValue('--ink').trim())||'#3B2B32';
    var ink2=(cs&&cs.getPropertyValue('--ink-2').trim())||'#6E555C';
    var muted=(cs&&cs.getPropertyValue('--muted').trim())||'#A48991';
    var rose=(cs&&cs.getPropertyValue('--rose').trim())||'#C25A6E';
    var line=(cs&&cs.getPropertyValue('--line').trim())||'#EAD6D9';
    var good=(cs&&cs.getPropertyValue('--good').trim())||'#5D7F6B';

    var W=720, H=760 + Math.max(1,topCats.length)*44 + (jars.length?46:0);
    canvas.width=W; canvas.height=H;
    var g=canvas.getContext('2d');
    if(!g) return;

    g.fillStyle=paper; g.fillRect(0,0,W,H);
    var pad=34;
    g.fillStyle=sheet; g.strokeStyle=line; g.lineWidth=2;
    g.fillRect(pad,pad,W-pad*2,H-pad*2);
    g.strokeRect(pad,pad,W-pad*2,H-pad*2);
    g.fillStyle=rose; g.fillRect(pad,pad,W-pad*2,8);

    var title=(document.getElementById('bookTitle')&&document.getElementById('bookTitle').textContent)||'我的账本';
    var periodTxt=_posterMode==='year'?(year+' 年度手账回顾'):(ctx.getPeriodLabel?ctx.getPeriodLabel(ym):(year+' 年 '+(+ym.slice(5,7))+' 月手账'));

    g.fillStyle=ink; g.font='600 34px ui-rounded, "PingFang SC", system-ui, sans-serif';
    g.fillText(title, pad+36, pad+76);
    g.fillStyle=muted; g.font='500 20px ui-rounded, "PingFang SC", system-ui, sans-serif';
    g.fillText(periodTxt + ' · 共 ' + items.length + ' 笔记录', pad+36, pad+112);

    var y=pad+148, colW=(W-pad*2-72)/3;
    [
      {lab:'总支出',val:'¥'+money(spent),col:rose},
      {lab:'总收入',val:'¥'+money(inc),col:good},
      {lab:'结余',val:(net>=0?'+¥':'-¥')+money(Math.abs(net)),col:ink}
    ].forEach(function(k,i){
      var x=pad+36+i*colW;
      g.fillStyle=muted; g.font='500 18px ui-rounded, "PingFang SC", sans-serif';
      g.fillText(k.lab, x, y+22);
      g.fillStyle=k.col; g.font='700 30px ui-rounded, "PingFang SC", sans-serif';
      g.fillText(k.val, x, y+62);
    });

    y+=94;
    g.strokeStyle=line; g.setLineDash([8,6]);
    g.beginPath(); g.moveTo(pad+36,y); g.lineTo(W-pad-36,y); g.stroke();
    g.setLineDash([]);

    y+=44;
    g.fillStyle=ink; g.font='600 22px ui-rounded, "PingFang SC", sans-serif';
    g.fillText('主要花销分布', pad+36, y);
    y+=22;
    if(!topCats.length){
      g.fillStyle=muted; g.font='400 19px ui-rounded, "PingFang SC", sans-serif';
      g.fillText('本阶段暂无支出记录', pad+36, y+26);
      y+=44;
    }else{
      topCats.forEach(function(c){
        var pct=spent>0?Math.round(c.val/spent*100):0;
        var maxBar=W-pad*2-330;
        var barW=Math.max(12, Math.round(maxBar*(spent>0?c.val/spent:0)));
        g.fillStyle=ink2; g.font='500 19px ui-rounded, "PingFang SC", sans-serif';
        g.textAlign='left';
        g.fillText(c.name.slice(0,5), pad+36, y+24);
        g.fillStyle=rose; g.globalAlpha=0.18;
        g.fillRect(pad+142, y+10, maxBar, 16);
        g.globalAlpha=0.88;
        g.fillRect(pad+142, y+10, Math.min(barW, maxBar), 16);
        g.globalAlpha=1;
        g.fillStyle=ink; g.font='600 18px ui-rounded, "PingFang SC", sans-serif';
        g.textAlign='right';
        g.fillText('¥'+money(c.val)+' ('+pct+'%)', W-pad-36, y+24);
        g.textAlign='left';
        y+=44;
      });
    }

    y+=20;
    g.strokeStyle=line; g.setLineDash([8,6]);
    g.beginPath(); g.moveTo(pad+36,y); g.lineTo(W-pad-36,y); g.stroke();
    g.setLineDash([]);
    y+=42;
    g.fillStyle=ink; g.font='600 22px ui-rounded, "PingFang SC", sans-serif';
    g.fillText('手账小记', pad+36, y);
    y+=36;
    g.fillStyle=ink2; g.font='500 19px ui-rounded, "PingFang SC", sans-serif';
    var maxTxt=maxExp?('最大单笔：'+(maxExp.note||(CATALL[maxExp.cat]&&CATALL[maxExp.cat].name)||'支出')+' ¥'+money(maxExp.amount)+'（'+maxExp.date+'）'):'最大单笔：暂无记录';
    g.fillText('· '+maxTxt, pad+36, y); y+=34;
    g.fillText('· 冷静期忍住：'+resistedCnt+' 次，共省下 ¥'+money(resistedSum), pad+36, y); y+=34;
    if(jars.length){
      var j0=jars[0];
      var jpct=j0.target>0?Math.min(100,Math.round((j0.saved||0)/j0.target*100)):0;
      g.fillText('· 心愿攒钱罐「'+j0.name+'」：已攒 ¥'+money(j0.saved||0)+' / ¥'+money(j0.target)+'（'+jpct+'%）', pad+36, y);
    }

    g.fillStyle=muted; g.font='500 16px ui-rounded, "PingFang SC", sans-serif';
    g.fillText('本地生成 · 数据不出设备 · 私房账本', pad+36, H-pad-26);

    try{
      _posterDataUrl=canvas.toDataURL('image/png');
      if(img) img.src=_posterDataUrl;
    }catch(e){}
  }
  function openPosterModal(mode){
    var m=$('posterModal'); if(!m) return;
    drawPoster(mode||'month');
    Array.prototype.forEach.call(m.querySelectorAll('[data-pmode]'),function(b){
      b.classList.toggle('on',b.getAttribute('data-pmode')===_posterMode);
    });
    m.classList.add('on');
    m.setAttribute('aria-hidden','false');
  }
  function closePosterModal(){
    var m=$('posterModal'); if(!m) return;
    m.classList.remove('on');
    m.setAttribute('aria-hidden','true');
  }

  /* ==================== 事件绑定 ==================== */
  function bind(){
    if($('wishInput')){
      $('wishInput').addEventListener('input',renderWishPreview);
      $('wishInput').addEventListener('keydown',function(e){
        if(e.key==='Enter'){ e.preventDefault(); addWish(this.value,false); }
      });
    }
    if($('wishAddBtn')){
      $('wishAddBtn').addEventListener('click',function(){
        addWish($('wishInput')?$('wishInput').value:'',false);
      });
    }
    if($('wishList')){
      $('wishList').addEventListener('click',function(e){
        var btn=e.target.closest('button[data-wact]');
        if(!btn) return;
        var act=btn.getAttribute('data-wact'), wid=btn.getAttribute('data-wid');
        var wishes=ensureWishes();
        var idx=-1;
        for(var i=0;i<wishes.length;i++){ if(wishes[i].id===wid){ idx=i; break; } }
        if(idx<0) return;
        var w=wishes[idx];
        if(act==='resist'){
          w.status='resisted'; w.doneDate=ymd(today());
          var jars=ensureJars();
          var targetJar=jars.find(function(j){ return j&&j.saved<j.target; });
          if(targetJar){
            targetJar.saved=round2(Math.min(targetJar.target, (targetJar.saved||0)+w.amount));
            save(); renderWishes(); renderJars(); buzz(14);
            var doneMsg=targetJar.saved>=targetJar.target?'，心愿已达成！':'';
            toast('忍住省下 ¥'+money(w.amount)+'，已顺手攒进「'+targetJar.name+'」'+doneMsg);
          }else{
            save(); renderWishes(); buzz(12);
            toast('忍住了「'+w.name+'」，本月多省下 ¥'+money(w.amount));
          }
        }else if(act==='buy'){
          w.status='bought'; w.doneDate=ymd(today());
          save(); renderWishes();
          ctx.addQuickEntry(w.name+' '+w.amount,false,null,{trustType:true});
        }else if(act==='del'){
          wishes.splice(idx,1);
          save(); renderWishes();
        }
      });
    }
    if($('debtList')){
      $('debtList').addEventListener('click',function(e){
        var btn=e.target.closest('button.dsettle');
        if(!btn) return;
        var name=btn.getAttribute('data-dname')||'';
        var net=parseFloat(btn.getAttribute('data-dnet')||'0');
        if(!name||!isFinite(net)||Math.abs(net)<0.01) return;
        var amt=round2(Math.abs(net));
        var phrase=net>0?(name+'还我 '+amt):('还'+name+' '+amt);
        ctx.addQuickEntry(phrase,false,null,{trustType:true});
      });
    }
    /* 识图按钮（主输入栏 + 账房抽屉共用同一个 file input） */
    var imgIn=$('scanImgInput');
    function pickImg(){ if(imgIn) imgIn.click(); }
    if($('scanBtn')) $('scanBtn').addEventListener('click',pickImg);
    if($('aiImgBtn')) $('aiImgBtn').addEventListener('click',pickImg);
    if(imgIn){
      imgIn.addEventListener('change',function(){
        var f=this.files&&this.files[0];
        this.value='';
        if(f) scanReceiptFile(f);
      });
    }
    /* 支持 Ctrl+V 直接粘贴支付截图 */
    document.addEventListener('paste',function(e){
      var items=e.clipboardData&&e.clipboardData.items;
      if(!items) return;
      for(var i=0;i<items.length;i++){
        if(items[i].type&&items[i].type.indexOf('image/')===0){
          var f=items[i].getAsFile();
          if(f){ e.preventDefault(); scanReceiptFile(f); break; }
        }
      }
    });
    if($('scanCancel')) $('scanCancel').addEventListener('click',closeScanModal);
    if($('scanModal')){
      $('scanModal').addEventListener('click',function(e){ if(e.target===this) closeScanModal(); });
    }
    document.addEventListener('keydown',function(e){
      if(e.key==='Escape'&&$('scanModal')&&$('scanModal').classList.contains('on')){
        e.preventDefault();
        closeScanModal();
      }
    });
    if($('scanConfirm')){
      $('scanConfirm').addEventListener('click',function(){
        var body=$('scanBody');
        if(!body) return;
        var cks=body.querySelectorAll('.scan-ck');
        var lines=[], skipped=0;
        var picked=[];
        cks.forEach(function(ck){
          if(!ck.checked) return;
          var idx=parseInt(ck.getAttribute('data-idx'),10);
          var inp=body.querySelector('.scan-txt[data-idx="'+idx+'"]');
          var ln=inp?inp.value.trim():'';
          var forcedCat=(scanItems[idx]&&scanItems[idx].cat)||'';
          if(ln&&isFinite(parseLineAmount(ln))) picked.push({line:ln,cat:forcedCat});
          else if(ln) skipped++;
        });
        closeScanModal();
        if(!picked.length){ toast(skipped?'所选记录金额无法识别，请检查后再入账。':'未勾选任何记录。'); return; }
        var ok=0;
        picked.forEach(function(p){ if(ctx.addQuickEntry(p.line,true,p.cat,{trustType:true})) ok++; });
        if(ok>0){ buzz(12); toast('识图入账完成，共记入 '+ok+' 笔'+(skipped?'，跳过 '+skipped+' 笔金额未识别':'')+'。'); }
        else { toast('所选记录格式无法解析，请检查金额。'); }
      });
    }
    /* 心愿攒钱罐事件 */
    if($('jarAddBtn')) $('jarAddBtn').addEventListener('click',function(){ addJar($('jarInput')?$('jarInput').value:''); });
    if($('jarInput')) $('jarInput').addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); addJar(this.value); } });
    if($('jarList')) $('jarList').addEventListener('click',function(e){
      var b=e.target.closest('button[data-jact]'); if(!b) return;
      var act=b.getAttribute('data-jact'), id=b.getAttribute('data-jid');
      var jars=ensureJars(), idx=jars.findIndex(function(x){ return x.id===id; });
      if(idx<0) return;
      if(act==='del'){
        jars.splice(idx,1); save(); renderJars(); toast('已移除该心愿罐');
      }else if(act==='add'){
        var v=prompt('这次给「'+jars[idx].name+'」攒多少元？','100');
        var num=round2(parseFloat(v)||0);
        if(!(num>0)) return;
        jars[idx].saved=round2(Math.min(jars[idx].target,(jars[idx].saved||0)+num));
        save(); renderJars(); buzz(12);
        toast(jars[idx].saved>=jars[idx].target?('恭喜！「'+jars[idx].name+'」心愿达成啦'):('已攒入 ¥'+money(num)+' 到「'+jars[idx].name+'」'));
      }
    });
    /* 手账长图弹窗事件 */
    if($('posterBtn')) $('posterBtn').addEventListener('click',function(){ openPosterModal('month'); });
    if($('posterClose')) $('posterClose').addEventListener('click',closePosterModal);
    if($('posterModal')) $('posterModal').addEventListener('click',function(e){
      if(e.target===this) closePosterModal();
      var mb=e.target.closest('button[data-pmode]');
      if(mb){
        var m=mb.getAttribute('data-pmode');
        drawPoster(m);
        Array.prototype.forEach.call(this.querySelectorAll('[data-pmode]'),function(x){ x.classList.toggle('on',x===mb); });
      }
    });
    if($('posterSaveBtn')) $('posterSaveBtn').addEventListener('click',function(){
      if(!_posterDataUrl){ toast('图片还在生成中，稍等一下'); return; }
      try{
        var a=document.createElement('a');
        a.href=_posterDataUrl;
        a.download='手账回顾-'+(_posterMode==='year'?(getViewM()||getThisMonth()).slice(0,4):(getViewM()||getThisMonth()))+'.png';
        document.body.appendChild(a); a.click(); a.remove();
        toast('手账长图已保存（iPhone 也可长按预览图存相册）','ok');
      }catch(e){
        toast('直接长按上方图片即可保存到相册','info');
      }
    });
    /* iOS 快捷指令一键拉起新建 + 链接前缀复制 */
    if($('openShortcutBtn')){
      $('openShortcutBtn').addEventListener('click',function(){
        var base=(location.origin&&location.origin!=='null'?(location.origin+location.pathname):'https://lengshao-ledger.pages.dev/');
        var tpl=base+'?add=';
        try{ if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(tpl).catch(function(){}); }catch(e){}
        toast('已顺手复制链接前缀，正在打开苹果「快捷指令」…');
        setTimeout(function(){ window.location.href='shortcuts://create-shortcut'; },260);
      });
    }
    if($('copyShortcutBtn')){
      $('copyShortcutBtn').addEventListener('click',function(){
        var base=(location.origin&&location.origin!=='null'?(location.origin+location.pathname):'https://lengshao-ledger.pages.dev/');
        var tpl=base+'?add=';
        if(navigator.clipboard&&navigator.clipboard.writeText){
          navigator.clipboard.writeText(tpl).then(function(){
            toast('快捷指令前缀已复制，粘贴到「打开 URL」后拼接输入即可');
          },function(){ toast('链接前缀：'+tpl); });
        }else{
          toast('链接前缀：'+tpl);
        }
      });
    }
  }

  function renderAll(){
    renderWishes();
    renderJars();
    renderWishPreview();
    renderDebtCard();
    renderForecast();
  }

  return {
    bind:bind,
    renderAll:renderAll,
    handleUrlParams:handleUrlParams,
    addWish:addWish,
    scanReceiptFile:scanReceiptFile,
    parseWishInput:parseWishInput,parseScanJson:parseScanJson,addJar:addJar,renderJars:renderJars,openPosterModal:openPosterModal,
    chFromPayText:chFromPayText,PAY_CH_RULES:PAY_CH_RULES
  };
}
return {create:create};
})();
if(typeof module!=='undefined'&&module.exports){module.exports=LedgerFeatures;}

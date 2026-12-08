var LedgerParse=(function(){
function create(cfg){
  var C=cfg.catalog;
  var pad=cfg.pad, round2=cfg.round2, ymd=cfg.ymd, getMonth=cfg.getMonth, getToday=cfg.getToday;
  var CAT_TREE=C.CAT_TREE, CH_SORTED=C.CH_SORTED, EXP_SORTED=C.EXP_SORTED, INC_SORTED=C.INC_SORTED;
  var INCOME_WORDS=C.INCOME_WORDS, EXPENSE_WORDS=C.EXPENSE_WORDS;

function debtDirOf(body,type){
  /* 花呗/信用卡/白条/借呗暂不单独做负债账户：按常规支出、还款流水记，仍从当前钱袋扣。
     以后要做「负债不扣资产」或 balanceEffect:false，在这里改。 */
  if(/花呗|信用卡|白条|借呗/.test(body)) return null;
  var hasB=/借/.test(body), hasR=/还/.test(body);
  if(hasB){
    /* 借充电宝、借伞、借书、借车这类是借物品，不记成人情借贷；量词只在明确物品名前生效 */
    if(/借(?:了|个|本|支|根|把|瓶|包|只|的)*(充电宝|充电器|充电线|数据线|雨衣|雨伞|伞|书|本子|笔|纸|车|火|烟)/.test(body)) return null;
    if(/借给|借出|借他|借她|借人/.test(body)) return 'lend';  /* 我借给别人 */
    /* 「借100给张三」「我借张三100」是借出，不能按默认借入 */
    if(/借(?:了)?\s*\d+(?:\.\d+)?\s*(?:元|块)?\s*给/.test(body)) return 'lend';
    var lendMe=body.match(/我借(?:了)?([\u4e00-\u9fa5]{1,4})\s*(?=\d)/);
    if(lendMe&&!/[的个本支根把瓶包只书车伞钱款]/.test(lendMe[1])) return 'lend';
    return 'borrow';                                           /* 默认：我借了别人的钱 */
  }
  if(hasR){
    /* 还充电宝、还伞、还书这类是归还物品 */
    if(/还(?:了|个|本|支|根|把|瓶|包|只)*(充电宝|充电器|充电线|数据线|雨衣|雨伞|伞|书|本子|笔|纸|车|火|烟)/.test(body)) return null;
    /* 明确是别人还我 */
    if(/还(?:钱|款)?\s*给\s*我|还我|还给我|还回来|欠我的/.test(body)) return 'repay_in';
    /* 带主语「张三还钱/张三还了100/他还钱」：别人还我；「我还钱」仍是我还别人 */
    var rw=body.match(/([\u4e00-\u9fa5]{1,6})还(?:了)?\s*(?:钱|款)?\s*(\d+(?:\.\d+)?)/);
    if(rw){
      var who=rw[1].replace(/^(今天|昨天|明天|前天|大前天|刚才|刚刚)/,'');
      if(who && who!=='我') return 'repay_in';
    }
    return type==='inc'?'repay_in':'repay_out';         /* 裸还钱默认我还别人 */
  }
  return null;
}

var DATE_RE=/(\d{1,2})\s*(?:\/|-|月)\s*(\d{1,2})(?:\s*日)?(?!\s*[杯个份人位只件瓶盒包张本支台部条双串])/;

/* 单字别名只在不嵌进别的词里时才认：
   「卡布奇诺」的卡、「秘书」的书、「山药」的药不能抢分类/钱袋，备注也不能被吃掉。 */
function catAliasOK(rest,a){
  if(a.length!==1) return true;
  var at=rest.indexOf(a);
  while(at>=0){
    var prev=rest.charAt(at-1), next=rest.charAt(at+1);
    if(/[\u4e00-\u9fa5]/.test(prev)&&'买看读借还收个本支根把瓶包只双件张台部条盒'.indexOf(prev)<0){ at=rest.indexOf(a,at+1); continue; }
    if(/[\u4e00-\u9fa5]/.test(next)){ at=rest.indexOf(a,at+1); continue; }
    return true;
  }
  return false;
}
function chAliasOK(low,h){
  if(h.a.length!==1) return true;
  if(h.a!=='卡') return true;
  var prev=low.charAt(h.pos-1), next=low.charAt(h.pos+1);
  /* 「信用卡/储蓄卡/借记卡」里的卡不是独立钱袋词，别把分类词拆坏 */
  if(h.pos>=2&&/信用|储蓄|借记/.test(low.slice(h.pos-2,h.pos))) return false;
  if(/[\u4e00-\u9fa5]/.test(next)&&'里上内面'.indexOf(next)<0) return false;
  if(/[\u4e00-\u9fa5]/.test(prev)&&'刷用走拿'.indexOf(prev)<0) return false;
  if(prev==='用') return false;
  return true;
}
/* 找出句子里所有钱袋词，按出现位置取不重叠的最长别名：银行卡转微信 → bank、wechat */
function channelHits(low){
  var raw=[];
  CH_SORTED.forEach(function(ch){
    var a=String(ch.a||'').toLowerCase();
    if(!a) return;
    var at=low.indexOf(a);
    while(at>=0){
      raw.push({id:ch.id,a:a,pos:at,len:a.length});
      at=low.indexOf(a,at+1);
    }
  });
  raw=raw.filter(function(h){ return chAliasOK(low,h); });
  raw.sort(function(x,y){ return x.pos-y.pos || x.len-y.len; });
  var out=[];
  raw.forEach(function(h){
    for(var i=0;i<out.length;i++){
      var p=out[i];
      if(h.pos<p.pos+p.len && p.pos<h.pos+h.len) return;
    }
    out.push(h);
  });
  out.sort(function(x,y){ return x.pos-y.pos; });
  /* 同位置优先长别名，但不能吞掉后面另一个钱袋：
     「微信支付」补成完整别名；「微信支付宝」的「微信支付」会盖住支付宝，则不补。 */
  out.forEach(function(h,i){
    var next=out[i+1], best=h.a;
    CH_SORTED.forEach(function(ch){
      if(ch.id!==h.id) return;
      var a=String(ch.a||'').toLowerCase();
      if(a.length<=best.length) return;
      if(low.substr(h.pos,a.length)!==a) return;
      if(next&&h.pos+a.length>next.pos) return;
      best=a;
    });
    h.a=best; h.len=best.length;
  });
  return out;
}

function extractTags(str){
  var tags=[];
  var cleaned=String(str||'').replace(/#([\u4e00-\u9fa5A-Za-z0-9_-]{1,12})/g,function(_,t){
    if(tags.indexOf(t)<0&&tags.length<3) tags.push(t);
    return ' ';
  }).replace(/\s+/g,' ').trim();
  return {tags:tags,cleaned:cleaned};
}
function parseText(text){
  var curYm=getMonth();
  var raw0=(text||'').trim();
  if(!raw0) return null;
  var tagRes=extractTags(raw0);
  var raw=tagRes.cleaned;
  if(!raw) return null;
  raw=raw.replace(/(\d),(?=\d{3}(?!\d))/g,'$1');

  var dateStr=null, dateTok='';
  var fm=raw.match(/(\d{4})\s*[-\/年]\s*(\d{1,2})\s*[-\/月]\s*(\d{1,2})\s*日?/);
  if(fm){
    var fy=+fm[1], fmo=+fm[2], fda=+fm[3];
    if(fy>=2000&&fy<=2100&&fmo>=1&&fmo<=12&&fda>=1&&fda<=31&&fda<=new Date(fy,fmo,0).getDate()){
      dateStr=fy+'-'+pad(fmo)+'-'+pad(fda); dateTok=fm[0];
    }
  }
  if(!dateStr){
    var dm=raw.match(DATE_RE);
    if(dm){
      var mo=+dm[1], da=+dm[2];
      if(mo>=1&&mo<=12&&da>=1&&da<=31){
        var y=+curYm.slice(0,4);
        if(da<=new Date(y,mo,0).getDate()){ dateStr=y+'-'+pad(mo)+'-'+pad(da); dateTok=dm[0]; }
      }
    }
  }
  if(!dateStr){
    var rel=[['大前天',3],['前天',2],['昨天',1]];
    for(var ri=0;ri<rel.length;ri++){
      if(raw.indexOf(rel[ri][0])>=0){
        var dd=getToday(); dd.setDate(dd.getDate()-rel[ri][1]);
        dateStr=ymd(dd); dateTok=rel[ri][0]; break;
      }
    }
  }
  var body=dateTok?raw.replace(dateTok,' ').trim():raw;
  /* 优惠券/满减：先识别「主金额 + 优惠券金额」和「满 X 减 Y」，只扣优惠，不把券面额当消费 */
  var promotionOff=0;
  var couponM=body.match(/(\d+(?:\.\d+)?)\s*(?:元|块)?\s*(?:优惠券|代金券|满减券|券)\s*(\d+(?:\.\d+)?)\s*(?:元|块)?/);
  if(couponM){
    promotionOff=parseFloat(couponM[2]);
    body=body.replace(couponM[0],couponM[1]+' ');
  }
  var fullM=body.match(/(?:满|满减)\s*(\d+(?:\.\d+)?)\s*(?:元|块)?\s*减\s*(\d+(?:\.\d+)?)\s*(?:元|块)?/);
  if(fullM){
    promotionOff=parseFloat(fullM[2]);
    body=body.replace(fullM[0],fullM[1]+' ');
  }
  /* 其余券额（如「200元优惠券 奶茶18元」）不是实付金额，直接剔掉 */
  body=body.replace(/(\d+(?:\.\d+)?)\s*元?\s*(?:优惠券|代金券|满减券|券)/g,' ');
  body=body.replace(/(?:优惠券|代金券|满减券|券)\s*(\d+(?:\.\d+)?)\s*(?:元|块)?/g,' ');
  var low=body.toLowerCase();

  var hits=channelHits(low), chId=null, usedCh=null;
  if(hits.length){ chId=hits[0].id; usedCh=hits[0].a; }

  /* 免费提现额度设定：如「微信免费提现余额 1000元」「支付宝免手续费提现额度加 500」「微信免费提现额度清零」 */
  if((chId==='wechat'||chId==='alipay')&&/(?:免费提现|免手续费提现|免服务费提现|提现免(?:费|手续费|服务费)|免费额度|免提现额度|免额)/.test(body)){
    var qClear=/清零|归零|用完/.test(body);
    var qNums=body.match(/(\d+(?:\.\d+)?)/g);
    var qAmt=qClear?0:(qNums?parseFloat(qNums[qNums.length-1]):NaN);
    if(isFinite(qAmt)&&qAmt>=0){
      var qMode=/(?:增加|加上|加了|多出|涨了|\+|加\s*\d)/.test(body)?'add':(/(?:减少|减去|扣掉|减了|-|减\s*\d)/.test(body)?'sub':'set');
      return {
        type:'quota',cat:'other',ch:chId,from:null,to:null,
        amount:round2(qAmt),note:'',date:dateStr,dir:null,person:'',
        adjustMode:null,quotaMode:qMode,catWord:'',catStrong:false,tags:tagRes.tags,usedCh:true
      };
    }
  }

  /* 剔除「2026款/2025版/16Pro/256G」这类型号规格数字，避免无单位时抢占金额 */
  var numBody=body.replace(/\b20\d{2}\s*(?:款|年版|版|年款)/g,' ')
    .replace(/\b\d+\s*(?:GB|TB|MB|ml|ML|kg|KG|mm|cm|寸|代|Pro|Max|Ultra|Plus)\b/gi,' ');
  var nums=numBody.match(/(\d+(?:\.\d+)?)/g);
  if(!nums) nums=body.match(/(\d+(?:\.\d+)?)/g);
  if(!nums) return null;
  /* 金额优先取带「元/块/¥」的数字，其次取最大数，避免“奶茶18加珍珠3”记成3 */
  var unitRe=/(?:¥|￥)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:元|块|圆|RMB)/gi;
  var unitNums=[], um;
  while((um=unitRe.exec(body))){
    var uv=parseFloat(um[1]||um[2]);
    if(!isNaN(uv)&&uv>0) unitNums.push(uv);
  }
  var payM=body.match(/(?:实付|花了|付了|付款|支付|消费|扣了)\s*(\d+(?:\.\d+)?)/);
  var discountM=body.match(/(?:打折|折后|现价|到手价)\s*(\d+(?:\.\d+)?)/);
  var amount;
  if(payM) amount=parseFloat(payM[1]);
  else if(discountM) amount=parseFloat(discountM[1]);
  else {
    var allNums=unitNums.concat(nums.map(function(n){return parseFloat(n);}));
    amount=allNums.length?Math.max.apply(Math,allNums):0;
    if(promotionOff>0) amount-=promotionOff;
  }
  if(isNaN(amount)||amount<=0) return null;

  /* 内部转账：句子里同时出现两个不同钱袋，且有转/提现/转入转出语义 */
  var tFrom=null, tTo=null;
  if(/(转|提现|转入|转出)/.test(body)){
    for(var hi=0;hi<hits.length;hi++){
      if(!tFrom) tFrom=hits[hi].id;
      else if(hits[hi].id!==tFrom){ tTo=hits[hi].id; break; }
    }
  }
  var mkTransfer=function(f,t){
    return {
      type:'transfer',cat:'other',ch:t,from:f,to:t,amount:round2(amount),
      note:'',date:dateStr,dir:null,person:'',
      catWord:'',catStrong:false
    };
  };
  if(tFrom&&tTo&&C.CHMAP&&C.CHMAP[tFrom]&&C.CHMAP[tTo]) return mkTransfer(tFrom,tTo);

  /* 单钱袋：提现/转出默认到银行卡；转入默认从银行卡来；到账/收款按收入 */
  if(!hits.length&&/提现/.test(body)){
    var src=cfg.getDefaultCh?cfg.getDefaultCh('exp'):'wechat';
    if(!src||src==='bank') src='wechat';
    return mkTransfer(src,'bank');
  }

  var singleIncOne=null;
  if(hits.length&&C.CHMAP&&C.CHMAP[hits[0].id]){
    var one=hits[0].id, oneCh=true;
    for(var hj=1;hj<hits.length;hj++){ if(hits[hj].id!==one){ oneCh=false; break; } }
    if(oneCh){
      var toPerson=/转出\s*\d+(?:\.\d+)?\s*(?:元|块)?\s*给\s*(?!银行卡|微信|支付宝|现金|银行|储蓄卡|借记卡)/.test(body);
      if(one==='bank'&&/提现/.test(body)) return mkTransfer('bank','cash');
      if(one!=='bank'){
        if(/提现/.test(body) || (/转出/.test(body) && !/转给|转账给/.test(body) && !toPerson)) return mkTransfer(one,'bank');
        if(/转入/.test(body)) return mkTransfer('bank',one);
      }
    /* 银行卡转入没有对手钱包，单钱袋按收入；到账/收款同理 */
      if(/(到账|入账|收款|收到转账)/.test(body) || (one==='bank'&&/转入/.test(body))) singleIncOne=one;
    }
  }

  var setWord=/(还有|还剩|剩|里有|里面有|里还有|里剩|里\s*\d|零钱有|零钱里有|零钱\s*\d|卡有\s*\d|微信有\s*\d|支付宝有\s*\d|现金有\s*\d|账户有\s*\d|钱包有\s*\d|余额有|余额为|余额是|余额\s*\d|余额改成|余额改为|余额设为|余额调成|余额调到|余额校准|校准为|校准成|改成余额)/.test(body);
  var addWord=/(加|多|补记)/.test(body);
  var balanceWord=setWord||addWord;
  var fuelPhrase=/(?:加|多)(?:了)?\s*\d+(?:\.\d+)?\s*(?:块|元|块钱)?\s*(?:油|气)(?!画|球)/.test(body);
  var bodyNoPay=body.replace(/支付宝|财付通|云闪付|微信支付/g,' ');
  var expGuard=/(花|付|买|扣|消费|支出|请客|缴|加油|加气|油费|水费|电费|燃气|话费|电话费|宽带|充电|打车|滴滴|出租|地铁|公交|外卖|吃饭|餐费|房租|还款)/.test(bodyNoPay)
    || fuelPhrase;
  var addToCh=!!usedCh && !expGuard && (balanceWord||addWord);
  var incHits=0, expHits=0;
  INCOME_WORDS.forEach(function(w){ if(low.indexOf(w)>=0) incHits+=1; });
  EXPENSE_WORDS.forEach(function(w){ if(low.indexOf(w)>=0) expHits+=1; });
  if(addToCh) incHits+=3;
  /* 方向短语优先：发/送/包/给红包是支出；退货/退款/退回是收入 */
  if(/(发|送|包|给)红包/.test(body)) expHits+=3;
  /* 「送礼金/发压岁钱」是支出，别被收入词表带偏 */
  if(/(送|给|出)礼金|(发|送|给|包)压岁钱/.test(body)) expHits+=3;
  if(/退货|退了货|退款|退回|返现|退了|退钱|退回来/.test(body)) incHits+=3;
  if(/^[+＋]/.test(body)) incHits+=2;
  if(/^[-－]/.test(body)) expHits+=3;
  if(/还花呗|还信用卡|还白条|还借呗/.test(body)) expHits+=3;
  /* 「借」单独出现时按方向判断：借给我/我借=收入侧，借出/借给=支出侧 */
  if(/借给|借他|借她|借人/.test(body)) expHits+=1;
  var type=incHits>expHits?'inc':'exp';
  if(singleIncOne) type='inc';
  /* 余额补记不是收入：它只改钱袋余额，月报收入不能虚增 */
  if(addToCh) type='adjust';
  /* 「还有/还是/还没」里的“还”不是还款，别误判成借贷 */
  var dbody=body.replace(/还有|还是|还没|还能|还要|还剩/g,' ');
  var dir=debtDirOf(dbody,type);
  var oweMe=body.match(/([\u4e00-\u9fa5A-Za-z·]{1,6}?)(?=(?:今天|昨天|前天|刚才|早上|中午|晚上)?欠我)/);
  var iOwe=body.match(/我欠([\u4e00-\u9fa5A-Za-z·]{1,6}?)(?=(?:钱|元|块|今天|昨天|前天|刚才|早上|中午|晚上|午饭|晚饭|早饭|，|,|。|\s|\d|$))/);
  if(oweMe) dir='lend';     /* 张三欠我 = 我借出去了 */
  if(iOwe) dir='borrow';    /* 我欠张三 = 我借进来了 */
  if(type==='adjust') dir=null;
  if(dir==='borrow'||dir==='repay_in') type='inc';
  else if(dir==='lend'||dir==='repay_out') type='exp';

  var rest=body;
  hits.forEach(function(h){
    if(!h.a) return;
    var esc=h.a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    rest=rest.replace(new RegExp(esc,'gi'),' ');
  });
  if(C.CH) C.CH.forEach(function(cc){ if(cc.name) rest=rest.split(cc.name).join(' '); });
  rest=rest.replace(/[¥￥]/g,' ').replace(/(\d+(?:\.\d+)?)/g,' ');
  rest=rest.replace(/^[+\-－]/,'').replace(/[\/，,、。.！!？?：:；;“”"'（）()\s]+/g,' ').trim();

  var list=(type==='inc')?INC_SORTED:EXP_SORTED;
  var catId=null, catWord=null, catStrong=false;
  /* 优先匹配用户自定义的本地规则词库 */
  if(cfg.getCustomRules && type!=='adjust' && type!=='transfer'){
    var rules=(cfg.getCustomRules()||[]).slice().sort(function(a,b){ return String(b.kw||'').length-String(a.kw||'').length; });
    for(var ri2=0;ri2<rules.length;ri2++){
      var rl=rules[ri2];
      if(!rl||!rl.kw) continue;
      if(raw.toLowerCase().indexOf(String(rl.kw).toLowerCase())>=0){
        if(rl.type==='inc'||rl.type==='exp') type=rl.type;
        if(rl.cat && C.CATALL && C.CATALL[rl.cat]){ catId=rl.cat; catWord=rl.kw; catStrong=true; }
        if(!usedCh && rl.ch && C.CHMAP && C.CHMAP[rl.ch]){ chId=rl.ch; usedCh=rl.ch; }
        break;
      }
    }
  }
  if(!catId){
    list=(type==='inc')?INC_SORTED:EXP_SORTED;
    for(var k=0;k<list.length;k++){
      if(rest.indexOf(list[k].a)>=0&&catAliasOK(rest,list[k].a)){ catId=list[k].id; catWord=list[k].a; catStrong=true; break; }
    }
  }
  /* 没命中 AC 小类名，就按大类名认（与 AI 的 resolveCat 同一套表） */
  if(!catId&&type!=='inc'){
    CAT_TREE.forEach(function(pp){
      if(catId) return;
      if(rest.indexOf(pp.name)>=0){ catId=pp.dfl; catWord=pp.name; catStrong=false; }
    });
  }
  /* 再退一层：大类口语别名（餐饮/购物/出行/居家/教育/医疗/人情/旅游…），
     对应「先说大类再补备注」的写法；命中只用来定性，不留进备注。 */
  if(!catId&&type!=='inc'&&C.PARENT_ALIAS){
    C.PARENT_ALIAS.forEach(function(pp){
      if(catId) return;
      var w='';
      pp.words.forEach(function(x){ if(!w&&rest.indexOf(x)>=0) w=x; });
      if(w){ catId=pp.dfl; catWord=w; catStrong=false; }
    });
  }
  if(!catId&&type==='exp'&&fuelPhrase){ catId='taxi'; catWord=null; catStrong=false; }
  if(catWord && rest.indexOf(catWord+'费')>=0) catWord=catWord+'费';
  if(catId==='phone' && rest.indexOf('电话费')>=0) catWord='电话费';
  if(dir==='borrow') catId='borrow';
  if(dir==='repay_in') catId='repay';
  if(dir==='lend') catId='other';
  if(dir==='repay_out') catId='other';
  /* 信用卡/花呗/白条/借呗的还款统一落到「还信用账单」，别被钱袋别名拆成其他 */
  if(/还(?:花呗|信用卡|白条|借呗)|(?:花呗|信用卡|白条|借呗)(?:还款|还)/.test(body)){ catId='csrepay'; catWord=null; catStrong=false; }
  if(type==='adjust'){ catId='other'; catWord=null; catStrong=false; }
  var adjustMode=null;
  if(type==='adjust') adjustMode=setWord?'set':'add';
  var person='';
  if(dir){
    /* 先按语境抓人名：「X 借我」「X 还我」「我借 X」「借给 X」「还 X」 */
    var nmBefore=body.match(/(?:^|[^\u4e00-\u9fa5])([\u4e00-\u9fa5A-Za-z·]{1,6})\s*(?:又|今天|昨天|前天|刚才)?\s*(?:借|还)/);
    var nmAfter=body.match(/(?:我借(?:给|了)?|借给|借|还给|还)\s*([\u4e00-\u9fa5A-Za-z·]{1,6})\s*(?=\d)/);
    var cand=(dir==='borrow'||dir==='repay_in')?(nmBefore&&nmBefore[1]):(nmAfter&&nmAfter[1]);
    if(!cand) cand=(nmBefore&&nmBefore[1])||(nmAfter&&nmAfter[1]);
    person=String(cand||'');
    /* 时间词/语气词不是人名 */
    if(/^(今天|昨天|前天|刚才|刚刚|又|再|然后|顺便)$/.test(person)) person='';
    if(!person){
      var pr=rest;
      if(catWord) pr=pr.split(catWord).join(' ');
      INCOME_WORDS.concat(EXPENSE_WORDS).forEach(function(w){ pr=pr.split(w).join(' '); });
      pr=pr.replace(/[借还给付找跟向的了把给]/g,' ').replace(/\s+/g,' ').trim();
      if(pr.length>=1&&pr.length<=6) person=pr.slice(0,6);
    }
  }

  if(dir==='lend'&&oweMe) person=oweMe[1];
  if(dir==='borrow'&&iOwe) person=iOwe[1];
  person=String(person||'').replace(/[借还给付找跟向的了把给欠\s]/g,' ').replace(/\s+/g,' ').trim();
  /* 「11 元」的元、块、钱不是人名的一部分 */
  person=person.replace(/[元块毛角分钱款]+$/,'').replace(/^(?:元|块|钱|款)+/,'').trim();
  /* 逐词清掉代词与时间语气词，留下的才是人名 */
  if(person){
    var ps=person.split(/\s+/).filter(function(w){
      return w && !/^(我|你|您|咱|俺|自己|本人|今天|昨天|前天|刚才|刚刚|又|再|然后|顺便)$/.test(w);
    });
    person=ps.join(' ').slice(0,10);
  }
  /* 「还钱」里的钱/款不是人名，别把它记成还款对象 */
  if(dir==='repay_out') person=person.replace(/^[钱款]+\s*/,'').replace(/\s*[钱款]+$/,'').trim();
  if(['我','你','他','她','它'].indexOf(person)>=0) person='';
  person=person.replace(/^[我你他她它]\s*/,'').trim().slice(0,6);
  if(dir==='borrow'&&!iOwe&&/借[个支根把本只瓶包]/.test(body)) person='';

  var note=rest;
  if(catWord) note=note.split(catWord).join(' ');
  if(C.PARENT_ALIAS){
    C.PARENT_ALIAS.forEach(function(pp){
      pp.words.forEach(function(w){ note=note.split(w).join(' '); });
    });
  }
  if(person) note=note.split(person).join(' ');
  var noteTpl='';
  if(dir==='lend') noteTpl='借给'+(person||'别人');
  else if(dir==='borrow') noteTpl=(person||'别人')+'借我';
  else if(dir==='repay_in') noteTpl=(person||'别人')+'还我';
  else if(dir==='repay_out') noteTpl='还'+(person||'别人');
  /* 借贷的备注是模板拼的，别再拿「借/还」词表去洗它，否则会洗成半截人名 */
  if(noteTpl) note=noteTpl;
  else{
    INCOME_WORDS.concat(EXPENSE_WORDS).forEach(function(w){ note=note.split(w).join(' '); });
    note=note.replace(/再记一下|记一下|还有|再加|剩下|补记|[块钱]/g,' ').replace(/^加|加$/g,' ').replace(/^\s*了\s*/,'');
    if(!(person&&person.indexOf('元')>=0)) note=note.replace(/元/g,' ');
  }
  note=note.replace(/\s+/g,' ').trim().slice(0,14);
  if(type==='adjust') note='';

  if(!usedCh){
    chId=(cfg.getDefaultCh?cfg.getDefaultCh(type):'bank')||'bank';
    if(!C.CHMAP||!C.CHMAP[chId]) chId='bank';
  }

  return {
    type:type,cat:catId||(type==='inc'?'otherin':'other'),ch:chId,
    from:null,to:null,
    amount:round2(amount),note:note,date:dateStr,dir:dir,person:person,
    adjustMode:adjustMode,catWord:catWord||'',catStrong:catStrong,tags:tagRes.tags,usedCh:!!usedCh
  };
}
function parseAA(text){
  var raw=(text||'').trim();
  if(!raw || !/(?:^|[\s，,。、])(?:AA|aa|Aa|平摊|平分)(?:$|[\s，,。、\d])|(?:AA|aa|平摊|平分)/.test(raw)) return null;
  /* 提取参与者名单：支持「和张三李四AA」「与张三、李四平摊」「AA 张三 李四」「和张三等3人AA」 */
  var people=[], totalPeople=0;
  var cntM=raw.match(/(\d+)\s*人/);
  if(cntM) totalPeople=parseInt(cntM[1],10);
  var bodyClean=raw;
  /* 模式1：和/跟/与 + 人名列表 + (等N人)? + AA/平摊 */
  var m1=raw.match(/(?:和|跟|与)\s*([\u4e00-\u9fa5A-Za-z·、，,\s]{1,24}?)(?:等\s*\d+\s*人)?\s*(?:AA|aa|Aa|平摊|平分)/);
  /* 模式2：AA/平摊 + 人名列表 */
  var m2=!m1&&raw.match(/(?:AA|aa|Aa|平摊|平分)\s*[:：]?\s*([\u4e00-\u9fa5A-Za-z·、，,\s]{1,24})$/);
  var whoStr=m1?m1[1]:(m2?m2[1]:'');
  if(m1) bodyClean=bodyClean.replace(m1[0],' ');
  else if(m2) bodyClean=bodyClean.replace(m2[0],' ');
  else bodyClean=bodyClean.replace(/(?:AA|aa|Aa|平摊|平分)/g,' ');
  bodyClean=bodyClean.replace(/等?\s*\d+\s*人/g,' ').trim();

  if(whoStr){
    var tokens=whoStr.split(/[、，,\s和跟与]+/).map(function(s){return s.trim();}).filter(Boolean);
    /* 如果没有分隔符且是 4 或 6 个汉字（如「张三李四」），按每 2 字拆人名 */
    if(tokens.length===1 && /^[\u4e00-\u9fa5]{4,6}$/.test(tokens[0]) && tokens[0].length%2===0){
      var s=tokens[0]; tokens=[];
      for(var i=0;i<s.length;i+=2) tokens.push(s.slice(i,i+2));
    }
    tokens.forEach(function(t){
      t=t.replace(/^(我|自己)$/,'').trim();
      if(t && people.indexOf(t)<0) people.push(t.slice(0,6));
    });
  }
  if(!people.length && totalPeople<2) return null;
  var n=Math.max(totalPeople||0, people.length+1);
  if(n<2||n>20) return null;
  while(people.length < n-1){ people.push('同伴'+(people.length+1)); }

  var base=parseText(bodyClean);
  if(!base || base.type==='transfer' || base.type==='adjust' || !base.amount || base.amount<=0) return null;

  var total=base.amount;
  var share=round2(total/n);
  var othersTotal=round2(share*(n-1));
  var selfAmt=round2(total-othersTotal);
  var titleNote=(base.note||(C.CATALL[base.cat]&&C.CATALL[base.cat].name)||'AA消费').slice(0,10);

  var selfItem={
    type:'exp',cat:base.cat,ch:base.ch,from:null,to:null,
    amount:selfAmt,date:base.date,
    note:(titleNote+'(AA自付)').slice(0,14),
    dir:null,person:'',adjustMode:null,catWord:base.catWord,catStrong:base.catStrong
  };
  var lendItems=people.map(function(p){
    return {
      type:'exp',cat:'other',ch:base.ch,from:null,to:null,
      amount:share,date:base.date,
      note:('AA代付·'+titleNote).slice(0,14),
      dir:'lend',person:p,adjustMode:null,catWord:'',catStrong:false
    };
  });
  return {total:total,count:n,share:share,selfItem:selfItem,lendItems:lendItems,people:people};
}
  /* 记账方式强制方向：只影响普通收支；内部转账、余额补记、人情借贷按原规则。
     mode='auto' 原样返回，保持「本地规则优先」的既有行为。 */
  function applyEntryMode(p,mode){
    if(!p) return p;
    if(mode!=='exp'&&mode!=='inc') return p;
    if(p.type!=='exp'&&p.type!=='inc') return p;
    if(p.dir) return p;
    if(p.type===mode) return p;
    p.type=mode;
    if(!p.usedCh&&cfg.getDefaultCh){
      var defCh=cfg.getDefaultCh(mode);
      if(defCh&&C.CHMAP&&C.CHMAP[defCh]) p.ch=defCh;
    }
    var incIds={};
    INC_SORTED.forEach(function(c){ incIds[c.id]=true; });
    if(mode==='inc'){
      if(!incIds[p.cat]) p.cat='otherin';
      p.dir=null;
      p.person='';
    }else if(incIds[p.cat]){
      /* 收入分类不能挂在支出上：工资、报销这类分类整体换回中性分类 */
      p.cat='other';
    }
    return p;
  }
  return {parse:parseText,debtDirOf:debtDirOf,parseAA:parseAA,extractTags:extractTags,applyEntryMode:applyEntryMode};
}
return {create:create};
})();
if(typeof module!=='undefined'&&module.exports){module.exports=LedgerParse;}

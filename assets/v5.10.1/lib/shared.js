/* 双人共享账本核心：数据规范化、跨设备合并、份额与结算计算。
   不依赖 DOM，可单独测试；所有金额按分位四舍五入到两位小数。 */
var LedgerShared=(function(){
  function round2(n){
    var v=Number(n);
    if(!isFinite(v)) return 0;
    return Math.round((v+Number.EPSILON)*100)/100;
  }
  function clamp(n,min,max){
    n=Number(n);
    if(!isFinite(n)) n=min;
    return Math.min(max,Math.max(min,n));
  }
  function toTs(v){
    if(typeof v==='number'&&isFinite(v)) return v;
    if(typeof v==='string'&&v){
      var t=Date.parse(v);
      return isNaN(t)?0:t;
    }
    return 0;
  }
  function today(){
    var d=new Date();
    var p=function(n){return String(n).padStart(2,'0');};
    return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
  }
  function uid(prefix){
    return (prefix||'sh')+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
  }
  function normMid(mid){
    return String(mid||'').trim().slice(0,40);
  }
  /* 共享账本的展示分类：只用于筛选与入私账归类，不参与结算计算 */
  var SH_CATS=['餐饮','交通','住宿','购物','日用','娱乐','其他'];
  function normCat(v){
    var s=String(v==null?'':v).trim().slice(0,6);
    return SH_CATS.indexOf(s)>=0?s:'其他';
  }
  /* 共享分类 -> 个人账本子分类 id（对应 lib/catalog.js 的 subs.id） */
  var SH_CAT_PERSONAL={'餐饮':'meal','交通':'taxi','住宿':'hotel','购物':'express','日用':'goods','娱乐':'game','其他':'other'};
  function personalCat(shCat){
    return SH_CAT_PERSONAL[normCat(shCat)]||'other';
  }
  function normMember(m,id){
    m=m&&typeof m==='object'?m:{};
    return {
      id:normMid(id||m.id),
      nick:String(m.nick||'').trim().slice(0,12)||'我',
      updatedAt:toTs(m.updatedAt)||Date.now()
    };
  }
  function normPayerId(it,conf,known){
    var pid=String(it.payerId||'').trim();
    if(pid&&pid!=='other') return pid;
    var payer=String(it.payer||'').trim();
    if(conf&&conf.mid&&payer&&payer===String(conf.nick||'').trim()) return conf.mid;
    if(known){
      var hit=Object.keys(known).find(function(k){ return known[k]&&known[k].nick===payer; });
      if(hit) return hit;
    }
    return 'guest';
  }
  function normalizeItem(it,conf,known,index){
    it=it&&typeof it==='object'?it:{};
    var kind=it.kind==='settle'?'settle':'exp';
    var split=it.split;
    if(kind==='settle') split='settle';
    else if(['aa','me','other','custom'].indexOf(split)<0) split='aa';
    var amount=round2(Math.abs(Number(it.amount)||0));
    var myShare=split==='custom'?clamp(Number(it.myShare),0,100):null;
    return {
      id:String(it.id||('legacy-'+(it.date||'')+'-'+index)),
      kind:kind,
      note:String(it.note||(kind==='settle'?'结算':'共同消费')).trim().slice(0,20),
      amount:amount,
      payerId:normPayerId(it,conf,known),
      payer:String(it.payer||'').trim().slice(0,12),
      split:split,
      myShare:myShare,
      cat:kind==='settle'?'':normCat(it.cat),
      date:String(it.date||today()).slice(0,10),
      updatedAt:toTs(it.updatedAt)||0,
      deleted:!!it.deleted
    };
  }
  function normalizeData(data,conf){
    data=data&&typeof data==='object'?data:{};
    var members={};
    var rawMembers=data.members&&typeof data.members==='object'?data.members:{};
    Object.keys(rawMembers).forEach(function(k){
      var m=normMember(rawMembers[k],k);
      if(m.id) members[m.id]=m;
    });
    if(conf&&conf.mid&&conf.nick){
      var cur=members[conf.mid];
      if(!cur||toTs(conf.updatedAt)>=cur.updatedAt){
        members[conf.mid]=normMember({id:conf.mid,nick:conf.nick,updatedAt:conf.updatedAt||Date.now()},conf.mid);
      }
    }
    var items=Array.isArray(data.items)?data.items:[];
    items=items.map(function(it,i){ return normalizeItem(it,conf,members,i); });
    return {
      v:2,
      items:items,
      members:members,
      savedAt:toTs(data.savedAt)||0
    };
  }
  function mergeData(local,remote,conf){
    var a=normalizeData(local,conf), b=normalizeData(remote,conf);
    var members={};
    Object.keys(a.members).concat(Object.keys(b.members)).forEach(function(k){
      var x=a.members[k], y=b.members[k];
      if(!x){ members[k]=y; return; }
      if(!y){ members[k]=x; return; }
      members[k]=(y.updatedAt>x.updatedAt)?y:x;
    });
    if(conf&&conf.mid&&conf.nick){
      members[conf.mid]=normMember({id:conf.mid,nick:conf.nick,updatedAt:conf.updatedAt||Date.now()},conf.mid);
    }
    var map={};
    a.items.concat(b.items).forEach(function(it){
      var cur=map[it.id];
      if(!cur){ map[it.id]=it; return; }
      if(it.updatedAt>cur.updatedAt) map[it.id]=it;
      else if(it.updatedAt===cur.updatedAt&&!cur.deleted&&it.deleted) map[it.id]=it;
    });
    var items=Object.keys(map).map(function(k){ return map[k]; });
    /* 只保留最近 300 条墓碑，避免长期使用后同步信封无限膨胀 */
    var live=items.filter(function(it){ return !it.deleted; });
    var dead=items.filter(function(it){ return it.deleted; })
      .sort(function(x,y){ return y.updatedAt-x.updatedAt; }).slice(0,300);
    items=live.concat(dead).sort(function(x,y){
      if(x.date!==y.date) return String(y.date).localeCompare(String(x.date));
      return (y.updatedAt||0)-(x.updatedAt||0);
    });
    return {v:2,items:items,members:members,savedAt:Date.now()};
  }
  function otherMembers(data,myMid){
    data=normalizeData(data);
    return Object.keys(data.members).filter(function(k){ return k!==myMid; })
      .map(function(k){ return data.members[k]; })
      .sort(function(a,b){ return String(a.nick).localeCompare(String(b.nick),'zh'); });
  }
  function displayName(mid,data,myMid){
    if(!mid||mid==='guest') return '对方';
    if(mid===myMid) return '我';
    var m=data&&data.members&&data.members[mid];
    return m&&m.nick?m.nick:'对方';
  }
  function resolvePayerId(it,data,myMid){
    data=normalizeData(data);
    var pid=it&&it.payerId;
    if(pid&&pid!=='guest') return pid;
    var others=otherMembers(data,myMid);
    return others.length?others[0].id:'guest';
  }
  function itemShares(it,myShareOverride){
    var amt=round2(Math.abs(Number(it.amount)||0));
    var split=it.split||'aa';
    var pct=split==='custom'?clamp(Number(myShareOverride!=null?myShareOverride:it.myShare),0,100):null;
    var mine;
    if(split==='me') mine=amt;
    else if(split==='other') mine=0;
    else if(split==='custom') mine=round2(amt*pct/100);
    else mine=round2(amt/2);
    return {mine:mine,other:round2(amt-mine)};
  }
  function computeSettlement(items,myMid,data){
    data=normalizeData(data||{items:items});
    var paid={},myOwed=0,otherOwed=0,settled=0,total=0;
    (items||[]).forEach(function(raw){
      if(raw.deleted) return;
      var it=normalizeItem(raw,{mid:myMid,nick:displayName(myMid,data,myMid)},data.members,0);
      if(!(it.amount>0)) return;
      if(it.kind==='settle') return;
      var pid=resolvePayerId(it,data,myMid);
      paid[pid]=round2((paid[pid]||0)+it.amount);
      total=round2(total+it.amount);
      var sh=itemShares(it);
      myOwed=round2(myOwed+sh.mine);
      otherOwed=round2(otherOwed+sh.other);
    });
    var myPaid=paid[myMid]||0;
    var otherPaid=round2(total-myPaid);
    /* 我实际垫付 - 我应承担 = 对方应补给我的净额。 */
    var net=round2(myPaid-myOwed);
    /* 结算记录：付款方把差额转给对方，付款方应收回的净额增加 */
    (items||[]).forEach(function(raw){
      if(raw.deleted) return;
      var it=normalizeItem(raw,{mid:myMid,nick:displayName(myMid,data,myMid)},data.members,0);
      if(it.kind!=='settle'||!(it.amount>0)) return;
      var sp=resolvePayerId(it,data,myMid);
      net=round2(net+(sp===myMid?it.amount:-it.amount));
      settled=round2(settled+it.amount);
    });
    var others=otherMembers(data,myMid);
    return {
      total:total,
      net:net,
      myPaid:myPaid,
      otherPaid:otherPaid,
      myOwed:myOwed,
      otherOwed:otherOwed,
      settled:settled,
      otherName:others.length?others[0].nick:'对方',
      myName:displayName(myMid,data,myMid)
    };
  }
  function splitLabel(it){
    if(it.kind==='settle') return '结算';
    if(it.split==='me') return '我全额';
    if(it.split==='other') return '对方全额';
    if(it.split==='custom') return '我 '+(round2(it.myShare)||0)+'%';
    return 'AA 平摊';
  }
  /* 列表筛选：scope=all|month|me|other，可叠加分类。
     纯函数，只按已规范化的条目判断，不读 DOM、不读时间。 */
  function visibleItems(items,opt){
    opt=opt||{};
    var mid=normMid(opt.mid);
    var scope=opt.scope||'all';
    var month=String(opt.month||'').slice(0,7);
    var cat=opt.cat?normCat(opt.cat):'';
    return (items||[]).filter(function(it){
      if(!it||it.deleted) return false;
      if(cat){
        if(it.kind==='settle') return false;
        if(normCat(it.cat)!==cat) return false;
      }
      if(scope==='month') return month?String(it.date||'').slice(0,7)===month:true;
      if(scope==='me') return it.payerId===mid;
      if(scope==='other') return it.payerId!==mid;
      return true;
    });
  }
  /* 入私账：把我在合账里的分摊换算成一条个人账本记录。
     只做计算与字段映射，写入与防重复由调用方负责。 */
  function toPersonalItem(it,opt){
    opt=opt||{};
    if(!it||it.deleted||it.kind==='settle') return null;
    var mine=round2(itemShares(it).mine);
    if(!(mine>0)) return null;
    var note=String(it.note||'共同消费').trim();
    var suffix=opt.noteSuffix==null?'（合账分摊）':String(opt.noteSuffix);
    return {
      shId:String(it.id||''),
      date:String(it.date||today()).slice(0,10),
      type:'exp',
      amount:mine,
      cat:personalCat(it.cat),
      shCat:normCat(it.cat),
      note:(note+suffix).slice(0,20),
      tags:['合账']
    };
  }
  function expenseItem(fields,myMid,nick){
    return normalizeItem({
      id:fields.id||uid('sh'),
      kind:'exp',
      note:fields.note,
      amount:fields.amount,
      payerId:fields.payerId,
      payer:fields.payerId===myMid?nick:'对方',
      split:fields.split,
      myShare:fields.myShare,
      cat:fields.cat,
      date:fields.date||today(),
      updatedAt:Date.now(),
      deleted:false
    },{mid:myMid,nick:nick},{},0);
  }
  function settleItem(fields,myMid,nick){
    return normalizeItem({
      id:fields.id||uid('st'),
      kind:'settle',
      note:fields.note||'结算',
      amount:fields.amount,
      payerId:fields.payerId,
      payer:fields.payerId===myMid?nick:'对方',
      split:'settle',
      date:fields.date||today(),
      updatedAt:Date.now(),
      deleted:false
    },{mid:myMid,nick:nick},{},0);
  }
  function markDeleted(it){
    var c=normalizeItem(it,{}, {},0);
    c.deleted=true;
    c.updatedAt=Date.now();
    return c;
  }
  function touch(it,fields){
    var c=normalizeItem(it,{}, {},0);
    Object.keys(fields||{}).forEach(function(k){ c[k]=fields[k]; });
    c.updatedAt=Date.now();
    return c;
  }
  function csvEscape(v){
    var s=String(v==null?'':v);
    /* Excel / WPS 会把 =、+、-、@ 开头的单元格当作公式执行。 */
    if(/^[=+\-@\t\r]/.test(s)) s="'"+s;
    if(/[",\n\r]/.test(s)) return '"'+s.replace(/"/g,'""')+'"';
    return s;
  }
  function toCSV(items,myMid,data){
    var rows=[['日期','类型','项目','金额','付款人','分摊','我承担','对方承担','备注','分类']];
    (items||[]).filter(function(it){return !it.deleted;}).forEach(function(raw){
      var it=normalizeItem(raw,{mid:myMid,nick:displayName(myMid,data,myMid)},data.members,0);
      var sh=it.kind==='settle'?{mine:'',other:''}:itemShares(it);
      rows.push([
        it.date,
        it.kind==='settle'?'结算':'共同消费',
        it.note,
        it.amount.toFixed(2),
        displayName(resolvePayerId(it,data,myMid),data,myMid),
        splitLabel(it),
        sh.mine===''?'':Number(sh.mine).toFixed(2),
        sh.other===''?'':Number(sh.other).toFixed(2),
        '',
        it.kind==='settle'?'结算':it.cat
      ]);
    });
    return '\ufeff'+rows.map(function(r){ return r.map(csvEscape).join(','); }).join('\r\n');
  }
  return {
    round2:round2,
    today:today,
    uid:uid,
    normalizeData:normalizeData,
    mergeData:mergeData,
    otherMembers:otherMembers,
    displayName:displayName,
    resolvePayerId:resolvePayerId,
    itemShares:itemShares,
    computeSettlement:computeSettlement,
    splitLabel:splitLabel,
    SH_CATS:SH_CATS,
    normCat:normCat,
    personalCat:personalCat,
    visibleItems:visibleItems,
    toPersonalItem:toPersonalItem,
    expenseItem:expenseItem,
    settleItem:settleItem,
    markDeleted:markDeleted,
    touch:touch,
    toCSV:toCSV
  };
})();
if(typeof module!=='undefined'&&module.exports){module.exports=LedgerShared;}

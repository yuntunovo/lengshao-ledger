/* 共享账本核心：数据规范化、跨设备合并、份额与结算计算。
   支持 2–8 人：2 人沿用旧算法（逐笔「我 / 对方」），≥3 人按成员份额 + 最少转账结算。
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
  /* 房间人数上限（含自己）。只是软上限：超过会提示、不阻断，改这个数即可收紧或放宽。 */
  var MAX_MEMBERS=8;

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
  /* 份额表：{成员id: 金额}。合计与总额误差超过 2 分视为脏数据，整条丢弃。 */
  function normShares(raw,amount){
    if(!raw||typeof raw!=='object') return null;
    var out={},sum=0,n=0;
    Object.keys(raw).forEach(function(k){
      var mid=normMid(k); if(!mid) return;
      var v=round2(Math.abs(Number(raw[k])||0));
      out[mid]=v; sum=round2(sum+v); n++;
    });
    if(!n) return null;
    if(Math.abs(sum-amount)>0.02) return null;
    return out;
  }
  /* 按分摊方式生成份额表。ids 为房间全部成员；payerId 用于接收分除尾差。 */
  function buildShares(amount,split,myShare,payerId,myMid,ids){
    var amt=round2(Math.abs(Number(amount)||0));
    ids=(ids||[]).map(normMid).filter(Boolean);
    if(!ids.length) return null;
    var out={}; ids.forEach(function(k){ out[k]=0; });
    var others=ids.filter(function(k){ return k!==myMid; });
    function fill(list,total){
      var n=list.length; if(!n) return;
      var each=n?round2(total/n):0,left=total;
      list.forEach(function(k,i){
        var v=(i===list.length-1)?left:each;
        out[k]=round2((out[k]||0)+v);
        left=round2(left-v);
      });
    }
    if(split==='me'){ out[myMid]=amt; }
    else if(split==='other'){ fill(others,amt); }
    else if(split==='custom'){
      var pct=clamp(Number(myShare),0,100);
      var mine=round2(amt*pct/100);
      out[myMid]=mine; fill(others,round2(amt-mine));
    }
    else{
      /* AA：先按「分」向下取整分给每个人，尾差全部落到付款人，保证合计严格等于总额 */
      var n0=ids.length, per=round2(Math.floor(round2(amt*100/n0))/100);
      ids.forEach(function(k){ out[k]=per; });
      var payerKey0=(payerId&&out[payerId]!=null)?payerId:ids[0];
      out[payerKey0]=round2(out[payerKey0]+round2(amt-round2(per*n0)));
    }
    var sum=round2(Object.keys(out).reduce(function(a,k){ return a+out[k]; },0));
    var diff=round2(amt-sum);
    if(Math.abs(diff)>0.0001){
      var key=(payerId&&out[payerId]!=null)?payerId:ids[0];
      out[key]=round2((out[key]||0)+diff);
    }
    return out;
  }
  function normalizeItem(it,conf,known,index){
    it=it&&typeof it==='object'?it:{};
    var kind=it.kind==='settle'?'settle':'exp';
    var split=it.split;
    if(kind==='settle') split='settle';
    else if(['aa','me','other','custom'].indexOf(split)<0) split='aa';
    var amount=round2(Math.abs(Number(it.amount)||0));
    var myShare=split==='custom'?clamp(Number(it.myShare),0,100):null;
    var shares=kind==='settle'?null:normShares(it.shares,amount);
    return {
      id:String(it.id||('legacy-'+(it.date||'')+'-'+index)),
      kind:kind,
      note:String(it.note||(kind==='settle'?'结算':'共同消费')).trim().slice(0,20),
      amount:amount,
      payerId:normPayerId(it,conf,known),
      payer:String(it.payer||'').trim().slice(0,12),
      split:split,
      myShare:myShare,
      shares:shares,
      payeeId:kind==='settle'?normMid(it.payeeId||''):'',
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
  /* 兼容层：有新份额表就按份额；旧记录维持「我 / 对方」两方算法，不悄悄改历史。 */
  function itemShares(it,myShareOverride,data,myMid){
    var amt=round2(Math.abs(Number(it.amount)||0));
    if(it&&it.shares&&myMid&&it.shares[myMid]!=null){
      var mine0=round2(it.shares[myMid]);
      return {mine:mine0,other:round2(amt-mine0)};
    }
    var split=it.split||'aa';
    var pct=split==='custom'?clamp(Number(myShareOverride!=null?myShareOverride:it.myShare),0,100):null;
    var mine;
    if(split==='me') mine=amt;
    else if(split==='other') mine=0;
    else if(split==='custom') mine=round2(amt*pct/100);
    else mine=round2(amt/2);
    return {mine:mine,other:round2(amt-mine)};
  }
  /* 某成员在某笔里的应承担金额（列表、导出、入私账都走这里） */
  function shareOf(it,data,mid,viewerMid){
    if(it&&it.shares&&it.shares[mid]!=null) return round2(it.shares[mid]);
    var sh=itemShares(it,null,data,viewerMid);
    return mid===viewerMid?round2(sh.mine):round2(sh.other);
  }
  /* 分摊标签（多人时措辞随之变化） */
  function splitLabelMulti(it,memberCount){
    if(it.kind==='settle') return '结算';
    if(it.split==='me') return '我全额';
    if(it.split==='other') return memberCount>2?'其他人全额':'对方全额';
    if(it.split==='custom') return '我 '+(round2(it.myShare)||0)+'%';
    return memberCount>2?'全员平摊':'AA 平摊';
  }
  /* 最少转账：按净额配对，正数收、负数付，得到「谁转给谁多少」。 */
  function minTransfers(balances){
    var pos=[],neg=[];
    Object.keys(balances||{}).forEach(function(k){
      var v=round2(balances[k]);
      if(v>0.009) pos.push({k:k,v:v});
      else if(v<-0.009) neg.push({k:k,v:round2(-v)});
    });
    pos.sort(function(a,b){ return b.v-a.v; });
    neg.sort(function(a,b){ return b.v-a.v; });
    var out=[],i=0,j=0;
    while(i<pos.length&&j<neg.length){
      var amt=round2(Math.min(pos[i].v,neg[j].v));
      if(amt>0.009) out.push({from:neg[j].k,to:pos[i].k,amount:amt});
      pos[i].v=round2(pos[i].v-amt); neg[j].v=round2(neg[j].v-amt);
      if(pos[i].v<0.01) i++;
      if(neg[j].v<0.01) j++;
    }
    return out;
  }
  /* 每人「已付 - 应承担 + 结算调整」的净额。正数=被欠，负数=欠钱。 */
  function computeBalances(items,myMid,data){
    data=normalizeData(data||{items:items});
    var ids=Object.keys(data.members);
    var paid={},owed={},delta={},legacySettles=0,settled=0,total=0;
    function ensure(m){ if(m&&paid[m]==null){ paid[m]=0; owed[m]=0; delta[m]=0; } }
    ids.forEach(ensure);
    (items||[]).forEach(function(raw){
      if(raw.deleted) return;
      var it=normalizeItem(raw,{mid:myMid,nick:displayName(myMid,data,myMid)},data.members,0);
      if(!(it.amount>0)) return;
      var pid=resolvePayerId(it,data,myMid); ensure(pid);
      if(it.kind==='settle'){
        var payee=normMid(it.payeeId);
        if(!payee){
          /* 旧结算只记了付款人：两人房间里收款人就是「另一边那个人」 */
          var cand=ids.filter(function(k){ return k!==pid; });
          payee=(ids.length<=2&&cand.length)?cand[0]:'';
        }
        if(!payee){ legacySettles++; return; }
        if(payee===pid) return;
        ensure(payee);
        delta[pid]=round2(delta[pid]+it.amount);
        delta[payee]=round2(delta[payee]-it.amount);
        settled=round2(settled+it.amount);
        return;
      }
      paid[pid]=round2(paid[pid]+it.amount);
      total=round2(total+it.amount);
      if(it.shares){
        Object.keys(it.shares).forEach(function(k){
          ensure(k);
          owed[k]=round2(owed[k]+it.shares[k]);
        });
      }else{
        /* 旧记录：仍是「我 / 对方」两方算法，其余成员按人头均分「对方」那半边 */
        var sh=itemShares(it,null,data,myMid); ensure(myMid);
        owed[myMid]=round2(owed[myMid]+sh.mine);
        var rest=ids.filter(function(k){ return k!==myMid; });
        if(rest.length===1){
          ensure(rest[0]); owed[rest[0]]=round2(owed[rest[0]]+sh.other);
        }else if(rest.length>1){
          var each=round2(sh.other/rest.length),left=sh.other;
          rest.forEach(function(k,i){
            ensure(k);
            var v=(i===rest.length-1)?left:each;
            owed[k]=round2(owed[k]+v); left=round2(left-v);
          });
        }
      }
    });
    var balances={};
    var allKeys=ids.slice();
    Object.keys(paid).forEach(function(k){ if(allKeys.indexOf(k)<0) allKeys.push(k); });
    Object.keys(owed).forEach(function(k){ if(allKeys.indexOf(k)<0) allKeys.push(k); });
    allKeys.forEach(function(k){ ensure(k); balances[k]=round2((paid[k]||0)-(owed[k]||0)+(delta[k]||0)); });
    return {
      total:total,settled:settled,paid:paid,owed:owed,balances:balances,
      transfers:minTransfers(balances),legacySettles:legacySettles,memberCount:ids.length
    };
  }
  function computeSettlement(items,myMid,data){
    var b=computeBalances(items,myMid,data);
    var others=otherMembers(data,myMid);
    var myPaid=round2(b.paid[myMid]||0),myOwed=round2(b.owed[myMid]||0);
    return {
      total:b.total,
      net:round2(b.balances[myMid]||0),
      myPaid:myPaid,
      otherPaid:round2(b.total-myPaid),
      myOwed:myOwed,
      otherOwed:round2(b.total-myOwed),
      settled:b.settled,
      otherName:others.length?others[0].nick:'对方',
      myName:displayName(myMid,data,myMid),
      balances:b.balances,
      transfers:b.transfers,
      multi:b.memberCount>2,
      legacySettles:b.legacySettles,
      memberCount:b.memberCount
    };
  }
  function splitLabel(it){
    return splitLabelMulti(it,2);
  }
  function splitLabelOld(it){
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
    var mine=round2(opt.mid?shareOf(it,opt.data,opt.mid,opt.mid):itemShares(it).mine);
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
  function expenseItem(fields,myMid,nick,members){
    var ids=members&&typeof members==='object'?Object.keys(members):[];
    var shares=ids.length?buildShares(fields.amount,fields.split,fields.myShare,fields.payerId,myMid,ids):null;
    return normalizeItem({
      id:fields.id||uid('sh'),
      kind:'exp',
      note:fields.note,
      amount:fields.amount,
      payerId:fields.payerId,
      payer:fields.payerId===myMid?nick:'对方',
      split:fields.split,
      myShare:fields.myShare,
      shares:shares,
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
      payeeId:fields.payeeId||'',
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
  function touch(it,fields,members,myMid){
    var c=normalizeItem(it, {}, {},0);
    Object.keys(fields||{}).forEach(function(k){ c[k]=fields[k]; });
    if(c.kind!=='settle'&&members&&typeof members==='object'){
      var ids=Object.keys(members);
      if(ids.length) c.shares=buildShares(c.amount,c.split,c.myShare,c.payerId,myMid||'me',ids);
    }
    c.shares=normShares(c.shares,c.amount);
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
    data=normalizeData(data||{items:items});
    var ids=Object.keys(data.members);
    var others=ids.filter(function(k){ return k!==myMid; });
    /* 2 人保持旧表头（我承担 / 对方承担），≥3 人按成员逐列展开 */
    var head=['日期','类型','项目','金额','付款人','分摊'];
    if(ids.length>2){
      var nickOf=function(k){ return (data.members[k]&&data.members[k].nick)||displayName(k,data,myMid); };
      head.push(nickOf(myMid));
      others.forEach(function(k){ head.push(nickOf(k)); });
    }else{
      head.push('我承担','对方承担');
    }
    head.push('备注','分类');
    var rows=[head];
    (items||[]).filter(function(it){return !it.deleted;}).forEach(function(raw){
      var it=normalizeItem(raw,{mid:myMid,nick:displayName(myMid,data,myMid)},data.members,0);
      var isSettle=it.kind==='settle';
      var cols=[];
      if(isSettle){ cols.push('',''); }
      else if(ids.length>2){
        cols.push(Number(shareOf(it,data,myMid,myMid)).toFixed(2));
        others.forEach(function(k){ cols.push(Number(shareOf(it,data,k,myMid)).toFixed(2)); });
      }else{
        var sh=itemShares(it,null,data,myMid);
        cols.push(Number(sh.mine).toFixed(2),Number(sh.other).toFixed(2));
      }
      rows.push([
        it.date,
        isSettle?'结算':'共同消费',
        it.note,
        it.amount.toFixed(2),
        displayName(resolvePayerId(it,data,myMid),data,myMid),
        splitLabelMulti(it,ids.length)
      ].concat(cols).concat(['',isSettle?'结算':it.cat]));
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
    MAX_MEMBERS:MAX_MEMBERS,
    buildShares:buildShares,
    normShares:normShares,
    shareOf:shareOf,
    computeBalances:computeBalances,
    minTransfers:minTransfers,
    splitLabelMulti:splitLabelMulti,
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

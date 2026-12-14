var LedgerCalc=(function(){
function create(cfg){
  var round2=cfg.round2, objKeys=cfg.objKeys, daysIn=cfg.daysIn;

  function donationsUpTo(dons,ym){
    var total=0;
    objKeys(dons||{}).forEach(function(d){
      if(d.slice(0,7)<=ym) total+=dons[d];
    });
    return round2(total);
  }
  function donationsIn(dons,ym){
    var total=0;
    objKeys(dons||{}).forEach(function(d){
      if(d.slice(0,7)===ym) total+=dons[d];
    });
    return round2(total);
  }
  function bbzUpTo(state,ym){
    var total=0, bbz=state.bbz||{};
    (state.items||[]).forEach(function(it){
      if(!it.date||it.type!=='exp'||it.ch!=='alipay') return;
      if(it.date.slice(0,7)>ym) return;
      if(typeof bbz[it.id]==='number') total+=bbz[it.id];
    });
    (state.bbzManual||[]).forEach(function(r){
      if(r&&r.date&&r.date.slice(0,7)<=ym&&typeof r.amount==='number') total+=r.amount;
    });
    (state.bbzOut||[]).forEach(function(r){
      if(r&&r.date&&r.date.slice(0,7)<=ym&&typeof r.amount==='number') total-=r.amount;
    });
    return round2(Math.max(0,total));
  }
  function bbzIn(state,ym){
    var total=0, bbz=state.bbz||{};
    (state.items||[]).forEach(function(it){
      if(!it.date||it.type!=='exp'||it.ch!=='alipay') return;
      if(it.date.slice(0,7)!==ym) return;
      if(typeof bbz[it.id]==='number') total+=bbz[it.id];
    });
    (state.bbzManual||[]).forEach(function(r){
      if(r&&r.date&&r.date.slice(0,7)===ym&&typeof r.amount==='number') total+=r.amount;
    });
    (state.bbzOut||[]).forEach(function(r){
      if(r&&r.date&&r.date.slice(0,7)===ym&&typeof r.amount==='number') total-=r.amount;
    });
    return round2(total);
  }
  function donationsThrough(dons,date){
    var total=0;
    objKeys(dons||{}).forEach(function(d){
      if(d<=date) total+=dons[d];
    });
    return round2(total);
  }
  function bbzThrough(state,date){
    var total=0, bbz=state.bbz||{};
    (state.items||[]).forEach(function(it){
      if(!it.date||it.date>date||it.type!=='exp'||it.ch!=='alipay') return;
      if(typeof bbz[it.id]==='number') total+=bbz[it.id];
    });
    (state.bbzManual||[]).forEach(function(r){
      if(r&&r.date&&r.date<=date&&typeof r.amount==='number') total+=r.amount;
    });
    (state.bbzOut||[]).forEach(function(r){
      if(r&&r.date&&r.date<=date&&typeof r.amount==='number') total-=r.amount;
    });
    return round2(Math.max(0,total));
  }
  function adjUpTo(state,ym,channels){
    var adj={}; channels.forEach(function(c){adj[c.id]=0;});
    /* 校准 set 依赖时间顺序；按日期、录入时间、id 稳定排序，补记旧账也不会错位 */
    var items=(state.items||[]).slice().sort(function(a,b){
      var da=String(a.date||''), db=String(b.date||'');
      if(da!==db) return da<db?-1:1;
      var ta=a.t||0, tb=b.t||0;
      if(ta!==tb) return ta-tb;
      var ia=String(a.id||''), ib=String(b.id||'');
      return ia<ib?-1:(ia>ib?1:0);
    });
    items.forEach(function(it){
      if(!it.date) return;
      if(it.date.slice(0,7)>ym) return;
      var t=it.type||'exp';
      /* 内部转账：从 from 扣、给 to 加，总额不变；余额补记：只动钱袋，不算收支 */
      if(t==='transfer'){
        if(it.from in adj) adj[it.from]-=it.amount;
        if(it.to in adj) adj[it.to]+=it.amount;
        return;
      }
      if(!(it.ch in adj)) return;
      if(t==='adjust'){
        if(it.adjustMode==='set'){
          /* 「还有/还剩」按用户看到的实际余额校准：把此前已扣的分分捐/冻结补回来，
             之后发生的支出、分分捐和冻结再继续扣，最终余额才等于用户说的数 */
          var base=(state.base&&state.base[it.ch])||0;
          var prior=0;
          if(it.ch==='wechat') prior+=donationsThrough(state.dons||{},it.date);
          if(it.ch==='alipay') prior+=bbzThrough(state,it.date);
          adj[it.ch]+=it.amount-base-adj[it.ch]+prior;
        }else{
          adj[it.ch]+=it.amount;
        }
        return;
      }
      adj[it.ch]+=(t==='inc'?it.amount:-it.amount);
    });
    adj.wechat-=donationsUpTo(state.dons||{},ym);
    adj.alipay-=bbzUpTo(state,ym);
    channels.forEach(function(c){ adj[c.id]=round2(adj[c.id]); });
    return adj;
  }
  function balancesWithAdj(base,adj,channels){
    var b={}; channels.forEach(function(c){ b[c.id]=round2(((base||{})[c.id]||0)+(adj[c.id]||0)); });
    return b;
  }
  function balancesThrough(state,ym,channels){ return balancesWithAdj(state.base,adjUpTo(state,ym,channels),channels); }
  function totalThrough(state,ym,channels){
    var b=balancesThrough(state,ym,channels);
    return round2(channels.reduce(function(a,c){return a+b[c.id];},0));
  }
  function pad2(n){ return (n<10?'0':'')+n; }
  function prevYm(ym){
    var y=+ym.slice(0,4), m=+ym.slice(5,7)-1;
    if(m<1){ y--; m=12; }
    return y+'-'+pad2(m);
  }
  function nextYm(ym){
    var y=+ym.slice(0,4), m=+ym.slice(5,7)+1;
    if(m>12){ y++; m=1; }
    return y+'-'+pad2(m);
  }
  function periodRange(ym,payday){
    var pd=Math.max(1,Math.min(28,Math.round(Number(payday)||1)));
    if(pd<=1){
      var dt=daysIn(ym);
      return {start:ym+'-01',end:ym+'-'+pad2(dt),daysTotal:dt,payday:1,label:+ym.slice(0,4)+'年'+(+ym.slice(5,7))+'月'};
    }
    var pYm=prevYm(ym);
    var startDay=Math.min(pd,daysIn(pYm));
    var endDay=Math.min(pd-1,daysIn(ym));
    var start=pYm+'-'+pad2(startDay);
    var end=ym+'-'+pad2(endDay);
    var d1=new Date(+pYm.slice(0,4),+pYm.slice(5,7)-1,startDay);
    var d2=new Date(+ym.slice(0,4),+ym.slice(5,7)-1,endDay);
    var daysTotal=Math.max(1,Math.round((d2-d1)/86400000)+1);
    return {
      start:start,end:end,daysTotal:daysTotal,payday:pd,
      label:(+pYm.slice(5,7))+'/'+startDay+'–'+(+ym.slice(5,7))+'/'+endDay
    };
  }
  function currentPeriodYm(now,payday){
    var d=now||new Date();
    var pd=Math.max(1,Math.min(28,Math.round(Number(payday)||1)));
    var ym=d.getFullYear()+'-'+pad2(d.getMonth()+1);
    if(pd>1&&d.getDate()>=pd) return nextYm(ym);
    return ym;
  }
  function monthItems(items,ym,payday){
    var pd=Math.max(1,Math.min(28,Math.round(Number(payday)||1)));
    if(pd<=1) return (items||[]).filter(function(it){return (it.date||'').slice(0,7)===ym;});
    var r=periodRange(ym,pd);
    return (items||[]).filter(function(it){
      var d=it&&it.date||'';
      return d>=r.start&&d<=r.end;
    });
  }
  function stats(state,ym,opts){
    opts=opts||{};
    var pd=Math.max(1,Math.min(28,Math.round(Number(state&&state.payday)||1)));
    var pr=periodRange(ym,pd);
    var its=monthItems(state.items,ym,pd);
    var spent=0, income=0, adjust=0, adjustAdd=0, adjustSet=false, byCat={}, wxDays={};
    its.forEach(function(it){
      if(it.type==='inc'){ income+=it.amount; return; }
      /* 余额补记和内部转账都不是收入，也不能算进支出；补记只记到 adjust，转账两边相抵 */
      if(it.type==='adjust'){
        if(it.adjustMode==='set') adjustSet=true; else adjustAdd+=it.amount;
        return;
      }
      if(it.type==='transfer') return;
      if((it.type||'exp')!=='exp') return;
      spent+=it.amount;
      byCat[it.cat]=(byCat[it.cat]||0)+it.amount;
      if(it.ch==='wechat') wxDays[it.date]=1;
    });
    /* 捐款和冻结都从 state 自己算，避免调用方传入值与账本实际不一致 */
    var donate=donationsIn(state.dons||{},ym);
    var bbz=bbzIn(state,ym);
    var opening=opts.opening||0;
    var closing=opts.closing||0;
    var nowDate=opts.now||new Date();
    var curYm=pd>1?currentPeriodYm(nowDate,pd):opts.thisMonth;
    var isNow=(ym===curYm);
    var daysTotal=pr.daysTotal;
    var daysLeft=0;
    if(isNow){
      var endDt=new Date(+pr.end.slice(0,4),+pr.end.slice(5,7)-1,+pr.end.slice(8,10));
      var todayDt=new Date(nowDate.getFullYear(),nowDate.getMonth(),nowDate.getDate());
      daysLeft=Math.max(1,Math.round((endDt-todayDt)/86400000)+1);
    }
    /* out = 本月花掉（消费 + 分分捐）；冻结是资产转移，不算支出 */
    var out=round2(spent+donate);
    /* cash_out = 可支配钱袋实际减少，余额等式和调整净额都用它 */
    var cashOut=round2(out+bbz);
    /* 有校准(set)时，用期初/期末反推调整净额；这样「期初+进-花-冻结+调整=期末」才对得上 */
    if(adjustSet&&opts.opening!=null&&opts.closing!=null){
      adjust=round2(closing-opening-income+cashOut);
    }else{
      adjust=adjustAdd;
    }
    return {
      ym:ym,items:its,spent:round2(spent),out:out,cash_out:cashOut,income:round2(income),adjust:round2(adjust),adjust_add:round2(adjustAdd),adjust_set:adjustSet,byCat:byCat,
      donate:donate,bbz:round2(bbz),wxDays:objKeys(wxDays).length,opening:opening,closing:closing,
      isNow:isNow,daysTotal:daysTotal,daysLeft:daysLeft
    };
  }
  /* 按往来人聚合净借贷余额：net > 0 表示对方欠我，net < 0 表示我欠对方 */
  function debtSummary(items){
    var map={};
    (items||[]).forEach(function(it){
      if(!it||!it.dir) return;
      var name=(it.person||'').trim()||'未署名';
      if(!map[name]) map[name]={name:name,net:0,lend:0,borrow:0,repayIn:0,repayOut:0,count:0,lastDate:''};
      var r=map[name];
      var amt=Number(it.amount)||0;
      if(it.dir==='lend'){ r.net+=amt; r.lend+=amt; }
      else if(it.dir==='repay_in'){ r.net-=amt; r.repayIn+=amt; }
      else if(it.dir==='borrow'){ r.net-=amt; r.borrow+=amt; }
      else if(it.dir==='repay_out'){ r.net+=amt; r.repayOut+=amt; }
      r.count++;
      if(it.date && it.date>r.lastDate) r.lastDate=it.date;
    });
    return objKeys(map).map(function(k){
      var r=map[k];
      r.net=round2(r.net);
      r.lend=round2(r.lend); r.borrow=round2(r.borrow);
      r.repayIn=round2(r.repayIn); r.repayOut=round2(r.repayOut);
      return r;
    }).filter(function(r){ return Math.abs(r.net)>=0.01; })
      .sort(function(a,b){ return Math.abs(b.net)-Math.abs(a.net); });
  }

  /* 月底现金流预测：结合已花进度、剩余天数与未入账的周期账单 */
  function forecastMonth(state,ym,opts){
    opts=opts||{};
    var now=opts.now||new Date();
    var pd=Math.max(1,Math.min(28,Math.round(Number(state&&state.payday)||1)));
    var pr=periodRange(ym,pd);
    var daysTotal=pr.daysTotal;
    var curYm=pd>1?currentPeriodYm(now,pd):(opts.thisMonth||(now.getFullYear()+'-'+pad2(now.getMonth()+1)));
    var isNow=(ym===curYm);
    var startDt=new Date(+pr.start.slice(0,4),+pr.start.slice(5,7)-1,+pr.start.slice(8,10));
    var todayDt=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    var dayNow=isNow?Math.min(daysTotal,Math.max(1,Math.round((todayDt-startDt)/86400000)+1)):daysTotal;
    var daysRem=isNow?Math.max(0,daysTotal-dayNow):0;

    var daily=new Array(daysTotal).fill(0);
    var its=monthItems(state.items,ym,pd);
    var spent=0;
    its.forEach(function(it){
      if((it.type||'exp')!=='exp') return;
      spent+=it.amount;
      var dtStr=it.date||'';
      if(dtStr.length>=10){
        var idt=new Date(+dtStr.slice(0,4),+dtStr.slice(5,7)-1,+dtStr.slice(8,10));
        var idx=Math.round((idt-startDt)/86400000);
        if(idx>=0&&idx<daysTotal) daily[idx]+=it.amount;
      }
    });
    var dons=state.dons||{};
    objKeys(dons).forEach(function(dt){
      /* 分分捐也按账期落位，不能按自然月切片 */
      if(pd>1){ if(dt<pr.start||dt>pr.end) return; }
      else if(dt.slice(0,7)!==ym) return;
      spent+=dons[dt];
      var idx=Math.round((new Date(+dt.slice(0,4),+dt.slice(5,7)-1,+dt.slice(8,10))-startDt)/86400000);
      if(idx>=0&&idx<daysTotal) daily[idx]+=dons[dt];
    });
    spent=round2(spent);

    var actualCum=[];
    var acc=0;
    for(var i=0;i<dayNow;i++){
      acc=round2(acc+daily[i]);
      actualCum.push(acc);
    }

    var pendingBills=[];
    var pendingBillsSum=0;
    if(isNow && Array.isArray(state.bills)){
      state.bills.forEach(function(b){
        if(!b||b.enabled===false) return;
        function recordedCheck(cat,ch,amount){
          return its.some(function(it){
            return (it.type||'exp')==='exp' && Math.abs(it.amount-amount)<0.005 && it.cat===cat && it.ch===ch;
          });
        }
        if(b.cycle==='m'){
          /* 账单日按账期落位：账单日晚于发薪日的，属于账期开头的自然月 */
          var natYm=ym;
          if(pd>1&&(b.day||1)>=pd) natYm=prevYm(ym);
          var dDay=Math.min(b.day||1,daysIn(natYm));
          var dueDate=natYm+'-'+pad2(dDay);
          var off=Math.round((new Date(+natYm.slice(0,4),+natYm.slice(5,7)-1,dDay)-startDt)/86400000)+1;
          var dueDay=Math.max(1,Math.min(daysTotal,off));
          if(!recordedCheck(b.cat,b.ch,b.amount) && dueDay>=dayNow && dueDate>=pr.start && dueDate<=pr.end){
            pendingBills.push({day:dueDay,label:b.label,amount:round2(b.amount)});
            pendingBillsSum=round2(pendingBillsSum+b.amount);
          }
        }else if(b.cycle==='w'){
          /* 周账单：在剩余账期里找下一个对得上的星期几 */
          var wd=(b.day||1)%7;
          var hitDate=null;
          for(var w=Math.max(dayNow,1);w<=daysTotal;w++){
            var dd=new Date(startDt.getTime()+(w-1)*86400000);
            if((dd.getDay()||7)===wd){ hitDate={day:w,date:dd}; break; }
          }
          if(hitDate && !recordedCheck(b.cat,b.ch,b.amount)){
            pendingBills.push({day:hitDate.day,label:b.label,amount:round2(b.amount)});
            pendingBillsSum=round2(pendingBillsSum+b.amount);
          }
        }
      });
    }

    var dailyRate=dayNow>0?round2(spent/dayNow):0;
    var projectedCum=actualCum.slice();
    var pAcc=acc;
    for(var d2=dayNow+1;d2<=daysTotal;d2++){
      pAcc=round2(pAcc+dailyRate);
      pendingBills.forEach(function(pb){
        if(pb.day===d2) pAcc=round2(pAcc+pb.amount);
      });
      projectedCum.push(pAcc);
    }

    var projectedSpend=projectedCum.length?projectedCum[projectedCum.length-1]:spent;
    var budget=Number(state.budget)||0;
    var breachDay=null;
    if(budget>0){
      for(var k=0;k<projectedCum.length;k++){
        if(projectedCum[k]>budget){ breachDay=k+1; break; }
      }
    }
    var closing=typeof opts.closing==='number'?opts.closing:0;
    var mustSave=Number(state.mustSave)||0;
    var projectedEndBalance=round2(closing - Math.max(0,projectedSpend-spent));
    var safePool=round2(closing - mustSave - pendingBillsSum);
    var safeDaily=(daysRem+1)>0?round2(Math.max(0,safePool)/(daysRem+1)):0;

    return {
      isNow:isNow,dayNow:dayNow,daysTotal:daysTotal,daysRem:daysRem,
      spent:spent,dailyRate:dailyRate,
      pendingBills:pendingBills,pendingBillsSum:pendingBillsSum,
      actualCum:actualCum,projectedCum:projectedCum,
      projectedSpend:projectedSpend,budget:budget,breachDay:breachDay,
      projectedEndBalance:projectedEndBalance,safeDaily:safeDaily,mustSave:mustSave
    };
  }

  /* 提现到银行卡手续费配置（集中管理，不写死在逻辑里） */
  var WITHDRAW_FEE_CFG={
    rate:0.001,
    minFee:{wechat:0.01,alipay:0.1},
    channels:['wechat','alipay']
  };
  function calcWithdrawFee(fromCh,toCh,amount,freeQuota){
    var amt=round2(Math.max(0,Number(amount)||0));
    var q=round2(Math.max(0,Number(freeQuota)||0));
    if(toCh!=='bank'||WITHDRAW_FEE_CFG.channels.indexOf(fromCh)<0||!(amt>0)){
      return {applies:false,fee:0,freeUsed:0,chargeable:0,remainQuota:q};
    }
    var freeUsed=round2(Math.min(amt,q));
    var chargeable=round2(Math.max(0,amt-freeUsed));
    var fee=0;
    if(chargeable>0){
      var minF=WITHDRAW_FEE_CFG.minFee[fromCh]||0.01;
      fee=Math.max(minF,round2(chargeable*WITHDRAW_FEE_CFG.rate));
    }
    var remainQuota=round2(Math.max(0,q-freeUsed));
    return {applies:true,fee:fee,freeUsed:freeUsed,chargeable:chargeable,remainQuota:remainQuota};
  }
  function refundedSumOf(items,itemId){
    if(!itemId||!Array.isArray(items)) return 0;
    var sum=0;
    items.forEach(function(it){
      if(it&&it.type==='inc'&&it.refundOf===itemId&&it.amount>0) sum+=it.amount;
    });
    return round2(sum);
  }

  return {
    WITHDRAW_FEE_CFG:WITHDRAW_FEE_CFG,calcWithdrawFee:calcWithdrawFee,refundedSumOf:refundedSumOf,
    donationsUpTo:donationsUpTo,donationsIn:donationsIn,bbzUpTo:bbzUpTo,bbzIn:bbzIn,adjUpTo:adjUpTo,
    balancesWithAdj:balancesWithAdj,balancesThrough:balancesThrough,totalThrough:totalThrough,
    monthItems:monthItems,periodRange:periodRange,currentPeriodYm:currentPeriodYm,stats:stats,debtSummary:debtSummary,forecastMonth:forecastMonth
  };
}
return {create:create};
})();
if(typeof module!=='undefined'&&module.exports){module.exports=LedgerCalc;}

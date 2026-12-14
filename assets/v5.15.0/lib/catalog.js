var LedgerCatalog=(function(){
var CAT_TREE=[
  {id:'food',name:'食品餐饮',color:'#C25A6E',dfl:'takeout',subs:[
    {id:'breakfast',name:'早餐',alias:['早餐','早饭','早点','早上吃','包子','豆浆','油条','煎饼','肠粉','馒头','三明治','吐司','面包','粥','胡辣汤','生煎','小笼包','灌饼','鸡蛋灌饼','糯米饭','饭团','烧麦','手抓饼','烤冷面','烧饼','油饼','豆花','豆腐脑','糯米']},
    {id:'takeout',name:'外卖',alias:['外卖','点外卖','叫外卖','点餐','美团','饿了么','京东外卖','淘宝闪购','闪购','拼好饭','晚饭','午饭','中饭','加餐','盒饭','便当','快餐','盖浇饭','轻食','沙拉','麦当劳','肯德基','汉堡王','塔斯汀','华莱士','必胜客','萨莉亚','炒饭','拌饭','卤肉饭','烤肉饭','盖饭','汤饭','煲仔饭','米饭','饺子','馄饨','抄手','煎饺','米粉','河粉','酸辣粉','牛肉面','热干面','凉皮','肉夹馍','关东煮','寿司','冒菜','砂锅','酸菜鱼'],tone:'soft'},
    {id:'milktea',name:'奶茶饮料',alias:['奶茶','咖啡','冰美式','拿铁','饮料','果茶','柠檬茶','蜜雪','蜜雪冰城','茶话弄','甜啦啦','书亦','喜茶','瑞幸','库迪','Manner','星巴克','霸王茶姬','古茗','茶百道','一点点','沪上阿姨','CoCo','茶颜悦色','奈雪','阿嬷手作','冰淇淋','雪糕','矿泉水','可乐','汽水','果汁','酸奶','牛奶','鲜奶'],tone:'hard'},
    {id:'grocery',name:'买菜生鲜',alias:['买菜','菜钱','菜市场','生鲜','超市','山姆','胖东来','叮咚','朴朴','小象超市','永辉','大润发','沃尔玛','奥乐齐','水果','米面','鸡蛋','盒马','猪肉','牛肉','鸡肉','排骨','海鲜','西瓜','草莓','苹果','香蕉']},
    {id:'meal',name:'下馆子',alias:['下馆子','吃饭','聚餐','火锅','海底捞','烤肉','烧烤','日料','自助','川菜','湘菜','粤菜','茶餐厅','西餐','披萨','炸鸡','拉面','米线','螺蛳粉','麻辣烫','串串','餐厅','食堂','面馆','小吃','夜宵','宵夜','大排档','路边摊','早茶','下午茶','甜品','蛋糕']},
    {id:'snack',name:'零食',alias:['零食','薯片','饼干','辣条','糖果','瓜子','坚果','巧克力','卤味','鸭脖','绝味','周黑鸭','良品铺子','三只松鼠','零食很忙','好想来','烤肠','淀粉肠']}
  ]},
  {id:'shop',name:'购物消费',color:'#8A6B86',dfl:'express',subs:[
    {id:'express',name:'快递网购',alias:['快递消费','快递','寄快递','顺丰','菜鸟','网购','淘宝','拼多多','京东','天猫','抖音商城','小红书','得物','唯品会','闲鱼','1688','拼单','凑单','包裹','运费'],tone:'hard'},
    {id:'clothes',name:'衣服鞋包',alias:['衣服','裤子','牛仔裤','卫衣','T恤','衬衫','毛衣','羽绒服','冲锋衣','鞋','运动鞋','球鞋','拖鞋','外套','裙子','包包','袜子','帽子','内裤','内衣','睡衣','皮带','眼镜','配镜','优衣库']},
    {id:'digital',name:'数码电子',alias:['手机','手机壳','贴膜','钢化膜','电脑','耳机','键盘','鼠标','充电器','充电宝','数据线','数码','平板','硬盘','U盘','路由器','音响','手表','手环','相机','外设','配件','iCloud','云盘']},
    {id:'beauty',name:'护肤美妆',alias:['护肤','化妆品','口红','面膜','洗面奶','香水','防晒','防晒霜','乳液','面霜','精华','眼霜','卸妆','粉底','眉笔','护手霜','润唇膏','理发','剪头','剪头发','烫头','染发','美甲','美容']},
    {id:'goods',name:'日用百货',alias:['日用品','纸巾','抽纸','卷纸','湿巾','洗衣液','洗衣凝珠','洗发水','护发素','沐浴露','牙膏','牙刷','洗洁精','香皂','肥皂','卫生巾','垃圾袋','保鲜膜','收纳','衣架','拖把','雨伞','水杯','保温杯','电池','灯泡','猫砂','猫粮','狗粮','宠物','百货']}
  ]},
  {id:'traffic',name:'出行交通',color:'#DB7A8E',dfl:'bus',subs:[
    {id:'bus',name:'公交地铁',alias:['公交','公交车','公交卡','地铁','地铁卡','乘车码','一卡通','羊城通','大巴','汽车票','客运','轻轨','轮渡']},
    {id:'bike',name:'自行车',alias:['自行车','单车','骑车','骑行','共享单车','哈啰','青桔','美团单车','电单车','电动车','电瓶车','换电']},
    {id:'taxi',name:'打车',alias:['打车','滴滴','高德打车','花小猪','曹操','T3','顺风车','嘀嗒','拼车','出租车','网约车','油费','加油','停车费','停车','过路费','高速费','ETC','充电桩','特来电','星星充电','洗车','保养']}
  ]},
  {id:'fun',name:'休闲娱乐',color:'#BB849C',dfl:'game',subs:[
    {id:'game',name:'游戏',alias:['游戏','充值游戏','氪金','皮肤','月卡','战令','通行证','点卡','steam','原神','王者','王者荣耀','和平精英','Switch','PS5','网吧','网费'],tone:'hard'},
    {id:'movie',name:'影音会员',alias:['电影','电影票','影院','音乐','网易云','QQ音乐','汽水音乐','会员','大会员','B站','爱奇艺','腾讯视频','优酷','芒果','百度网盘','夸克','WPS','ChatGPT','DeepSeek','AI会员','订阅','苹果订阅','VIP','视频会员'],tone:'hard'},
    {id:'show',name:'演出展览',alias:['演唱会','话剧','展览','漫展']},
    {id:'party',name:'聚会',alias:['聚会','酒吧','ktv','唱歌','桌游','剧本杀','密室','麻将','台球','桌球','洗浴','足浴','按摩','推拿','温泉','汗蒸','游乐场','迪士尼','健身','健身房','游泳','羽毛球','球场']}
  ]},
  {id:'trip',name:'中长途旅游',color:'#7A87A0',dfl:'travel',subs:[
    {id:'travel',name:'旅行车费',alias:['旅行车费','车费','高铁','火车票','机票','动车','飞机']},
    {id:'hotel',name:'住宿',alias:['住宿','酒店','民宿','宾馆','房费']},
    {id:'scenic',name:'景区门票',alias:['景区','门票','景点','导游']}
  ]},
  {id:'home',name:'居家生活',color:'#94607B',dfl:'utility',subs:[
    {id:'rent',name:'房租',alias:['房租','租金','月租','合租','房贷','押金','中介费','宿舍']},
    {id:'utility',name:'水电燃气',alias:['水电','电费','电表','水费','水表','燃气','燃气费','煤气','煤气费','物业','物业费','取暖','暖气','暖气费','车位费']},
    {id:'phone',name:'话费宽带',alias:['手机话费','手机充值','充话费','话费','流量','流量包','宽带','光纤','移动','联通','电信','手机费']},
    {id:'repair',name:'维修',alias:['维修','修理','换屏','修手机','修车','开锁','换锁','家政','保洁','干洗','洗衣','补鞋']}
  ]},
  {id:'edu',name:'文化教育',color:'#87A08E',dfl:'book',subs:[
    {id:'book',name:'书籍',alias:['买书','书籍','教材','小说','书','书钱']},
    {id:'course',name:'课程培训',alias:['课程','网课','培训','辅导','报班','学费']},
    {id:'exam',name:'考试报名',alias:['报名费','考试','考证','报名']},
    {id:'stationery',name:'文具打印',alias:['文具','笔','本子','打印','复印']}
  ]},
  {id:'gift',name:'送礼人情',color:'#C99A6E',dfl:'gift',subs:[
    {id:'gift',name:'礼物',alias:['礼物','送礼','送人','礼盒','生日礼','随礼','份子钱','红包礼','红包']},
    {id:'redpack',name:'随礼份子',alias:['随礼','份子钱','婚礼','人情']},
    {id:'treat',name:'请客',alias:['请客','请吃饭','买单']}
  ]},
  {id:'med',name:'健康医疗',color:'#A85C6B',dfl:'drug',subs:[
    {id:'doctor',name:'看病',alias:['看病','挂号','门诊','急诊','住院','医院','就诊','牙科','拔牙','补牙','洗牙','眼科','中医','针灸','理疗','疫苗','打针','输液']},
    {id:'drug',name:'药品',alias:['买药','药店','药费','感冒药','布洛芬','退烧药','消炎药','创可贴','口罩','维生素','保健品','鱼油','益生菌','药']},
    {id:'checkup',name:'体检',alias:['体检','化验','拍片']}
  ]},
  {id:'insur',name:'保险保障',color:'#6F8C7B',dfl:'insurance',subs:[
    {id:'insurance',name:'保险',alias:['保险','保费','投保','车险']},
    {id:'social',name:'社保医保',alias:['社保','医保','五险','公积金']}
  ]},
  {id:'fin',name:'金融成本',color:'#9A6E76',dfl:'fee',subs:[
    {id:'fee',name:'手续费',alias:['手续费','服务费','管理费','年费']},
    {id:'interest',name:'利息分期',alias:['利息','分期','贷款']},
    {id:'csrepay',name:'还信用账单',alias:['还花呗','还信用卡','还白条','还借呗','花呗','信用卡还款','白条还款','借呗还款']}
  ]},
  {id:'other',name:'其他',color:'#C4A87E',dfl:'other',subs:[
    {id:'other',name:'其他',alias:['其他','别的','杂']}
  ]}
];
/* 大类口语别名：用户先说大类再补备注时（「餐饮 火锅 120」），也能落到正确分类。
   命中的大类词只用于定性，不留在备注里。 */
var PARENT_ALIAS=[
  {id:'food',    dfl:'takeout', words:['食品餐饮','餐饮','吃饭','食品','吃喝','伙食','三餐','就餐']},
  {id:'shop',    dfl:'express', words:['购物消费','购物','买东西','消费购物','逛街','剁手']},
  {id:'traffic', dfl:'bus',     words:['出行交通','交通','出行','路费','通勤','赶路']},
  {id:'fun',     dfl:'game',    words:['休闲娱乐','娱乐','玩乐','休闲','放松']},
  {id:'trip',    dfl:'travel',  words:['中长途旅游','旅游','旅行','出游','度假']},
  {id:'home',    dfl:'utility', words:['居家生活','居家','家用','家里']},
  {id:'edu',     dfl:'book',    words:['文化教育','教育','学习','文化','上学']},
  {id:'med',     dfl:'drug',    words:['健康医疗','医疗','健康','生病','身体']},
  {id:'gift',    dfl:'gift',    words:['送礼人情','人情往来','人情','送礼']},
  {id:'fin',     dfl:'fee',     words:['金融成本','金融']},
  {id:'other',   dfl:'other',   words:['杂项','其它']}
];
var CATS_EXP=[], PARENTS={}, PARENT_OF={};
CAT_TREE.forEach(function(pp){
  PARENTS[pp.id]=pp;
  pp.subs.forEach(function(sb){
    CATS_EXP.push({id:sb.id,name:sb.name,alias:sb.alias,color:pp.color,
      tone:sb.tone||'normal',pid:pp.id,pname:pp.name});
    PARENT_OF[sb.id]=pp.id;
  });
});
var CATS_INC=[
  {id:'repay',    name:'收到还款',alias:['还钱','还款','还我','还的','还过来','欠我的'],color:'#5D7F6B'},
  {id:'borrow',   name:'借钱',alias:['借钱','借入','借款','借的'],color:'#87A08E'},
  {id:'salary',   name:'工资',alias:['工资','薪水','薪资','发薪','底薪','绩效','提成','奖金','年终奖','津贴','补贴','工钱','劳务','兼职','外快','稿费','分红','理财收益','余额宝收益'],color:'#7A87A0'},
  {id:'bonus',    name:'红包',alias:['红包','礼金','压岁钱','生活费','零花钱','打赏'],color:'#C25A6E'},
  {id:'refund',   name:'退款',alias:['退款','退了','退货','返现','退回','退差价','退押金','理赔','赔付','闲鱼卖出','卖二手','回血'],color:'#BB849C'},
  {id:'reimburse',name:'报销',alias:['报销'],color:'#C4A87E'},
  {id:'otherin',  name:'其他收入',alias:['其他收入','进账','中奖'],color:'#AC929A'}
];

/* 四个钱袋：现金加入 */
var CH=[
  {id:'wechat',name:'微信',alias:['微信支付','微信钱包','微信零钱','零钱','微信','wechat','wx'],color:'#5D7F6B',cls:'wx'},
  {id:'alipay',name:'支付宝',alias:['支付宝','alipay','余额宝'],color:'#7A87A0',cls:'ali'},
  {id:'bank',  name:'银行卡',alias:['银行卡','储蓄卡','借记卡','储蓄账户','银行储蓄卡','农商','农商行','农商银行','农村商业银行','农村信用社','信用社','农信','村镇银行','银行','卡'],color:'#C25A6E',cls:'bank'},
  {id:'cash',  name:'现金',alias:['现金','现钱','现钞','兜里'],color:'#B08A5E',cls:'cash'}
];

var INCOME_WORDS=['收到','收款','收钱','收入','入账','进账','到账','回款','结款','结账收入','赎回','卖出','卖出基金','卖掉','二手卖出','转卖','退货退款','利息','利息收入','股息','分红','佣金','返佣','返利','租金收入','收租','房租收入','奖学金','助学金','补贴','津贴','报销款','还我','还给我','欠我的','借钱','借入','工资','薪水','薪资','发薪','底薪','绩效','提成','奖金','年终奖','工钱','劳务','兼职','外快','稿费','理财收益','余额宝收益','红包','礼金','压岁钱','生活费','零花钱','退款','退了','退回','退货','退了货','退钱','退差价','退押金','理赔','赔付','闲鱼卖出','卖二手','回血','返现','报销','中奖'];
var EXPENSE_WORDS=['付费','续费','付了','付款','花了','花掉','买了','买','充值','扣费','支出','消费','交费','缴','续订','订阅','会员','还花呗','还信用卡','加油','押金','定金','尾款','首付','分期','手续费','服务费','物业费','学费','挂号费','药费','停车费','打车费','快递费','运费','话费','电费','水费','燃气费'];

var CATALL={};
CATS_EXP.concat(CATS_INC).forEach(function(c){CATALL[c.id]=c;});
var CAT_ORDER=CATS_EXP.map(function(c){return c.id;}).concat(CATS_INC.map(function(c){return c.id;}));
var CAT_CODE={}; CAT_ORDER.forEach(function(id,i){CAT_CODE[id]=(i+1).toString(36);});
var CHMAP={}; CH.forEach(function(c){CHMAP[c.id]=c;});

var CH_SORTED=[];
CH.forEach(function(c){c.alias.forEach(function(a){CH_SORTED.push({a:a,id:c.id});});});
CH_SORTED.sort(function(x,y){return y.a.length-x.a.length;});

var EXP_SORTED=[], INC_SORTED=[];
CATS_EXP.forEach(function(c){c.alias.forEach(function(a){EXP_SORTED.push({a:a,id:c.id});});});
CAT_TREE.forEach(function(pp){EXP_SORTED.push({a:pp.name,id:pp.dfl});});
CATS_INC.forEach(function(c){c.alias.forEach(function(a){INC_SORTED.push({a:a,id:c.id});});});
EXP_SORTED.sort(function(x,y){return y.a.length-x.a.length;});
INC_SORTED.sort(function(x,y){return y.a.length-x.a.length;});

var CUSTOM_CH_KEY='pink-ledger-custom-ch';
var BUILTIN_CH_IDS=CH.map(function(c){return c.id;});
function rebuildCh(){
  objKeys(CHMAP).forEach(function(k){ delete CHMAP[k]; });
  CH.forEach(function(c){ CHMAP[c.id]=c; });
  CH_SORTED.length=0;
  CH.forEach(function(c){ (c.alias||[c.name]).forEach(function(a){ CH_SORTED.push({a:a,id:c.id}); }); });
  CH_SORTED.sort(function(x,y){ return y.a.length-x.a.length; });
}
function objKeys(o){ return Object.keys(o||{}); }function loadCustomChannels(){
  try{
    if(typeof localStorage==='undefined') return [];
    var arr=JSON.parse(localStorage.getItem(CUSTOM_CH_KEY)||'[]');
    if(!Array.isArray(arr)) return [];
    return arr.filter(function(c){ return c&&c.id&&c.name&&BUILTIN_CH_IDS.indexOf(c.id)<0; }).slice(0,8).map(function(c){
      return {id:String(c.id).replace(/[^A-Za-z0-9_-]/g,''),name:String(c.name).slice(0,8),color:safeColor(c.color),alias:Array.isArray(c.alias)?c.alias:[]};
    }).filter(function(c){ return c.id; });
  }catch(e){ return []; }
}
function saveCustomChannels(){
  try{
    if(typeof localStorage==='undefined') return;
    var list=CH.filter(function(c){ return BUILTIN_CH_IDS.indexOf(c.id)<0; })
      .map(function(c){ return {id:c.id,name:c.name,color:c.color,alias:c.alias}; });
    localStorage.setItem(CUSTOM_CH_KEY,JSON.stringify(list));
  }catch(e){}
}
function addCustomChannel(name,color){
  name=String(name||'').trim().slice(0,8);
  if(!name) return {error:'请先输入账户名称'};
  if(CH.some(function(c){ return c.name===name; })) return {error:'已有同名账户'};
  if(CH.length>=12) return {error:'最多支持 12 个账户'};
  var id='ch_'+Date.now().toString(36)+Math.random().toString(36).slice(2,4);
  var col=/^#[0-9a-fA-F]{6}$/.test(String(color||''))?color:'#7C6394';
  var item={id:id,name:name,alias:[name],color:col,cls:'custom',custom:true};
  CH.push(item);
  rebuildCh();
  saveCustomChannels();
  return {ok:true,channel:item};
}
function removeCustomChannel(id){
  if(BUILTIN_CH_IDS.indexOf(id)>=0) return false;
  var idx=-1;
  for(var i=0;i<CH.length;i++){ if(CH[i].id===id){ idx=i; break; } }
  if(idx<0) return false;
  CH.splice(idx,1);
  rebuildCh();
  saveCustomChannels();
  return true;
}
function safeColor(v){
  /* 来自备份的颜色只接受 #rrggbb，避免拼进 style 时被注入 */
  return /^#[0-9a-fA-F]{6}$/.test(String(v||''))?String(v):'#7C6394';
}
function setCustomChannels(list){
  for(var i=CH.length-1;i>=0;i--){ if(BUILTIN_CH_IDS.indexOf(CH[i].id)<0) CH.splice(i,1); }
  (Array.isArray(list)?list:[]).slice(0,8).forEach(function(c){
    if(!c||!c.id||!c.name||BUILTIN_CH_IDS.indexOf(c.id)>=0) return;
    var id=String(c.id).replace(/[^A-Za-z0-9_-]/g,'');
    if(!id) return;
    CH.push({id:id,name:String(c.name).slice(0,8),alias:Array.isArray(c.alias)&&c.alias.length?c.alias:[String(c.name).slice(0,8)],color:safeColor(c.color),cls:'custom',custom:true});
  });
  rebuildCh();
  saveCustomChannels();
}
/* 启动自动加载已保存的自定义账户 */
loadCustomChannels().forEach(function(c){
  CH.push({id:c.id,name:c.name,alias:Array.isArray(c.alias)&&c.alias.length?c.alias:[c.name],color:safeColor(c.color),cls:'custom',custom:true});
});
rebuildCh();

return {
  CAT_TREE:CAT_TREE,CATS_EXP:CATS_EXP,PARENTS:PARENTS,PARENT_OF:PARENT_OF,CATS_INC:CATS_INC,
  CH:CH,INCOME_WORDS:INCOME_WORDS,EXPENSE_WORDS:EXPENSE_WORDS,PARENT_ALIAS:PARENT_ALIAS,
  CATALL:CATALL,CAT_ORDER:CAT_ORDER,CAT_CODE:CAT_CODE,CHMAP:CHMAP,
  CH_SORTED:CH_SORTED,EXP_SORTED:EXP_SORTED,INC_SORTED:INC_SORTED,BUILTIN_CH_IDS:BUILTIN_CH_IDS,addCustomChannel:addCustomChannel,removeCustomChannel:removeCustomChannel,setCustomChannels:setCustomChannels
};
})();
if(typeof module!=='undefined'&&module.exports){module.exports=LedgerCatalog;}

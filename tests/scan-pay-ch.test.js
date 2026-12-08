/* v5.13.0：识图账户以「支付方式」原文为准，收单机构不参与判断 */
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..');
const VDIR=fs.readdirSync(path.join(ROOT,'assets')).filter(d=>/^v\d/.test(d)).sort().pop();
const F=require(path.join(ROOT,'assets',VDIR,'lib','features.js'));
const api=F.create({});

test('支付方式原文决定账户，收单机构（财付通）不背锅',()=>{
  const cases=[
    ['江西农商联合银行储蓄卡(2503)','bank'],
    ['微信支付','wechat'],
    ['微信零钱','wechat'],
    ['支付宝','alipay'],
    ['余额宝','alipay'],
    ['现金','cash'],
    ['中国建设银行 尾号1234','bank'],
    ['农村信用社 借记卡','bank'],
    ['',''],
  ];
  cases.forEach(([pay,ch])=>assert.equal(api.chFromPayText(pay),ch,pay));
});

test('「淘宝平台商户 + 财付通 + 农商行储蓄卡」判银行卡',()=>{
  const pay='江西农商联合银行储蓄卡(2503)';
  assert.equal(api.chFromPayText(pay),'bank');
  assert.notEqual(api.chFromPayText(pay),'wechat');
});

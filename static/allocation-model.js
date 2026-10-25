'use strict';
// Static selection metadata only. No prices or historical return values.
const AllocationModel = (() => {
 // Navigation links only; the app never fetches or republishes provider returns.
 const performanceSources={
  VOO:['Vanguard','https://advisors.vanguard.com/investments/products/voo/vanguard-sp-500-etf'],
  VTI:['Vanguard','https://advisors.vanguard.com/investments/products/vti/vanguard-total-stock-market-etf'],
  QQQ:['Invesco','https://www.invesco.com/qqq-etf/en/performance.html'],
  SCHD:['Schwab','https://www.schwabassetmanagement.com/products/schd'],
  VIG:['Vanguard','https://advisors.vanguard.com/investments/products/vig/vanguard-dividend-appreciation-etf'],
  DGRO:['iShares','https://www.ishares.com/us/products/264623/ishares-core-dividend-growth-etf'],
  VT:['Vanguard','https://advisors.vanguard.com/investments/products/vt/vanguard-total-world-stock-etf'],
  VXUS:['Vanguard','https://advisors.vanguard.com/investments/products/vxus/vanguard-total-international-stock-etf'],
  BND:['Vanguard','https://advisors.vanguard.com/investments/products/bnd/vanguard-total-bond-market-etf'],
  TLT:['iShares','https://www.ishares.com/us/products/239454/ishares-20-year-treasury-bond-etf'],
  IEF:['iShares','https://www.ishares.com/us/products/239456/ishares-710-year-treasury-bond-etf'],
  SGOV:['iShares','https://www.ishares.com/us/products/314116/ishares-0-3-month-treasury-bond-etf'],
  GLD:['State Street','https://www.ssga.com/us/en/individual/etfs/spdr-gold-shares-gld']
 };
 const descriptions={
  VOO:'S&P 500 지수를 추종하며 미국 대형주에 분산 투자하는 ETF입니다.',
  VTI:'미국 대형주부터 중소형주까지 미국 주식시장 전반에 분산 투자하는 ETF입니다.',
  QQQ:'나스닥100 지수를 추종하며 나스닥 상장 비금융 대형 기업에 투자하는 ETF입니다.',
  SCHD:'배당 지급 이력과 기업의 재무 지표 등을 기준으로 선정한 미국 배당주에 투자하는 ETF입니다.',
  VIG:'배당을 지속적으로 늘려 온 미국 기업에 투자하는 배당성장 ETF입니다.',
  DGRO:'배당 성장 이력 등을 고려하여 선정한 미국 기업에 분산 투자하는 ETF입니다.',
  VT:'미국을 포함한 전 세계 선진국·신흥국 주식에 분산 투자하는 ETF입니다.',
  VXUS:'미국을 제외한 선진국·신흥국 주식에 분산 투자하는 ETF입니다.',
  BND:'미국 국채·회사채·주택저당증권 등 투자등급 채권시장 전반에 투자하는 ETF입니다.',
  TLT:'잔존 만기가 20년을 초과하는 미국 장기 국채에 투자하며 금리 변화에 민감한 ETF입니다.',
  IEF:'잔존 만기가 7~10년인 미국 국채에 투자하는 중기 국채 ETF입니다.',
  SGOV:'잔존 만기가 0~3개월인 미국 초단기 국채에 투자하는 ETF입니다. 원화 기준 자산가치는 환율 변동의 영향을 받습니다.',
  GLD:'금 현물 가격의 움직임을 반영하도록 설계된 상품입니다. 주식이나 채권에 투자하는 상품과는 성격이 다릅니다.'
 };
 const etfs=Object.freeze([
  ['VOO','미국 S&P500'],['VTI','미국 전체 주식'],['QQQ','미국 나스닥100'],
  ['SCHD','미국 배당주'],['VIG','미국 배당성장'],['DGRO','미국 배당성장'],
  ['VT','전 세계 주식'],['VXUS','미국 제외 해외 주식'],['BND','미국 종합채권'],
  ['TLT','미국 장기국채'],['IEF','미국 중기국채'],['SGOV','미국 초단기국채'],['GLD','금']
 ].map(([ticker,name])=>Object.freeze({ticker,name,description:descriptions[ticker],
  performanceSource:Object.freeze({provider:performanceSources[ticker][0],url:performanceSources[ticker][1]})
 })));
 // Future administrator data contract; deliberately disabled and empty.
 // A future importer must verify commercial display AND derived-calculation rights.
 const administratorData=Object.freeze({enabled:false,records:Object.freeze([]),requiredFields:Object.freeze([
  'ticker','annualReturn','provider','asOf','periodStart','periodEnd','method',
  'dividendsIncluded','licenseStatus','commercialDisplayAllowed','derivedCalculationAllowed'
 ])});
 const numeric=MoneyDadCore.numeric;
 function add(items,ticker){
  if(!etfs.some(e=>e.ticker===ticker))throw Error('선택 목록의 ETF를 선택해 주세요.');
  if(items.some(e=>e.ticker===ticker))throw Error('이미 추가한 ETF입니다.');
  if(items.length>=8)throw Error('ETF는 최대 8개까지 선택할 수 있습니다.');
  return [...items,{ticker,weight:'0',rate:''}];
 }
 function remove(items,ticker){return items.filter(item=>item.ticker!==ticker)}
 function weights(items){
  if(!Array.isArray(items)||!items.length||items.length>8)throw Error('ETF를 1~8개 선택해 주세요.');
  if(new Set(items.map(e=>e.ticker)).size!==items.length)throw Error('중복 ETF를 제거해 주세요.');
  return items.map(item=>{
   if(!etfs.some(e=>e.ticker===item.ticker))throw Error('지원하지 않는 ETF입니다.');
   const weight=numeric(item.weight,'투자 비중',0,100);
   if(!Number.isInteger(weight))throw Error('투자 비중은 1% 단위로 입력해 주세요.');
   return weight;
  });
 }
 function weightedReturn(items){
  const w=weights(items);
  if(w.reduce((a,b)=>a+b,0)!==100)throw Error('투자 비중 합계가 정확히 100%여야 합니다.');
  return items.reduce((sum,item,i)=>{
   if(w[i]===0)return sum;
   const rate=numeric(item.rate,item.ticker+' 가정 연수익률',-99,100);
   return sum+w[i]/100*rate;
  },0);
 }
 function simulate(initial,monthly,years,rate){
  initial=numeric(initial,'초기 투자금',0,1e12);monthly=numeric(monthly,'월 추가 투자금',0,1e10);
  years=numeric(years,'투자 기간',1,30);rate=numeric(rate,'가정 연수익률',-99,100);
  if(!Number.isInteger(years))throw Error('투자 기간은 1~30년 정수로 입력해 주세요.');
  if(rate<=-100)throw Error('연수익률은 -100%보다 커야 합니다.');
  const mr=Math.pow(1+rate/100,1/12)-1,rows=[{year:0,principal:initial,asset:initial,profit:0}];
  let asset=initial;
  for(let month=1;month<=years*12;month++){
   asset=asset*(1+mr)+monthly;
   MoneyDadCore.finite(asset);
   if(month%12===0){const principal=initial+monthly*month;rows.push({year:month/12,principal,asset,profit:asset-principal})}
  }
  return {initial,monthly,years,rate,rows,...rows.at(-1)};
 }
 function calculate(state){
  const average=weightedReturn(state.items);
  const result=simulate(state.initial,state.monthly,state.years,state.useAverage?average:state.assumedRate);
  return {...result,average};
 }
 const money=MoneyDadCore.money;
 return Object.freeze({etfs,administratorData,add,remove,weights,weightedReturn,simulate,calculate,money,
  migrate:MoneyDadCore.migrateAllocation,bindMoney:MoneyDadCore.bindMoney,formatInput:MoneyDadCore.formatInput,VERSION:MoneyDadCore.VERSION});
})();

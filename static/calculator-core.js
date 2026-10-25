'use strict';
// Pure educational calculators. Amounts are in 만원; no remote data or dependencies.
const MoneyDadCore=(()=>{
 const VERSION='FREE v1.2.3',MAX_RESULT=1e15;
 const limits=Object.freeze({initial:1e12,monthly:1e10,minRate:-99,maxRate:100});
 function numeric(value,label,min,max){
  if(value===null||value===undefined||typeof value==='boolean')throw Error(label+'을 입력해 주세요.');
  let raw=String(value).trim();
  if(!raw)throw Error(label+'을 입력해 주세요.');
  if(raw.includes(',')){
   if(!/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw))throw Error(label+'의 숫자 구분 기호를 확인해 주세요.');
   raw=raw.replace(/,/g,'');
  }
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw))throw Error(label+'에 숫자를 입력해 주세요.');
  const n=Number(raw);
  if(!Number.isFinite(n)||n<min||n>max)throw Error(`${label}은 ${min.toLocaleString('ko-KR')} 이상 ${max.toLocaleString('ko-KR')} 이하로 입력해 주세요.`);
  return n;
 }
 function finite(n){if(!Number.isFinite(n)||Math.abs(n)>MAX_RESULT)throw Error('계산 결과가 허용 범위를 초과합니다. 금액·기간·수익률을 줄여 주세요.');return n}
 const money=n=>Number.isFinite(n)?(Math.round(n)||0).toLocaleString('ko-KR')+'만원':'—';
 const effectiveMonthly=rate=>Math.pow(1+rate/100,1/12)-1;
 function future(initial,monthly,years,rate){
  initial=numeric(initial,'초기 투자금',0,limits.initial);monthly=numeric(monthly,'월 적립금',0,limits.monthly);years=numeric(years,'투자 기간',1,50);rate=numeric(rate,'가정 연수익률',limits.minRate,limits.maxRate);
  if(!Number.isInteger(years))throw Error('투자 기간은 정수 년도로 입력해 주세요.');
  const r=effectiveMonthly(rate),series=[initial];let balance=initial;
  for(let month=1;month<=years*12;month++){balance=finite(balance*(1+r)+monthly);if(month%12===0)series.push(balance)}
  return series;
 }
 function retirement(input){
  const age=numeric(input.age,'현재 나이',18,90),ret=numeric(input.ret,'은퇴 나이',19,100),end=numeric(input.end,'계획 종료 나이',20,110),initial=numeric(input.initial,'현재 금융자산',0,limits.initial),save=numeric(input.save,'은퇴 전 월 저축',0,limits.monthly),spend=numeric(input.spend,'현재 가치 월 생활비',0,limits.monthly),rate=numeric(input.rate,'연 기대수익률',-10,25),infl=numeric(input.infl,'연 물가상승률',0,15);
  if(![age,ret,end].every(Number.isInteger)||age>=ret||ret>=end)throw Error('현재 나이 < 은퇴 나이 < 계획 종료 나이 순으로 정수를 입력하세요.');
  const mr=effectiveMonthly(rate);let bal=initial,atRet=null,fail=null,depletion=null;
  const rows=[{age,asset:bal}];
  for(let month=0;month<(end-age)*12;month++){
   if(month===(ret-age)*12)atRet=bal;
   if(month<(ret-age)*12)bal=finite(bal+save);
   else{
    const need=finite(spend*Math.pow(1+infl/100,month/12));
    // Inflow/outflow occurs at the START of this month. Do not report next month.
    if(bal+1e-8<need&&fail===null)fail=age+month/12;
    bal=Math.max(0,bal-need);
    if(bal<=1e-8&&need>0&&depletion===null)depletion=age+month/12;
   }
   bal=finite(bal*(1+mr));if((month+1)%12===0)rows.push({age:age+(month+1)/12,asset:bal});
  }
  const expense=finite(spend*Math.pow(1+infl/100,ret-age)),needAtRet=finite(expense*12/.04);
  return {age,ret,end,initial,save,spend,rate,infl,atRet,bal,fail,depletion,expense,needAtRet,rows};
 }
 function migrateAllocation(saved){
  if(!saved||typeof saved!=='object'||Array.isArray(saved))return null;
  if(saved.schemaVersion!==undefined&&saved.schemaVersion!==1&&saved.schemaVersion!==2)throw Error('지원하지 않는 저장 데이터 버전입니다. 원본 데이터는 유지했습니다.');
  if(saved.amountUnit!==undefined&&!['KRW','MANWON'].includes(saved.amountUnit))throw Error('저장 데이터의 금액 단위를 확인해 주세요. 원본 데이터는 유지했습니다.');
  const result=JSON.parse(JSON.stringify(saved));
  if(saved.amountUnit!=='MANWON'){
   for(const key of ['initial','monthly'])if(typeof result[key]==='string'||typeof result[key]==='number'){
    if(String(result[key]).trim()===''){result[key]='';continue}
    try{result[key]=String(numeric(result[key],'기존 금액',0,1e16)/10000)}catch(e){throw Error('기존 금액을 변환할 수 없습니다. 원본 데이터는 유지했습니다.')}
   }
  }
  result.schemaVersion=2;result.amountUnit='MANWON';return result;
 }
 function formatInput(value){try{return numeric(value,'금액',0,limits.initial).toLocaleString('ko-KR',{maximumFractionDigits:20})}catch(e){return String(value)}}
 function bindMoney(input){
  input.type='text';input.inputMode='decimal';input.setAttribute('data-money','true');
  input.addEventListener('blur',()=>{input.value=formatInput(input.value)});input.value=formatInput(input.value);
 }
 return Object.freeze({VERSION,limits,numeric,finite,money,effectiveMonthly,future,retirement,migrateAllocation,bindMoney,formatInput});
})();

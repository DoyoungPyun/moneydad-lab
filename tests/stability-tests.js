/* node tests/stability-tests.js — FREE v1.2.3 numerical and migration regressions. */
function runStabilityTests(sources){
 const C=new Function(sources['static/calculator-core.js']+';return MoneyDadCore;')();
 const M=new Function(sources['static/calculator-core.js']+'\n'+sources['static/allocation-model.js']+';return AllocationModel;')();
 const result=[],assert=(v,m)=>{if(!v)throw Error(m)},near=(a,b)=>assert(Math.abs(a-b)<=Math.max(1,Math.abs(b))*1e-10,`${a} != ${b}`);
 const throws=fn=>{let caught=false;try{fn()}catch(e){caught=true}assert(caught,'Expected visible validation error')};
 const test=(name,fn)=>{fn();result.push(name)};
 const base={age:45,ret:55,end:90,initial:40000,save:300,spend:300,rate:5,infl:2};
 test('DCA 0% returns and total principal',()=>{const rows=C.future(1000,100,10,0);near(rows.at(-1),13000);assert(rows.length===11,'annual samples')});
 test('DCA positive and negative effective annual returns',()=>{near(C.future(1000,0,10,5).at(-1),1000*1.05**10);near(C.future(1000,0,10,-5).at(-1),1000*.95**10)});
 test('month-end contribution closed form',()=>{const r=C.effectiveMonthly(8),months=120;near(C.future(1000,100,10,8).at(-1),1000*(1+r)**months+100*((1+r)**months-1)/r)});
 test('strict empty, nonnumeric, NaN, Infinity and grouping validation',()=>{for(const x of ['',null,undefined,true,'NaN','Infinity','0x10','1,2','abc'])throws(()=>C.numeric(x,'금액',0,1e12));near(C.numeric('10,000.25','금액',0,1e12),10000.25)});
 test('extreme amounts, rates and years fail safely',()=>{throws(()=>C.future(1,1,0,5));throws(()=>C.future(1,1,1.5,5));throws(()=>C.future(1,1,1,101));throws(()=>C.future(1,1,1,-100));throws(()=>C.future(1e12,1e10,50,100));throws(()=>C.retirement({...base,infl:16}))});
 test('zero-weight ETF does not require or contribute a return',()=>{near(M.weightedReturn([{ticker:'VOO',weight:'100',rate:'8'},{ticker:'BND',weight:'0',rate:''}]),8);near(M.weightedReturn([{ticker:'VOO',weight:'100',rate:'8'},{ticker:'BND',weight:'0',rate:'Infinity'}]),8)});
 test('100% exact weights and A/B results',()=>{throws(()=>M.weightedReturn([{ticker:'VOO',weight:99,rate:5}]));near(M.weightedReturn([{ticker:'VOO',weight:50,rate:8},{ticker:'BND',weight:50,rate:2}]),5);assert(M.simulate(1000,100,10,5).asset>M.simulate(1000,100,10,0).asset,'A/B comparison')});
 test('legacy KRW migration preserves equivalent asset values',()=>{const legacy={items:[{ticker:'VOO',weight:'100',rate:'5'}],initial:'10000000',monthly:'100000',years:'10',useAverage:true};const migrated=C.migrateAllocation(legacy);near(Number(migrated.initial),1000);near(Number(migrated.monthly),10);assert(legacy.initial==='10000000','no mutation');const oldMonthly=1.05**(1/12)-1,oldAsset=10000000*(1+oldMonthly)**120+100000*((1+oldMonthly)**120-1)/oldMonthly;near(M.calculate(migrated).asset,oldAsset/10000)});
 test('migration is idempotent and preserves B and manual rates',()=>{const source={schemaVersion:2,amountUnit:'MANWON',initial:'1000.123456',monthly:'0',items:[],portfolioB:{items:[],assumedRate:'0',useAverage:false}};assert(JSON.stringify(C.migrateAllocation(source))===JSON.stringify(source),'already migrated');throws(()=>C.migrateAllocation({...source,schemaVersion:99}));throws(()=>C.migrateAllocation({...source,amountUnit:'unknown'}))});
 test('retirement zero return and start-of-month shortfall',()=>{const r=C.retirement({age:18,ret:19,end:20,initial:0,save:0,spend:1,rate:0,infl:0});near(r.fail,19);near(r.depletion,19);near(r.bal,0)});
 test('depletion can precede first unfunded living expense',()=>{const r=C.retirement({age:18,ret:19,end:20,initial:24,save:0,spend:24,rate:0,infl:0});near(r.atRet,24);near(r.depletion,19);near(r.fail,19+1/12);assert(r.rows.at(-1).asset===0,'floor zero')});
 test('high inflation and retirement reference asset calculation',()=>{const r=C.retirement({...base,age:18,ret:19,end:21,initial:100,save:0,spend:1,rate:0,infl:15});near(r.expense,1.15);near(r.needAtRet,1.15*12/.04);assert(Number.isFinite(r.bal)&&r.bal>=0,'finite balance');throws(()=>C.retirement({...base,age:18,ret:100,end:110,spend:1e10,infl:15}))});
 test('zero amount and fractional precision retained',()=>{near(C.future(0,0,10,0).at(-1),0);const r=M.simulate(.123456789,0,1,0);near(r.asset,.123456789);assert(C.money(r.asset)==='0만원','display rounding only')});
 test('blank legacy amounts remain blank rather than invented zero',()=>{const r=C.migrateAllocation({items:[],initial:'',monthly:''});assert(r.initial===''&&r.monthly===''&&r.amountUnit==='MANWON','preserved blank input')});
 test('financial scripts have no remote API execution',()=>{['static/calculator-core.js','static/app.js','static/allocation-model.js','static/allocation.js'].forEach(p=>assert(!/\bfetch\s*\(|XMLHttpRequest|yfinance/i.test(sources[p]),p))});
 return result;
}
if(typeof module!=='undefined'&&module.exports){
 const fs=require('node:fs'),path=require('node:path'),sources={};['static/calculator-core.js','static/allocation-model.js','static/allocation.js','static/app.js'].forEach(p=>sources[p]=fs.readFileSync(path.join(__dirname,'..',p),'utf8'));
 const passed=runStabilityTests(sources);console.log(passed.map(p=>'PASS '+p).join('\n'));console.log(passed.length+' tests passed');
}

/* Run with: node tests/allocation-tests.js. No packages or network required.
 * The DOM harness verifies events and calculations; it is not a visual browser test.
 */
function runAllocationTests(sources){
 const results=[];
 const assert=(ok,message)=>{if(!ok)throw Error(message)};
 const near=(a,b)=>assert(Math.abs(a-b)<Math.max(1,Math.abs(b))*1e-10,`${a} != ${b}`);
 const throws=fn=>{let failed=false;try{fn()}catch(e){failed=true}assert(failed,'Expected invalid input rejection')};
 const test=(name,fn)=>{fn();results.push(name)};
 const M=new Function(sources['static/calculator-core.js']+'\n'+sources['static/allocation-model.js']+';return AllocationModel;')();
 const item=(ticker,weight,rate)=>({ticker,weight:String(weight),rate:String(rate)});
 const items=[item('VOO',50,8),item('QQQ',30,6),item('GLD',20,4)];
 test('exact 100% and integer weight validation',()=>{
  near(M.weightedReturn(items),6.6);
  throws(()=>M.weightedReturn([item('VOO',99,8)]));
  throws(()=>M.weightedReturn([item('VOO',100.1,8)]));
  throws(()=>M.weightedReturn([item('VOO',50.5,8),item('QQQ',49.5,6)]));
 });
 test('selection, removal, duplicate prevention, maximum eight',()=>{
  let list=[];M.etfs.slice(0,8).forEach(e=>{list=M.add(list,e.ticker)});
  assert(list.length===8,'eight ETF');throws(()=>M.add(list,'GLD'));throws(()=>M.add(list,'VOO'));throws(()=>M.add([],'INVALID'));
  assert(M.remove(list,'VOO').length===7,'remove');
 });
 test('zero/negative return, zero initial/monthly, month-end deposits',()=>{
  near(M.simulate(100,10,2,0).asset,340);
  near(M.simulate(100,0,1,-10).asset,90);
  near(M.simulate(0,10,1,0).asset,120);
  near(M.simulate(0,0,1,5).asset,0);
  near(M.simulate(100,0,2,10).asset,121);
  const r=Math.pow(1.08,1/12)-1;
  near(M.simulate(0,10,1,8).asset,10*(Math.pow(1+r,12)-1)/r);
  throws(()=>M.simulate(1,1,1,-100));throws(()=>M.simulate(1,1,31,5));throws(()=>M.simulate(1,1,1.5,5));throws(()=>M.simulate('',1,1,5));
 });
 test('missing returns never invented, administrator data disabled',()=>{
  assert(M.etfs.length===13&&M.etfs.every(e=>!('rate' in e)&&!('annualReturn' in e)),'metadata only');
  assert(M.add([],'SGOV')[0].rate==='','SGOV available without assumed return');
  assert(!M.administratorData.enabled&&M.administratorData.records.length===0,'admin disabled');
  throws(()=>M.weightedReturn([item('VOO',100,'')]));
  near(M.weightedReturn([item('VOO',100,8)]),8);
 });
 test('manual simulation rate preserves separate weighted mean',()=>{
  const r=M.calculate({items,initial:'100',monthly:'0',years:'1',useAverage:false,assumedRate:'0'});
  near(r.average,6.6);near(r.asset,100);assert(r.rows.length===2,'annual rows');
 });
 class Element{
  constructor(tag='div'){this.tag=tag;this.children=[];this.style={};this.dataset={};this.value='';this.textContent='';this.events={};this.attrs={};this.hidden=false;this.draws=0;this.classList={toggle(){}}}
  append(...nodes){nodes.forEach(n=>{n.parent=this;this.children.push(n)})}
  replaceChildren(...nodes){this.children=[];this.append(...nodes)}
  setAttribute(k,v){this.attrs[k]=v}
  addEventListener(k,fn){this.events[k]=fn}
  focus(){} select(){}
  showModal(){this.open=true} close(){this.open=false}
  remove(){this.parent.children=this.parent.children.filter(c=>c!==this)}
  get lastElementChild(){return this.children.at(-1)}
  querySelectorAll(selector){const all=this.children.flatMap(c=>[c,...c.querySelectorAll('*')]);return selector==='*'?all:all.filter(e=>selector==='input'?e.tag==='input':selector==='input[type="text"]'?e.tag==='input'&&e.type==='text':e.className===selector.slice(1))}
  querySelector(s){return this.querySelectorAll(s)[0]}
  getBoundingClientRect(){return {width:600,height:280,left:0}}
  getContext(){const self=this;return new Proxy({measureText(s){return {width:s.length*6}}},{get(target,k){return target[k]||(()=>{self.draws++})}})}
 }
 function environment(saved){
  const nodes=new Map(),exports=new Map(),tabs=[],views=[];
  const html=sources['static/index.html'];
  for(const match of html.matchAll(/<(\w+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){
   const e=new Element(match[1]);e.id=match[3];e.value=match[2].match(/\bvalue="([^"]*)"/)?.[1]||'';nodes.set(e.id,e);
   if(e.tag==='section')views.push(e);
  }
  for(const match of html.matchAll(/data-tab="([^"]+)"/g)){const e=new Element('button');e.dataset.tab=match[1];tabs.push(e)}
  for(const match of html.matchAll(/data-export="([^"]+)"/g)){const e=new Element('button');e.dataset.export=match[1];exports.set(match[1],e)}
  const doc={getElementById(id){assert(nodes.has(id),'Missing DOM id '+id);return nodes.get(id)},createElement(tag){return new Element(tag)},querySelector(selector){return exports.get(selector.match(/data-export="([^"]+)"/)?.[1])},querySelectorAll(selector){return selector==='.tab'?tabs:selector==='.view'?views:selector==='[data-export]'?[...exports.values()]:[]}};
  const data=new Map(Object.entries(saved||{}));const storage={getItem(k){return data.get(k)||null},setItem(k,v){data.set(k,v)}};
  const win={devicePixelRatio:1,confirmResult:true,confirm(){return this.confirmResult},scrollTo(){},addEventListener(){}};
  const ui=new Function('AllocationModel','document','localStorage','window',sources['static/allocation.js']+';return AllocationUI;')(M,doc,storage,win);
  return {doc,storage,win,ui,nodes,exports};
 }
 const env=environment();const $=id=>env.doc.getElementById(id);
 test('official performance reference dialog, safe links, no copied returns',()=>{
  $('openEtfPerformance').events.click();assert($('etfPerformanceDialog').open,'dialog open');
  assert($('etfPerformanceRows').children.length===13,'all ETF references');
  $('etfPerformanceRows').children.forEach(row=>{const link=row.children[2].children[0];assert(link.href.startsWith('https://')&&link.rel==='noopener noreferrer','safe source link')});
  $('closeEtfPerformance').events.click();assert(!$('etfPerformanceDialog').open,'dialog close');
  assert($('aCalculate').disabled,'reference browsing does not populate returns');
 });
 function input(control,value,event='input'){control.value=String(value);control.events[event]()}
 function add(ticker){const button=$('etfSearchResults').children.find(b=>b.textContent===ticker);assert(button&&!button.disabled,'add enabled '+ticker);button.events.click()}
 function controls(i,suffix=''){const fields=$('etfRows'+suffix).children[i].children[1];return {weight:fields.children[0].children[0].children[0],slider:fields.children[0].children[0].children[1],rate:fields.children[1].children[0]}}
 test('UI search, add, empty-rate gating and slider synchronization',()=>{
  assert($('aCalculate').disabled,'empty disabled');input($('etfSearch'),'VOO');assert($('etfSearchResults').children.length===1,'search');assert($('etfSearchResults').children[0].title.includes('VOO · 미국 S&P500')&&$('etfSearchResults').children[0].title.includes('미국 대형주'),'ticker tooltip');add('VOO');input($('etfSearch'),'');add('QQQ');
  input(controls(0).weight,50);input(controls(1).slider,50);assert(controls(1).weight.value==='50','slider sync');
  assert($('aCalculate').disabled,'missing return disabled');input(controls(0).rate,8);input(controls(1).rate,6);
  assert($('aCalculate').disabled&&env.exports.get('allocation').disabled,'B required for comparison');assert($('aAverage').textContent==='7%','weighted UI');
  assert($('aResultAsset').textContent!=='—','valid A still visible');
 });
 test('independent A/B selection, weights, rates and comparison',()=>{
  input($('etfTarget'),'B','change');add('VOO');input(controls(0,'B').weight,100);input(controls(0,'B').rate,4);
  assert(!$('aCalculate').disabled&&!env.exports.get('allocation').disabled,'both valid');
  assert($('aAverage').textContent==='7%'&&$('aAverageB').textContent==='4%','independent averages');
  assert($('allocationSummaryDifference').textContent.includes('포트폴리오 A'),'A exceeds B');
  assert($('allocationSummaryRows').children.length===5,'comparison summary rows');
  assert($('allocationSummaryRows').children[3].children[1].textContent===$('aResultAsset').textContent,'summary A asset matches');
  assert($('allocationSummaryRows').children[3].children[2].textContent===$('aResultAssetB').textContent,'summary B asset matches');
  assert(!sources['static/index.html'].includes('id="aComparison"'),'duplicate comparison card removed');
  input(controls(0,'B').weight,99);assert($('aResultAssetB').textContent==='—'&&$('aResultAsset').textContent!=='—','invalid B preserves A');
  assert($('allocationSummaryRows').children[3].children[2].textContent==='—','invalid B summary cleared');
  input(controls(0,'B').weight,100);input(controls(0,'B').rate,7);assert($('allocationSummaryDifference').textContent.includes('같습니다'),'equal returns tie');
  input(controls(0,'B').rate,4);input($('etfTarget'),'A','change');
 });
 test('UI chart updates, simplified fields, override, invalid clearing',()=>{
  const old=$('aChart').draws;input($('aYears'),3);assert($('aYearRows').children.length===4&&$('aChart').draws>old,'chart and years updated');
  assert($('etfRows').children[0].children[1].children.length===2,'only weight and return fields');
  $('aChart').events.mousemove({clientX:300});assert(!$('allocationTooltip').hidden&&$('allocationTooltip').textContent.includes('원'),'hover');
  $('aUseAverage').checked=false;$('aUseAverage').events.change();input($('aAssumedRate'),0);
  assert($('aResultProfit').textContent==='0만원','manual zero');
  assert($('allocationSummaryDifference').textContent.includes('포트폴리오 B'),'B exceeds zero-return A');
  $('aUseAverageB').checked=false;$('aUseAverageB').events.change();input($('aAssumedRateB'),0);
  assert($('aResultProfitB').textContent==='0만원'&&$('allocationSummaryDifference').textContent.includes('같습니다'),'independent B override');
  $('aUseAverageB').checked=true;$('aUseAverageB').events.change();
  input(controls(0).weight,49);assert($('aCalculate').disabled&&env.exports.get('allocation').disabled,'invalid gated');assert($('aResultAsset').textContent==='—','stale cleared');input(controls(0).weight,50);
 });
 test('UI reload preserves all inputs and Excel uses same calculation',()=>{
  const restored=environment({'moneydad-free-etf-allocation-1':env.storage.getItem('moneydad-free-etf-allocation-1')});
  assert(restored.nodes.get('aYears').value==='3','years saved');assert(restored.nodes.get('etfRows').children.length===2,'ETFs saved');
  assert(restored.nodes.get('aResultProfit').textContent==='0만원','override saved');
  assert(restored.nodes.get('aAverageB').textContent==='4%','B saved separately');
  const sheets=restored.ui.exportSheets();assert(sheets[1][1].length===5,'annual export');
  assert(sheets.length===4&&sheets[1][1][0].length===7,'comparison and both ETF sheets');
  near(sheets[0][1].find(row=>row[0]==='원금 대비 가정 수익 (만원)')[1],0);
 });
 test('legacy single portfolio migrates to A without inventing B',()=>{
  const restored=environment({'moneydad-free-etf-allocation-1':JSON.stringify({items:[item('VOO',100,5)],initial:'1000000',monthly:'0',years:'1',useAverage:true})});
  assert(restored.nodes.get('aAverage').textContent==='5%','legacy A');
  assert(restored.nodes.get('aResultAsset').textContent==='105만원','legacy A amount');
  assert(restored.nodes.get('aAverageB').textContent==='—','B empty');
 });
 test('UI removal, all empty and duplicate disabled',()=>{
  assert($('etfSearchResults').children.find(b=>b.textContent==='VOO').disabled,'duplicate disabled');
  while($('etfRows').children[0]?.className==='etf-row')$('etfRows').children[0].children[0].children[2].events.click();
  assert($('aCalculate').disabled,'empty disabled after removal');
 });
 test('existing dashboard, DCA, retirement and exports regression',()=>{
  const TextEncoderStub=class{encode(s){return new Uint8Array([...s].map(c=>c.charCodeAt(0)))}};
  const app=new Function('document','localStorage','window','AllocationUI','TextEncoder',sources['static/calculator-core.js']+'\n'+sources['static/app.js']+';return {dashboard,dca,retirement,switchTab,buildExport,reset:()=>document.getElementById("resetPortfolio").onclick()};')(env.doc,env.storage,env.win,env.ui,TextEncoderStub);
  assert($('totalAsset').textContent==='25,000만원','portfolio defaults');app.reset();assert($('portfolioFields').children.length===5,'portfolio reset');
  app.switchTab('dca');assert($('dPrincipal').textContent==='13,000만원','DCA principal');assert($('dSummaryFinalA').textContent===$('dResultA').textContent,'DCA summary');
  near(app.buildExport('dca')[1][1].at(-1)[1],13000);
  const defaults={rAge:18,rRetire:19,rEnd:20,rAsset:12,rSave:1,rSpend:1,rReturn:0,rInflation:0};Object.entries(defaults).forEach(([k,v])=>$(k).value=String(v));
  app.switchTab('retirement');assert($('rAtRetire').textContent==='24만원'&&$('rFinal').textContent==='12만원','retirement');
  assert($('rSummaryRows').children.length===7,'retirement summary rows');
  assert($('rSummaryRows').children[0].children[1].textContent===$('rAtRetire').textContent,'retirement summary matches assets');
  assert($('rSummaryOutcome').textContent.includes('부족이 발생하지'),'retirement no shortfall summary');
  near(app.buildExport('retirement')[1][1].at(-1)[1],12);
  $('rSpend').value='100';app.retirement();assert($('rSummaryOutcome').textContent.includes('처음 발생'),'retirement shortfall summary');
  $('rRetire').value='18';app.retirement();assert($('rSummaryRows').children.length===0&&$('rSummaryOutcome').textContent==='—','invalid retirement clears summary');
  assert(app.buildExport('dashboard')[1][1].length===6,'portfolio export');
 });
 test('HTML nesting, unique IDs and no network sources',()=>{
  const html=sources['static/index.html'],stack=[],ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert(new Set(ids).size===ids.length,'unique IDs');
  for(const m of html.matchAll(/<\/?(div|section|table|thead|tbody|tr|td|th)\b[^>]*>/g)){if(m[0].startsWith('</'))assert(stack.pop()===m[1],'nesting '+m[0]);else stack.push(m[1])}assert(!stack.length,'closed tags');
  assert(!/\bfetch\s*\(|XMLHttpRequest/.test(sources['static/allocation.js']+sources['static/allocation-model.js']),'no external requests');
 });
 return results;
}
if(typeof module!=='undefined'&&module.exports){
 const fs=require('node:fs'),path=require('node:path'),sources={};
 ['static/calculator-core.js','static/allocation-model.js','static/allocation.js','static/app.js','static/index.html'].forEach(p=>sources[p]=fs.readFileSync(path.join(__dirname,'..',p),'utf8'));
 const passed=runAllocationTests(sources);console.log(passed.map(name=>'PASS '+name).join('\n'));console.log(passed.length+' tests passed');
}

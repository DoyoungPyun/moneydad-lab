'use strict';
const AllocationUI=(()=>{
 const M=AllocationModel,$=id=>document.getElementById(id),key='moneydad-free-etf-allocation-1';
 const colors=['#5ee3af','#6dbafc','#bb9aff','#ffb873','#f58cba','#d8df76','#74d3cf','#b3baff'];
 let state={items:[],schemaVersion:2,amountUnit:'MANWON',initial:'1000',monthly:'10',years:'10',useAverage:true,assumedRate:'',portfolioB:{items:[],useAverage:true,assumedRate:''},target:'A'},results={A:null,B:null};
 let storageError='';
 let plotLeft=78;
 const profile=suffix=>suffix?state.portfolioB:state;
 const clean=p=>({items:p.items.map(i=>({ticker:i.ticker,weight:String(i.weight??''),rate:String(i.rate??'')})),useAverage:p.useAverage!==false,assumedRate:String(p.assumedRate??'')});
 const valid=p=>p&&Array.isArray(p.items)&&p.items.length<=8&&p.items.every(i=>i&&M.etfs.some(e=>e.ticker===i.ticker))&&new Set(p.items.map(i=>i.ticker)).size===p.items.length;
 try{
  const saved=M.migrate(JSON.parse(localStorage.getItem(key)||'null'));
  if(valid(saved)){
   Object.assign(state,clean(saved));
   ['initial','monthly','years'].forEach(k=>{if(typeof saved[k]==='string'&&saved[k].length<40)state[k]=saved[k]});
   if(valid(saved.portfolioB))state.portfolioB=clean(saved.portfolioB);
   if(saved.target==='B')state.target='B';
  }
 }catch(e){storageError=e.message}
 const save=()=>{if(storageError)return;try{localStorage.setItem(key,JSON.stringify(state))}catch(e){}};
 function node(tag,text,className){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e}
 function field(row,title,control){const label=node('label',title);label.append(control);row.append(label)}
 function search(){
  const suffix=state.target==='B'?'B':'',p=profile(suffix),list=$('etfSearchResults'),query=$('etfSearch').value.trim().toLowerCase();list.replaceChildren();
  const found=M.etfs.filter(e=>(e.ticker+' '+e.name).toLowerCase().includes(query));
  found.forEach(etf=>{
   const button=node('button',etf.ticker);button.type='button';button.title=etf.ticker+' · '+etf.name+'\n'+etf.description;
   button.setAttribute('aria-label','포트폴리오 '+state.target+'에 '+etf.ticker+' 추가. '+etf.description);
   button.disabled=p.items.some(i=>i.ticker===etf.ticker)||p.items.length>=8;
   button.addEventListener('click',()=>{
    try{p.items=M.add(p.items,etf.ticker);save();rows(suffix);search();render();$('etfRows'+suffix).lastElementChild.querySelector('input').focus()}catch(e){$('aMessage').textContent=e.message}
   });list.append(button);
  });
  if(!found.length)list.append(node('p','검색 결과가 없습니다.','fine'));
  $('etfCount').textContent='포트폴리오 '+state.target+' · '+p.items.length+'/8개 선택';
 }
 function openPerformance(){
  const body=$('etfPerformanceRows');body.replaceChildren();
  M.etfs.forEach(etf=>{
   const selected=[...state.items,...state.portfolioB.items].some(i=>i.ticker===etf.ticker);
   const row=node('tr'),ticker=node('th',etf.ticker+(selected?' · 선택됨':''));ticker.setAttribute('scope','row');
   const source=node('td'),link=node('a',etf.performanceSource.provider+' 공식 성과 ↗');link.href=etf.performanceSource.url;link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label',etf.ticker+' 공식 성과 새 탭에서 열기');source.append(link);
   if(etf.ticker==='SGOV'&&Date.now()<Date.UTC(2030,4,26))source.append(node('small','2020년 설정 · 10년 이력 없음','etf-history-note'));
   row.append(ticker,node('td',etf.name),source);body.append(row);
  });$('etfPerformanceDialog').showModal();
 }
 function rows(suffix=''){
  const p=profile(suffix),list=$('etfRows'+suffix);list.replaceChildren();
  p.items.forEach((item,index)=>{
   const card=node('div',undefined,'etf-row'),head=node('div',undefined,'etf-row-head');
   head.append(node('strong',item.ticker+' · '+M.etfs.find(e=>e.ticker===item.ticker).name),node('small','데이터 유형: 사용자 입력'));
   const remove=node('button','삭제','portfolio-remove');remove.type='button';remove.setAttribute('aria-label','포트폴리오 '+(suffix||'A')+' '+item.ticker+' 삭제');
   remove.addEventListener('click',()=>{p.items=M.remove(p.items,item.ticker);save();rows(suffix);search();render();$('etfSearch').focus()});head.append(remove);card.append(head);
   const fields=node('div',undefined,'etf-fields'),weight=document.createElement('input'),slider=document.createElement('input');
   weight.type='number';weight.min='0';weight.max='100';weight.step='1';weight.value=item.weight;
   slider.type='range';slider.min='0';slider.max='100';slider.step='1';slider.value=item.weight;slider.setAttribute('aria-label',item.ticker+' 투자 비중');
   const wrap=node('div',undefined,'etf-weight');wrap.append(weight,slider);field(fields,'투자 비중 (%)',wrap);weight.setAttribute('aria-label',item.ticker+' 투자 비중 숫자 입력');
   const updateWeight=value=>{item.weight=value;weight.value=value;slider.value=value;save();render()};
   weight.addEventListener('input',()=>updateWeight(weight.value));slider.addEventListener('input',()=>updateWeight(slider.value));
   const rate=document.createElement('input');rate.type='number';rate.min='-99';rate.max='100';rate.step='any';rate.placeholder='직접 입력';rate.value=item.rate;rate.addEventListener('input',()=>{item.rate=rate.value;save();render()});field(fields,'가정 연수익률 (%)',rate);
   card.style.borderLeftColor=colors[index];card.append(fields);list.append(card);
  });
  if(!p.items.length)list.append(node('p','상단에서 포트폴리오 '+(suffix||'A')+'를 선택한 뒤 ETF를 추가해 주세요.','fine'));
 }
 function composition(suffix=''){
  const p=profile(suffix);let weights;try{weights=M.weights(p.items)}catch(e){weights=null}
  const total=weights?weights.reduce((a,b)=>a+b,0):0;$('etfWeightTotal'+suffix).textContent=weights?total+'%':'—';$('allocationPieCenter'+suffix).textContent=weights?total+'%':'ETF 선택';
  let pos=0;const parts=(weights||[]).map((w,i)=>{const end=pos+(total?w/total*100:0),part=colors[i]+' '+pos+'% '+end+'%';pos=end;return part});
  $('allocationPie'+suffix).style.background=total?'conic-gradient('+parts.join(',')+')':'#334155';$('allocationPie'+suffix).setAttribute('aria-label','포트폴리오 '+(suffix||'A')+' 비중: '+p.items.map(i=>i.ticker+' '+i.weight+'%').join(', '));
  const legend=$('allocationLegend'+suffix);legend.replaceChildren();p.items.forEach((item,i)=>{const row=node('div',undefined,'legend-item'),dot=node('span',undefined,'dot');dot.style.background=colors[i];row.append(dot,node('span',item.ticker),node('b',item.weight+'%'));legend.append(row)});
 }
 const calculate=p=>M.calculate({...state,items:p.items,useAverage:p.useAverage,assumedRate:p.assumedRate});
 function render(){
  results={A:null,B:null};$('allocationTooltip').hidden=true;
  ['', 'B'].forEach(suffix=>{
   const p=profile(suffix),name=suffix||'A';composition(suffix);
   let average=null;try{average=M.weightedReturn(p.items)}catch(e){}
   $('aAssumedRate'+suffix).disabled=p.useAverage;if(p.useAverage)$('aAssumedRate'+suffix).value=average===null?'':String(average);
   $('aAverage'+suffix).textContent=average===null?'—':average.toLocaleString('ko-KR',{maximumFractionDigits:4})+'%';
   try{
    const r=calculate(p);results[name]=r;$('aMessage'+name).textContent='';
    ['aResultInitial','aResultPrincipal','aResultAsset','aResultProfit'].forEach((id,i)=>$(id+suffix).textContent=M.money([r.initial,r.principal,r.asset,r.profit][i]));
   }catch(e){$('aMessage'+name).textContent=e.message;['aResultInitial','aResultPrincipal','aResultAsset','aResultProfit'].forEach(id=>$(id+suffix).textContent='—')}
  });
  const a=results.A,b=results.B,both=!!(a&&b);$('aCalculate').disabled=!both;document.querySelector('[data-export="allocation"]').disabled=!both;
  $('aMessage').textContent=storageError||(both?'':'A·B 각각 비중 100%와 가정 연수익률 입력을 완료해 주세요.');
  $('aAppliedRate').textContent=['A','B'].map(name=>name+': '+(results[name]?results[name].rate.toLocaleString('ko-KR',{maximumFractionDigits:4})+'%':'입력 확인')).join(' · ');
  const difference=both?Math.round(b.asset)-Math.round(a.asset):null;
  const comparisonText=both?(difference===0?'동일한 투자 조건에서 두 포트폴리오의 최종 가정 자산이 같습니다 (만원 단위 반올림).':`동일한 투자 조건에서 포트폴리오 ${difference>0?'B':'A'}의 최종 가정 자산이 ${M.money(Math.abs(difference))} 더 많습니다.`):'A·B의 입력을 완료하면 최종 가정 자산 차이를 비교합니다.';
  const summary=$('allocationSummaryRows');summary.replaceChildren();
  const base=a||b;
  $('allocationSummaryPlan').textContent=base?`초기 ${M.money(base.initial)}에 매월 ${M.money(base.monthly)}씩 ${base.years}년간 적립하는 동일 조건으로 비교합니다.`:'공통 투자 조건과 A·B의 ETF 비중·연수익률을 확인해 주세요.';
  const rate=value=>value.toLocaleString('ko-KR',{maximumFractionDigits:4})+'%';
  [['조합 가중평균 가정 수익률','average',rate],['적용 가정 연수익률','rate',rate],['누적 투자원금','principal',M.money],['최종 가정 자산','asset',M.money],['원금 대비 가정 수익','profit',M.money]].forEach(([label,key,format])=>{
   const row=node('tr'),heading=node('th',label);heading.setAttribute('scope','row');row.append(heading,node('td',a?format(a[key]):'—'),node('td',b?format(b[key]):'—'));summary.append(row);
  });
  $('allocationSummaryDifference').textContent=comparisonText;
  const body=$('aYearRows');body.replaceChildren();
  if(base)base.rows.forEach((r,index)=>{const tr=node('tr'),ar=a?.rows[index],br=b?.rows[index];[r.year+'년',M.money(r.principal),ar?M.money(ar.asset):'—',ar?M.money(ar.profit):'—',br?M.money(br.asset):'—',br?M.money(br.profit):'—',ar&&br?M.money(Math.round(br.asset)-Math.round(ar.asset)):'—'].forEach(v=>tr.append(node('td',v)));body.append(tr)});
  const c=$('aChart');c.getContext('2d').clearRect(0,0,c.width,c.height);chart();
 }
 function chart(){
  const result=results.A||results.B;if(!result)return;
  const series=[{key:'principal',label:'투자원금',color:colors[3],rows:result.rows}];
  if(results.A)series.push({key:'asset',label:'포트폴리오 A',color:colors[0],rows:results.A.rows});
  if(results.B)series.push({key:'asset',label:'포트폴리오 B',color:colors[1],rows:results.B.rows});
  const canvas=$('aChart'),rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const ctx=canvas.getContext('2d'),w=rect.width,h=rect.height,dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  ctx.font='11px sans-serif';const max=Math.max(1,...series.flatMap(s=>s.rows.map(r=>r[s.key])))*1.08,L=Math.min(w*.45,Math.max(78,ctx.measureText(Math.round(max).toLocaleString('ko-KR')).width+12)),R=15,T=38,B=30,x=i=>L+(w-L-R)*i/result.years,y=v=>T+(h-T-B)*(1-v/max);plotLeft=L;
  ctx.font='11px sans-serif';ctx.lineWidth=1;
  for(let i=0;i<=4;i++){ctx.strokeStyle='#31425c';ctx.beginPath();ctx.moveTo(L,y(max*i/4));ctx.lineTo(w-R,y(max*i/4));ctx.stroke();ctx.fillStyle='#a3b2c8';ctx.textAlign='right';ctx.fillText(Math.round(max*i/4).toLocaleString('ko-KR'),L-6,y(max*i/4)+4)}
  ctx.textAlign='left';ctx.fillStyle='#a3b2c8';ctx.fillText('단위: 만원',L,12);
  series.forEach(({key,label,color,rows},index)=>{ctx.strokeStyle=color;ctx.lineWidth=2.5;ctx.beginPath();rows.forEach((r,i)=>i?ctx.lineTo(x(i),y(r[key])):ctx.moveTo(x(i),y(r[key])));ctx.stroke();ctx.fillStyle=color;ctx.fillText(label,8+index*(w-16)/3,28)});
  ctx.textAlign='center';for(let i=0;i<=Math.min(5,result.years);i++){const year=Math.round(i*result.years/Math.min(5,result.years));ctx.fillStyle='#a3b2c8';ctx.fillText(year+'년',x(year),h-7)}
 }
 function tooltip(event){
  const base=results.A||results.B;if(!base)return;
  const rect=$('aChart').getBoundingClientRect(),ratio=(event.clientX-rect.left-plotLeft)/Math.max(1,rect.width-plotLeft-15),index=Math.max(0,Math.min(base.years,Math.round(ratio*base.years)));
  $('allocationTooltip').textContent=index+'년 · 투자원금 '+M.money(base.rows[index].principal)+['A','B'].map(name=>results[name]?' · '+name+' 가정 자산 '+M.money(results[name].rows[index].asset):'').join('');$('allocationTooltip').hidden=false;
 }
 function exportSheets(){
  const a=calculate(state),b=calculate(state.portfolioB);
  const details=(name,p,r)=>['포트폴리오 '+name,[['ETF','비중 (%)','가정 연수익률 (%)','초기 배분금액 (만원)','월 배분금액 (만원)','데이터 유형'],...p.items.map(i=>[i.ticker,Number(i.weight),Number(i.weight)===0?'미적용 (비중 0%)':Number(i.rate),Math.round(r.initial*Number(i.weight)/100),Math.round(r.monthly*Number(i.weight)/100),'사용자 입력']),[],['조합 가중평균 가정 수익률 (%)',r.average],['적용 가정 연수익률 (%)',r.rate],['초기 투자금 (만원)',Math.round(r.initial)],['월 추가 투자금 (만원)',Math.round(r.monthly)],['투자 기간 (년)',r.years]]];
  return [['요약',[
   ['서비스','돈굴리는아빠 LAB FREE v1.2.3 · 포트폴리오 A/B 가정 비교'],['주의','사용자 입력 가정값이며 실제 과거 성과 또는 미래 수익을 의미하지 않습니다.'],['초기 투자금 (만원)',Math.round(a.initial)],['월 추가 투자금 (만원)',Math.round(a.monthly)],['기간 (년)',a.years],['누적 투자원금 (만원)',Math.round(a.principal)],['항목','A','B'],['조합 가중평균 가정 수익률 (%)',a.average,b.average],['적용 가정 연수익률 (%)',a.rate,b.rate],['종료 가정 자산 (만원)',Math.round(a.asset),Math.round(b.asset)],['원금 대비 가정 수익 (만원)',Math.round(a.profit),Math.round(b.profit)],['최종 자산 차이 B − A (만원)',Math.round(b.asset)-Math.round(a.asset)],['계산 조건','동일 원금·월말 적립·월 유효 복리·세금/수수료/환율 미반영']
  ]],['연도별 결과',[['연차','누적 투자원금 (만원)','A 가정 자산 (만원)','A 가정 수익 (만원)','B 가정 자산 (만원)','B 가정 수익 (만원)','B − A (만원)'],...a.rows.map((r,i)=>[r.year,Math.round(r.principal),Math.round(r.asset),Math.round(r.profit),Math.round(b.rows[i].asset),Math.round(b.rows[i].profit),Math.round(b.rows[i].asset)-Math.round(r.asset)])]],details('A',state,a),details('B',state.portfolioB,b)];
 }
 $('etfSearch').addEventListener('input',search);$('etfTarget').value=state.target;
 $('etfTarget').addEventListener('change',()=>{state.target=$('etfTarget').value==='B'?'B':'A';save();search()});
 $('openEtfPerformance').addEventListener('click',openPerformance);$('closeEtfPerformance').addEventListener('click',()=>{$('etfPerformanceDialog').close();$('openEtfPerformance').focus()});
 ['initial','monthly','years'].forEach(k=>{const id={initial:'aInitial',monthly:'aMonthly',years:'aYears'}[k];if(k!=='years'){M.bindMoney($(id));$(id).value=M.formatInput(state[k])}else $(id).value=state[k];$(id).addEventListener('input',()=>{state[k]=$(id).value;save();render()})});
 ['', 'B'].forEach(suffix=>{
  const p=profile(suffix);$('aAssumedRate'+suffix).value=p.assumedRate;$('aUseAverage'+suffix).checked=p.useAverage;
  $('aAssumedRate'+suffix).addEventListener('input',()=>{p.assumedRate=$('aAssumedRate'+suffix).value;save();render()});
  $('aUseAverage'+suffix).addEventListener('change',()=>{const enabled=$('aUseAverage'+suffix).checked;if(!enabled)p.assumedRate=$('aAssumedRate'+suffix).value;p.useAverage=enabled;save();render()});
 });
 $('aCalculate').addEventListener('click',render);$('aChart').addEventListener('mousemove',tooltip);$('aChart').addEventListener('pointerdown',tooltip);$('aChart').addEventListener('mouseleave',()=>{$('allocationTooltip').hidden=true});
 $('resetAllocation').addEventListener('click',()=>{
  if(!window.confirm('자산배분 A·B와 공통 투자 조건을 초기화할까요? 다른 메뉴는 유지됩니다.'))return;
  state.items=[];state.useAverage=true;state.assumedRate='';Object.assign(state.portfolioB,{items:[],useAverage:true,assumedRate:''});
  state.initial='1000';state.monthly='10';state.years='10';state.target='A';storageError='';
  $('aInitial').value=M.formatInput(state.initial);$('aMonthly').value=M.formatInput(state.monthly);$('aYears').value=state.years;
  $('aUseAverage').checked=true;$('aUseAverageB').checked=true;$('etfTarget').value='A';$('etfSearch').value='';
  save();rows();rows('B');search();render();
 });
 rows();rows('B');search();render();return Object.freeze({render,exportSheets});
})();

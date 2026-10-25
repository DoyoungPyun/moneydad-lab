'use strict';
/* Original hypothetical-value calculators only: no external API, remote script, fonts or tracking. */
const $=id=>document.getElementById(id),ids=['dInitial','dMonthly','dYears','dRateA','dRateB','rAge','rRetire','rEnd','rAsset','rSave','rSpend','rReturn','rInflation'];
const portfolioDefaults=[
 {name:'VOO',amount:'10000'},
 {name:'QQQ',amount:'5000'},
 {name:'SCHD',amount:'5000'},
 {name:'SGOV',amount:'4000'},
 {name:'GLD',amount:'1000'}
];
let portfolio=portfolioDefaults.map(item=>({...item})),portfolioIsExample=true;
const menuDefaults=Object.fromEntries(ids.map(id=>[id,$(id).value]));
['dInitial','dMonthly','rAsset','rSave','rSpend'].forEach(id=>MoneyDadCore.bindMoney($(id)));
const won=MoneyDadCore.money;
const percent=n=>Number.isFinite(n)?n.toFixed(1).replace(/^-0\.0$/,'0.0')+'%':'—';
const number=(id,min,max)=>MoneyDadCore.numeric($(id).value,inputLabels[id]||'입력값',min,max);
const inputLabels={dInitial:'초기 투자금',dMonthly:'월 적립금',dYears:'투자 기간',dRateA:'A 가정 연수익률',dRateB:'B 가정 연수익률',rAge:'현재 나이',rRetire:'은퇴 나이',rEnd:'계획 종료 나이',rAsset:'현재 금융자산',rSave:'은퇴 전 월 저축',rSpend:'현재 가치 월 생활비',rReturn:'연 기대수익률',rInflation:'연 물가상승률'};
const storeKey='moneydad-free-1-inputs';
try{
 const saved=JSON.parse(localStorage.getItem(storeKey)||'{}');
 ids.forEach(id=>{if(typeof saved[id]==='string'&&saved[id].length<32)$(id).value=saved[id]});
 if(Array.isArray(saved.portfolio)&&saved.portfolio.every(item=>item&&typeof item.name==='string'&&item.name.length<=40&&typeof item.amount==='string'&&item.amount.length<32)){
  portfolio=saved.portfolio.map(({name,amount})=>({name,amount}));portfolioIsExample=saved.portfolioIsExample===true;
 }else{
  const legacy=[['pStock','주식·ETF','20000'],['pBond','채권','5000'],['pCash','현금·예금','10000'],['pOther','기타 자산','5000']];
  if(legacy.some(([id])=>typeof saved[id]==='string')){portfolio=legacy.map(([id,name,amount])=>({name,amount:typeof saved[id]==='string'&&saved[id].length<32?saved[id]:amount}));portfolioIsExample=false;}
 }
}catch(e){}
function save(){try{localStorage.setItem(storeKey,JSON.stringify({...Object.fromEntries(ids.map(id=>[id,$(id).value])),portfolio,portfolioIsExample,schemaVersion:2,amountUnit:'MANWON'}))}catch(e){}}
function renderPortfolioFields(){
 const container=$('portfolioFields');container.replaceChildren();
 portfolio.forEach((item,index)=>{
  const row=document.createElement('div');row.className='portfolio-row';
  const addField=(caption,control)=>{const label=document.createElement('label');label.textContent=caption;label.append(control);row.append(label)};
  const name=document.createElement('input');name.type='text';name.className='portfolio-name';name.maxLength=40;name.value=item.name;name.placeholder='예: 국내 ETF';
  name.addEventListener('input',()=>{item.name=name.value;portfolioIsExample=false;save();dashboard()});addField('ETF명',name);
  const amount=document.createElement('input');amount.type='number';amount.min='0';amount.max='1000000000000';amount.step='any';amount.value=item.amount;
  amount.addEventListener('input',()=>{item.amount=amount.value;portfolioIsExample=false;save();dashboard()});addField('금액 (만원)',amount);MoneyDadCore.bindMoney(amount);
  const remove=document.createElement('button');remove.type='button';remove.className='portfolio-remove';remove.textContent='삭제';remove.setAttribute('aria-label',(item.name||'자산')+' 항목 삭제');
  remove.addEventListener('click',()=>{portfolio.splice(index,1);renderPortfolioFields();portfolioIsExample=false;save();dashboard();const target=$('portfolioFields').querySelectorAll('.portfolio-remove');(target[Math.min(index,target.length-1)]||$('addPortfolio')).focus()});row.append(remove);container.append(row);
 });
 if(!portfolio.length){const empty=document.createElement('p');empty.className='fine';empty.textContent='자산 추가 버튼으로 첫 자산을 입력해 주세요.';container.append(empty)}
}
function portfolioValues(){return portfolio.map(item=>{
 if(!item.name.trim())throw Error('ETF명을 입력해 주세요.');
 const value=MoneyDadCore.numeric(item.amount,'금액 (만원)',0,1e12);
 return value;
})}
function plot(id,series){const cv=$(id),ctx=cv.getContext('2d'),rect=cv.getBoundingClientRect();if(!rect.width||!rect.height)return;const dpr=Math.min(window.devicePixelRatio||1,2),w=rect.width,h=rect.height;cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.font='12px sans-serif';const all=series.flatMap(s=>s.values).filter(Number.isFinite),max=Math.max(1,...all)*1.08;const L=Math.min(w*.45,Math.max(56,ctx.measureText(Math.round(max).toLocaleString('ko-KR')).width+12)),R=12,T=42,B=32;for(let i=0;i<=4;i++){const y=T+(h-T-B)*(1-i/4);ctx.strokeStyle='#31425c';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();ctx.fillStyle='#a6b5cc';ctx.textAlign='right';ctx.fillText(Math.round(max*i/4).toLocaleString('ko-KR'),L-7,y+4)}const n=Math.max(...series.map(s=>s.values.length));const xp=i=>L+(w-L-R)*i/Math.max(1,n-1),yp=v=>T+(h-T-B)*(1-v/max);series.forEach(s=>{ctx.strokeStyle=s.color;ctx.lineWidth=2.5;ctx.beginPath();s.values.forEach((v,i)=>i?ctx.lineTo(xp(i),yp(v)):ctx.moveTo(xp(i),yp(v)));ctx.stroke()});ctx.fillStyle='#aebcd1';ctx.textAlign='center';const steps=Math.min(5,n-1);for(let i=0;i<=steps;i++){const idx=Math.round(i*(n-1)/steps);ctx.fillText(idx+'년',xp(idx),h-8)}let xx=8,legendY=12;series.forEach(s=>{const width=ctx.measureText(s.name).width+35;if(xx+width>w-8){xx=8;legendY+=16}ctx.fillStyle=s.color;ctx.fillRect(xx,legendY-4,12,4);ctx.fillStyle='#cbd7e8';ctx.textAlign='left';ctx.fillText(s.name,xx+17,legendY);xx+=width})}
const colors=['#5ee3af','#6dbafc','#bb9aff','#ffb873'];
function updatePortfolioLabels(vals,labels,total){
 const pie=$('pie');
 pie.querySelectorAll('.pie-label').forEach(label=>label.remove());
 pie.setAttribute('aria-label','자산 비중 파이차트: '+labels.map((name,i)=>name+' '+percent(total?vals[i]/total*100:0)).join(', '));
 const size=Math.max(230,Math.ceil(vals.filter(value=>value>0).length/2)*42+60);
 pie.style.width=size+'px';pie.style.height=size+'px';
 if(!total)return;
 const gap=38/size*100;
 let start=0;
 const points=vals.map((value,i)=>{
  const share=value/total,angle=(start+share/2)*2*Math.PI;start+=share;
  return {i,share,x:50+40*Math.sin(angle),y:50-40*Math.cos(angle)};
 }).filter(point=>point.share>0);
 // Keep adjacent labels readable even when one slice is very small.
 [false,true].forEach(right=>{
  const side=points.filter(point=>(point.x>=50)===right).sort((a,b)=>a.y-b.y);
  side.forEach((point,i)=>{point.y=Math.max(10,point.y,i?side[i-1].y+gap:10)});
  for(let i=side.length-1;i>=0;i--)side[i].y=Math.min(side[i].y,i===side.length-1?90:side[i+1].y-gap);
 });
 points.forEach(point=>{
  const label=document.createElement('span');label.className='pie-label';
  label.style.left=point.x+'%';label.style.top=point.y+'%';
  label.textContent=labels[point.i]+'\n'+percent(point.share*100);
  label.setAttribute('aria-hidden','true');pie.append(label);
 });
}
function portfolioColor(i){return i<colors.length?colors[i]:`hsl(${(i*137.508)%360} 70% 70%)`}
function dashboard(){$('portfolioExample').hidden=!portfolioIsExample;try{
 const vals=portfolioValues(),total=MoneyDadCore.finite(vals.reduce((a,b)=>a+b,0)),labels=portfolio.map(item=>item.name.trim());
 $('portfolioMessage').textContent='';$('totalAsset').textContent=won(total);
 let pos=0;const sections=vals.map((value,i)=>{const end=pos+value/total*100;const section=`${portfolioColor(i)} ${pos}% ${end}%`;pos=end;return section});
 $('pie').style.background=total?'conic-gradient('+sections.join(',')+')':'#334155';
 $('pieCenter').textContent=total?(total>=10000?(total/10000).toFixed(2)+'억원':won(total)):'0만원';
 updatePortfolioLabels(vals,labels,total);
 const legend=$('legend');legend.replaceChildren();
 labels.forEach((name,i)=>{const row=document.createElement('div');row.className='legend-item';const dot=document.createElement('span');dot.className='dot';dot.style.background=portfolioColor(i);const title=document.createElement('span');title.textContent=name;const share=document.createElement('b');share.textContent=percent(total?vals[i]/total*100:0);row.append(dot,title,share);legend.append(row)});
 }catch(e){
 $('portfolioMessage').textContent=e.message;
 ['totalAsset','pieCenter'].forEach(id=>$(id).textContent='—');
 $('pie').style.background='#334155';updatePortfolioLabels([],[],0);$('legend').replaceChildren();
 }}
function future(initial,monthly,years,rate){return MoneyDadCore.future(initial,monthly,years,rate)}
function dca(){
 const summaryIds=['dSummaryPlan','dSummaryRateA','dSummaryRateB','dSummaryFinalA','dSummaryFinalB','dSummaryProfitA','dSummaryProfitB','dSummaryTotalA','dSummaryTotalB','dSummaryDifference'];
 try{
  const p=number('dInitial',0,1e12),m=number('dMonthly',0,1e10),y=number('dYears',1,50),a=number('dRateA',-99,100),b=number('dRateB',-99,100);
  if(!Number.isInteger(y))throw Error('기간은 정수 년도로 입력하세요.');
  const sA=future(p,m,y,a),sB=future(p,m,y,b),principal=p+m*y*12,finalA=sA.at(-1),finalB=sB.at(-1);
  $('dPrincipal').textContent=won(principal);$('dResultA').textContent=won(finalA);$('dResultB').textContent=won(finalB);
  $('dSummaryPlan').textContent=`초기 ${won(p)}에 매월 ${won(m)}씩 ${y}년간 적립하면 총 납입 원금은 ${won(principal)}입니다.`;
  ['A','B'].forEach((key,i)=>{const final=i?finalB:finalA;$('dSummaryRate'+key).textContent=percent(i?b:a);$('dSummaryFinal'+key).textContent=won(final);$('dSummaryProfit'+key).textContent=won(final-principal);$('dSummaryTotal'+key).textContent=principal?percent((final-principal)/principal*100):'—'});
  const difference=finalB-finalA;
  $('dSummaryDifference').textContent=Math.abs(difference)<0.5?'두 시나리오의 최종 자산이 같습니다 (만원 단위 반올림).':`시나리오 ${difference>0?'B':'A'}의 최종 자산이 ${difference>0?'A':'B'}보다 ${won(Math.abs(difference))} 더 많습니다.`;
  plot('dChart',[{name:'시나리오 A',values:sA,color:colors[0]},{name:'시나리오 B',values:sB,color:colors[1]},{name:'납입 원금',values:Array.from({length:y+1},(_,i)=>p+m*i*12),color:colors[3]}]);
 }catch(e){
  ['dPrincipal','dResultA','dResultB',...summaryIds].forEach(id=>$(id).textContent='—');
  $('dSummaryPlan').textContent=e.message;
  const chart=$('dChart');chart.getContext('2d').clearRect(0,0,chart.width,chart.height);
 }
}
function allocation(){AllocationUI.render()}
function updateRetirementSummary(result,error){
 const rows=$('rSummaryRows');rows.replaceChildren();
 if(!result){$('rSummaryPlan').textContent=error||'은퇴 가정 입력을 확인해 주세요.';$('rSummaryOutcome').textContent='—';return}
 const {age,ret,end,save,spend,rate,infl,atRet,bal,fail,depletion,needAtRet}=result;
 $('rSummaryPlan').textContent=`현재 ${age}세에서 ${ret}세 은퇴, ${end}세까지의 계획입니다. 은퇴 전 매월 ${won(save)} 저축, 현재 가치 월 생활비 ${won(spend)}, 연 기대수익률 ${percent(rate)}와 물가상승률 ${percent(infl)}를 적용했습니다.`;
 const expense=spend*Math.pow(1+infl/100,ret-age);
 [['은퇴 시점 추정자산',won(atRet)],['계획 종료 시점 잔액',won(bal)],['생활비 부족 최초 시점',fail===null?'계획 종료까지 없음':fail.toFixed(1)+'세'],['최초 자산 고갈 시점',depletion===null?'계획 종료까지 없음':depletion.toFixed(1)+'세'],['은퇴 시점 월 생활비 (물가 반영)',won(expense)],['4% 기준 필요자산 (은퇴 시점)',won(needAtRet)],['4% 기준 필요자산 대비 차이',won(atRet-needAtRet)]].forEach(([label,value])=>{
  const row=document.createElement('tr'),heading=document.createElement('th'),cell=document.createElement('td');heading.scope='row';heading.textContent=label;cell.textContent=value;row.append(heading,cell);rows.append(row);
 });
 $('rSummaryOutcome').textContent=fail===null?`설정한 가정에서는 ${end}세까지 생활비 부족이 발생하지 않습니다.`:`설정한 가정에서는 ${fail.toFixed(1)}세에 생활비 부족이 처음 발생합니다.`;
}
function readRetirement(){return MoneyDadCore.retirement({age:$('rAge').value,ret:$('rRetire').value,end:$('rEnd').value,initial:$('rAsset').value,save:$('rSave').value,spend:$('rSpend').value,rate:$('rReturn').value,infl:$('rInflation').value})}
function retirement(){
 try{
  const result=readRetirement();
  $('rAtRetire').textContent=won(result.atRet);$('rFinal').textContent=won(result.bal);$('rFail').textContent=result.fail===null?'종료까지 없음':result.fail.toFixed(1)+'세';$('rGoal').textContent=won(result.needAtRet);$('rMessage').textContent='';
  updateRetirementSummary(result);plot('rChart',[{name:'계획 자산 (가정)',values:result.rows.map(row=>row.asset),color:colors[0]}]);
 }catch(e){$('rMessage').textContent=e.message;['rAtRetire','rFinal','rFail','rGoal'].forEach(id=>$(id).textContent='—');updateRetirementSummary(null,e.message);const chart=$('rChart');chart.getContext('2d').clearRect(0,0,chart.width,chart.height)}
}
function resetMenu(tab){
 if(!window.confirm('이 메뉴의 입력값을 기본 예시로 초기화할까요? 다른 메뉴의 입력은 유지됩니다.'))return;
 const keys=tab==='dca'?ids.filter(id=>id.startsWith('d')):ids.filter(id=>id.startsWith('r'));
 keys.forEach(id=>$(id).value=menuDefaults[id]);
 ['dInitial','dMonthly','rAsset','rSave','rSpend'].filter(id=>keys.includes(id)).forEach(id=>$(id).value=MoneyDadCore.formatInput($(id).value));
 save();render[tab]();
}
const render={dashboard,dca,allocation,retirement,feedback:()=>FeedbackUI.open()};let current='dashboard';function switchTab(id){current=id;document.querySelectorAll('.tab').forEach(btn=>{const on=btn.dataset.tab===id;btn.classList.toggle('active',on);btn.setAttribute('aria-selected',String(on))});document.querySelectorAll('.view').forEach(e=>e.classList.toggle('active',e.id===id));render[id]();window.scrollTo(0,0)}document.querySelectorAll('.tab').forEach(btn=>btn.addEventListener('click',()=>switchTab(btn.dataset.tab)));ids.forEach(id=>$(id).addEventListener('input',()=>{save();render[current]()}));$('addPortfolio').onclick=()=>{portfolioIsExample=false;portfolio.push({name:'새 ETF',amount:'0'});renderPortfolioFields();save();dashboard();const inputs=$('portfolioFields').querySelectorAll('.portfolio-name');inputs[inputs.length-1].focus();inputs[inputs.length-1].select()};
$('resetPortfolio').onclick=()=>{if(!window.confirm('대시보드 입력을 기본 예시로 초기화할까요?'))return;portfolio=portfolioDefaults.map(item=>({...item}));portfolioIsExample=true;renderPortfolioFields();save();dashboard()};
$('resetDca').onclick=()=>resetMenu('dca');$('resetRetirement').onclick=()=>resetMenu('retirement');
['dInitial','dMonthly','rAsset','rSave','rSpend'].forEach(id=>$(id).value=MoneyDadCore.formatInput($(id).value));
renderPortfolioFields();
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>render[current](),100)});switchTab(typeof location!=='undefined'&&location.hash==='#feedback'?'feedback':'dashboard');

/* Daily quotations: short original-language paraphrases, not unverified verbatim citations. */
const quotationBank=[
 ['장기 투자에서 가장 중요한 것은 시장을 예측하는 능력보다 원칙을 지키는 습관입니다.','장기 투자 원칙'],
 ['분산은 단 하나의 예측에 모든 미래를 맡기지 않는 방법입니다.','분산 투자 원칙'],
 ['높은 수익률을 약속하는 숫자보다 감당할 수 있는 위험을 먼저 확인하세요.','위험 관리 원칙'],
 ['복리는 수익률뿐 아니라 시간을 투자할 때 더 큰 힘을 발휘합니다.','복리 투자 원칙'],
 ['시장의 하루보다 나의 투자 기간을 더 길게 바라보세요.','장기 투자 원칙'],
 ['과거의 수익률은 참고자료일 뿐 내일의 약속이 아닙니다.','투자 유의사항'],
 ['매달 꾸준히 투자하는 계획은 매일 완벽한 시점을 찾는 계획보다 실행하기 쉽습니다.','적립식 투자 원칙'],
 ['은퇴 준비의 핵심은 목표 수익률만큼 생활비와 인출 계획에도 있습니다.','은퇴 설계 원칙'],
 ['미래를 하나의 숫자로 단정하지 말고 여러 가능성을 비교해 보세요.','시나리오 분석 원칙'],
 ['좋은 투자 계획은 예상보다 나쁜 상황에서도 계속 실행할 수 있어야 합니다.','투자 계획 원칙'],
 ['투자 결과를 바꾸기 전에 먼저 계산에 사용한 가정을 확인하세요.','데이터 해석 원칙'],
 ['자산배분은 무엇을 살지뿐 아니라 얼마나 보유할지를 정하는 일입니다.','자산배분 원칙']
];
function showDailyQuote(){const now=new Date(),d=new Date(now.getFullYear(),now.getMonth(),now.getDate()),day=Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000);const q=quotationBank[((day%quotationBank.length)+quotationBank.length)%quotationBank.length];$('dailyQuote').textContent=q[0];$('quoteAuthor').textContent='— '+q[1]}
/* Standards-compliant, dependency-free Excel .xlsx (OOXML ZIP store). No network or third-party libraries. */
const xmlEscape=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
function addWorkbookMetadata(files){
 files[0][1]=files[0][1].replace('</Types>','<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>');
 files[1][1]=files[1][1].replace('</Relationships>','<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>');
 const title=xmlEscape('돈굴리는아빠 LAB '+MoneyDadCore.VERSION);
 files.push(['docProps/core.xml','<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>'+title+'</dc:title><dc:description>사용자 입력 기반 가정 시뮬레이션 · 금액 단위 만원</dc:description><cp:version>1.2.3</cp:version></cp:coreProperties>']);
 files.push(['docProps/app.xml','<?xml version="1.0" encoding="UTF-8"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>'+title+'</Application></Properties>']);
}
function colName(i){let str='';for(i++;i;i=Math.floor((i-1)/26))str=String.fromCharCode(65+(i-1)%26)+str;return str}
function sheetXML(rows){let out='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="1" width="31" customWidth="1"/><col min="2" max="6" width="23" customWidth="1"/></cols><sheetData>';rows.forEach((row,i)=>{out+=`<row r="${i+1}">`;row.forEach((v,j)=>{if(v===null||v===undefined||v==='')return;const ref=colName(j)+(i+1);if(typeof v==='number'&&Number.isFinite(v))out+=`<c r="${ref}"><v>${v}</v></c>`;else out+=`<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(v)}</t></is></c>`});out+='</row>'});return out+'</sheetData></worksheet>'}
const enc=new TextEncoder();const le16=(a,v)=>{a.push(v&255,(v>>>8)&255)},le32=(a,v)=>{a.push(v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255)};
const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n>>>0});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0}
function zipStore(files){const pieces=[],central=[];let offset=0;for(const [filename,data] of files){const name=enc.encode(filename),body=enc.encode(data),crc=crc32(body),local=[];le32(local,0x04034b50);le16(local,20);le16(local,0x0800);le16(local,0);le16(local,0);le16(local,0);le32(local,crc);le32(local,body.length);le32(local,body.length);le16(local,name.length);le16(local,0);pieces.push(new Uint8Array(local),name,body);const cd=[];le32(cd,0x02014b50);le16(cd,20);le16(cd,20);le16(cd,0x0800);le16(cd,0);le16(cd,0);le16(cd,0);le32(cd,crc);le32(cd,body.length);le32(cd,body.length);le16(cd,name.length);le16(cd,0);le16(cd,0);le16(cd,0);le16(cd,0);le32(cd,0);le32(cd,offset);central.push(new Uint8Array(cd),name);offset+=local.length+name.length+body.length}const cdlen=central.reduce((a,b)=>a+b.length,0);const end=[];le32(end,0x06054b50);le16(end,0);le16(end,0);le16(end,files.length);le16(end,files.length);le32(end,cdlen);le32(end,offset);le16(end,0);return new Blob([...pieces,...central,new Uint8Array(end)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
function makeXlsx(sheets){const files=[['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')+'</Types>'],['_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],['xl/workbook.xml','<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheets.map((s,i)=>`<sheet name="${xmlEscape(s[0])}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')+'</sheets></workbook>'],['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')+'</Relationships>']];addWorkbookMetadata(files);sheets.forEach((s,i)=>files.push([`xl/worksheets/sheet${i+1}.xml`,sheetXML(s[1])]));return zipStore(files)}
function buildExport(tab){const stamped=[['서비스','돈굴리는아빠 LAB FREE v1.2.3'],['유형','사용자 입력 기반 가상 시나리오'],['내보낸 날짜',new Date().toLocaleString('ko-KR')],['주의','실제 금융시장 수익률이 아니며 세금·수수료는 계산 모델에 반영되지 않을 수 있습니다.'],[]];const inp=id=>$(id).value;const val=(id,min,max)=>number(id,min,max);let params=[],summary=[],times=[];
 if(tab==='dashboard'){const names=portfolio.map(item=>item.name.trim()),v=portfolioValues(),total=MoneyDadCore.finite(v.reduce((a,b)=>a+b,0));params=names.map((name,i)=>[name+' (만원)',v[i]]);summary=[['총 금융자산 (만원)',total]];times=[['ETF명','금액 (만원)','비중 (%)'],...names.map((name,i)=>[name,v[i],total?v[i]/total*100:0])]}
 else if(tab==='dca'){const p=val('dInitial',0,1e12),m=val('dMonthly',0,1e10),y=val('dYears',1,50),a=val('dRateA',-99,100),b=val('dRateB',-99,100);if(!Number.isInteger(y))throw Error('투자기간은 정수 년도로 입력하세요.');const A=future(p,m,y,a),B=future(p,m,y,b);params=[['초기 투자금 (만원)',p],['월 적립금 (만원)',m],['투자기간 (년)',y],['A 연수익률 (%)',a],['B 연수익률 (%)',b]];summary=[['총 납입원금 (만원)',p+m*y*12],['A 최종 평가액 (만원)',A.at(-1)],['B 최종 평가액 (만원)',B.at(-1)],['A 가정 수익금 (만원)',A.at(-1)-(p+m*y*12)],['B 가정 수익금 (만원)',B.at(-1)-(p+m*y*12)],['A 총 납입원금 대비 수익률 (%)',p+m*y*12?(A.at(-1)/(p+m*y*12)-1)*100:'산출 불가'],['B 총 납입원금 대비 수익률 (%)',p+m*y*12?(B.at(-1)/(p+m*y*12)-1)*100:'산출 불가']];times=[['연차','총 납입원금 (만원)','A 평가액 (만원)','B 평가액 (만원)'],...A.map((v,i)=>[i,p+m*i*12,v,B[i]])]}
 else if(tab==='allocation'){return AllocationUI.exportSheets()}
 else if(tab==='retirement'){
  const r=readRetirement();
  params=[['현재 나이',r.age],['은퇴 나이',r.ret],['계획 종료 나이',r.end],['현재 금융자산 (만원)',r.initial],['은퇴 전 월 저축 (만원)',r.save],['현재 가치 월 생활비 (만원)',r.spend],['연 기대수익률 (%)',r.rate],['연 물가상승률 (%)',r.infl]];
  summary=[['은퇴 시점 추정자산 (만원)',r.atRet],['계획 종료 잔액 (만원)',r.bal],['생활비 부족 최초 나이',r.fail===null?'발생하지 않음':r.fail],['최초 자산 고갈 나이',r.depletion===null?'발생하지 않음':r.depletion],['4% 기준 필요자산 (만원)',r.needAtRet]];
  times=[['나이','추정 금융자산 (만원)'],...r.rows.map(row=>[row.age,row.asset])];
 }
 const roundMoney=rows=>rows.map(row=>row.map((value,column)=>column>0&&typeof value==='number'&&String(row[0]).includes('(만원)')?Math.round(value):value));
 const moneyColumns=tab==='dca'?[1,2,3]:[1];
 times=times.map(row=>row.map((value,column)=>moneyColumns.includes(column)&&typeof value==='number'?Math.round(value):value));
 return [['요약',[...stamped,['항목','값'],...roundMoney(summary),[],['입력값','설정'],...roundMoney(params)]],['연도별 결과',times]]}
document.querySelectorAll('[data-export]').forEach(btn=>btn.addEventListener('click',()=>{try{const tab=btn.dataset.export,blob=makeXlsx(buildExport(tab)),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`MoneyDad_LAB_FREE_v1.2.3_${tab}_${new Date().toISOString().slice(0,10)}.xlsx`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}catch(e){alert('엑셀 내보내기 실패: '+e.message)}}));
showDailyQuote();

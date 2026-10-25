/* node tests/feedback-ui-tests.js — deterministic DOM/API event tests, no network. */
async function runFeedbackUITests(sources){
 const assert=(ok,label)=>{if(!ok)throw Error(label)},passed=[];
 class Element{
  constructor(tag='div'){this.tag=tag;this.children=[];this.events={};this.value='';this.checked=false;this.hidden=false;this.textContent=''}
  append(...items){this.children.push(...items)} replaceChildren(){this.children=[]}
  addEventListener(name,fn){this.events[name]=fn} focus(){} reset(){}
 }
 function setup(protocol='http:'){
  const nodes=new Map();for(const m of sources['static/index.html'].matchAll(/\bid="([^"]+)"/g))nodes.set(m[1],new Element());
  const doc={getElementById(id){assert(nodes.has(id),'missing '+id);return nodes.get(id)},createElement(tag){return new Element(tag)}};
  const memory=new Map(),storage={getItem(k){return memory.get(k)||null},setItem(k,v){memory.set(k,v)}};
  let items=[],isAdmin=false,next=1;const calls=[];
  async function fetch(path,options){
   calls.push({path,options});let data={},status=200;const body=options.body?JSON.parse(options.body):{};
   if(path==='/api/admin/session')data={admin:isAdmin};
   else if(path.startsWith('/api/requests?page='))data={items:[...items].reverse(),total:items.length,page:1,pageSize:20};
   else if(path==='/api/requests'&&options.method==='POST'){
    const id=next++;items.push({id,nickname:body.nickname,title:body.title,message:body.message,created_at:'2026-10-24T00:00:00Z',reply:'',replied_at:''});data={id,deleteToken:'test-delete-secret-'+id};status=201;
   }else if(path==='/api/admin/login'){
    if(body.password==='operator-password'){isAdmin=true;data={admin:true}}else{status=401;data={error:'비밀번호 오류'}}
   }else if(path==='/api/admin/logout'){isAdmin=false;data={admin:false}}
   else if(path.endsWith('/reply')){
    if(!isAdmin){status=401;data={error:'운영자 인증 필요'}}else{const item=items.find(i=>i.id===Number(path.split('/')[3]));item.reply=body.reply;item.replied_at='2026-10-24T01:00:00Z';data={ok:true}}
   }else if(options.method==='DELETE'){items=items.filter(i=>i.id!==Number(path.split('/')[3]));data={ok:true}}
   return {ok:status<400,status,json:async()=>data};
  }
  const Controller=class{constructor(){this.signal={}}abort(){}};
  const ui=new Function('document','localStorage','location','fetch','AbortController','setTimeout','clearTimeout','window',sources['static/feedback.js']+';return FeedbackUI;')(doc,storage,{protocol},fetch,Controller,()=>1,()=>{},{confirm:()=>true});
  const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
  return {nodes,storage,calls,ui,tick,$:id=>doc.getElementById(id),getItems:()=>items};
 }
 const e=setup(),$=e.$,submit=()=>({preventDefault(){}});
 e.ui.open();await e.tick();assert($('feedbackList').children[0].textContent.includes('아직 등록'),'empty list');passed.push('anonymous list loads from server');
 $('feedbackNickname').value='테스트 별명';$('feedbackTitle').value='<img src=x onerror=alert(1)>';$('feedbackContent').value='요청 내용';$('feedbackConsent').checked=true;
 await $('feedbackForm').events.submit(submit());assert(e.getItems().length===1,'created');
 const post=e.calls.find(c=>c.path==='/api/requests');assert(post.options.headers['X-MoneyDad-Request']==='1','same-origin header');
 assert(JSON.parse(post.options.body).publicConsent,'public consent');
 const card=$('feedbackList').children[0];assert(card.children[0].children[0].textContent==='<img src=x onerror=alert(1)>','safe text rendering');assert(card.children.at(-1).textContent==='내 요청 삭제','author delete');passed.push('anonymous registration, safe text, author deletion token');
 $('feedbackPassword').value='operator-password';await $('feedbackAdminLogin').events.submit(submit());
 assert($('feedbackAdminLogin').hidden&&!$('feedbackAdminLogout').hidden,'operator view');assert($('feedbackPassword').value==='','password cleared');
 const replyForm=$('feedbackList').children[0].children.find(c=>c.className==='feedback-reply-form');assert(replyForm,'reply form');replyForm.children[0].children[0].value='운영자 답변';await replyForm.events.submit(submit());
 assert(e.getItems()[0].reply==='운영자 답변','reply saved');assert($('feedbackList').children[0].children.some(c=>c.className==='feedback-reply'),'reply displayed');passed.push('operator authentication and reply');
 await $('feedbackAdminLogout').events.click();assert(!$('feedbackAdminLogin').hidden,'logged out');assert(!$('feedbackList').children[0].children.some(c=>c.className==='feedback-reply-form'),'no public reply form');
 assert(!e.storage.getItem('moneydad-feedback-delete-tokens').includes('operator-password'),'no password stored');passed.push('logout hides reply management, no password storage');
 await $('feedbackList').children[0].children.at(-1).events.click();assert(e.getItems().length===0,'author delete after logout');passed.push('author can delete own post without login');
 const offline=setup('file:');offline.ui.open();await offline.tick();assert(offline.$('feedbackMessage').textContent.includes('실행하기.bat'),'file mode instruction');assert(offline.calls.length===0,'no fake local posts');passed.push('static-file mode explains server requirement');
 return passed;
}
if(typeof module!=='undefined'&&module.exports){
 const fs=require('node:fs'),path=require('node:path'),sources={};['static/index.html','static/feedback.js'].forEach(p=>sources[p]=fs.readFileSync(path.join(__dirname,'..',p),'utf8'));
 runFeedbackUITests(sources).then(p=>console.log(p.map(n=>'PASS '+n).join('\n'))).catch(e=>{console.error(e);process.exitCode=1});
}

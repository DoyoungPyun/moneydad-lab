'use strict';
const FeedbackUI=(()=>{
 const $=id=>document.getElementById(id),tokenKey='moneydad-feedback-delete-tokens';
 let admin=false,page=1,total=0,loaded=false,loading=false,tokens={},lastItems=[],retentionDays=0;
 try{const saved=JSON.parse(localStorage.getItem(tokenKey)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))tokens=saved}catch(e){}
 function node(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el}
 function message(text){$('feedbackMessage').textContent=text}
 async function api(path,method='GET',body){
  if(location.protocol==='file:')throw Error('게시판은 실행하기.bat으로 서버를 실행한 뒤 이용해 주세요.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:body?{'Content-Type':'application/json','X-MoneyDad-Request':'1'}:{},body:body?JSON.stringify(body):undefined});
   const data=await response.json().catch(()=>{throw Error('게시판 서버를 사용할 수 없습니다. 실행하기.bat으로 실행해 주세요.')});
   if(!response.ok){if(response.status===401){admin=false;authView();render(lastItems)}throw Error(data.error||'요청 처리에 실패했습니다.')}
   return data;
  }catch(error){if(error instanceof TypeError||error.name==='AbortError')throw Error('서버에 연결할 수 없습니다. 실행 상태를 확인하고 다시 시도해 주세요.');throw error}
  finally{clearTimeout(timer)}
 }
 function saveTokens(){try{localStorage.setItem(tokenKey,JSON.stringify(tokens));return true}catch(e){return false}}
 const date=text=>new Date(text).toLocaleString('ko-KR');
 function authView(){
  $('feedbackCleanup').hidden=!admin||!retentionDays;
  $('feedbackRetention').textContent=admin?(retentionDays?'설정된 보유 기간'+': '+retentionDays+'일 · 정리 시 게시글과 답변을 함께 삭제합니다.':'보유 기간 미설정 · 자동 삭제하지 않습니다.'):'';
  $('feedbackAdminLogin').hidden=admin;$('feedbackAdminLogout').hidden=!admin;
  $('feedbackAdminState').textContent=admin?'운영자로 접속 중 · 답변 및 글 삭제 가능':'운영자만 답변할 수 있습니다.';
 }
 async function refresh(){
  if(loading)return;loading=true;$('feedbackRefresh').disabled=true;message('요청사항을 불러오는 중입니다.');
  try{
   const [session,data]=await Promise.all([api('/api/admin/session'),api('/api/requests?page='+page)]);
   admin=session.admin===true;retentionDays=Number(session.retentionDays)||0;total=data.total;
   if(page>1&&!data.items.length&&total){page=Math.ceil(total/data.pageSize);loading=false;return refresh()}
   authView();render(data.items);loaded=true;message('');
  }catch(error){message(error.message)}
  finally{loading=false;$('feedbackRefresh').disabled=false}
 }
 function render(items){
  lastItems=items;
  const list=$('feedbackList');list.replaceChildren();
  if(!items.length)list.append(node('p','아직 등록된 요청이 없습니다. 첫 의견을 남겨 주세요.','fine'));
  items.forEach(item=>{
   const card=node('article',undefined,'feedback-item'),header=node('div',undefined,'feedback-item-head');
   header.append(node('h3',item.title),node('span',item.reply?'답변 완료':'접수됨','pill'));
   card.append(header,node('p',item.nickname+' · '+date(item.created_at),'feedback-meta'),node('p',item.message,'feedback-content'));
   if(item.reply){const reply=node('div',undefined,'feedback-reply');reply.append(node('strong','운영자 답변'),node('p',item.reply,'feedback-content'),node('small',date(item.replied_at)));card.append(reply)}
   if(admin){
    const form=node('form',undefined,'feedback-reply-form'),label=node('label','운영자 답변'),text=node('textarea'),button=node('button',item.reply?'답변 수정':'답변 등록','primary');
    text.required=true;text.maxLength=4000;text.rows=3;text.value=item.reply;label.append(text);button.type='submit';form.append(label,button);
    form.addEventListener('submit',async event=>{event.preventDefault();button.disabled=true;try{await api('/api/requests/'+item.id+'/reply','PUT',{reply:text.value});await refresh();message('답변을 저장했습니다.')}catch(error){message(error.message)}finally{button.disabled=false}});card.append(form);
   }
   if(admin||typeof tokens[item.id]==='string'){
    const button=node('button',admin?'글 삭제':'내 요청 삭제','portfolio-remove');button.type='button';
    button.addEventListener('click',async()=>{
     if(!window.confirm('이 요청과 운영자 답변을 삭제할까요?'))return;
     button.disabled=true;
     try{await api('/api/requests/'+item.id,'DELETE',{deleteToken:tokens[item.id]||''});delete tokens[item.id];saveTokens();await refresh();message('요청을 삭제했습니다.')}catch(error){message(error.message)}finally{button.disabled=false}
    });card.append(button);
   }
   list.append(card);
  });
  $('feedbackPage').textContent=page+' / '+Math.max(1,Math.ceil(total/20))+' 페이지 · 전체 '+total+'건';
  $('feedbackPrev').disabled=page<=1;$('feedbackNext').disabled=page*20>=total;
 }
 $('feedbackForm').addEventListener('submit',async event=>{
  event.preventDefault();const button=$('feedbackSubmit');button.disabled=true;
  try{
   const data=await api('/api/requests','POST',{nickname:$('feedbackNickname').value,title:$('feedbackTitle').value,message:$('feedbackContent').value,publicConsent:$('feedbackConsent').checked,website:$('feedbackWebsite').value});
   tokens[data.id]=data.deleteToken;const stored=saveTokens();$('feedbackForm').reset();page=1;await refresh();
   message(stored?'요청을 등록했습니다. 이 브라우저에서 내 요청을 삭제할 수 있습니다.':'요청은 등록되었지만 삭제 권한을 브라우저에 저장하지 못했습니다. 삭제가 필요하면 운영자에게 요청해 주세요.');
  }catch(error){message(error.message)}finally{button.disabled=false}
 });
 $('feedbackAdminLogin').addEventListener('submit',async event=>{
  event.preventDefault();const button=$('feedbackLoginButton');button.disabled=true;
  try{await api('/api/admin/login','POST',{password:$('feedbackPassword').value});$('feedbackPassword').value='';await refresh();message('운영자로 접속했습니다.')}catch(error){message(error.message)}finally{button.disabled=false}
 });
 $('feedbackAdminLogout').addEventListener('click',async()=>{try{await api('/api/admin/logout','POST',{});admin=false;authView();await refresh();message('운영자 접속을 종료했습니다.')}catch(error){message(error.message)}});
 $('feedbackCleanup').addEventListener('click',async()=>{
  if(!admin||!retentionDays||!window.confirm(retentionDays+'일이 지난 게시글과 답변을 영구 삭제할까요? 백업 파일은 별도로 관리해야 합니다.'))return;
  const button=$('feedbackCleanup');button.disabled=true;
  try{const result=await api('/api/admin/cleanup','POST',{confirm:true});page=1;await refresh();message(result.deleted+'건을 정리했습니다.')}catch(error){message(error.message)}finally{button.disabled=false}
 });
 $('feedbackRefresh').addEventListener('click',refresh);
 $('feedbackPrev').addEventListener('click',()=>{if(!loading&&page>1){page--;refresh()}});
 $('feedbackNext').addEventListener('click',()=>{if(!loading&&page*20<total){page++;refresh()}});
 authView();
 return Object.freeze({open(){if(!loaded)refresh()}});
})();

import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {getFirestore,doc,getDoc,collection,query,where,onSnapshot,addDoc,updateDoc,deleteDoc,writeBatch,setDoc,serverTimestamp,runTransaction} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
const config={apiKey:'AIzaSyA_JUXsn8_hERRKyRfMV84SExDZgeG4vKw',authDomain:'doctor-ot.firebaseapp.com',projectId:'doctor-ot',storageBucket:'doctor-ot.firebasestorage.app',messagingSenderId:'414133401860',appId:'1:414133401860:web:83abb7f744a19f39acf851',measurementId:'G-PKJ41FXLMR'};
const firebase=initializeApp(config),auth=getAuth(firebase),db=getFirestore(firebase);const $=id=>document.getElementById(id);let user=null,records=[],unsub=null,editing=null;let scheduleUnsub=null,membersUnsub=null,staff=[],scheduleDocs={},isAdmin=false,canManageOT=false,selectedDay="";let allMembers=[], activeMembers=[], selfUnsub=null, authEpoch=0;const otManagerUid='M9ZpMvjcSXPhKhqQ8RA2Xhp9dOO2';const hospital='main';
let canCommunicate=false,leaderConfig=null,leaderLoaded=false,leaderUnsub=null,privateUnsub=null,anonymousUnsub=null,privateRows=[],anonymousRows=[],commEpoch=0,privateEpoch=0,currentTab='schedule';
let privateReady=false,privateMigrating=false;
let leaveContracts={},leaveContractUnsub=null,leaveContractReady=false,leaveScheduleReady=false,leaveMembersReady=false,leaveImportBusy=false,leaveContractError="";
let noticeEpoch=0,noticeUnsub=null,noticeRows=[],noticeEditing=null,noticeReady=false,noticeSaving=false;
const localDate=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};$('date').value=localDate();$('month').value=localDate().slice(0,7);$('scheduleMonth').value=localDate().slice(0,7);selectedDay=localDate();
const fmt=n=>`${Math.floor(n/60)}시간 ${n%60}분`;const error=e=>{$('error').textContent=e?.message||String(e||'')};const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
$('loginForm').onsubmit=async e=>{e.preventDefault();error('');try{await signInWithEmailAndPassword(auth,$('email').value,$('password').value)}catch(ex){error(ex)}};
$('logout').onclick=()=>signOut(auth);$('showJoin').onclick=()=>{$('login').classList.add('hidden');$('join').classList.remove('hidden');error('')};$('month').onchange=render;$('scheduleMonth').onchange=()=>{selectedDay=$('scheduleMonth').value+'-01';renderSchedule()};$('otTab').onclick=()=>switchTab('ot');$('scheduleTab').onclick=()=>switchTab('schedule');$('membersTab').onclick=()=>switchTab('members');$('communicationTab').onclick=()=>switchTab('communication');$('noticesTab').onclick=()=>switchTab('notices');$('openNotices').onclick=()=>switchTab('notices');
// v12: view-only dashboard helpers. Existing Firestore write paths and authorization stay unchanged.
let selectedOTDay='',otReady=false,otReadError='';
const uiIcons={calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',chat:'<path d="M20 11a8 8 0 0 1-8 8H5l1.5-4A8 8 0 1 1 20 11z"/><path d="M9 10h6M9 13h4"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/>',chart:'<path d="M4 19V5M4 19h16M8 15v-4M12 15V7M16 15V9"/>',leave:'<path d="M7 3h10l3 3v15H4V3zM8 12l3 3 5-6"/>',plus:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',members:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5"/>'};
for(const el of document.querySelectorAll('[data-icon]')){const shape=uiIcons[el.dataset.icon];if(!shape)continue;const i=document.createElement('span');i.className='ui-icon';i.setAttribute('aria-hidden','true');i.innerHTML='<svg viewBox="0 0 24 24">'+shape+'</svg>';el.prepend(i)}
for(const b of document.querySelectorAll('[data-month]'))b.onclick=()=>{const input=$(b.dataset.month);const [y,m]=input.value.split('-').map(Number);if(!y||!m)return;const d=new Date(y,m-1+Number(b.dataset.step),1);input.value=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');input.onchange()};
function otElement(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function validOTMonth(month){return /^\d{4}-(0[1-9]|1[0-2])$/.test(month)}
function monthOTRows(month,source){return validOTMonth(month)?source.filter(r=>typeof r.uid==='string'&&typeof r.name==='string'&&typeof r.date==='string'&&r.date.startsWith(month+'-')&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isFinite(r.minutes)&&r.minutes>0).sort((a,b)=>a.date.localeCompare(b.date)):[]}
function groupOT(rows){const sums=new Map();for(const r of rows){const prior=sums.get(r.uid);if(prior)prior.minutes+=r.minutes;else sums.set(r.uid,{uid:r.uid,name:r.name,minutes:r.minutes})}return [...sums.values()].sort((a,b)=>b.minutes-a.minutes||a.name.localeCompare(b.name,'ko')||a.uid.localeCompare(b.uid))}
function otColor(uid){if(staff.some(d=>d.uid===uid))return colorFor(uid);let hash=0;for(const ch of uid)hash=(Math.imul(hash,31)+ch.charCodeAt(0))>>>0;return palette[hash%palette.length]}
function otDot(uid){const dot=otElement('span','ot-dot');dot.style.background=otColor(uid);return dot}
function otLegendRow(g){const el=otElement('span');el.append(otDot(g.uid),document.createTextNode(g.name));return el}
function otResetView(){selectedOTDay='';otReady=false;otReadError='';for(const id of ['total','otCount','otPeople','otDonutTotal'])$(id).textContent='—';$('otDonut').style.background='#e6edf1';for(const id of ['otLegend','otCalendar','entries','ranking'])$(id).replaceChildren();$('otDayTitle').textContent='날짜를 선택해 주세요';$('otCalendarMonth').textContent='';$('otFormStatus').textContent='';$('formTitle').textContent='OT 기록 추가';$('cancel').classList.add('hidden');$('minutes').value=''}
function render(){
 const month=$('month').value;if(!user||!validOTMonth(month))return;
 const rows=monthOTRows(month,records),groups=groupOT(rows),total=groups.reduce((sum,g)=>sum+g.minutes,0);
 const host=$('ranking'),legend=$('otLegend');host.replaceChildren();legend.replaceChildren();
 const loaded=otReady&&!otReadError;
 $('total').textContent=loaded?fmt(total):'—';$('otCount').textContent=loaded?rows.length+'건':'—';$('otPeople').textContent=loaded?groups.length+'명':'—';
 $('otDonutTotal').textContent=loaded?Math.floor(total/60)+'h '+total%60+'m':'—';$('otDonut').setAttribute('aria-label',loaded?'전체 OT '+fmt(total)+', '+groups.map(g=>g.name+' '+Math.round(g.minutes/Math.max(total,1)*100)+'%').join(', '):'OT 기록을 불러오는 중');
 let position=0;const stops=groups.map(g=>{const from=position;position+=g.minutes/total*100;return otColor(g.uid)+' '+from+'% '+Math.min(position,100)+'%'});
 $('otDonut').style.background=loaded&&total?'conic-gradient('+stops.join(',')+')':'#e6edf1';
 if(!loaded||!groups.length)host.append(otElement('p','muted',otReadError?'OT 기록을 불러오지 못했습니다.':!otReady?'OT 기록을 불러오는 중입니다.':'이번 달 OT 기록이 없습니다.'));
 else{const table=otElement('table','ot-table'),head=otElement('thead'),header=otElement('tr'),body=otElement('tbody');for(const [label,cls] of [['원장',''],['OT 시간','num'],['비중','num']])header.append(otElement('th',cls,label));head.append(header);for(const g of groups){const tr=otElement('tr'),name=otElement('td','ot-name');name.append(otDot(g.uid),document.createTextNode(g.name));tr.append(name,otElement('td','num',fmt(g.minutes)),otElement('td','ot-share',Math.round(g.minutes/total*100)+'%'));body.append(tr);legend.append(otLegendRow(g))}table.append(head,body);host.append(table)}
 if(!selectedOTDay.startsWith(month+'-')){const today=localDate();selectedOTDay=today.startsWith(month+'-')?today:rows.at(-1)?.date||month+'-01'}
 $('otCalendarMonth').textContent=month.slice(0,4)+'년 '+Number(month.slice(5))+'월';
 const cal=$('otCalendar');cal.replaceChildren();for(const label of ['일','월','화','수','목','금','토'])cal.append(otElement('div','weekday',label));const [y,m]=month.split('-').map(Number),first=new Date(y,m-1,1).getDay(),last=new Date(y,m,0).getDate();
 for(let i=0;i<first;i++)cal.append(otElement('div','day empty'));
 for(let d=1;d<=last;d++){const date=month+'-'+String(d).padStart(2,'0'),dow=(first+d-1)%7;const b=otElement('button','day'+(date===selectedOTDay?' selected':'')+(dow===0?' sun':dow===6?' sat':''));b.type='button';b.setAttribute('aria-label',date+' OT 기록 보기');b.setAttribute('aria-pressed',String(date===selectedOTDay));b.append(otElement('span','day-number',d));const daily=loaded?groupOT(rows.filter(r=>r.date===date)):[];for(const g of daily){const pill=otElement('span','ot-pill');const c=otColor(g.uid);pill.style.setProperty('--pill-color',c);pill.style.setProperty('--pill-tint',c+'19');pill.append(otElement('span','',g.name),otElement('b','',g.minutes+'분'));pill.title=g.name+' · '+fmt(g.minutes);b.append(pill)}b.onclick=()=>{selectedOTDay=date;render()};cal.append(b)}
 const remainder=(first+last)%7;for(let i=remainder;i&&i<7;i++)cal.append(otElement('div','day empty'));
 const detail=$('entries');detail.replaceChildren();const dayRows=rows.filter(r=>r.date===selectedOTDay);$('otDayTitle').textContent=selectedOTDay.replaceAll('-','.')+(loaded?' · '+fmt(dayRows.reduce((s,r)=>s+r.minutes,0)):'');
 if(!loaded||!dayRows.length){detail.append(otElement('p','muted',otReadError?'OT 기록 조회 실패':!otReady?'불러오는 중입니다.':'선택한 날짜의 OT 기록이 없습니다.'));return}
 for(const r of dayRows){const div=otElement('div','ot-entry'),line=otElement('div','ot-entry-name');line.append(otDot(r.uid),document.createTextNode(r.name+' · '),otElement('span','ot-entry-time',fmt(r.minutes)));div.append(line);if(r.uid===user.uid||canManageOT){const controls=otElement('div','ot-entry-actions'),edit=otElement('button','secondary','수정'),del=otElement('button','secondary','삭제');edit.type=del.type='button';edit.onclick=()=>{$('date').value=r.date;$('minutes').value=r.minutes;editing=r.id;renderOTTarget(r.uid);$('formTitle').textContent='OT 기록 수정';$('cancel').classList.remove('hidden');$('otFormStatus').textContent='';$('otFormCard').scrollIntoView({behavior:'smooth',block:'start'})};del.onclick=async()=>{if(confirm('이 기록을 삭제할까요?'))try{await deleteDoc(doc(db,'hospitals',hospital,'overtime',r.id));if(editing===r.id)$('cancel').click()}catch(ex){error(ex);$('otFormStatus').textContent='삭제 실패: '+ex.message}};controls.append(edit,del);div.append(controls)}detail.append(div)}
}
function renderOTTarget(target){const wrap=$('otTargetWrap'),sel=$('otTarget');wrap.classList.toggle('hidden',!canManageOT);sel.replaceChildren();if(!canManageOT)return;const list=activeMembers.length?[...activeMembers]:[{uid:user.uid,name:user.name}];if(editing&&target&&!list.some(d=>d.uid===target)){const old=records.find(r=>r.id===editing);if(old)list.push({uid:old.uid,name:old.name+' (기존 기록)'})}for(const d of list){const opt=document.createElement('option');opt.value=d.uid;opt.textContent=d.name;sel.append(opt)}sel.value=target||user.uid;if(sel.selectedIndex<0)sel.value=user.uid;sel.disabled=!!editing}
$('cancel').onclick=()=>{$('otFormStatus').textContent='';editing=null;$('otForm').reset();$('date').value=localDate();$('formTitle').textContent='OT 기록 추가';$('cancel').classList.add('hidden');renderOTTarget(user?.uid)};
$('otForm').onsubmit=async e=>{e.preventDefault();error('');$('otFormStatus').textContent='';const minutes=Number($('minutes').value),date=$('date').value;if(!Number.isInteger(minutes)||minutes<1||minutes>1440||!/^\d{4}-\d{2}-\d{2}$/.test(date)){error('날짜와 1~1440분의 정수를 입력해 주세요.');$('otFormStatus').textContent='날짜와 1~1440분의 정수를 입력해 주세요.';return}try{const target=canManageOT?activeMembers.find(d=>d.uid===$('otTarget').value):{uid:user.uid,name:user.name};if(!editing&&!target)throw Error('OT 대상 원장을 선택해 주세요.');if(editing){await updateDoc(doc(db,'hospitals',hospital,'overtime',editing),{date,minutes,updatedAt:serverTimestamp()})}else{await addDoc(collection(db,'hospitals',hospital,'overtime'),{uid:target.uid,name:target.name,date,minutes,createdAt:serverTimestamp(),updatedAt:serverTimestamp()})}$('cancel').click();$('month').value=date.slice(0,7);selectedOTDay=date;$('otFormStatus').textContent='기록 저장 완료';render()}catch(ex){error(ex);$('otFormStatus').textContent='저장 실패: '+ex.message}};
function invitationCode(){const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()}
$('inviteForm').onsubmit=async e=>{e.preventDefault();error('');const name=$('inviteName').value.trim(),memberType=$('inviteType').value;if(!name||!isAdmin)return;const code=invitationCode();try{await setDoc(doc(db,'hospitals',hospital,'invites',code),{name,memberType,createdBy:auth.currentUser.uid,createdAt:serverTimestamp(),usedBy:null});$('inviteCode').textContent=code;$('inviteResult').classList.remove('hidden');$('inviteName').value=''}catch(ex){error(ex)}};
$('copyInvite').onclick=()=>navigator.clipboard.writeText($('inviteCode').textContent).catch(()=>error('복사할 수 없습니다. 코드를 길게 눌러 복사해 주세요.'));
async function redeem(code,u,name){code=code.trim().toUpperCase();if(!/^[A-F0-9]{32}$/.test(code))throw Error('초대 코드 형식이 올바르지 않습니다.');const invitation=doc(db,'hospitals',hospital,'invites',code);const membership=doc(db,'hospitals',hospital,'members',u.uid);const existing=await getDoc(membership);if(existing.exists())throw Error('이미 등록된 계정입니다. 승인 해제된 경우 관리자에게 재승인을 요청하세요.');const inv=await getDoc(invitation);if(!inv.exists()||inv.data().usedBy!==null||inv.data().name!==name.trim())throw Error('초대 코드 또는 회원 이름을 확인해 주세요.');const memberType=inv.data().memberType==='staff'?'staff':'doctor';const batch=writeBatch(db);batch.update(invitation,{usedBy:u.uid});batch.set(membership,{name:name.trim(),role:'doctor',memberType,active:true,inviteCode:code});await batch.commit();await loadUser(u)}
$('joinForm').onsubmit=async e=>{e.preventDefault();error('');const button=$('joinButton');button.disabled=true;try{const u=await createUserWithEmailAndPassword(auth,$('joinEmail').value.trim(),$('joinPassword').value);await redeem($('joinCode').value,u.user,$('joinName').value)}catch(ex){error(ex)}finally{button.disabled=false}};
$('redeemForm').onsubmit=async e=>{e.preventDefault();error('');try{await redeem($('redeemCode').value,auth.currentUser,$('redeemName').value)}catch(ex){error(ex)}};
// v13: date-only requests. Access is constrained on the server as well as in this UI.
let requestRows=[],requestUnsub=null,requestMode='',requestReady=false,requestError='',requestGeneration=0,requestSession=0;
let requestBusy=new Set();
const requestKinds=['leave','change'];
const requestLabels={pending:'승인 대기',approved:'승인',rejected:'반려',cancelled:'취소'};
function canReviewRequests(){return !!user&&(isAdmin||isLeader())}
function eligibleForRequest(kind){return !!user&&canCommunicate&&(kind==='change'||(leaveContractReady&&validMonthDay(leaveContracts[user.uid])))}
function realRequestDate(date){if(!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(date))return false;const [y,m,d]=date.split('-').map(Number);return y>=1000&&d<=new Date(y,m,0).getDate()}
function requestCanSubmit(kind,date){if(!eligibleForRequest(kind))return '신청 권한이 없습니다.';if(!requestReady||requestError)return '신청 내역을 먼저 불러와 주세요.';if(!realRequestDate(date))return '날짜를 정확히 선택해 주세요.';if(kind==='change'&&(!leaveScheduleReady||scheduleDocs[date]?.statuses?.[user.uid]!=='work'))return '근무스케줄에 본인이 근무로 등록된 날짜를 선택해 주세요.';if(requestRows.some(r=>r.uid===user.uid&&r.kind===kind&&r.date===date&&['pending','approved'].includes(r.status)))return '해당 날짜에 이미 신청 또는 승인된 요청이 있습니다.';return ''}
function stopRequests(){
 ++requestSession;++requestGeneration;if(requestUnsub)requestUnsub();requestUnsub=null;requestMode='';requestRows=[];requestReady=false;requestError='';requestBusy=new Set();
 for(const kind of requestKinds){$(kind+'RequestPanel').classList.add('hidden');$(kind+'RequestForm').classList.add('hidden');$(kind+'RequestForm').reset();$(kind+'RequestList').replaceChildren();$(kind+'RequestStatus').textContent='';$(kind+'RequestCount').classList.add('hidden');$(kind+'RequestFilter').value='all'}
}
function refreshRequests(){
 if(!user)return;const mode=canReviewRequests()?'review':canCommunicate?'own':'';
 if(mode===requestMode&&requestUnsub){renderRequests();return}
 ++requestGeneration;if(requestUnsub)requestUnsub();requestUnsub=null;requestMode=mode;requestRows=[];requestReady=false;requestError='';renderRequests();if(!mode)return;
 const generation=requestGeneration,uid=user.uid,live=()=>requestGeneration===generation&&user?.uid===uid;
 const ref=collection(db,'hospitals',hospital,'scheduleRequests');const q=mode==='review'?ref:query(ref,where('uid','==',uid));
 requestUnsub=onSnapshot(q,{includeMetadataChanges:true},snap=>{
  if(!live()||snap.metadata.fromCache)return;
  requestRows=snap.docs.map(d=>({id:d.id,...d.data()}));requestReady=true;requestError='';renderRequests();
 },ex=>{if(!live())return;requestRows=[];requestReady=false;requestError=ex.message;renderRequests()});
}
function renderRequests(){
 const manager=canReviewRequests();
 for(const kind of requestKinds){
  const panel=$(kind+'RequestPanel'),form=$(kind+'RequestForm'),host=$(kind+'RequestList'),count=$(kind+'RequestCount');
  const show=!!user&&(canCommunicate||manager);panel.classList.toggle('hidden',!show);if(!show){host.replaceChildren();continue}
  const allowed=eligibleForRequest(kind);form.classList.toggle('hidden',!allowed);
  $(kind+'RequestName').value=user.name;$(kind+'RequestSend').disabled=!requestReady||!!requestError||requestBusy.has(kind);
  let hint=kind==='leave'?'승인 후 관리자가 근무스케줄에 연차를 반영합니다.':'현재 근무로 등록된 날짜를 선택해 주세요. 승인 후 관리자가 스케줄을 조정합니다.';
  if(kind==='leave'&&!allowed&&canCommunicate)hint=leaveContractReady?'연차 신청 대상이 아닙니다.':leaveContractError?'연차 설정을 확인할 수 없습니다.':'연차 집계 설정을 확인하는 중입니다.';
  $(kind+'RequestHint').textContent=hint;
  $(kind+'RequestListTitle').textContent=manager?(kind==='leave'?'연차 신청 관리':'변경 요청 관리'):'내 신청 내역';
  const rows=requestRows.filter(r=>r.kind===kind&&(manager||r.uid===user.uid));
  const pending=rows.filter(r=>r.status==='pending').length;count.textContent='승인 대기 '+pending+'건';count.classList.toggle('hidden',!requestReady||!pending);
  const filter=$(kind+'RequestFilter').value;const sorted=rows.filter(r=>filter==='all'||r.status===filter).sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending')||String(a.date).localeCompare(String(b.date))||timestampNumber(b.createdAt)-timestampNumber(a.createdAt));
  host.replaceChildren();
  if(!requestReady||requestError){host.append(otElement('p','muted',requestError?'신청 내역 조회 실패: '+requestError:'신청 내역을 불러오는 중입니다.'));continue}
  if(!sorted.length){host.append(otElement('p','muted','표시할 신청 내역이 없습니다.'));continue}
  for(const r of sorted){
   const row=otElement('article','request-row'),left=otElement('div'),right=otElement('div','request-row-right');
   left.append(otElement('strong','',r.name+' · '+r.date),otElement('small','',r.createdAt?'신청 '+dateLabel(r.createdAt,false):'신청 처리 중'));
   right.append(otElement('span','request-badge '+(Object.hasOwn(requestLabels,r.status)?r.status:''),requestLabels[r.status]||'상태 확인'));
   if(r.status==='pending'){
    if(manager)for(const [status,label,cls] of [['approved','승인','request-approve'],['rejected','반려','request-reject']])right.append(requestAction(r,status,label,cls));
    if(r.uid===user.uid&&canCommunicate)right.append(requestAction(r,'cancelled','신청 취소','request-cancel'))
   }
   row.append(left,right);host.append(row);
  }
 }
}
function requestAction(r,status,label,cls){const b=otElement('button',cls,label);b.type='button';b.disabled=requestBusy.has(r.id);b.onclick=()=>changeRequestStatus(r,status);return b}
async function changeRequestStatus(r,status){
 if(!user||r.status!=='pending'||requestBusy.has(r.id))return;
 const allowed=status==='cancelled'?canCommunicate&&r.uid===user.uid:['approved','rejected'].includes(status)&&canReviewRequests();if(!allowed)return;
 if(!confirm(r.name+' 원장님의 '+r.date+' 신청을 '+requestLabels[status]+'할까요?'+(status==='approved'?' 근무스케줄은 자동 변경되지 않습니다.':'')))return;
 const session=requestSession,uid=user.uid,live=()=>session===requestSession&&user?.uid===uid;
 requestBusy.add(r.id);renderRequests();
 try{await updateDoc(doc(db,'hospitals',hospital,'scheduleRequests',r.id),{status,updatedBy:uid,updatedAt:serverTimestamp()});if(live())$(r.kind+'RequestStatus').textContent=requestLabels[status]+' 완료'+(status==='approved'?' · 근무스케줄은 별도로 수정해 주세요.':'')}
 catch(ex){if(live())$(r.kind+'RequestStatus').textContent='처리 실패: '+ex.message}
 finally{if(live()){requestBusy.delete(r.id);renderRequests()}}
}
for(const kind of requestKinds){
 $(kind+'RequestFilter').onchange=renderRequests;
 $(kind+'RequestForm').onsubmit=async e=>{
  e.preventDefault();if(!user||requestBusy.has(kind))return;
  const date=$(kind+'RequestDate').value,msg=requestCanSubmit(kind,date),status=$(kind+'RequestStatus');if(msg){status.textContent=msg;return}
  const session=requestSession,uid=user.uid,name=user.name,live=()=>session===requestSession&&user?.uid===uid;requestBusy.add(kind);renderRequests();
  try{await addDoc(collection(db,'hospitals',hospital,'scheduleRequests'),{uid,name,kind,date,status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp(),updatedBy:uid});if(live()){$(kind+'RequestDate').value='';status.textContent='신청 완료 · 승인 대기 중입니다.'}}
  catch(ex){if(live())status.textContent='신청 실패: '+ex.message}
  finally{if(live()){requestBusy.delete(kind);renderRequests()}}
 }
}

function stopData(){stopRequests();otResetView();stopLeaveContracts();stopNotices();stopCommunication();canCommunicate=false;for(const stop of [unsub,scheduleUnsub,membersUnsub])if(stop)stop();unsub=scheduleUnsub=membersUnsub=null;records=[];staff=[];allMembers=[];activeMembers=[];scheduleDocs={};user=null;isAdmin=false;canManageOT=false;editing=null;$('app').classList.add('hidden');$('membersTab').classList.add('hidden');$('adminPanel').classList.add('hidden');$('entries').replaceChildren();$('ranking').replaceChildren();$('scheduleCalendar').replaceChildren();$('scheduleEditor').replaceChildren();$('leaveSummary').replaceChildren();$('memberList').replaceChildren();}
function memberTypeOf(m){return m.memberType==='staff'||(m.memberType!=='doctor'&&m.role==='staff')?'staff':'doctor'}
function showBlocked(message,allowRedeem=false){stopData();$('status').textContent=message;$('redeem').classList.toggle('hidden',!allowRedeem)}
function startData(u,m){
 stopData();user={uid:u.uid,name:m.name||u.email};isAdmin=m.role==='admin';canManageOT=isAdmin||u.uid===otManagerUid;canCommunicate=memberTypeOf(m)==='doctor';
 $('redeem').classList.add('hidden');$('status').textContent=user.name+'님, 환영합니다.';$('app').classList.remove('hidden');$('adminPanel').classList.toggle('hidden',!isAdmin);$('membersTab').classList.toggle('hidden',!isAdmin);$('communicationTab').classList.toggle('hidden',!canCommunicate);switchTab('schedule');renderOTTarget(u.uid);startCommunication();startNotices();startLeaveContracts();refreshRequests();
 const epoch=authEpoch;const live=()=>epoch===authEpoch&&user?.uid===u.uid;
 unsub=onSnapshot(query(collection(db,'hospitals',hospital,'overtime')),snap=>{if(!live())return;records=snap.docs.map(d=>({id:d.id,...d.data()}));otReady=true;otReadError='';render()},ex=>{if(live()){otReadError=ex.message;otReady=false;records=[];render();error(ex)}});
 membersUnsub=onSnapshot(collection(db,'hospitals',hospital,'members'),snap=>{if(!live())return;leaveMembersReady=true;allMembers=snap.docs.map(d=>({uid:d.id,...d.data(),name:d.data().name||'이름 없음'})).sort((a,b)=>a.name.localeCompare(b.name,'ko'));activeMembers=allMembers.filter(d=>d.active===true);staff=activeMembers.filter(d=>memberTypeOf(d)==='doctor');renderOTTarget(editing?records.find(r=>r.id===editing)?.uid:user?.uid);renderSchedule();render();renderMembers();renderCommSettings();renderPrivateRecipient()},ex=>{if(live())$('scheduleMessage').textContent='회원 명단 조회 실패: '+ex.message});
 scheduleUnsub=onSnapshot(collection(db,'hospitals',hospital,'schedules'),snap=>{if(!live())return;leaveScheduleReady=true;scheduleDocs=Object.fromEntries(snap.docs.map(d=>[d.id,d.data()]));renderSchedule()},ex=>{if(live())$('scheduleMessage').textContent='스케줄 조회 권한 확인 필요: '+ex.message});
}
async function loadUser(u){
 if(selfUnsub)selfUnsub();stopData();const epoch=++authEpoch;$('status').textContent='회원 권한 확인 중…';$('redeem').classList.add('hidden');
 selfUnsub=onSnapshot(doc(db,'hospitals',hospital,'members',u.uid),{includeMetadataChanges:true},snap=>{
 if(epoch!==authEpoch)return;
 if(!snap.exists()){if(!snap.metadata.fromCache)showBlocked('초대 코드를 입력해 병원에 참여해 주세요.',true);return}
 const m=snap.data();if(m.active!==true){showBlocked('승인 해제된 계정입니다. 관리자에게 재승인을 요청해 주세요.');return}
 if(snap.metadata.fromCache&&!user)return;
 if(!user||isAdmin!==(m.role==='admin')||canCommunicate!==(memberTypeOf(m)==='doctor')||user.name!==(m.name||u.email))startData(u,m);
 },ex=>{if(epoch===authEpoch){showBlocked('회원 권한 확인 실패. 관리자에게 문의해 주세요.');error(ex)}});
}
onAuthStateChanged(auth,async u=>{++authEpoch;if(selfUnsub){selfUnsub();selfUnsub=null}stopData();error('');$('login').classList.toggle('hidden',!!u);$('join').classList.add('hidden');$('redeem').classList.add('hidden');$('logout').classList.toggle('hidden',!u);if(!u){$('status').textContent='로그인해 주세요.';return}await loadUser(u)});
function renderMembers(){
 const host=$('memberList');host.replaceChildren();if(!isAdmin||!user)return;
 if(!allMembers.length){host.textContent='회원 명단을 불러오는 중입니다.';return}
 for(const m of allMembers){
 const card=document.createElement('div');card.className='member-card';const row=document.createElement('div');row.className='row';const name=document.createElement('span');name.className='member-name';name.textContent=m.name+(m.uid===user.uid?' (나)':'')+(m.role==='admin'?' · 관리자':'');const state=document.createElement('span');state.className='member-state'+(m.active===true?'':' inactive');state.textContent=m.active===true?'승인':'승인 해제';row.append(name,state);card.append(row);
 const actions=document.createElement('div');actions.className='member-actions';
 const type=document.createElement('select');type.setAttribute('aria-label',m.name+' 회원 유형');for(const [v,t] of [['doctor','원장'],['staff','직원 / 총괄실장']]){const o=document.createElement('option');o.value=v;o.textContent=t;type.append(o)}type.value=memberTypeOf(m);
 const save=document.createElement('button');save.type='button';save.textContent='유형 저장';save.onclick=()=>changeMember(m,{memberType:type.value},save);
 const active=document.createElement('button');active.type='button';active.textContent=m.active===true?'승인 해제':'재승인';active.className=m.active===true?'danger-button':'secondary';active.disabled=m.role==='admin'||m.uid===user.uid;
 active.onclick=()=>{const next=m.active!==true;if(confirm(m.name+' 회원을 '+(next?'재승인':'승인 해제')+'할까요? 기존 기록은 보존됩니다.'))changeMember(m,{active:next},active)};
 actions.append(type,save,active);card.append(actions);if(active.disabled){const note=document.createElement('p');note.className='muted';note.textContent='관리자 계정의 승인 상태는 이 메뉴에서 변경할 수 없습니다.';card.append(note)}host.append(card);
 }
}
async function changeMember(m,patch,button){if(!isAdmin||!user)return;button.disabled=true;$('memberMessage').textContent='저장 중…';try{await updateDoc(doc(db,'hospitals',hospital,'members',m.uid),patch);$('memberMessage').textContent=m.name+' 회원 설정 저장 완료'}catch(ex){$('memberMessage').textContent='저장 실패: '+ex.message+' · Firebase 보안 규칙을 확인하세요.'}finally{button.disabled=false}}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});

// v3 schedule. One document per calendar date, with per-doctor status and one duty UID.
const palette=['#24688e','#16877d','#9d641e','#8659a5','#527a36','#a34770','#64748b','#8e5c2c','#167a90','#a43e51'];
function colorFor(uid){const idx=staff.findIndex(s=>s.uid===uid);return palette[(idx<0?0:idx)%palette.length]}
function switchTab(tab){if((tab==='members'&&!isAdmin)||(tab==='communication'&&!canCommunicate))tab='schedule';currentTab=tab;for(const [name,view,button] of [['ot','otView','otTab'],['schedule','scheduleView','scheduleTab'],['communication','communicationView','communicationTab'],['notices','noticesView','noticesTab'],['members','membersView','membersTab']]){$(view).classList.toggle('hidden',tab!==name);$(button).classList.toggle('active',tab===name)}if(tab==='schedule')renderSchedule();if(tab==='ot')render();if(tab==='members')renderMembers();if(tab==='notices')renderNotices()}
function scheduleFor(date){return scheduleDocs[date]||{statuses:{},dutyUid:null}}
function renderSchedule(){if(!$('scheduleCalendar'))return;renderLeaveSummary();renderRequests();const month=$('scheduleMonth').value;if(!/^\d{4}-\d{2}$/.test(month))return;const [y,m]=month.split('-').map(Number);const first=new Date(y,m-1,1).getDay(),last=new Date(y,m,0).getDate();const cal=$('scheduleCalendar');cal.replaceChildren();const legend=$('scheduleLegend');legend.replaceChildren();for(const d of staff){const item=otElement('span');const dot=otElement('span','ot-dot');dot.style.background=colorFor(d.uid);item.append(dot,document.createTextNode(d.name));legend.append(item)}for(const label of ['일','월','화','수','목','금','토']){const el=document.createElement('div');el.className='weekday';el.textContent=label;cal.append(el)}for(let i=0;i<first;i++){const el=document.createElement('div');el.className='day empty';cal.append(el)}for(let d=1;d<=last;d++){const date=month+'-'+String(d).padStart(2,'0'),info=scheduleFor(date);const el=document.createElement('button');el.type='button';el.className='day'+(date===selectedDay?' selected':'')+((first+d-1)%7===0?' sun':(first+d-1)%7===6?' sat':'');el.setAttribute('aria-label',date+' 스케줄 보기');const number=document.createElement('span');number.className='day-number';number.textContent=String(d);el.append(number);for(const doctor of staff){if(info.statuses?.[doctor.uid]!=='work')continue;const pill=document.createElement('span');pill.className='doctor-pill';pill.style.setProperty('--pill-color',colorFor(doctor.uid));pill.style.setProperty('--pill-tint',colorFor(doctor.uid)+'19');pill.textContent=doctor.name+(info.dutyUid===doctor.uid?' ★':'');pill.title=pill.textContent;el.append(pill)}el.onclick=()=>{selectedDay=date;renderSchedule()};cal.append(el)}const remainder=(first+last)%7;for(let i=remainder;i&&i<7;i++)cal.append(otElement('div','day empty'));renderDayEditor()}
function renderDayEditor(){const editor=$('scheduleEditor');editor.replaceChildren();$('scheduleDayTitle').textContent=selectedDay+' 근무 현황';if(!staff.length){editor.textContent='표시할 활성 원장이 없습니다. 관리자 회원관리에서 유형을 확인하세요.';return}const editingDate=selectedDay;const info=scheduleFor(editingDate);const grid=document.createElement('div');grid.className='schedule-grid';const statusSelects={};for(const doctor of staff){const line=document.createElement('div');line.className='doctor-line';const label=document.createElement('label');const dot=document.createElement('span');dot.className='doctor-dot';dot.style.background=colorFor(doctor.uid);label.append(dot,document.createTextNode(doctor.name));line.append(label);if(isAdmin){const select=document.createElement('select');for(const [value,text] of [['','미지정'],['work','근무'],['off','휴무'],['leave','연차']]){const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option)}select.value=info.statuses?.[doctor.uid]||'';statusSelects[doctor.uid]=select;line.append(select)}else{const value=document.createElement('span');value.textContent=({'work':'근무','off':'휴무','leave':'연차'})[info.statuses?.[doctor.uid]]||'미지정';if(info.dutyUid===doctor.uid)value.textContent+=' ★ 당직';line.append(value)}grid.append(line)}editor.append(grid);if(!isAdmin)return;const dutyLabel=document.createElement('p');dutyLabel.textContent='★ 당직 원장 (하루 1명)';editor.append(dutyLabel);const dutySelect=document.createElement('select');dutySelect.className='duty-select';const none=document.createElement('option');none.value='';none.textContent='당직 미지정';dutySelect.append(none);for(const doctor of staff){const option=document.createElement('option');option.value=doctor.uid;option.textContent=doctor.name;dutySelect.append(option)}dutySelect.value=staff.some(d=>d.uid===info.dutyUid)?info.dutyUid:'';editor.append(dutySelect);const controls=document.createElement('div');controls.className='schedule-controls';controls.style.marginTop='14px';const save=document.createElement('button');save.textContent='이 날짜 저장';const clear=document.createElement('button');clear.textContent='이 날짜 초기화';clear.className='secondary';controls.append(save,clear);editor.append(controls);save.onclick=async()=>{const visible=Object.keys(statusSelects);const changes=Object.fromEntries(visible.map(uid=>[uid,statusSelects[uid].value]));const statuses=changes;const dutyUid=dutySelect.value||null;if(dutyUid&&statuses[dutyUid]!=='work'){$('scheduleMessage').textContent='당직 원장님은 근무 상태여야 합니다.';return}save.disabled=true;$('scheduleMessage').textContent='저장 중…';try{await saveVisibleSchedule(editingDate,changes,dutyUid);$('scheduleMessage').textContent='저장 완료'}catch(ex){$('scheduleMessage').textContent='저장 실패: '+ex.message}finally{save.disabled=false}};clear.onclick=async()=>{if(!confirm(editingDate+' 표시된 원장들의 근무표를 초기화할까요? 숨겨진 회원의 기존 일정은 유지됩니다.'))return;clear.disabled=true;try{await saveVisibleSchedule(editingDate,Object.fromEntries(Object.keys(statusSelects).map(uid=>[uid,''])),null);$('scheduleMessage').textContent='초기화 완료'}catch(ex){$('scheduleMessage').textContent='초기화 실패: '+ex.message}finally{clear.disabled=false}}}

// v11: contract anniversary calculation, using saved leave status (1 date = 1 day).
function dateISO(year,month,day){return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0')}
function validMonthDay(value){
 if(typeof value!=='string'||!/^\d{2}-\d{2}$/.test(value))return false;
 const [m,d]=value.split('-').map(Number);return m>=1&&m<=12&&d>=1&&d<=new Date(2025,m,0).getDate();
}
function koreaToday(){
 const parts=new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));return v.year+'-'+v.month+'-'+v.day;
}
function referenceForMonth(month,today=koreaToday()){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return null;
 if(month===today.slice(0,7))return today;
 const [y,m]=month.split('-').map(Number);return month+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0');
}
function contractBounds(startMonthDay,reference){
 if(!validMonthDay(startMonthDay)||!reference)return null;
 const year=Number(reference.slice(0,4)),anniversary=year+'-'+startMonthDay;
 const startYear=reference>=anniversary?year:year-1;
 return {start:startYear+'-'+startMonthDay,end:(startYear+1)+'-'+startMonthDay};
}
function calculateLeaveStats(uid,startMonthDay,month,docs,today=koreaToday()){
 const bounds=contractBounds(startMonthDay,referenceForMonth(month,today));if(!bounds)return null;
 const dates=Object.entries(docs).filter(([date,info])=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&info.statuses?.[uid]==='leave').map(([date])=>date).sort();
 const contractDates=dates.filter(date=>date>=bounds.start&&date<bounds.end);
 return {monthly:dates.filter(date=>date.startsWith(month+'-')).length,contractCount:contractDates.length,dates:contractDates};
}
function renderLeaveSummary(){
 const host=$('leaveSummary');if(!host)return;host.replaceChildren();const month=$('scheduleMonth').value;
 if(!referenceForMonth(month))return;
 const heading=document.createElement('p');heading.className='leave-note';heading.textContent=month.slice(0,4)+'년 '+Number(month.slice(5))+'월 · 계약기간 집계는 해당 월 말 기준(이번 달은 오늘 기준). 연차로 등록된 예정일 포함.';host.append(heading);
 const message=text=>{const p=document.createElement('p');p.className='muted';p.textContent=text;host.append(p)};
 if(leaveContractError){message('연차 설정을 불러오지 못했습니다. 관리자에게 문의해 주세요.');return}
 if(!leaveContractReady||!leaveMembersReady||!leaveScheduleReady){message('연차 현황을 불러오는 중입니다.');return}
 const doctors=staff.filter(d=>validMonthDay(leaveContracts[d.uid]));
 if(!doctors.length){message('연차 집계 대상이 아직 설정되지 않았습니다. 관리자에게 문의해 주세요.');return}
 const table=document.createElement('table');table.className='leave-table';const head=document.createElement('tr');
 for(const name of ['원장','해당 월','계약기간 내 사용','연차 사용일']){const th=document.createElement('th');th.textContent=name;head.append(th)}table.append(head);
 for(const d of doctors){
  const stats=calculateLeaveStats(d.uid,leaveContracts[d.uid],month,scheduleDocs);if(!stats)continue;
  const tr=document.createElement('tr'),tdName=document.createElement('td');tdName.className='leave-name';
  const dot=document.createElement('span');dot.className='doctor-dot';dot.style.background=colorFor(d.uid);tdName.append(dot,document.createTextNode(d.name));
  const tdMonth=document.createElement('td'),tdContract=document.createElement('td'),tdDates=document.createElement('td');tdMonth.className=tdContract.className='leave-count';tdMonth.textContent=stats.monthly+'일';tdContract.textContent=stats.contractCount+'일';tdDates.className='leave-dates';
  tdDates.textContent=stats.dates.length?stats.dates.map(v=>v.replaceAll('-','.')).join(' · '):'—';
  tr.append(tdName,tdMonth,tdContract,tdDates);table.append(tr);
 }
 host.append(table);
}

// Preserve hidden members' stored historical values when saving or resetting visible roster.
export function mergeVisibleSchedule(old,changes,selectedDuty){
 const statuses={...(old.statuses||{})};
 for(const [uid,value] of Object.entries(changes)){if(value)statuses[uid]=value;else delete statuses[uid]}
 const priorDuty=old.dutyUid||null;
 const dutyUid=selectedDuty||((priorDuty&&!Object.hasOwn(changes,priorDuty))?priorDuty:null);
 return {statuses,dutyUid};
}
async function saveVisibleSchedule(date,changes,duty){
 const uid=user?.uid;if(!uid||!isAdmin)throw Error('관리자 권한이 필요합니다.');
 const ref=doc(db,'hospitals',hospital,'schedules',date);
 await runTransaction(db,async tx=>{const snap=await tx.get(ref);const old=snap.exists()?snap.data():{};const payload={date,...mergeVisibleSchedule(old,changes,duty),updatedBy:uid,updatedAt:serverTimestamp()};if(snap.exists())tx.update(ref,payload);else tx.set(ref,payload)});
}

// v6 communication. Leadership is pinned to two verified Firebase account UIDs.
const commRef=(...path)=>doc(db,'hospitals',hospital,...path);
const commCollection=name=>collection(db,'hospitals',hospital,name);
const isLeader=()=>canCommunicate&&!!user&&!!leaderConfig&&[leaderConfig.kimUid,leaderConfig.leeUid].includes(user.uid);
function commTab(tab){for(const name of ['private','anonymous']){$(name+'View').classList.toggle('hidden',tab!==name);$(name+'Tab').classList.toggle('active',tab===name)}}
$('privateTab').onclick=()=>commTab('private');$('anonymousTab').onclick=()=>commTab('anonymous');
function stopCommunication(){
 ++commEpoch;++privateEpoch;
 for(const stop of [leaderUnsub,privateUnsub,anonymousUnsub])if(stop)stop();
 leaderUnsub=privateUnsub=anonymousUnsub=null;leaderLoaded=false;leaderConfig=null;privateRows=[];anonymousRows=[];privateReady=false;privateMigrating=false;
 for(const id of ['privateList','anonymousList','privateStatus','anonymousStatus','leaderStatus','privateSetupNote'])$(id).replaceChildren();
 for(const id of ['privateForm','leaderSetupForm','communicationTab','privateMigrate'])$(id).classList.add('hidden');
 $('privateMigrate').disabled=false;$('privateForm').reset();$('anonymousForm').reset();$('leaderSetupForm').reset();commTab('private');
}
function startCommunication(){
 const epoch=commEpoch;const live=()=>epoch===commEpoch&&!!user;
 leaderUnsub=onSnapshot(commRef('communicationSettings','leaders'),{includeMetadataChanges:true},snap=>{
  if(!live()||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
  const wasLeader=isLeader();const wasLoaded=leaderLoaded;
  leaderLoaded=true;leaderConfig=snap.exists()?snap.data():null;
  renderCommSettings();renderPrivateRecipient();renderAnonymous();refreshNoticePermission();renderNotices();refreshRequests();
  if(canCommunicate&&(!wasLoaded||wasLeader!==isLeader()||!privateUnsub))subscribePrivate();
 },ex=>{if(!live())return;leaderLoaded=false;leaderConfig=null;renderCommSettings();renderPrivateRecipient();renderAnonymous();refreshNoticePermission();renderNotices();refreshRequests();subscribePrivate();$('privateStatus').textContent='권한 설정 조회 실패: '+ex.message});
 if(canCommunicate)anonymousUnsub=onSnapshot(commCollection('anonymousSuggestions'),snap=>{
  if(!live())return;anonymousRows=snap.docs.map(d=>({id:d.id,...d.data()}));renderAnonymous();
 },ex=>{if(!live())return;anonymousRows=[];renderAnonymous();$('anonymousStatus').textContent='건의함 조회 실패: '+ex.message});
}
function subscribePrivate(){
 if(privateUnsub)privateUnsub();privateUnsub=null;const generation=++privateEpoch;privateRows=[];privateReady=false;renderPrivate();
 if(!canCommunicate||!leaderLoaded||!leaderConfig||!user)return;
 const source=isLeader()?commCollection('privateMessages'):query(commCollection('privateDeliveries'),where('recipientUid','==',user.uid));
 const live=()=>generation===privateEpoch&&!!user&&canCommunicate;
 privateUnsub=onSnapshot(source,{includeMetadataChanges:true},snap=>{if(!live()||snap.metadata.fromCache)return;privateReady=true;privateRows=snap.docs.map(d=>({id:d.id,...d.data()}));renderPrivate()},ex=>{if(!live())return;privateReady=false;privateRows=[];renderPrivate();$('privateStatus').textContent='전달사항 조회 실패: '+ex.message});
}
function fillSelect(id,options,placeholder){
 const sel=$(id),prev=sel.value;sel.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent=placeholder;sel.append(blank);
 for(const m of options){const opt=document.createElement('option');opt.value=m.uid;opt.textContent=m.name+(options.filter(x=>x.name===m.name).length>1?' · '+m.uid.slice(-6):'');sel.append(opt)}
 if(options.some(m=>m.uid===prev))sel.value=prev;else if(options.length===1&&id!=='privateRecipient')sel.value=options[0].uid;
}
function renderCommSettings(){
 if(!isAdmin||!user)return;
 $('leaderSetupForm').classList.toggle('hidden',!leaderLoaded||!!leaderConfig);
 if(!leaderLoaded){$('leaderSetupNote').textContent='권한 정보를 확인하는 중입니다.';return}
 if(leaderConfig){$('leaderSetupNote').textContent='설정 완료 · 김정효 / 이병한 두 계정에만 개별 전달 권한이 부여되었습니다. 변경이 필요하면 Firebase 콘솔에서 확인하세요.';return}
 $('leaderSetupNote').textContent='최초 1회, 정확한 두 원장님 계정을 선택하고 확정하세요. 확정하기 전에는 개별 전달 기능이 열리지 않습니다.';
 fillSelect('leaderKim',staff.filter(m=>m.name==='김정효'),'김정효 원장 선택');fillSelect('leaderLee',staff.filter(m=>m.name==='이병한'),'이병한 원장 선택');
}
$('leaderSetupForm').onsubmit=async e=>{
 e.preventDefault();const epoch=commEpoch,kimUid=$('leaderKim').value,leeUid=$('leaderLee').value;
 if(!isAdmin||!leaderLoaded||leaderConfig||!kimUid||!leeUid||kimUid===leeUid)return;
 if(!confirm('선택한 김정효·이병한 원장 계정으로 개별 전달 권한을 확정할까요? 이후 앱 안에서는 변경할 수 없습니다.'))return;
 $('leaderSave').disabled=true;try{await setDoc(commRef('communicationSettings','leaders'),{kimUid,leeUid});if(epoch===commEpoch)$('leaderStatus').textContent='권한 설정 완료'}catch(ex){if(epoch===commEpoch)$('leaderStatus').textContent='설정 실패: '+ex.message}finally{$('leaderSave').disabled=false}
};
function renderPrivateRecipient(){
 $('privateForm').classList.toggle('hidden',!isLeader());
 $('privateSetupNote').textContent=!leaderLoaded?'개별 전달 권한을 확인 중입니다.':!leaderConfig?'관리자가 최초 권한 설정을 마치면 개별 전달이 활성화됩니다.':isLeader()?'수신 원장님에게는 발신자 대신 ‘관리자 전달사항’으로 표시됩니다.':'나에게 전달된 내용만 표시됩니다.';
 if(isLeader())fillSelect('privateRecipient',staff.filter(m=>![leaderConfig.kimUid,leaderConfig.leeUid].includes(m.uid)),'수신 원장 선택');
}
function dateLabel(value,precise){const d=value?.toDate?value.toDate():new Date(value||Date.now());return new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit',...(precise?{hour:'2-digit',minute:'2-digit'}:{})}).format(d)}
function timestampNumber(v){return v?.toMillis?v.toMillis():Number(v)||0}
function renderCommCards(id,rows,anonymous){
 const host=$(id);host.replaceChildren();if(!canCommunicate)return;
 if(!rows.length){const empty=document.createElement('p');empty.className='muted';empty.textContent=anonymous?'등록된 건의사항이 없습니다.':'표시할 개별 전달사항이 없습니다.';host.append(empty);return}
 for(const item of [...rows].sort((a,b)=>timestampNumber(b.createdAt)-timestampNumber(a.createdAt))){
  const card=document.createElement('article');card.className='comm-card';const meta=document.createElement('div');meta.className='comm-meta';
  const badge=document.createElement('span');badge.className='comm-badge';badge.textContent=anonymous?'익명':(isLeader()?item.senderName+' → '+item.recipientName:'관리자 전달사항');meta.append(badge,document.createTextNode(dateLabel(item.createdAt,!anonymous)));
  const title=document.createElement('h3');title.textContent=item.title;const body=document.createElement('p');body.className='comm-body';body.textContent=item.body;card.append(meta,title,body);
  if(isLeader()){const del=document.createElement('button');del.type='button';del.className='secondary small-button';del.textContent='삭제';del.onclick=async()=>{if(!confirm('이 '+(anonymous?'건의사항':'개별 전달사항')+'을 삭제할까요?'))return;try{if(anonymous)await deleteDoc(commRef('anonymousSuggestions',item.id));else await deletePrivateMessage(item.id)}catch(ex){$(anonymous?'anonymousStatus':'privateStatus').textContent='삭제 실패: '+ex.message}};card.append(del)}
  host.append(card);
 }
}
function renderPrivate(){renderCommCards('privateList',privateRows,false);$('privateMigrate').classList.toggle('hidden',!isLeader()||!privateReady||!privateRows.length)}
function renderAnonymous(){renderCommCards('anonymousList',anonymousRows,true)}
function postText(prefix){const title=$(prefix+'Title').value.trim(),body=$(prefix+'Body').value.trim();if(!title||!body||title.length>100||body.length>4000)throw Error('제목과 내용을 입력해 주세요.');return {title,body}}
$('privateForm').onsubmit=async e=>{
 e.preventDefault();if(!isLeader())return;const epoch=commEpoch;const btn=$('privateSend');btn.disabled=true;
 try{const target=staff.find(m=>m.uid===$('privateRecipient').value);if(!target||[leaderConfig.kimUid,leaderConfig.leeUid].includes(target.uid))throw Error('받는 원장님을 선택해 주세요.');
 await sendPrivateMessage({...postText('private'),senderUid:user.uid,senderName:user.name,recipientUid:target.uid,recipientName:target.name,createdAt:serverTimestamp()});
 if(epoch===commEpoch){$('privateForm').reset();$('privateStatus').textContent='개별 전달 완료'}
 }catch(ex){if(epoch===commEpoch)$('privateStatus').textContent='전달 실패: '+ex.message}finally{btn.disabled=false}
};
$('anonymousForm').onsubmit=async e=>{
 e.preventDefault();if(!canCommunicate||!user)return;const epoch=commEpoch;const btn=$('anonymousSend');btn.disabled=true;
 try{await addDoc(commCollection('anonymousSuggestions'),{...postText('anonymous'),createdAt:serverTimestamp()});if(epoch===commEpoch){$('anonymousForm').reset();$('anonymousStatus').textContent='익명 건의사항 등록 완료'}}
 catch(ex){if(epoch===commEpoch)$('anonymousStatus').textContent='등록 실패: '+ex.message}finally{btn.disabled=false}
};

// v8: all approved members read notices; administrators and designated communication leaders manage them.
function canManageNotices(){return !!user&&(isAdmin||isLeader())}
function clearNoticeForm(){
 noticeEditing=null;
 $('noticeForm').classList.add('hidden');
 $('noticeTitle').value='';$('noticeBody').value='';$('noticePinned').checked=false;
 $('noticeFormHeading').textContent='새 공지사항';$('noticeSave').textContent='등록';
}
function stopNotices(){
 ++noticeEpoch;if(noticeUnsub)noticeUnsub();noticeUnsub=null;
 noticeRows=[];noticeReady=false;noticeSaving=false;
 clearNoticeForm();$('noticeSave').disabled=false;$('noticeCancel').disabled=false;
 $('noticeList').replaceChildren();$('pinnedNoticeList').replaceChildren();$('noticeStatus').textContent='';
 $('pinnedNotices').classList.add('hidden');$('noticeCompose').classList.add('hidden');
}
function refreshNoticePermission(){
 $('noticeCompose').classList.toggle('hidden',!canManageNotices());
 if(!canManageNotices())clearNoticeForm();
}
function startNotices(){
 const epoch=noticeEpoch;
 refreshNoticePermission();renderNotices();
 noticeUnsub=onSnapshot(commCollection('notices'),{includeMetadataChanges:true},snap=>{
  if(epoch!==noticeEpoch||!user||snap.metadata.fromCache)return;
  noticeReady=true;noticeRows=snap.docs.map(d=>({id:d.id,...d.data()}));
  renderNotices();
 },ex=>{if(epoch!==noticeEpoch||!user)return;noticeRows=[];noticeReady=false;renderNotices();$('noticeStatus').textContent='공지사항 조회 실패: '+ex.message});
}
function sortedNotices(){return [...noticeRows].sort((a,b)=>Number(b.pinned===true)-Number(a.pinned===true)||timestampNumber(b.createdAt)-timestampNumber(a.createdAt)||a.id.localeCompare(b.id))}
function renderNotices(){
 const host=$('noticeList'),summary=$('pinnedNoticeList');
 host.replaceChildren();summary.replaceChildren();
 if(!user){$('pinnedNotices').classList.add('hidden');return}
 const rows=sortedNotices(),important=rows.filter(n=>n.pinned===true);
 $('pinnedNotices').classList.toggle('hidden',important.length===0);
 for(const n of important.slice(0,3)){
  const b=document.createElement('button');b.type='button';b.className='notice-summary-item';b.textContent=n.title;b.onclick=()=>switchTab('notices');summary.append(b);
 }
 if(!rows.length){const p=document.createElement('p');p.className='muted';p.textContent=noticeReady?'등록된 공지사항이 없습니다.':'공지사항을 불러오는 중입니다.';host.append(p);return}
 for(const n of rows){
  const card=document.createElement('article');card.className='notice-card'+(n.pinned?' pinned':'');
  const meta=document.createElement('div');meta.className='comm-meta';
  if(n.pinned){const badge=document.createElement('span');badge.className='comm-badge';badge.textContent='중요 공지';meta.append(badge)}
  const stamp=document.createElement('span');stamp.textContent=n.authorName+' · '+dateLabel(n.createdAt,false)+(timestampNumber(n.updatedAt)>timestampNumber(n.createdAt)?' · 수정됨':'');meta.append(stamp);
  const title=document.createElement('h3');title.textContent=n.title;const body=document.createElement('p');body.className='comm-body';body.textContent=n.body;card.append(meta,title,body);
  if(canManageNotices()){
   const controls=document.createElement('div');controls.className='notice-actions';
   const edit=document.createElement('button');edit.type='button';edit.className='secondary small-button';edit.textContent='수정';edit.onclick=()=>openNoticeForm(n);
   const pin=document.createElement('button');pin.type='button';pin.className='secondary small-button';pin.textContent=n.pinned?'고정 해제':'상단 고정';pin.onclick=async()=>{if(!canManageNotices())return;const epoch=noticeEpoch;pin.disabled=true;try{await updateDoc(commRef('notices',n.id),{pinned:!n.pinned,updatedBy:user.uid,updatedAt:serverTimestamp()});if(epoch===noticeEpoch)$('noticeStatus').textContent=n.pinned?'고정 해제 완료':'상단 고정 완료'}catch(ex){if(epoch===noticeEpoch)$('noticeStatus').textContent='변경 실패: '+ex.message}finally{pin.disabled=false}};
   const del=document.createElement('button');del.type='button';del.className='secondary small-button';del.textContent='삭제';del.onclick=async()=>{if(!canManageNotices()||!confirm('이 공지사항을 삭제할까요?'))return;const epoch=noticeEpoch;del.disabled=true;try{await deleteDoc(commRef('notices',n.id));if(epoch===noticeEpoch){if(noticeEditing===n.id)clearNoticeForm();$('noticeStatus').textContent='공지 삭제 완료'}}catch(ex){if(epoch===noticeEpoch)$('noticeStatus').textContent='삭제 실패: '+ex.message}finally{del.disabled=false}};
   controls.append(edit,pin,del);card.append(controls);
  }
  host.append(card);
 }
}
function openNoticeForm(n=null){
 if(!canManageNotices()||noticeSaving)return;
 noticeEditing=n?.id||null;
 $('noticeTitle').value=n?.title||'';$('noticeBody').value=n?.body||'';$('noticePinned').checked=n?.pinned===true;
 $('noticeFormHeading').textContent=n?'공지사항 수정':'새 공지사항';$('noticeSave').textContent=n?'수정 저장':'등록';
 $('noticeStatus').textContent='';$('noticeForm').classList.remove('hidden');
 if(typeof $('noticeForm').scrollIntoView==='function')$('noticeForm').scrollIntoView({behavior:'smooth',block:'start'});
}
$('noticeCompose').onclick=()=>openNoticeForm();
$('noticeCancel').onclick=()=>{if(!noticeSaving){clearNoticeForm();$('noticeStatus').textContent=''}};
$('noticeForm').onsubmit=async e=>{
 e.preventDefault();if(!canManageNotices()||noticeSaving)return;
 const epoch=noticeEpoch,uid=user.uid,authorName=user.name,id=noticeEditing;
 noticeSaving=true;$('noticeSave').disabled=true;$('noticeCancel').disabled=true;
 try{
  const content={...postText('notice'),pinned:$('noticePinned').checked===true,updatedBy:uid,updatedAt:serverTimestamp()};
  if(id)await updateDoc(commRef('notices',id),content);
  else await addDoc(commCollection('notices'),{...content,authorUid:uid,authorName,createdAt:serverTimestamp()});
  if(epoch===noticeEpoch){clearNoticeForm();$('noticeStatus').textContent=id?'공지 수정 완료':'공지 등록 완료'}
 }catch(ex){if(epoch===noticeEpoch)$('noticeStatus').textContent='공지 저장 실패: '+ex.message}
 finally{if(epoch===noticeEpoch){noticeSaving=false;$('noticeSave').disabled=false;$('noticeCancel').disabled=false}}
};

// v10: separate confidential author record from recipient-facing content.
function deliveryCopy(original){
 return {title:original.title,body:original.body,recipientUid:original.recipientUid,recipientName:original.recipientName,createdAt:original.createdAt};
}
async function sendPrivateMessage(original){
 if(!isLeader())throw Error('개별 전달은 지정된 원장만 가능합니다.');
 const ref=doc(commCollection('privateMessages')),batch=writeBatch(db);
 batch.set(ref,original);batch.set(commRef('privateDeliveries',ref.id),deliveryCopy(original));await batch.commit();
}
async function deletePrivateMessage(id){
 if(!isLeader())throw Error('삭제 권한이 없습니다.');
 const batch=writeBatch(db);
 batch.delete(commRef('privateMessages',id));batch.delete(commRef('privateDeliveries',id));await batch.commit();
}
async function migratePrivateMessage(id){
 if(!isLeader())throw Error('전환 권한이 없습니다.');
 const source=commRef('privateMessages',id),target=commRef('privateDeliveries',id);
 return runTransaction(db,async tx=>{
  const original=await tx.get(source),delivery=await tx.get(target);
  if(!original.exists()||delivery.exists())return false;
  tx.set(target,deliveryCopy(original.data()));return true;
 });
}
$('privateMigrate').onclick=async()=>{
 if(!isLeader()||!privateReady||privateMigrating)return;
 if(!confirm('기존 전달사항의 원본 발신 기록은 보존하고, 수신 원장용 익명 복사본을 생성합니다. 이미 변환된 글은 건너뜁니다. 계속할까요?'))return;
 const epoch=commEpoch,rows=[...privateRows];let converted=0,failed=0;
 privateMigrating=true;$('privateMigrate').disabled=true;
 try{
  for(const row of rows){
   if(epoch!==commEpoch||!isLeader())break;
   try{if(await migratePrivateMessage(row.id))converted++}catch(ex){failed++}
  }
  if(epoch===commEpoch)$('privateStatus').textContent=failed?'익명 전환 '+converted+'건 완료, '+failed+'건 실패. 다시 시도해 주세요.':'기존 전달 익명 전환 완료 ('+converted+'건 신규, 나머지는 이미 전환됨 또는 삭제됨).';
 }finally{if(epoch===commEpoch){privateMigrating=false;$('privateMigrate').disabled=false}}
};

// Contract settings live in Firestore, not the public GitHub source.
function stopLeaveContracts(){
 if(leaveContractUnsub)leaveContractUnsub();leaveContractUnsub=null;leaveContracts={};leaveContractReady=false;leaveScheduleReady=false;leaveMembersReady=false;leaveImportBusy=false;leaveContractError='';
 $('leaveContractFile').value='';$('leaveContractSave').disabled=false;$('leaveContractStatus').textContent='';
}
function startLeaveContracts(){
 const epoch=authEpoch,uid=user.uid,live=()=>epoch===authEpoch&&user?.uid===uid;
 leaveContractUnsub=onSnapshot(collection(db,'hospitals',hospital,'leaveContracts'),{includeMetadataChanges:true},snap=>{
  if(!live()||snap.metadata.fromCache)return;
  leaveContractError='';leaveContractReady=true;leaveContracts=Object.fromEntries(snap.docs.map(d=>[d.id,d.data().startMonthDay]));
  if(isAdmin&&!leaveImportBusy)$('leaveContractStatus').textContent=Object.keys(leaveContracts).length+'명 설정 완료';
  renderLeaveSummary();renderRequests();
 },ex=>{if(!live())return;leaveContractError=ex.message;leaveContractReady=false;leaveContracts={};renderLeaveSummary();renderRequests();if(isAdmin)$('leaveContractStatus').textContent='설정 조회 실패: '+ex.message});
}
$('leaveContractImport').onsubmit=async e=>{
 e.preventDefault();if(!isAdmin||!user||leaveImportBusy)return;
 if(!leaveContractReady||!leaveMembersReady){$('leaveContractStatus').textContent='회원과 설정 정보를 먼저 불러와 주세요.';return}
 const file=$('leaveContractFile').files?.[0];if(!file)return;
 const epoch=authEpoch,uid=user.uid,live=()=>epoch===authEpoch&&user?.uid===uid&&isAdmin;
 leaveImportBusy=true;$('leaveContractSave').disabled=true;
 try{
  const entries=JSON.parse(await file.text());if(!Array.isArray(entries)||entries.length>60||!entries.length)throw Error('설정 파일 형식이 올바르지 않습니다.');
  const mapped=new Map();
  for(const item of entries){
   if(!item||typeof item.name!=='string'||!validMonthDay(item.startMonthDay))throw Error('이름 또는 계약 시작일 형식이 올바르지 않습니다.');
   const matches=staff.filter(d=>d.name.trim()===item.name.trim());
   if(matches.length!==1)throw Error(item.name+': 활성 원장 계정을 정확히 한 명 찾을 수 없습니다. 회원관리를 확인해 주세요.');
   const target=matches[0].uid;if(mapped.has(target))throw Error('중복 계정: '+item.name);
   mapped.set(target,item.startMonthDay);
  }
  if(!live())return;
  if(!confirm(mapped.size+'명의 연차 집계 설정을 적용할까요? 설정에 없는 원장은 연차표에서 제외되며 기존 근무·연차 기록은 삭제되지 않습니다.'))return;
  const batch=writeBatch(db);for(const [id,startMonthDay] of mapped)batch.set(doc(db,'hospitals',hospital,'leaveContracts',id),{startMonthDay,updatedBy:uid,updatedAt:serverTimestamp()});
  for(const id of Object.keys(leaveContracts))if(!mapped.has(id))batch.delete(doc(db,'hospitals',hospital,'leaveContracts',id));
  await batch.commit();if(live()){$('leaveContractStatus').textContent=mapped.size+'명 설정 적용 완료';$('leaveContractFile').value=''}
 }catch(ex){if(live())$('leaveContractStatus').textContent='설정 실패: '+ex.message}
 finally{if(live()){leaveImportBusy=false;$('leaveContractSave').disabled=false}}
};

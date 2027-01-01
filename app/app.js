'use strict';
const $=id=>document.getElementById(id);
const el=(t,p={},...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k.filter(x=>x!=null));return e};
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
const f2=n=>(Number(n)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const r2=n=>Math.round(n*100)/100, uid=()=>crypto.randomUUID();
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
const thDate=s=>s.split('-').reverse().join('/');
const sum=(a,k)=>r2(a.reduce((t,x)=>t+x[k],0));

/* ---------- ข้อมูลในเครื่อง ---------- */
let cfg=get('w.cfg'), D=get('w.data'), Q=get('w.queue',[]), out=get('w.out',[]), cur=get('w.rec',''), view='In';
let busy=false, netErr='', again=false;
function readLink(t){
  const h=String(t).split('#')[1];if(!h)return null;
  try{const o=JSON.parse(atob(h.replace(/-/g,'+').replace(/_/g,'/')));return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(o.u)&&o.k?{u:o.u,k:o.k}:null}catch{return null}
}
function useCfg(c){if(cfg&&(cfg.u!==c.u)){if(Q.length)return false;D=null;out=[];put('w.data',null);put('w.out',out)}cfg=c;put('w.cfg',cfg);return true}
async function call(a,body={}){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),45000);let r;
  try{r=await fetch(cfg.u,{method:'POST',body:JSON.stringify({key:cfg.k,a,...body}),signal:c.signal,redirect:'follow'});r=await r.json()}
  catch{throw Object.assign(new Error('ต่อระบบไม่ได้ ลองใหม่เมื่อมีเน็ต'),{net:true})}
  finally{clearTimeout(t)}
  if(!r.ok)throw new Error(r.error);return r.data;
}
function overlay(){ // ม้วนที่ยังไม่ได้ส่งขึ้นระบบ ให้เห็นในเครื่องทันที
  for(const q of Q){const i=D.rolls.findIndex(r=>r.code===q.code);
    if(q.op==='del'){if(i>=0)D.rolls.splice(i,1)}
    else if(i>=0)D.rolls[i]={...D.rolls[i],...q.r};else D.rolls.push({note:'',...q.r})}
}
function enqueue(x){Q=Q.filter(q=>q.code!==x.code);Q.push({...x,t:uid()});const ok=put('w.queue',Q);overlay();put('w.data',D);if(!ok)say('ที่เก็บในเครื่องเต็ม ม้วนนี้อาจหายถ้าปิดหน้า ต่อเน็ตก่อนยิงต่อ',true);sync()}
async function sync(){
  if(!cfg)return;if(busy){again=true;return}
  busy=true;again=false;pill();
  try{
    while(Q.length){
      const q=Q[0];
      if(q.op==='del'){await call('del',{code:q.code});Q=Q.filter(x=>x.t!==q.t)}
      else{
        const n=Q.findIndex(x=>x.op==='del'),b=Q.slice(0,n<0?50:Math.min(n,50)),ids=b.map(x=>x.t);
        const r=await call('rolls',{rolls:b.map(x=>x.r)});
        Q=Q.filter(x=>!ids.includes(x.t));
        if(r.bad.length)say('ไม่ได้บันทึก '+r.bad.map(x=>x.code+' ('+x.why+')').join(', '),true);
      }
      put('w.queue',Q);
    }
    D=await call('state');netErr='';overlay();put('w.data',D);
  }catch(e){
    netErr=e.message;
    if(!e.net&&Q[0]?.op==='del'){say(e.message,true);Q.shift();put('w.queue',Q)}
  }
  busy=false;draw();if(again)sync();
}
function pill(){
  const b=$('sync');b.className='small';
  b.textContent=busy?'กำลังส่งข้อมูล…':Q.length?`รอส่ง ${Q.length} ม้วน`:netErr?'ไม่ได้เชื่อมต่อ':'ข้อมูลล่าสุด';
  b.title=netErr;
}
$('sync').onclick=()=>{if(netErr&&!busy)say(netErr,true);sync()};
addEventListener('online',sync);document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
setInterval(()=>{if(Q.length&&!busy)sync()},20000);

/* ---------- หน้า ---------- */
const TITLE={Rec:'รับใบ',In:'ยิงเข้า',Out:'ยิงออก',Notes:'ใบส่ง'};
function go(v){if(view!==v&&running)stop();view=v;draw();scrollTo(0,0)}
$('nav').onclick=e=>{const v=e.target.dataset.v;if(v)go(v)};
function draw(){
  const on=!!cfg&&!!D;
  $('vSetup').hidden=!!cfg;$('nav').hidden=!on;$('sync').hidden=!cfg;pill();
  for(const v of ['Rec','In','Out','Notes'])$('v'+v).hidden=!on||view!==v;
  const scan=on&&(view==='Out'||view==='In'&&!!rec(cur));
  $('vScan').hidden=!scan;$('inList').hidden=!on||view!=='In';$('outList').hidden=!on||view!=='Out';
  $('title').textContent=on?TITLE[view]:'รับส่งงาน';
  for(const b of $('nav').children)b.dataset.v===view?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');
  if(!on)return;
  fillRec();drawIn();drawOut();drawNotes();
}
const rec=id=>D.recs.find(r=>r.id===id), rollsOf=id=>D.rolls.filter(r=>r.rid===id);
const lotRows=r=>D.f1.filter(x=>x.so===r.so&&x.lot===r.lot);
function say(t,bad){$('scanMsg').textContent=t;$('scanMsg').className='msg'+(bad?' warn':'')}

/* ---------- รับใบ ---------- */
const opts=(s,a,first)=>{const v=s.value;s.replaceChildren(...(first!=null?[el('option',{value:'',textContent:first})]:[]),...a.map(x=>el('option',{value:x,textContent:x})));if(a.includes(v))s.value=v};
let photo='',recId=uid(),filled='';
function fillRec(){
  const key=JSON.stringify([D.cust,D.stat]);
  if(filled!==key){opts($('rCust'),D.cust,'เลือก');opts($('rSt'),D.stat.filter(x=>x!=='ไม่มีตัวอย่าง'));filled=key}
  for(const [id,k] of [['lots','lot'],['colors','color']])$(id).replaceChildren(...[...new Set(D.f1.map(x=>x[k]))].map(value=>el('option',{value})));
  if(!$('rDate').value)$('rDate').value=today();
}
const val=id=>$(id).value.trim();
$('rHas').onchange=()=>{$('sampleBox').hidden=!$('rHas').checked;$('rSn').required=$('rHas').checked};
function known(){
  const no=val('rNo'),hit=D.f1.filter(x=>no&&x.no===no);
  if(hit.length===1){ // คีย์ไว้ในไฟล์1 แล้ว: ดึงมาใช้ ไม่เพิ่มแถวซ้ำ
    const x=hit[0];$('rDate').value=x.date;$('rFl').value=x.fl;$('rSo').value=x.so;$('rCust').value=x.cust;$('rLot').value=x.lot;$('rColor').value=x.color;$('rRolls').value=x.rolls;$('rYd').value=x.yd;
    $('rHas').checked=x.sn>0;$('rHas').onchange();$('rSn').value=x.sn||'';$('rSy').value=x.sy||'';$('rSno').value=x.sno;if(x.st)$('rSt').value=x.st;
    $('rHint').textContent='ใบนี้มีในไฟล์1 แล้ว ใช้ข้อมูลเดิม ไม่เพิ่มแถวใหม่';return;
  }
  $('rHint').textContent=hit.length>1?'เลขนี้มีหลายกองในไฟล์1 กรอก SO และเบอร์กองให้ตรงกับแถวเดิม':'';
}
$('rNo').onchange=known;
$('rFl').onchange=()=>{const fl=val('rFl').toUpperCase();$('rFl').value=fl;const x=D.f1.filter(x=>x.fl===fl).pop();if(!x)return;
  if(!val('rSo'))$('rSo').value=x.so;else if(val('rSo')!==x.so)$('rHint').textContent=`${fl} เคยใช้กับ SO ${x.so} ตรวจอีกครั้ง`;
  if(!val('rCust'))$('rCust').value=x.cust};
$('rLot').onchange=()=>{$('rLot').value=val('rLot').toUpperCase();const x=D.f1.find(x=>x.so===val('rSo')&&x.lot===val('rLot'));if(x&&!val('rColor'))$('rColor').value=x.color};
$('photo').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const i=await createImageBitmap(f),k=Math.min(1,2000/Math.max(i.width,i.height)),c=el('canvas',{width:Math.round(i.width*k),height:Math.round(i.height*k)});
    c.getContext('2d').drawImage(i,0,0,c.width,c.height);photo=c.toDataURL('image/jpeg',.8).split(',')[1];$('photoText').textContent='มีรูปแล้ว ถ่ายใหม่'}
  catch{rmsg('เปิดรูปนี้ไม่ได้ ใช้รูป JPG หรือ PNG',true)}
};
function rmsg(t,bad){$('rMsg').textContent=t;$('rMsg').className=bad?'warn':'ok'}
let sure='';
$('recForm').onsubmit=async e=>{
  e.preventDefault();
  const has=$('rHas').checked,r={id:recId,date:val('rDate'),no:val('rNo'),cust:val('rCust'),so:val('rSo'),fl:val('rFl'),lot:val('rLot'),color:val('rColor'),rolls:+val('rRolls'),yd:+val('rYd'),kg:+val('rKg')||0,sn:has?+val('rSn'):0,sy:has?+val('rSy'):0,sno:has?val('rSno'):'',st:has?val('rSt'):''};
  const w=[],old=D.f1.find(x=>x.so===r.so&&x.lot===r.lot);
  if(!photo)w.push('ยังไม่มีรูปใบรับ');
  if(!r.so)w.push('ไม่มี SO ใบนี้จะไม่เข้ายอดค้าง');
  if(old&&(old.color!==r.color||old.cust!==r.cust))w.push(`SO กับกองนี้เคยรับเป็น ${old.cust} สี ${old.color}`);
  if(r.sn>r.rolls||r.sy>r.yd)return rmsg('ตัวอย่างมากกว่ายอดรวม',true);
  const k=JSON.stringify([r,w]);
  if(w.length&&sure!==k){sure=k;return rmsg(w.join(' / ')+' ถ้าถูกแล้ว กดบันทึกอีกครั้ง',true)}
  $('rSave').disabled=true;rmsg('กำลังบันทึก…');
  try{
    const x=await call('receipt',{r:{...r,photo}});
    if(!rec(x.id))D.recs.push(x);cur=x.id;put('w.rec',cur);put('w.data',D);
    photo='';recId=uid();sure='';$('recForm').reset();$('rHas').onchange();$('photoText').textContent='ถ่ายรูปใบรับ';$('rHint').textContent='';$('rMsg').textContent='';
    say(`บันทึกใบ ${x.no} แล้ว ยิงม้วนได้เลย`);go('In');sync();
  }catch(er){rmsg(er.message+(er.net?' ข้อมูลที่กรอกยังอยู่':''),true)}
  $('rSave').disabled=false;
};

/* ---------- ยิงเข้า ---------- */
function drawIn(){
  const open=D.recs.filter(r=>{const a=rollsOf(r.id);return r.id===cur||a.length<r.rolls||a.some(x=>!x.note)}).reverse();
  if(!rec(cur))cur='';
  $('inRec').replaceChildren(el('option',{value:'',textContent:open.length?'เลือกใบรับ':'ยังไม่มีใบรับ ไปที่ รับใบ ก่อน'}),...open.map(r=>el('option',{value:r.id,textContent:`${r.no} · ${r.lot} · ${rollsOf(r.id).length}/${r.rolls} พับ`})));
  $('inRec').value=cur;
  const r=rec(cur),a=r?rollsOf(cur):[],n=a.length,k=sum(a,'kg'),y=sum(a,'yd');
  $('tR').textContent=n;$('tR2').textContent=r?`จาก ${r.rolls} พับ`:'พับ';
  $('tK').textContent=f2(k);$('tK2').textContent=r?.kg?`จาก ${f2(r.kg)} กก.`:'กก.';
  $('tY').textContent=f2(y);$('tY2').textContent=r?`จาก ${f2(r.yd)} หลา`:'หลา';
  const c=$('inCheck');c.textContent='';
  if(r&&n){
    const dk=r.kg?r2(k-r.kg):0,dy=r2(y-r.yd),sg=x=>(x>0?'เกิน ':'ขาด ')+f2(Math.abs(x));
    if(n<r.rolls){c.className='soft';c.textContent=`เหลืออีก ${r.rolls-n} พับ`}
    else if(n>r.rolls){c.className='warn';c.textContent=`ยิงเกินใบรับ ${n-r.rolls} พับ`}
    else if(dk||dy){c.className='warn';c.textContent='ครบทุกพับ แต่ยอดไม่ตรงใบรับ: '+[dk&&sg(dk)+' กก.',dy&&sg(dy)+' หลา'].filter(Boolean).join(', ')+' ตรวจตัวเลขในรายการ'}
    else{c.className='ok';c.textContent='ครบทุกพับ ยอดตรงใบรับ'}
  }
  $('rolls').replaceChildren(...a.map((x,i)=>el('li',{},el('button',{className:'item',disabled:!!x.note,onclick:()=>openEntry(x.code,x)},
    el('span',{},el('b',{textContent:x.code}),el('span',{className:'soft',textContent:[`ลำดับ ${i+1}`,x.no&&'พับที่ '+x.no,x.s&&'ตัวอย่าง',x.note&&'ส่งแล้ว '+x.note,Q.some(q=>q.code===x.code)&&'รอส่งข้อมูล'].filter(Boolean).join(' · ')})),
    el('span',{className:'num',textContent:`${f2(x.kg)} กก.\n${f2(x.yd)} หลา`,style:'white-space:pre-line'})))).reverse());
}
$('inRec').onchange=e=>{cur=e.target.value;put('w.rec',cur);draw()};

/* ช่องคีย์: พิมพ์ 2210 = 22.10 */
let E=null;
function openEntry(code,old){
  E={code,old,rid:cur,f:'Kg',Kg:old?String(Math.round(old.kg*100)):'',Yd:old?String(Math.round(old.yd*100)):'',fresh:!!old,sure:''};
  const r=rec(cur);$('eTop').textContent=`${r.no} · ${r.lot} · `+(old?'แก้ตัวเลข':`พับที่ยิง ${rollsOf(cur).length+1} จาก ${r.rolls}`);
  $('eCode').textContent=code;$('eS').checked=!!old?.s;$('eNo').value=old?.no||'';$('eDel').hidden=!old;$('eDel').textContent='ลบม้วนนี้';$('eMsg').textContent='';
  $('entry').hidden=false;drawE();$('eOk').focus({preventScroll:true});
}
function drawE(){
  for(const k of ['Kg','Yd']){$('f'+k).querySelector('b').textContent=f2(E[k]/100);$('f'+k).setAttribute('aria-pressed',E.f===k)}
  $('eOk').textContent=E.f==='Kg'?'ต่อไป: หลา':E.old?'บันทึก':'บันทึก แล้วยิงต่อ';
}
function key(k){
  if(k==='⌫')E[E.f]=E.fresh?'':E[E.f].slice(0,-1);
  else if(k==='ล้าง')E[E.f]='';
  else if((E.fresh?'':E[E.f]).length<5)E[E.f]=(E.fresh?'':E[E.f])+k;
  E.fresh=false;E.sure='';$('eMsg').textContent='';drawE();
}
$('pad').append(...['1','2','3','4','5','6','7','8','9','ล้าง','0','⌫'].map(k=>el('button',{type:'button',textContent:k,onclick:()=>key(k)})));
for(const k of ['Kg','Yd'])$('f'+k).onclick=()=>{E.f=k;E.fresh=!!E[k];drawE()};
function odd(kg,yd){ // เตือนอย่างเดียว ไม่แก้ตัวเลขให้
  if(kg>=yd)return 'น้ำหนักมากกว่าหลา อาจใส่สลับช่อง';
  const r=rec(E.rid),a=rollsOf(E.rid).filter(x=>x.code!==E.code);
  const ref=r.kg?r.kg/r.yd:a.length?sum(a,'kg')/sum(a,'yd'):0;
  return ref&&Math.abs(kg/yd/ref-1)>.12?'น้ำหนักกับหลาต่างจากม้วนอื่นในใบนี้มาก':'';
}
$('eOk').onclick=()=>{
  if(E.f==='Kg'){if(!+E.Kg){$('eMsg').textContent='ใส่น้ำหนักก่อน';return}E.f='Yd';E.fresh=!!E.Yd;return drawE()}
  const kg=E.Kg/100,yd=E.Yd/100;
  if(!kg||!yd){$('eMsg').textContent=kg?'ใส่หลาก่อน':'ใส่น้ำหนักก่อน';return}
  const w=odd(kg,yd),k=kg+'|'+yd;
  if(w&&E.sure!==k){E.sure=k;$('eMsg').textContent=w+' ถ้าตรงป้ายแล้ว กดบันทึกอีกครั้ง';return}
  enqueue({op:'roll',code:E.code,r:{code:E.code,rid:E.rid,no:$('eNo').value.trim(),kg,yd,s:$('eS').checked,at:Date.now()}});
  say(`บันทึก ${E.code} แล้ว: ${f2(kg)} กก. ${f2(yd)} หลา`);closeE();
};
$('eDel').onclick=()=>{if($('eDel').textContent!=='กดอีกครั้งเพื่อลบ'){$('eDel').textContent='กดอีกครั้งเพื่อลบ';return}out=out.filter(c=>c!==E.code);put('w.out',out);enqueue({op:'del',code:E.code});say('ลบ '+E.code+' แล้ว');closeE()};
$('eCancel').onclick=()=>closeE();
function closeE(){$('entry').hidden=true;if(E)seen.set(E.code,performance.now());E=null;draw()}
addEventListener('keydown',e=>{
  if(!E||e.target===$('eNo'))return;
  if(/^\d$/.test(e.key))key(e.key);else if(e.key==='Backspace')key('⌫');else if(e.key==='Escape')closeE();
  else if(e.key==='Enter'){e.preventDefault();$('eOk').click()}
});

/* ---------- ยิงออก ---------- */
let wash=get('w.wash',''),memo={},force={},nid=get('w.nid',{});
function drawOut(){
  out=out.filter(c=>D.rolls.some(r=>r.code===c&&!r.note));put('w.out',out);
  const g={};
  for(const c of out){const x=D.rolls.find(r=>r.code===c),r=rec(x.rid);if(r)(g[[r.cust,r.so,r.lot].join('|')]??={r,a:[]}).a.push(x)}
  const box=$('outList');
  if(box.contains(document.activeElement)&&/INPUT|SELECT/.test(document.activeElement.tagName)&&box.dataset.k===JSON.stringify(out))return;
  box.dataset.k=JSON.stringify(out);
  const gs=Object.entries(g);
  box.replaceChildren(...(gs.length?gs.map(([k,{r,a}])=>{
    const m=memo[k]??={date:today(),wash:D.wash.includes(wash)?wash:'',remark:'',msg:''};
    const st=lotRows(r).filter(x=>x.sn>0).pop()?.st,wait=st&&st!=='อนุมัติแล้ว'&&a.some(x=>!x.s);
    const all=D.recs.filter(x=>x.so===r.so&&x.lot===r.lot&&x.cust===r.cust).flatMap(x=>rollsOf(x.id)).filter(x=>!x.note).length;
    const sel=el('select',{onchange:e=>{m.wash=wash=e.target.value;put('w.wash',wash)}});opts(sel,D.wash,'เลือก');sel.value=m.wash;
    return el('div',{className:'group'},
      el('h2',{textContent:`${r.so?'SO '+r.so:'ไม่มี SO'} · ${r.lot}`}),el('p',{className:'soft',textContent:`${r.cust} · ${r.color} · ${r.fl}`}),
      el('div',{className:'tot'},...[[a.length,`จากที่ค้าง ${all} พับ`],[f2(sum(a,'kg')),'กก.'],[f2(sum(a,'yd')),'หลา']].map(([b,t])=>el('div',{},el('b',{textContent:b}),t))),
      wait?el('p',{className:'warn',textContent:`ตัวอย่างกองนี้: ${st} ยังไม่อนุมัติ`}):null,
      el('div',{className:'grid'},el('label',{},'วันที่ส่ง',el('input',{type:'date',value:m.date,onchange:e=>m.date=e.target.value})),el('label',{},'วิธีซัก',sel),
        el('label',{className:'full'},'หมายเหตุ',el('input',{value:m.remark,oninput:e=>m.remark=e.target.value}))),
      el('p',{className:'warn',role:'status',textContent:m.msg,style:'margin:8px 0'}),
      el('button',{className:'main wide',disabled:!!m.busy,textContent:m.busy?'กำลังออกใบส่ง…':`ออกใบส่ง ${a.length} พับ`,onclick:()=>issue(k,r,a,wait)}),
      el('ul',{style:'margin-top:8px'},...a.map(x=>el('li',{},el('button',{className:'item',onclick:()=>{out=out.filter(c=>c!==x.code);draw();say('เอา '+x.code+' ออกจากใบส่งแล้ว')}},
        el('span',{},el('b',{textContent:x.code}),el('span',{className:'soft',textContent:'กดเพื่อเอาออก'+(x.s?' · ตัวอย่าง':'')})),el('span',{className:'num',textContent:f2(x.kg)+' กก.'}))))));
  }):[el('p',{className:'soft',textContent:'ยังไม่มีม้วนในใบส่ง'})]));
}
async function issue(k,r,a,wait){
  const m=memo[k],codes=a.map(x=>x.code),sig=JSON.stringify(codes);
  if(!m.wash){m.msg='เลือกวิธีซักก่อน';return drawOut()}
  if(!m.date){m.msg='ใส่วันที่ส่งก่อน';return drawOut()}
  if(Q.length){m.msg='ยังมีม้วนรอส่งข้อมูล รอให้ส่งครบก่อน';sync();return drawOut()}
  if(force[k]!==sig){force[k]=sig;m.msg=(wait?'ตัวอย่างยังไม่อนุมัติ ':'')+`ตรวจจำนวน ${a.length} พับ แล้วกดอีกครั้งเพื่อออกใบส่ง`;return drawOut()}
  // ใช้ id เดิมถ้าลองใหม่ จะได้ไม่ออกใบซ้ำ
  if(nid[k]?.sig!==sig)nid[k]={sig,id:uid()};put('w.nid',nid);
  m.busy=true;m.msg='';drawOut();
  try{
    const n=await call('note',{n:{id:nid[k].id,codes,date:m.date,wash:m.wash,remark:m.remark}});
    for(const x of D.rolls)if(codes.includes(x.code))x.note=n.no;
    D.notes=D.notes.filter(x=>x.no!==n.no).concat(n);put('w.data',D);
    delete memo[k];delete force[k];delete nid[k];put('w.nid',nid);out=out.filter(c=>!codes.includes(c));
    openNote=n.no;go('Notes');sync();
  }catch(e){m.busy=false;m.msg=e.message;drawOut()}
}

/* ---------- ใบส่ง ---------- */
let openNote='';
function drawNotes(){
  const a=[...D.notes].reverse().slice(0,100);
  $('notes').replaceChildren(...(a.length?a.map(n=>{
    const li=el('li',{},el('button',{className:'item',onclick:()=>{openNote=openNote===n.no?'':n.no;drawNotes()}},
      el('span',{},el('b',{textContent:n.no}),el('span',{className:'soft',textContent:`${thDate(n.date)} · SO ${n.so||'-'} · ${n.lot}`})),el('span',{className:'num',textContent:n.rolls+' พับ'})));
    if(openNote===n.no)li.append(el('div',{className:'group'},el('p',{textContent:`${n.cust} · ${n.color} · ${n.wash}`}),el('p',{textContent:`${f2(n.kg)} กก. · ${f2(n.yd)} หลา`}),
      n.status!=='ออกแล้ว'?el('p',{className:'warn',textContent:'ยังลงไฟล์1 ไม่ครบ'}):null,
      pdfBox(n)));
    return li;
  }):[el('li',{className:'soft',textContent:'ยังไม่มีใบส่ง'})]));
}
function paper(n){
  const a=D.rolls.filter(r=>r.note===n.no),long=a.some(x=>x.code.length>18),per=long?a.length:Math.ceil(a.length/2);
  const tb=(b,o)=>el('table',{},el('thead',{},el('tr',{},...['#','รหัสม้วน','กก.','หลา'].map(t=>el('th',{textContent:t})))),el('tbody',{},...b.map((x,i)=>el('tr',{},...[o+i+1,x.code+(x.s?' (ตัวอย่าง)':''),f2(x.kg),f2(x.yd)].map(t=>el('td',{textContent:t}))))));
  const cols=()=>long||a.length<13?[tb(a,0)]:[tb(a.slice(0,per),0),tb(a.slice(per),per)]; // สร้างใหม่ทุกแผ่น
  return ['ต้นฉบับ','สำเนา'].map(c=>el('div',{className:'sheet'},
    el('div',{className:'top'},el('div',{},el('h2',{textContent:D.shop.name||''}),el('p',{textContent:D.shop.addr||''}),el('p',{textContent:D.shop.tel?'โทร '+D.shop.tel:''})),el('div',{style:'text-align:right'},el('h2',{textContent:'ใบส่งของ'}),el('p',{textContent:c}),el('p',{textContent:'เลขที่ '+n.no}),el('p',{textContent:'วันที่ '+thDate(n.date)}))),
    el('div',{className:'meta'},...[['ลูกค้า',n.cust],['SO',n.so||''],['เบอร์กอง',n.lot],['PO',n.fl],['สี',n.color],['วิธีซัก',n.wash],['หมายเหตุ',n.remark]].map(([k,v])=>el('p',{},el('b',{textContent:k+' '}),v||''))),
    el('div',{className:!long&&a.length>12?'cols':''},...cols()),
    el('p',{className:'sum',textContent:`รวม ${n.rolls} พับ   ${f2(n.kg)} กก.   ${f2(n.yd)} หลา`}),
    el('div',{className:'sign'},el('p',{textContent:'ผู้ส่งของ'}),el('p',{textContent:'ผู้รับของ'}))));
}
function printNote(n){$('paper').replaceChildren(...paper(n));print()}

/* ใบส่งเป็น PDF: มือถือหลายแบบไม่ยอมเปิดหน้าพิมพ์จากเว็บ จึงทำเป็นไฟล์แล้วส่งให้หน้าแชร์ของเครื่อง */
const pdfs={}; // เตรียมไฟล์ไว้ก่อนแตะปุ่ม เพราะ iPhone ให้เปิดหน้าแชร์ได้เฉพาะทันทีที่แตะ
const FONT='"IBM Plex Sans Thai",sans-serif';
async function pdfFile(n){
  const a=D.rolls.filter(r=>r.note===n.no),key=JSON.stringify([n,a,D.shop]);
  if(pdfs[n.no]?.key===key)return pdfs[n.no].file;
  const late=new Promise(r=>setTimeout(r,4000)); // เน็ตหลุดก็ใช้ตัวหนังสือของเครื่อง
  await Promise.race([late,Promise.all(['400','700'].map(w=>document.fonts.load(`${w} 27px ${FONT}`,'กA1'))).catch(()=>{})]);
  const file=new File([pdfBytes(['ต้นฉบับ','สำเนา'].flatMap(c=>sheets(n,a,c)))],n.no+'.pdf',{type:'application/pdf'});
  pdfs[n.no]={key,file};return file;
}
function sheets(n,a,copy){ // A4 ที่ 200 จุดต่อนิ้ว
  const W=1654,H=2339,M=95,R=W-M,RH=47,two=a.length>12&&!a.some(x=>x.code.length>18),per=27*(two?2:1),pages=Math.max(1,Math.ceil(a.length/per));
  return Array.from({length:pages},(_,p)=>{
    const c=el('canvas',{width:W,height:H}),g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,W,H);g.fillStyle='#000';g.strokeStyle='#555';g.lineWidth=2;
    const T=(t,x,y,o={})=>{g.font=`${o.b?700:400} ${o.s||27}px ${FONT}`;g.textAlign=o.a||'left';g.fillText(t,x,y,o.w)};
    T(D.shop.name||'',M,140,{s:42,b:1,w:900});T(D.shop.addr||'',M,190,{w:1050});T(D.shop.tel?'โทร '+D.shop.tel:'',M,230,{w:900});
    T('ใบส่งของ',R,140,{s:42,b:1,a:'right'});T(copy+(pages>1?`  หน้า ${p+1}/${pages}`:''),R,190,{a:'right'});T('เลขที่ '+n.no,R,230,{a:'right'});T('วันที่ '+thDate(n.date),R,270,{a:'right'});
    [['ลูกค้า',n.cust],['SO',n.so],['เบอร์กอง',n.lot],['PO',n.fl],['สี',n.color],['วิธีซัก',n.wash],['หมายเหตุ',n.remark]].forEach(([k,v],i)=>{
      const x=i%2?W/2+12:M,y=335+(i>>1)*43;T(k,x,y,{b:1});const kw=g.measureText(k+' ').width;T(String(v||''),x+kw,y,{w:(i===6?R-M:W/2-M-24)-kw});
    });
    const part=a.slice(p*per,p*per+per),rows=two?Math.ceil(part.length/2):part.length,cw=two?(R-M-24)/2:R-M;let y0=505;
    for(let k=0;k<(two?2:1);k++){
      const b=two?part.slice(k*rows,k*rows+rows):part,x=M+k*(cw+24),e=[x,x+66,x+cw-250,x+cw-125,x+cw];
      [['#','รหัสม้วน','กก.','หลา'],...b.map((r,i)=>[p*per+k*rows+i+1,r.code+(r.s?' (ตัวอย่าง)':''),f2(r.kg),f2(r.yd)])].forEach((r,i)=>{
        const y=y0+i*RH;r.forEach((t,j)=>{g.strokeRect(e[j],y,e[j+1]-e[j],RH);T(String(t),j===1?e[1]+10:e[j+1]-10,y+33,{b:!i,a:j===1?'left':'right',w:e[j+1]-e[j]-20})});
      });
    }
    const y=y0+(rows+1)*RH+60;
    if(p===pages-1){
      T(`รวม ${n.rolls} พับ     ${f2(n.kg)} กก.     ${f2(n.yd)} หลา`,R,y,{s:36,b:1,a:'right'});
      [[M,W/2-12,'ผู้ส่งของ'],[W/2+12,R,'ผู้รับของ']].forEach(([l,r,t])=>{g.setLineDash([4,6]);g.beginPath();g.moveTo(l,y+130);g.lineTo(r,y+130);g.stroke();g.setLineDash([]);T(t,(l+r)/2,y+170,{a:'center'})});
    }else T('มีต่อหน้าถัดไป',R,y,{a:'right'});
    return c;
  });
}
function pdfBytes(cs){ // PDF ที่แต่ละหน้าเป็นรูป JPEG เต็มหน้า A4
  let s='%PDF-1.4\n';const at=[],obj=b=>{at.push(s.length);s+=`${at.length} 0 obj\n${b}\nendobj\n`};
  obj('<</Type/Catalog/Pages 2 0 R>>');obj(`<</Type/Pages/Count ${cs.length}/Kids[${cs.map((_,i)=>`${3+i*3} 0 R`).join(' ')}]>>`);
  cs.forEach((c,i)=>{
    const k=3+i*3,j=atob(c.toDataURL('image/jpeg',.9).split(',')[1]),d='q 595.28 0 0 841.89 0 0 cm /I Do Q';
    obj(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${k+2} 0 R>>>>/Contents ${k+1} 0 R>>`);
    obj(`<</Length ${d.length}>>stream\n${d}\nendstream`);
    obj(`<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>stream\n${j}\nendstream`);
  });
  const x=s.length;s+=`xref\n0 ${at.length+1}\n0000000000 65535 f \n${at.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<</Size ${at.length+1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Uint8Array.from(s,ch=>ch.charCodeAt(0));
}
function pdfBox(n){
  const touch=matchMedia('(pointer:coarse)').matches,msg=el('p',{className:'warn'}),b=el('button',{className:'main wide',style:'margin-top:10px',textContent:touch?'กำลังเตรียมใบส่ง…':'พิมพ์ ต้นฉบับ + สำเนา',disabled:touch});
  const a=el('a',{className:'btn wide',style:'margin-top:10px;text-decoration:none',textContent:'เปิดไฟล์ PDF',target:'_blank',hidden:true});
  if(!touch)b.onclick=()=>printNote(n);
  pdfFile(n).then(f=>{
    const url=pdfs[n.no].url??=URL.createObjectURL(f);a.href=url;a.hidden=false;
    if(!touch)return;
    const can=!!navigator.canShare?.({files:[f]});b.disabled=false;b.textContent='พิมพ์ / ส่ง PDF';b.hidden=!can;
    b.onclick=()=>navigator.share({files:[f]}).catch(e=>{if(e.name!=='AbortError')msg.textContent='เปิดหน้าแชร์ไม่ได้ ให้กด "เปิดไฟล์ PDF" แทน'});
  }).catch(()=>{msg.textContent='สร้าง PDF ไม่สำเร็จ ลองเปิดหน้านี้ใหม่';b.hidden=touch});
  return el('div',{},b,a,msg);
}

/* ---------- กล้อง ---------- */
let stream=null,running=false,audio=null,flash=0,torchOn=false;const seen=new Map();
const canvas=document.createElement('canvas'),cx=canvas.getContext('2d',{willReadFrequently:true});
function beep(f,n=1){if(!audio)return;for(let i=0;i<n;i++){const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.16;o.frequency.value=f;g.gain.value=.25;o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.1)}}
function sig(ok){const c=ok?'hit':'dup';$('cam').classList.remove('hit','dup');$('cam').classList.add(c);clearTimeout(flash);flash=setTimeout(()=>$('cam').classList.remove(c),700);ok?beep(1200):beep(330,2);navigator.vibrate?.(ok?60:[80,60,80])}
function code(c){
  c=c.trim();if(!c)return;
  const x=D.rolls.find(r=>r.code===c);
  if(view==='In'){
    if(x){sig(false);return say(x.note?`${c} ส่งไปแล้วในใบ ${x.note}`:x.rid===cur?`${c} ยิงแล้ว ไม่นับซ้ำ`:`${c} อยู่ในใบรับ ${rec(x.rid)?.no||'อื่น'} แล้ว`,true)}
    sig(true);return openEntry(c);
  }
  if(!x){sig(false);return say(`${c} ยังไม่ได้ยิงเข้า ไม่มีน้ำหนักในระบบ`,true)}
  if(x.note){sig(false);return say(`${c} ส่งไปแล้วในใบ ${x.note}`,true)}
  if(out.includes(c)){sig(false);return say(`${c} อยู่ในใบส่งแล้ว ไม่นับซ้ำ`,true)}
  const r=rec(x.rid),f=out.length&&rec(D.rolls.find(y=>y.code===out[0]).rid);
  out.push(c);put('w.out',out);
  const other=f&&(f.so!==r.so||f.lot!==r.lot||f.cust!==r.cust);sig(!other);
  say(other?`${c} เป็นคนละกอง (${r.lot}) แยกเป็นอีกใบให้แล้ว`:`เพิ่ม ${c}: ${f2(x.kg)} กก. ${f2(x.yd)} หลา`,other);draw();
}
async function loop(){
  if(!running)return;const v=$('video');
  if(v.videoWidth&&!document.hidden&&!E){
    const b=$('cam').getBoundingClientRect(),k=Math.max(b.width/v.videoWidth,b.height/v.videoHeight),s=Math.min(v.videoWidth,v.videoHeight,b.height*.9/k),n=Math.round(Math.min(s,1000));
    canvas.width=canvas.height=n;cx.drawImage(v,(v.videoWidth-s)/2,(v.videoHeight-s)/2,s,s,0,0,n,n);
    try{
      const d=r=>Math.hypot((r.position.topLeft.x+r.position.bottomRight.x)/2-n/2,(r.position.topLeft.y+r.position.bottomRight.y)/2-n/2);
      const r=(await ZXingWASM.readBarcodesFromImageData(cx.getImageData(0,0,n,n),{formats:['QRCode','MicroQRCode','DataMatrix'],tryHarder:true,tryRotate:true,tryInvert:false,maxNumberOfSymbols:4})).filter(r=>r.isValid&&r.text).sort((x,y)=>d(x)-d(y))[0];
      if(r&&running&&!E){const now=performance.now(),t=seen.get(r.text);seen.set(r.text,now);if(t==null||now-t>1500)code(r.text)}
    }catch(e){say('อ่านภาพไม่สำเร็จ '+(e.message||e),true)}
  }
  setTimeout(loop,80);
}
function stop(){running=false;stream?.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null;torchOn=false;$('torch').textContent='เปิดไฟ';$('idle').hidden=false;$('stop').hidden=$('torch').hidden=true;$('start').disabled=false;$('start').textContent='เปิดกล้อง'}
$('start').onclick=async()=>{
  try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume()}catch{}
  $('start').disabled=true;$('start').textContent='กำลังเปิด…';
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(new Error(),{name:'NotSupported'});
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
    $('video').srcObject=stream;await $('video').play();
    const t=stream.getVideoTracks()[0];t.onended=stop;const c=t.getCapabilities?.()||{};
    if(c.focusMode?.includes?.('continuous'))t.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});
    $('torch').hidden=!c.torch;$('idle').hidden=true;$('stop').hidden=false;running=true;seen.clear();loop();
  }catch(e){stop();$('hint').textContent=e.name==='NotAllowedError'?'ยังไม่ได้อนุญาตกล้อง เปิดสิทธิ์กล้องของเว็บนี้ในตั้งค่าเบราว์เซอร์':e.name==='NotFoundError'?'เครื่องนี้ไม่มีกล้อง ใช้ พิมพ์รหัสแทน':'เปิดกล้องไม่ได้ ใช้ พิมพ์รหัสแทน'}
};
$('stop').onclick=stop;
$('torch').onclick=async()=>{try{await stream.getVideoTracks()[0].applyConstraints({advanced:[{torch:!torchOn}]});torchOn=!torchOn;$('torch').textContent=torchOn?'ปิดไฟ':'เปิดไฟ'}catch{$('torch').hidden=true}};
$('typeBtn').onclick=()=>{$('typeForm').hidden=!$('typeForm').hidden;if(!$('typeForm').hidden)$('typeCode').focus()};
$('typeForm').onsubmit=e=>{e.preventDefault();const c=$('typeCode').value;$('typeCode').value='';code(c)};

/* ---------- เริ่ม ---------- */
$('useLink').onclick=()=>{const c=readLink($('link').value);if(!c)return $('linkMsg').textContent='ลิงก์ไม่ถูกต้อง คัดลอกใหม่ทั้งบรรทัด';useCfg(c);draw();sync()};
const c0=readLink(location.href);if(c0&&!useCfg(c0))say('ยังมีม้วนรอส่งของลิงก์เดิม ส่งให้ครบก่อนเปลี่ยนลิงก์',true);
draw();sync();
(async()=>{try{await ZXingWASM.prepareZXingModule({overrides:{wasmBinary:Uint8Array.from(atob(window.ZXING_WASM_B64),c=>c.charCodeAt(0)).buffer},fireImmediately:true});$('start').disabled=false;$('start').textContent='เปิดกล้อง'}catch{$('start').textContent='โหลดไม่สำเร็จ';$('hint').textContent='ใช้ พิมพ์รหัสแทน หรือเปิดหน้าใหม่'}})();
navigator.serviceWorker?.register('sw.js').catch(()=>{});

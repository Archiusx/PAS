// Diagram engine copied from ICube PMS (asset editors), plus small stand-ins for the ICube globals it expects.
const escapeHtml = s => (s==null?'':String(s)).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => 'id_' + Date.now().toString(36) + Math.random().toString(36).slice(2,8);
function showToast(m){ const t = document.getElementById('toast'); t.textContent = m; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(()=>t.hidden = true, 3000); }
function conceptStarterFlowJson(){
  const actor = (id,x,y,label)=>({id, type:'user', x, y, w:108, h:88, label});
  const box = (id,x,y,label,color)=>({id, type:'process', x, y, w:210, h:72, label, color});
  const nodes = [
    actor('a-researcher', 30, 360, 'Researcher'),
    actor('a-sme', 1250, 470, 'SME Owner / Employee'),
    actor('a-gov', 220, 760, 'Government'),
    actor('a-inst', 460, 760, 'Research Institution'),
    box('b-submit', 960, 470, '(1) Problem Submission', '#EAF1FE'),
    box('b-expert', 590, 150, '(2) Recommend Expert', '#EAF1FE'),
    box('b-capture', 250, 150, '(3) Knowledge Capturing', '#EAF1FE'),
    box('b-store', 250, 30, '(4) Knowledge Storing', '#EAF1FE'),
    box('b-collab', 590, 300, '(5) Research Collaboration (MOU)', '#EAF1FE'),
    box('b-share', 960, 30, 'Knowledge Sharing', '#FDEEE6'),
    box('b-fund', 590, 450, 'Research Funding Invitation', '#EAF1FE'),
    box('b-reg', 220, 590, 'Create Regulation & Research Funding', '#FDEEE6')
  ];
  const e = (from,to)=>({id: from+'__'+to, from, to});
  const edges = [
    e('a-sme','b-submit'),
    e('b-submit','b-expert'),
    e('b-expert','a-researcher'),
    e('a-researcher','b-capture'),
    e('b-capture','b-store'),
    e('a-researcher','b-collab'),
    e('a-sme','b-collab'),
    e('a-inst','b-collab'),
    e('a-gov','b-fund'),
    e('b-fund','a-researcher'),
    e('a-gov','b-reg'),
    e('a-researcher','b-share'),
    e('b-share','a-sme')
  ];
  return JSON.stringify({nodes, edges});
}
async function newConceptFile(){
  if(!currentProjectId){ showToast('Open a project first', true); return; }
  const name = prompt('Name your conceptual model:', 'New Conceptual Model.module');
  if(!name) return;
  const finalName = /\.(module|flow)$/.test(name) ? name : name+'.module';
  const rec = { id: uid(), uploadedBy: currentUser.uid, projectId: currentProjectId, folderId: currentFolderId, name: finalName,
    type:'concept', ext:'flow', flowJson: conceptStarterFlowJson(), updatedAt: Date.now(), updatedBy: currentUser.uid };
  try{
    await withRetry(()=>dbFS.collection('files').doc(rec.id).set(rec, {merge:true}), 8000, 'Create');
    showToast('Conceptual model created'); openFileEdit(rec.id);
  }catch(e){ console.error(e); showToast('Could not create conceptual model', true); }
}
/* ---------------- Relational Table + ER Diagram makers ----------------
   Same engine / storage as flowcharts and conceptual models (ext:'flow',
   flowJson) so open, edit, save, undo and PNG export all work unchanged. */
function relTableStarterFlowJson(){
  const t = (id,x,y,label)=>({id, type:'table', x, y, w:170, h:116, label});
  const nodes = [
    t('t-student',60,40,'STUDENT|*STUDENT_ID|STUDENT_NAME|DOB|DOOR #|STREET|CITY|STATE|PIN|COURSE_ID'),
    t('t-lecturer',470,40,'LECTURER|*LECTURER_ID|LECTURER_NAME|COURSE_ID'),
    t('t-subject',860,40,'SUBJECT|*SUBJECT_ID|SUBJECT_NAME|LECTURER_ID'),
    t('t-course',470,290,'COURSE|*COURSE_ID|COURSE_NAME'),
    t('t-hobby',60,400,'STUD_HOBBY|STUDENT_ID|HOBBY')
  ];
  const e = (from,to)=>({id: from+'__'+to, from, to});
  return JSON.stringify({nodes, edges:[e('t-lecturer','t-subject'), e('t-course','t-lecturer'), e('t-course','t-student'), e('t-student','t-hobby')]});
}
/* ---- Relational schema: keys, normal form, SQL, Star/Snowflake templates ---- */
function _schemaStarter(dims){
  const nodes=[], edges=[];
  dims.forEach(([name,x,y,cols,fks])=>{
    const meta={cols:{}};
    Object.entries(fks||{}).forEach(([c,t])=>{ meta.cols[c]={fk:t,nn:true}; });
    nodes.push({id:'t-'+name, type:'table', x, y, w:220, h:32+26*cols.length+6, label:name+'|'+cols.join('|'), meta});
  });
  nodes.forEach(n=>Object.values(n.meta.cols).forEach(c=>{
    const from='t-'+c.fk.split('.')[0], id=from+'__'+n.id;
    if(!edges.some(e=>e.id===id)) edges.push({id, from, to:n.id});
  }));
  return JSON.stringify({nodes, edges});
}
const _FACT=['FACT_SALES',380,250,['*SALE_ID','DATE_ID','PRODUCT_ID','STORE_ID','CUSTOMER_ID','QUANTITY','AMOUNT'],
  {DATE_ID:'DIM_DATE.DATE_ID',PRODUCT_ID:'DIM_PRODUCT.PRODUCT_ID',STORE_ID:'DIM_STORE.STORE_ID',CUSTOMER_ID:'DIM_CUSTOMER.CUSTOMER_ID'}];
const _DDATE=['DIM_DATE',40,40,['*DATE_ID','FULL_DATE','MONTH','QUARTER','YEAR']];
const _DCUST=['DIM_CUSTOMER',40,520,['*CUSTOMER_ID','CUSTOMER_NAME','CITY','SEGMENT']];
function starSchemaStarterFlowJson(){
  return _schemaStarter([_FACT,_DDATE,_DCUST,
    ['DIM_PRODUCT',720,40,['*PRODUCT_ID','PRODUCT_NAME','CATEGORY','BRAND']],
    ['DIM_STORE',720,520,['*STORE_ID','STORE_NAME','CITY','STATE']]]);
}
function snowflakeSchemaStarterFlowJson(){
  return _schemaStarter([_FACT,_DDATE,_DCUST,
    ['DIM_PRODUCT',720,40,['*PRODUCT_ID','PRODUCT_NAME','CATEGORY_ID','BRAND_ID'],{CATEGORY_ID:'DIM_CATEGORY.CATEGORY_ID',BRAND_ID:'DIM_BRAND.BRAND_ID'}],
    ['DIM_CATEGORY',1060,40,['*CATEGORY_ID','CATEGORY_NAME']],
    ['DIM_BRAND',1060,220,['*BRAND_ID','BRAND_NAME']],
    ['DIM_STORE',720,520,['*STORE_ID','STORE_NAME','CITY_ID'],{CITY_ID:'DIM_CITY.CITY_ID'}],
    ['DIM_CITY',1060,520,['*CITY_ID','CITY_NAME','STATE']]]);
}
function newStarSchemaFile(){ return _newDiagramFile('reltable','star schema','Star Schema.module', starSchemaStarterFlowJson, 'Star schema created'); }
function newSnowflakeSchemaFile(){ return _newDiagramFile('reltable','snowflake schema','Snowflake Schema.module', snowflakeSchemaStarterFlowJson, 'Snowflake schema created'); }

function relCols(n){
  return flowTableParts(n.label).rows.map(r=>({name:r.replace(/^\*+/,'').trim(), pk:r.charAt(0)==='*'})).filter(c=>c.name);
}
function relAnalyze(n){
  const cols=relCols(n), names=cols.map(c=>c.name), meta=(n.meta&&n.meta.cols)||{};
  if(!names.length) return {error:'Add columns first.'};
  if(names.length>14) return {error:'Key analysis supports up to 14 columns.'};
  if(new Set(names).size!==names.length) return {error:'Column names must be unique.'};
  const full=(1<<names.length)-1;
  const mask=list=>list.reduce((m,x)=>{ const i=names.indexOf(x.trim()); return i<0?m:m|(1<<i); },0);
  const pk=mask(cols.filter(c=>c.pk).map(c=>c.name));
  const fds=[], bad=[];
  String((n.meta&&n.meta.fds)||'').split(/[;\n]/).filter(x=>x.trim()).forEach(line=>{
    const p=line.split('->'), side=t=>t.split(',').map(x=>x.trim()).filter(Boolean);
    if(p.length!==2||!side(p[0]).length||!side(p[1]).length||[...side(p[0]),...side(p[1])].some(x=>!names.includes(x))) bad.push(line.trim());
    else fds.push([mask(side(p[0])), mask(side(p[1]))]);
  });
  const all=fds.slice();
  if(pk) all.push([pk,full]);
  names.forEach((x,i)=>{ const m=meta[x]||{}; if(m.uq&&m.nn) all.push([1<<i,full]); });
  const closure=s=>{ let r=s, p; do{ p=r; all.forEach(([a,b])=>{ if((r&a)===a) r|=b; }); }while(r!==p); return r; };
  const supers=[], cand=[];
  const size=x=>x.toString(2).replace(/0/g,'').length;
  const subsets=Array.from({length:full},(_,i)=>i+1).sort((a,b)=>size(a)-size(b));
  subsets.forEach(s=>{ if(closure(s)===full){ supers.push(s); if(!cand.some(c=>(s&c)===c)) cand.push(s); } });
  const prime=cand.reduce((a,b)=>a|b,0);
  let nf='BCNF';
  if(fds.some(([a,b])=>(b&~a) && closure(a)!==full)){
    nf='3NF';
    if(fds.some(([a,b])=>(b&~a&~prime) && closure(a)!==full)){
      nf='2NF';
      if(cand.some(c=>subsets.some(s=>s!==c && (s&c)===s && (closure(s)&~prime)))) nf='1NF';
    }
  }
  const show=m=>'{'+names.filter((_,i)=>m&(1<<i)).join(', ')+'}';
  return {names, supers, cand, pk, prime, nf, bad, show, full};
}
const REL_TONE={PK:['--orange-light','--orange'], FK:['--blue-light','--blue'], UQ:['--green-light','--green']};
function relPill(k,on){ const t=REL_TONE[k]; return `display:inline-block; box-sizing:border-box; width:22px; height:18px; line-height:16px; border-radius:9px; font-size:9px; font-weight:700; text-align:center; border:1px solid var(${on?t[1]:'--gray-300'}); background:var(${on?t[0]:'--white'}); color:var(${on?t[1]:'--gray-500'});`; }
function relSetFk(state, n, name, ref){
  n.meta=n.meta||{}; n.meta.cols=n.meta.cols||{};
  const m=n.meta.cols[name]=n.meta.cols[name]||{}, old=m.fk;
  const find=r=>state.nodes.find(t=>t.type==='table' && flowTableParts(t.label).title===r.split('.')[0]);
  m.fk=ref;
  if(old && !Object.values(n.meta.cols).some(c=>c.fk && c.fk.split('.')[0]===old.split('.')[0])){
    const o=find(old); if(o) state.edges=state.edges.filter(e=>!(e.from===o.id&&e.to===n.id));
  }
  const t=ref&&find(ref);
  if(t && t!==n && !state.edges.some(e=>e.from===t.id&&e.to===n.id)) state.edges.push({id:t.id+'__'+n.id, from:t.id, to:n.id});
}
function relRefs(state, self){
  return state.nodes.filter(t=>t.type==='table' && t!==self).flatMap(t=>{
    const cols=relCols(t), pks=cols.filter(c=>c.pk), meta=(t.meta&&t.meta.cols)||{};
    return cols.filter(c=>(c.pk&&pks.length===1)||(meta[c.name]||{}).uq).map(c=>flowTableParts(t.label).title+'.'+c.name);
  });
}
function relSummary(n){
  const a=relAnalyze(n), box=document.createElement('div');
  box.style.cssText='width:max-content; min-width:100%; max-width:360px; margin-top:8px; padding:10px 12px; background:var(--white); border:var(--border); border-radius:var(--radius-md); box-shadow:var(--shadow); font-size:11px; white-space:normal; color:var(--gray-700);';
  if(a.error){ box.textContent=a.error; return box; }
  const chip=(v,bg,fg)=>`<span style="display:inline-block; margin:2px; padding:2px 8px; border-radius:10px; background:var(${bg}); color:var(${fg});">${escapeHtml(v)}</span>`;
  const row=(k,list,t)=>`<div><b>${k}</b> ${list.length?list.map(v=>chip(v,...t)).join(''):'none'}</div>`;
  const meta=(n.meta&&n.meta.cols)||{}, grey=['--gray-100','--gray-900'];
  box.innerHTML=row('Primary',a.pk?[a.show(a.pk)]:[],REL_TONE.PK)
    +row('Candidate',a.cand.map(a.show),grey)
    +row('Alternate',a.cand.filter(c=>c!==a.pk).map(a.show),grey)
    +row('Composite',a.cand.filter(c=>c&(c-1)).map(a.show),grey)
    +row('Foreign',a.names.filter(x=>(meta[x]||{}).fk).map(x=>x+' → '+meta[x].fk),REL_TONE.FK)
    +row('Super keys',a.supers.length?[a.supers.length+' possible']:[],grey);
  return box;
}
function erdStarterFlowJson(){
  const N = [];
  const add = (id,type,x,y,label,w,h)=>{ const d = FLOW_SHAPES[type]; N.push({id, type, x, y, w:w||d.w, h:h||d.h, label}); };
  add('e-student','entity',300,330,'STUDENT');
  add('e-course','entity',820,330,'COURSE');
  add('e-lect','entity',300,640,'LECTURER');
  add('e-subj','entity',820,640,'SUBJECTS');
  add('r-attends','relationship',560,318,'Attends');
  add('r-teach1','relationship',300,468,'Teaches');
  add('r-has','relationship',820,468,'HAS');
  add('r-takes','relationship',560,520,'Takes');
  add('r-teach2','relationship',560,628,'Teaches');
  add('a-addr','attribute',300,170,'ADDRESS',110,46);
  add('a-door','attribute',130,50,'DOOR#',100,42);
  add('a-street','attribute',270,30,'STREET',100,42);
  add('a-city','attribute',410,50,'CITY',90,42);
  add('a-state','attribute',520,100,'STATE',90,42);
  add('a-pin','attribute',540,165,'PIN',80,42);
  add('a-sname','attribute',30,190,'STUDENT_NAME');
  add('a-sid','keyAttr',30,260,'STUDENT_ID');
  add('a-age','derivedAttr',30,330,'AGE');
  add('a-hobby','multiAttr',30,400,'HOBBY');
  add('a-dob','attribute',110,480,'DOB',100,42);
  add('a-scid','attribute',480,235,'COURSE_ID');
  add('a-cid','keyAttr',930,190,'COURSE_ID');
  add('a-cname','attribute',1060,290,'COURSE_NAME');
  add('a-lid','keyAttr',140,780,'LECTURER_ID');
  add('a-lname','attribute',290,810,'LECTURER_NAME');
  add('a-lcid','attribute',440,780,'COURSE_ID');
  add('a-slid','attribute',1010,580,'LECTURER_ID');
  add('a-sbid','keyAttr',1050,665,'SUBJECT_ID');
  add('a-sbname','attribute',1010,750,'SUBJECT_NAME');
  [['t1',440,336,'M'],['t2',772,336,'N'],['t3',384,398,'1'],['t4',384,602,'M'],['t5',892,398,'1'],['t6',892,602,'M'],['t7',436,648,'1'],['t8',772,648,'1'],['t9',835,402,'N'],['t10',418,606,'M']]
    .forEach(a=>add('c-'+a[0],'erText',a[1],a[2],a[3]));
  const E = [['e-student','r-attends'],['r-attends','e-course'],['e-student','r-teach1'],['r-teach1','e-lect'],
    ['e-course','r-has'],['r-has','e-subj'],['e-course','r-takes'],['r-takes','e-lect'],['e-lect','r-teach2'],['r-teach2','e-subj'],
    ['a-addr','e-student'],['a-door','a-addr'],['a-street','a-addr'],['a-city','a-addr'],['a-state','a-addr'],['a-pin','a-addr'],
    ['a-sname','e-student'],['a-sid','e-student'],['a-age','e-student'],['a-hobby','e-student'],['a-dob','e-student'],['a-scid','e-student'],
    ['a-cid','e-course'],['a-cname','e-course'],['a-lid','e-lect'],['a-lname','e-lect'],['a-lcid','e-lect'],
    ['a-slid','e-subj'],['a-sbid','e-subj'],['a-sbname','e-subj']]
    .map(a=>({id:a[0]+'__'+a[1], from:a[0], to:a[1]}));
  return JSON.stringify({nodes:N, edges:E});
}
async function _newDiagramFile(kind, title, defName, starter, okMsg){
  if(!currentProjectId){ showToast('Open a project first', true); return; }
  const name = prompt('Name your '+title+':', defName);
  if(!name) return;
  const finalName = /\.(module|flow)$/.test(name) ? name : name+'.module';
  const rec = { id: uid(), uploadedBy: currentUser.uid, projectId: currentProjectId, folderId: currentFolderId, name: finalName,
    type: kind, ext:'flow', flowJson: starter(), updatedAt: Date.now(), updatedBy: currentUser.uid };
  try{
    await withRetry(()=>dbFS.collection('files').doc(rec.id).set(rec, {merge:true}), 8000, 'Create');
    showToast(okMsg); openFileEdit(rec.id);
  }catch(e){ console.error(e); showToast('Could not create '+title, true); }
}
function swimlaneStarterFlowJson(){
  const N = [], D = FLOW_SHAPES;
  const lane = (id,y,label,accent,color)=>N.push({id, type:'lane', x:40, y, w:1180, h:200, label, accent, color});
  const add = (id,type,x,y,label)=>N.push({id, type, x, y, w:D[type].w, h:D[type].h, label});
  lane('l-cust',40,'Customer','#5BA7D6','#F4FAFD');
  lane('l-admin',260,'Admin','#C98A2E','#FCF9F3');
  lane('l-sys',480,'System','#3CA55C','#F5FBF7');
  add('s1','bpmnStart',95,118,'Start');
  add('t1','bpmnTask',190,108,'Place order');
  add('e1','bpmnEnd',1110,118,'Done');
  add('t3','bpmnTask',190,328,'Review order');
  add('g1','bpmnGateway',400,334,'Valid?');
  add('t5','bpmnTask',560,328,'Notify customer');
  add('e2','bpmnEnd',800,338,'Rejected');
  add('t4','bpmnTask',520,548,'Process payment');
  add('d1','bpmnData',760,544,'Orders DB');
  add('t6','bpmnTask',900,548,'Send confirmation');
  const E = (a,b,x)=>Object.assign({id:a+'__'+b, from:a, to:b, style:'elbow'}, x||{});
  return JSON.stringify({nodes:N, edges:[E('s1','t1'),E('t1','t3',{dash:true}),E('t3','g1'),E('g1','t4',{label:'Yes'}),E('g1','t5',{label:'No'}),
    E('t4','d1'),E('d1','t6'),E('t6','e1',{dash:true}),E('t5','e2')]});
}
/* ---------------- AppFlow — a small flowchart editor for Files ----------------
   Data shape stored in a file's `flowJson`:
   { nodes:[{id,type,x,y,w,h,label}], edges:[{id,from,to}] }
   Node types: start, end, process, input, output, decision. ---- */
const FLOW_SHAPES = {
  start:    {label:'Start',    w:110, h:52},
  end:      {label:'End',      w:110, h:52},
  process:  {label:'Process',  w:130, h:60},
  input:    {label:'Input',    w:130, h:60},
  output:   {label:'Output',   w:130, h:60},
  decision: {label:'Decision', w:140, h:90}
};
/* ---- Generic system-design / architecture icon set ----
   Purely additive: these are extra node types layered on top of the
   original flowchart shapes above (start/end/process/input/output/
   decision are untouched). Each entry provides the default label used
   when the shape is placed and a 24x24-viewBox line icon (no emoji)
   reused for both the toolbar button and the on-canvas node. ---- */
const FLOW_ARCH_ICONS = {
  user:            {label:'User',            icon:'<circle cx="12" cy="8" r="3.5"/><path stroke-linecap="round" d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7"/>'},
  browser:         {label:'Client / Browser', icon:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18"/><circle cx="6" cy="7" r="0.6" fill="currentColor" stroke="none"/><circle cx="8.5" cy="7" r="0.6" fill="currentColor" stroke="none"/>'},
  mobile:          {label:'Mobile App',       icon:'<rect x="7" y="2" width="10" height="20" rx="2"/><path stroke-linecap="round" d="M11 18h2"/>'},
  api:             {label:'API',              icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M9 2v5M15 2v5M6 7h12v3a6 6 0 0 1-6 6 6 6 0 0 1-6-6V7Z"/><path stroke-linecap="round" d="M12 16v6"/>'},
  apiGateway:      {label:'API Gateway',      icon:'<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"/><path stroke-linecap="round" d="M3 21h18"/><circle cx="15" cy="12" r="0.8" fill="currentColor" stroke="none"/>'},
  auth:            {label:'Authentication',   icon:'<circle cx="8" cy="15" r="4"/><path stroke-linecap="round" d="M11 12l9-9M17 6l2 2M14 9l2 2"/>'},
  authz:           {label:'Authorization',    icon:'<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z"/><path stroke-linecap="round" stroke-linejoin="round" d="m9 12 2 2 4-4"/>'},
  database:        {label:'Database',         icon:'<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'},
  cache:           {label:'Cache',            icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>'},
  storage:         {label:'Storage',          icon:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/><circle cx="7" cy="17" r="0.8" fill="currentColor" stroke="none"/>'},
  fileStorage:     {label:'File Storage',     icon:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>'},
  queue:           {label:'Queue',            icon:'<path d="M4 12h4l2 3h4l2-3h4"/><path d="M4 12 6 5h12l2 7"/><path d="M4 12v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6"/>'},
  messageBroker:   {label:'Message Broker',   icon:'<circle cx="12" cy="12" r="2"/><path stroke-linecap="round" d="M8 12a4 4 0 0 1 4-4M16 12a4 4 0 0 1-4 4M5.5 12A6.5 6.5 0 0 1 12 5.5M18.5 12a6.5 6.5 0 0 1-6.5 6.5"/>'},
  event:           {label:'Event',            icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>'},
  server:          {label:'Server',           icon:'<rect x="4" y="3" width="16" height="7" rx="1.5"/><rect x="4" y="14" width="16" height="7" rx="1.5"/><circle cx="8" cy="6.5" r="0.8" fill="currentColor" stroke="none"/><circle cx="8" cy="17.5" r="0.8" fill="currentColor" stroke="none"/>'},
  microservice:    {label:'Microservice',     icon:'<path d="M9 4h3.5a1.5 1.5 0 0 1 1.5 1.5V6a1.5 1.5 0 0 0 3 0V5.5A1.5 1.5 0 0 1 18.5 4H20v5.5a1.5 1.5 0 0 1-1.5 1.5H18a1.5 1.5 0 0 0 0 3h.5a1.5 1.5 0 0 1 1.5 1.5V20h-5.5a1.5 1.5 0 0 1-1.5-1.5V18a1.5 1.5 0 0 0-3 0v.5A1.5 1.5 0 0 1 8 20H4v-5.5A1.5 1.5 0 0 1 5.5 13H6a1.5 1.5 0 0 0 0-3h-.5A1.5 1.5 0 0 1 4 8.5V4h5Z"/>'},
  container:       {label:'Container',        icon:'<path d="M12 2 21 7v10l-9 5-9-5V7l9-5Z"/><path d="M3 7l9 5 9-5M12 12v10"/>'},
  kubernetes:      {label:'Kubernetes',       icon:'<polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5"/><circle cx="12" cy="12" r="2.4"/>'},
  loadBalancer:    {label:'Load Balancer',    icon:'<path stroke-linecap="round" d="M12 3v3M12 6l-6 3M12 6l6 3M6 9l-2 5h4l-2-5ZM18 9l-2 5h4l-2-5Z"/><path stroke-linecap="round" d="M4 14a2 2 0 0 0 4 0M16 14a2 2 0 0 0 4 0"/><path stroke-linecap="round" d="M12 6v14"/>'},
  reverseProxy:    {label:'Reverse Proxy',    icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h4l8 12h4M4 18h4l3-4.5M14 6h4"/><path stroke-linecap="round" d="m18 3 3 3-3 3M18 15l3 3-3 3"/>'},
  firewall:        {label:'Firewall',         icon:'<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18M3 14h18M8 4v5M14 9v5M8 14v6M17 4v5"/>'},
  network:         {label:'Network',          icon:'<circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path stroke-linecap="round" d="M6.7 7.3 10.6 16M17.3 7.3 13.4 16M7 6h10"/>'},
  internet:        {label:'Internet',         icon:'<path d="M7 18a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17 8.5 4.5 4.5 0 0 1 17.5 18H7Z"/><path stroke-linecap="round" d="M9 21v-3M12 21v-3M15 21v-3"/>'},
  cdn:             {label:'CDN',              icon:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'},
  dns:             {label:'DNS',              icon:'<circle cx="10" cy="10" r="7"/><path d="M3 10h14M10 3a10 10 0 0 1 0 14M10 3a10 10 0 0 0 0 14"/><circle cx="19" cy="18" r="2.2"/>'},
  email:           {label:'Email',            icon:'<rect x="3" y="5" width="18" height="14" rx="2"/><path stroke-linecap="round" stroke-linejoin="round" d="m3 7 9 6 9-6"/>'},
  notification:    {label:'Notification',     icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M6 9a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5H4.5S6 13 6 9Z"/><path stroke-linecap="round" d="M10 19a2 2 0 0 0 4 0"/>'},
  payment:         {label:'Payment',          icon:'<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 9.5h19"/><path stroke-linecap="round" d="M6 15h4"/>'},
  search:          {label:'Search',           icon:'<circle cx="10.5" cy="10.5" r="6.5"/><path stroke-linecap="round" d="m20 20-4.35-4.35"/>'},
  analytics:       {label:'Analytics',        icon:'<path stroke-linecap="round" d="M4 20V10M10 20V4M16 20v-7M20 20H4"/>'},
  monitoring:      {label:'Monitoring',       icon:'<path stroke-linecap="round" d="M3 20h18"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 15 9 9l4 4 7-8"/>'},
  logging:         {label:'Logging',          icon:'<path d="M6 3h9l4 4v14H6z"/><path stroke-linecap="round" d="M9 12h6M9 16h6M9 8h3"/>'},
  configuration:   {label:'Configuration',    icon:'<circle cx="12" cy="12" r="3"/><path stroke-linecap="round" d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'},
  settings:        {label:'Settings',         icon:'<circle cx="12" cy="12" r="3"/><path stroke-linecap="round" d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'},
  secret:          {label:'Secret',           icon:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'},
  encryption:      {label:'Encryption',       icon:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/><circle cx="12" cy="15" r="1.3" fill="currentColor" stroke="none"/>'},
  certificate:     {label:'Certificate',      icon:'<rect x="4" y="3" width="16" height="12" rx="1.5"/><path stroke-linecap="round" d="M8 7h8M8 10h5"/><circle cx="12" cy="18" r="2.6"/><path stroke-linecap="round" d="m10 20-1 2.5 3-1.4 3 1.4-1-2.5"/>'},
  scheduler:       {label:'Scheduler / Cron', icon:'<circle cx="12" cy="12" r="9"/><path stroke-linecap="round" d="M12 7v5l3.5 2"/>'},
  aiLlm:           {label:'AI / LLM',         icon:'<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-1 5.8A3 3 0 0 0 8 17a3 3 0 0 0 4-1 3 3 0 0 0 4 1 3 3 0 0 0 3-4.2A3 3 0 0 0 18 7a3 3 0 0 0-3-3 3 3 0 0 0-3 1 3 3 0 0 0-3-1Z"/><path stroke-linecap="round" d="M12 5v14"/>'},
  vectorDb:        {label:'Vector DB',        icon:'<polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5"/><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="0.9" fill="currentColor" stroke="none"/>'},
  externalService: {label:'External Service', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M10 14a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7L11 7M14 10a4 4 0 0 0-5.7 0L5.7 12.6a4 4 0 0 0 5.7 5.7L13 17"/>'},
  thirdPartyApi:   {label:'Third-party API',  icon:'<circle cx="10" cy="12" r="7"/><path d="M3 12h14M10 5a9 9 0 0 1 0 14M10 5a9 9 0 0 0 0 14"/><path stroke-linecap="round" d="M18 3v3M22 3v3M17 6h6v2a3 3 0 0 1-3 3 3 3 0 0 1-3-3V6Z"/>'},
  cicd:            {label:'CI/CD',            icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M4 12a8 8 0 0 1 13.7-5.7L20 8M20 4v4h-4M20 12a8 8 0 0 1-13.7 5.7L4 16M4 20v-4h4"/>'},
  git:             {label:'Git',              icon:'<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="9" r="2.2"/><path d="M6 8.2V15.8M6 8.2a6 6 0 0 0 6 6h4"/>'},
  docker:          {label:'Docker',           icon:'<rect x="3" y="10" width="5" height="5"/><rect x="9" y="10" width="5" height="5"/><rect x="9" y="4" width="5" height="5"/><rect x="15" y="10" width="5" height="5"/><path stroke-linecap="round" d="M2 16c1 2.2 3.2 3.5 6 3.5h6c3 0 5.5-1.8 6.7-4.5"/>'},
  cloud:           {label:'Cloud',            icon:'<path d="M7 18a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17 8.5 4.5 4.5 0 0 1 17.5 18H7Z"/>'},
  backup:          {label:'Backup',           icon:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path stroke-linecap="round" d="M12 3v3M12 18v3"/>'},
  error:           {label:'Error',            icon:'<circle cx="12" cy="12" r="9"/><path stroke-linecap="round" d="m9 9 6 6M15 9l-6 6"/>'},
  success:         {label:'Success',          icon:'<circle cx="12" cy="12" r="9"/><path stroke-linecap="round" stroke-linejoin="round" d="m8 12.5 2.5 2.5L16 9"/>'},
  warning:         {label:'Warning',          icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M12 3 22 20H2L12 3Z"/><path stroke-linecap="round" d="M12 10v4"/><circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none"/>'}
};
/* Register the architecture icons as placeable node types (default size
   tuned for an icon + a short label) without touching any of the
   original FLOW_SHAPES entries above. */
Object.keys(FLOW_ARCH_ICONS).forEach(type=>{
  FLOW_SHAPES[type] = {label: FLOW_ARCH_ICONS[type].label, w: 108, h: 88};
});
/* ---- ER-diagram + relational-table shapes (purely additive) ----
   New node types layered on the same engine: entity, weakEntity,
   relationship, attribute, keyAttr, multiAttr, derivedAttr, erText
   (1 / M / N labels) and table. Table label format: "TITLE|*PK_COL|col|col"
   (first part = header, each next part = a row, a leading * marks a
   primary key which is shown bold + underlined). Existing types untouched. */
const FLOW_ER_TYPES = {
  entity:       {label:'ENTITY',       w:130, h:56, icon:'<rect x="3" y="7" width="18" height="10"/>'},
  weakEntity:   {label:'WEAK ENTITY',  w:140, h:60, icon:'<rect x="3" y="6" width="18" height="12"/><rect x="5.5" y="8.5" width="13" height="7"/>'},
  relationship: {label:'Relationship', w:140, h:84, icon:'<polygon points="12,4 21,12 12,20 3,12"/>'},
  attribute:    {label:'ATTRIBUTE',    w:128, h:46, icon:'<ellipse cx="12" cy="12" rx="9" ry="5.5"/>'},
  keyAttr:      {label:'KEY_ID',       w:128, h:46, icon:'<ellipse cx="12" cy="12" rx="9" ry="5.5"/><path stroke-linecap="round" d="M8 14.5h8"/>'},
  multiAttr:    {label:'MULTI',        w:128, h:50, icon:'<ellipse cx="12" cy="12" rx="9.5" ry="6.5"/><ellipse cx="12" cy="12" rx="7" ry="4"/>'},
  derivedAttr:  {label:'DERIVED',      w:128, h:46, icon:'<ellipse cx="12" cy="12" rx="9" ry="5.5" stroke-dasharray="2.6 2.2"/>'},
  erText:       {label:'M',            w:36,  h:28, icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M5 17V8l3.5 5L12 8v9M15 17V8l5 9V8"/>'},
  table:        {label:'TABLE|*ID|column_1|column_2', w:170, h:116, icon:'<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 9h16M4 14h16"/>'}
};
Object.keys(FLOW_ER_TYPES).forEach(t=>{ FLOW_SHAPES[t] = {label: FLOW_ER_TYPES[t].label, w: FLOW_ER_TYPES[t].w, h: FLOW_ER_TYPES[t].h}; });
const FLOW_ER_PALETTE = ['entity','weakEntity','relationship','attribute','keyAttr','multiAttr','derivedAttr','erText'].map(t=>({type:t, label:FLOW_ER_TYPES[t].label, icon:FLOW_ER_TYPES[t].icon}));
const FLOW_TABLE_PALETTE = [{type:'table', label:'Table', icon:FLOW_ER_TYPES.table.icon}];
const FLOW_TBL_HEAD = 32, FLOW_TBL_ROW = 26;
function flowTableParts(label){
  const parts = String(label==null?'':label).split('|').map(x=>x.trim());
  const title = parts.shift() || 'TABLE';
  return {title, rows: parts};
}
/* Keeps a table node sized to its content (called while rendering). */
function flowAutoSizeNode(n){
  if(!n || n.type!=='table') return;
  const t = flowTableParts(n.label);
  const longest = Math.max(t.title.length, ...t.rows.map(r=>r.replace(/^\*/,'').length), 8);
  n.w = Math.max(220, Math.ceil(longest*8 + 136));
  n.h = FLOW_TBL_HEAD + FLOW_TBL_ROW*Math.max(t.rows.length,1) + 6;
}
function flowIsErNode(n){ return !!(n && FLOW_ER_TYPES[n.type] && n.type!=='table'); }
function flowEdgeNoArrow(a,b){ return flowIsErNode(a) && flowIsErNode(b); }
function flowErShapePath(type, w, h){
  switch(type){
    case 'entity': return `<rect x="0" y="0" width="${w}" height="${h}"/>`;
    case 'weakEntity': return `<rect x="0" y="0" width="${w}" height="${h}"/><rect x="6" y="6" width="${w-12}" height="${h-12}" fill="none"/>`;
    case 'relationship': return `<polygon points="${w/2},0 ${w},${h/2} ${w/2},${h} 0,${h/2}"/>`;
    case 'attribute': case 'keyAttr': return `<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}"/>`;
    case 'multiAttr': return `<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}"/><ellipse cx="${w/2}" cy="${h/2}" rx="${w/2-6}" ry="${h/2-6}" fill="none"/>`;
    case 'derivedAttr': return `<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}" stroke-dasharray="6 4"/>`;
    case 'erText': return `<rect x="0" y="0" width="${w}" height="${h}" fill="#fff" stroke="none"/>`;
    case 'table': {
      const t = flowTableParts(''), rows = Math.max(Math.round((h-FLOW_TBL_HEAD-6)/FLOW_TBL_ROW),1);
      let lines = '';
      for(let i=0;i<rows;i++){ lines += `<line x1="0" y1="${FLOW_TBL_HEAD+FLOW_TBL_ROW*i}" x2="${w}" y2="${FLOW_TBL_HEAD+FLOW_TBL_ROW*i}" stroke-width="1.2"/>`; }
      return `<rect x="0" y="0" width="${w}" height="${h}"/><rect x="0" y="0" width="${w}" height="${FLOW_TBL_HEAD}" fill="#EAF1FE"/>${lines}`;
    }
  }
  return '';
}
function flowErInner(n){
  if(n.type==='lane' || FLOW_BPMN_BELOW[n.type]) return '<div xmlns="http://www.w3.org/1999/xhtml"></div>';
  const font = "font-family:'DM Sans',sans-serif;";
  if(n.type==='keyAttr'){
    return `<div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; text-align:center; ${font} font-size:12px; font-weight:700; text-decoration:underline; color:var(--gray-900); word-break:break-word; line-height:1.15;">${escapeHtml(n.label||'')}</div>`;
  }
  if(n.type==='erText'){
    return `<div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; ${font} font-size:14px; font-weight:700; color:var(--gray-900);">${escapeHtml(n.label||'')}</div>`;
  }
  if(n.type==='table'){
    const t = flowTableParts(n.label);
    const rowsHtml = (t.rows.length?t.rows:['']).map(r=>{
      const pk = r.charAt(0)==='*';
      const txt = pk ? r.slice(1) : r;
      const cm = (n.meta && n.meta.cols && n.meta.cols[txt.trim()]) || {};
      const badges = [pk&&'PK', cm.fk&&'FK', cm.uq&&'UQ'].filter(Boolean).map(k=>`<span style="${relPill(k,true)} margin-right:2px;">${k}</span>`).join('');
      return `<div style="position:relative;"><span style="position:absolute; left:4px; top:0;">${badges}</span></div><div style="height:${FLOW_TBL_ROW}px; line-height:${FLOW_TBL_ROW}px; text-align:center; font-size:12px; color:var(--gray-900); white-space:nowrap; overflow:hidden; ${pk?'font-weight:700; text-decoration:underline;':''}">${escapeHtml(txt)}</div>`;
    }).join('');
    return `<div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; ${font}"><div style="height:${FLOW_TBL_HEAD-6}px; line-height:${FLOW_TBL_HEAD-6}px; text-align:center; font-size:12.5px; font-weight:800; color:var(--gray-900); white-space:nowrap; overflow:hidden;">${escapeHtml(t.title)}</div>${rowsHtml}</div>`;
  }
  return null;
}
function flowParse(f){
  try{ const d = JSON.parse(f.flowJson||'{}'); return {nodes:d.nodes||[], edges:d.edges||[], strokes:d.strokes||[]}; }
  catch(e){ return {nodes:[], edges:[], strokes:[]}; }
}
function flowShapePath(type, w, h, n){
  { const _er = flowErShapePath(type, w, h); if(_er) return _er; }
  { const _bp = flowBpmnShapePath(type, w, h, n); if(_bp) return _bp; }
  if(type==='start' || type==='end'){
    const r = h/2;
    return `<rect x="0" y="0" width="${w}" height="${h}" rx="${r}" ry="${r}"/>`;
  }
  if(type==='decision'){
    return `<polygon points="${w/2},0 ${w},${h/2} ${w/2},${h} 0,${h/2}"/>`;
  }
  if(type==='input' || type==='output'){
    const skew = 18;
    return `<polygon points="${skew},0 ${w},0 ${w-skew},${h} 0,${h}"/>`;
  }
  return `<rect x="0" y="0" width="${w}" height="${h}" rx="8" ry="8"/>`;
}
function flowNodeCenter(n){ return {x:n.x + n.w/2, y:n.y + n.h/2}; }
/* Point where a straight line from one node's center to another crosses
   this node's edge — used so arrows terminate at the shape outline
   instead of overlapping the label. */
function flowEdgePoint(n, towards){
  const c = flowNodeCenter(n);
  const dx = towards.x - c.x, dy = towards.y - c.y;
  if(dx===0 && dy===0) return c;
  const hw = n.w/2, hh = n.h/2;
  const scale = 1/Math.max(Math.abs(dx)/hw, Math.abs(dy)/hh);
  return {x:c.x + dx*scale, y:c.y + dy*scale};
}
/* ---- Swimlane / BPMN shapes (additive) ---- */
const FLOW_LANE_HDR = 38;
const FLOW_BPMN = {
  lane:         {label:'Lane',        w:1100, h:200, icon:'<rect x="3" y="5" width="18" height="14"/><path d="M7 5v14"/>'},
  bpmnTask:     {label:'Task',        w:130,  h:64,  icon:'<rect x="4" y="7" width="16" height="10" rx="2"/>'},
  bpmnStart:    {label:'Start',       w:44,   h:44,  icon:'<circle cx="12" cy="12" r="6"/>'},
  bpmnInter:    {label:'Event',       w:44,   h:44,  icon:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="4.5"/>'},
  bpmnEnd:      {label:'End',         w:44,   h:44,  icon:'<circle cx="12" cy="12" r="6" stroke-width="3.2"/>'},
  bpmnGateway:  {label:'Gateway',     w:54,   h:54,  icon:'<polygon points="12,3 21,12 12,21 3,12"/><path stroke-linecap="round" d="M9.5 9.5l5 5M14.5 9.5l-5 5"/>'},
  bpmnData:     {label:'Data store',  w:56,   h:56,  icon:'<ellipse cx="12" cy="7" rx="6" ry="2.5"/><path d="M6 7v10c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V7"/>'},
  bpmnMsg:      {label:'Message',     w:44,   h:30,  icon:'<rect x="4" y="7" width="16" height="10" rx="1"/><path stroke-linejoin="round" d="M4 7l8 6 8-6"/>'}
};
Object.keys(FLOW_BPMN).forEach(t=>{ FLOW_SHAPES[t] = {label:FLOW_BPMN[t].label, w:FLOW_BPMN[t].w, h:FLOW_BPMN[t].h}; });
const FLOW_BPMN_PALETTE = Object.keys(FLOW_BPMN).map(t=>({type:t, label:FLOW_BPMN[t].label, icon:FLOW_BPMN[t].icon}));
const FLOW_BPMN_BELOW = {bpmnStart:1, bpmnInter:1, bpmnEnd:1, bpmnGateway:1, bpmnData:1, bpmnMsg:1};
function flowBpmnShapePath(type, w, h, n){
  const r = Math.min(w,h)/2;
  switch(type){
    case 'lane':
      return `<rect class="ln-body" x="0" y="0" width="${w}" height="${h}" rx="6" pointer-events="none"/><rect class="ln-strip" x="0" y="0" width="${FLOW_LANE_HDR}" height="${h}" rx="6" fill="${(n&&n.accent)||'#94A3B8'}" pointer-events="all"/>`;
    case 'bpmnTask': return `<rect x="0" y="0" width="${w}" height="${h}" rx="7" ry="7"/>`;
    case 'bpmnStart': return `<circle cx="${w/2}" cy="${h/2}" r="${r}"/>`;
    case 'bpmnEnd': return `<circle cx="${w/2}" cy="${h/2}" r="${r-1.5}" stroke-width="4"/>`;
    case 'bpmnInter': return `<circle cx="${w/2}" cy="${h/2}" r="${r}"/><circle cx="${w/2}" cy="${h/2}" r="${r-5}" fill="none"/>`;
    case 'bpmnGateway': return `<polygon points="${w/2},0 ${w},${h/2} ${w/2},${h} 0,${h/2}"/><path d="M${w*.34},${h*.34} L${w*.66},${h*.66} M${w*.66},${h*.34} L${w*.34},${h*.66}" fill="none" stroke-width="3.2" stroke-linecap="round"/>`;
    case 'bpmnData': { const ry = 9; return `<path d="M0,${ry} A${w/2},${ry} 0 0 1 ${w},${ry} L${w},${h-ry} A${w/2},${ry} 0 0 1 0,${h-ry} Z"/><path d="M0,${ry} A${w/2},${ry} 0 0 0 ${w},${ry}" fill="none"/>`; }
    case 'bpmnMsg': return `<rect x="0" y="0" width="${w}" height="${h}" rx="2"/><path d="M0,0 L${w/2},${h*.62} L${w},0" fill="none"/>`;
  }
  return '';
}
function flowNodeExtra(n){
  const ff = "font-family=\"'DM Sans',sans-serif\"";
  if(n.type==='lane') return `<text class="ln-text" transform="translate(${FLOW_LANE_HDR/2},${n.h/2}) rotate(-90)" text-anchor="middle" dominant-baseline="central" ${ff} font-size="14" font-weight="700" fill="#fff" stroke="none" style="pointer-events:none;">${escapeHtml(n.label||'')}</text>`;
  if(FLOW_BPMN_BELOW[n.type]) return `<text x="${n.w/2}" y="${n.h+16}" text-anchor="middle" ${ff} font-size="12" font-weight="600" fill="var(--gray-900)" stroke="none" style="pointer-events:none;">${escapeHtml(n.label||'')}</text>`;
  return '';
}
/* ---- Connector geometry (straight / curve / elbow) ----
   Edge fields (all optional, old files keep working): style, ox, oy
   (bend offset), arrow ('end'|'both'|'none'), dash. */
function flowDefaultBend(a,b){
  const ca=flowNodeCenter(a), cb=flowNodeCenter(b);
  const dx=cb.x-ca.x, dy=cb.y-ca.y, len=Math.hypot(dx,dy)||1;
  const m=Math.min(Math.max(len*0.2,26),80);
  return {ox:Math.round(-dy/len*m), oy:Math.round(dx/len*m)};
}
function flowEdgeGeom(e,a,b){
  const ca=flowNodeCenter(a), cb=flowNodeCenter(b);
  const mx=(ca.x+cb.x)/2, my=(ca.y+cb.y)/2;
  const st=e.style||'straight', ox=+e.ox||0, oy=+e.oy||0;
  if(st==='elbow'){
    if(Math.abs(cb.x-ca.x) >= Math.abs(cb.y-ca.y)){
      const sx=cb.x>=ca.x?1:-1;
      const p1={x:ca.x+sx*a.w/2,y:ca.y}, p2={x:cb.x-sx*b.w/2,y:cb.y};
      const base=(p1.x+p2.x)/2, midX=base+ox;
      return {d:`M${p1.x},${p1.y} L${midX},${p1.y} L${midX},${p2.y} L${p2.x},${p2.y}`, hx:midX, hy:(p1.y+p2.y)/2, axis:'x', base, p1, p2, mx, my};
    }
    const sy=cb.y>=ca.y?1:-1;
    const p1={x:ca.x,y:ca.y+sy*a.h/2}, p2={x:cb.x,y:cb.y-sy*b.h/2};
    const base=(p1.y+p2.y)/2, midY=base+oy;
    return {d:`M${p1.x},${p1.y} L${p1.x},${midY} L${p2.x},${midY} L${p2.x},${p2.y}`, hx:(p1.x+p2.x)/2, hy:midY, axis:'y', base, p1, p2, mx, my};
  }
  if(st==='curve'){
    const C={x:mx+2*ox, y:my+2*oy};
    const p1=flowEdgePoint(a,C), p2=flowEdgePoint(b,C);
    return {d:`M${p1.x},${p1.y} Q${C.x},${C.y} ${p2.x},${p2.y}`, hx:0.25*p1.x+0.5*C.x+0.25*p2.x, hy:0.25*p1.y+0.5*C.y+0.25*p2.y, p1, p2, mx, my};
  }
  const p1=flowEdgePoint(a,cb), p2=flowEdgePoint(b,ca);
  return {d:`M${p1.x},${p1.y} L${p2.x},${p2.y}`, hx:(p1.x+p2.x)/2, hy:(p1.y+p2.y)/2, p1, p2, mx, my};
}
function flowEdgeSvg(e,a,b){
  const g=flowEdgeGeom(e,a,b);
  const arrow=e.arrow || (flowEdgeNoArrow(a,b)?'none':'end');
  const mk=(arrow==='end'||arrow==='both'?' marker-end="url(#flow-arrowhead)"':'')+(arrow==='both'?' marker-start="url(#flow-arrowhead)"':'');
  const dash=e.dash?' stroke-dasharray="8 6"':'';
  const lbl=e.label?`<text x="${g.hx}" y="${g.hy}" text-anchor="middle" dominant-baseline="central" font-family="'DM Sans',sans-serif" font-size="12" font-weight="600" fill="var(--gray-900)" stroke="#fff" stroke-width="5" paint-order="stroke" style="pointer-events:none;">${escapeHtml(e.label)}</text>`:'';
  return `<g class="flow-edge-g" data-edge-id="${e.id}"><path class="flow-edge-hit" d="${g.d}" fill="none" stroke="transparent" stroke-width="24" style="pointer-events:stroke;cursor:pointer;"/><path class="flow-edge flow-edge-vis" d="${g.d}" fill="none" stroke="var(--gray-700)" stroke-width="2" stroke-linejoin="round"${dash}${mk} style="pointer-events:none;"/>${lbl}</g>`;
}
function flowCanvasSvg(state, opts){
  opts = opts || {};
  const editable = !!opts.editable;
  const W = 1400, H = 900;
  let vb = opts.vb;
  if(!vb){
    if(!editable && state.nodes.length){
      // Read-only preview: fit the viewBox tightly around the actual
      // shapes (with a little breathing room) so the whole chart is
      // always visible, instead of showing a fixed-size canvas with the
      // diagram stuck in one corner.
      const pad = 40;
      let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
      state.nodes.forEach(n=>{
        minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x+n.w); maxY = Math.max(maxY, n.y+n.h);
      });
      vb = {x:minX-pad, y:minY-pad, w:(maxX-minX)+pad*2, h:(maxY-minY)+pad*2};
    } else {
      vb = {x:0, y:0, w:W, h:H};
    }
  }
  state.nodes.forEach(flowAutoSizeNode);
  const nodesById = {}; state.nodes.forEach(n=>nodesById[n.id]=n);
  const strokesSvg = (state.strokes||[]).map(s=>{
    const pts = (s.points||[]).map(p=>`${p.x},${p.y}`).join(' ');
    return `<polyline class="flow-stroke" data-stroke-id="${s.id}" points="${pts}" fill="none" stroke="${s.color||'#1f2937'}" stroke-width="${s.width||3}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }).join('');
  const edgesSvg = state.edges.map(e=>{ const a = nodesById[e.from], b = nodesById[e.to]; if(!a || !b) return ''; return flowEdgeSvg(e,a,b); }).join('');
  const _nodeSvgOf = n=>{
    const shape = flowShapePath(n.type, n.w, n.h, n);
    const isDecision = n.type==='decision';
    const archIcon = FLOW_ARCH_ICONS[n.type];
    const _erInner = flowErInner(n);
    const innerHtml = _erInner ? _erInner : archIcon
      ? `<div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; font-family:'DM Sans',sans-serif;">
          <svg viewBox="0 0 24 24" fill="none" stroke="var(--gray-900)" stroke-width="1.8" style="width:26px; height:26px; flex-shrink:0;">${archIcon.icon}</svg>
          <div style="font-size:11.5px; font-weight:600; color:var(--gray-900); line-height:1.2; text-align:center; padding:0 2px; word-break:break-word;">${escapeHtml(n.label||'')}</div>
        </div>`
      : `<div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; text-align:center; font-family:'DM Sans',sans-serif; font-size:12.5px; font-weight:600; color:var(--gray-900); line-height:1.25; padding:0 2px; word-break:break-word;">${escapeHtml(n.label||'')}</div>`;
    return `<g class="flow-node" data-node-id="${n.id}" transform="translate(${n.x},${n.y})" ${editable?'style="cursor:grab;"':''}>
      <g class="flow-node-shape" fill="${n.color||'var(--white)'}" stroke="var(--gray-700)" stroke-width="1.8">${shape}</g>
      <foreignObject x="6" y="${isDecision?8:6}" width="${n.w-12}" height="${n.h-12}" style="pointer-events:none;">${innerHtml}</foreignObject>${flowNodeExtra(n)}
    </g>`;
  };
  const lanesSvg = state.nodes.filter(n=>n.type==='lane').map(_nodeSvgOf).join('');
  const nodesSvg = state.nodes.filter(n=>n.type!=='lane').map(_nodeSvgOf).join('');
  return `<svg id="flow-svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" preserveAspectRatio="xMidYMid meet" style="display:block; width:100%; height:${editable?'62vh':'60vh'}; touch-action:none; background:
      linear-gradient(90deg, var(--gray-100) 1px, transparent 1px) 0 0/24px 24px,
      linear-gradient(var(--gray-100) 1px, transparent 1px) 0 0/24px 24px, #fff;">
    <defs>
      <marker id="flow-arrowhead" markerWidth="9" markerHeight="9" refX="7" refY="4" orient="auto-start-reverse">
        <path d="M0,0 L8,4 L0,8 Z" fill="var(--gray-700)"/>
      </marker>
    </defs>
    <g id="flow-lanes-layer">${lanesSvg}</g>
    <g id="flow-edges-layer">${edgesSvg}</g>
    <g id="flow-strokes-layer">${strokesSvg}</g>
    <g id="flow-nodes-layer">${nodesSvg}</g>
  </svg>`;
}
function flowPreviewHTML(f){
  const state = flowParse(f);
  if(!state.nodes.length) return '<div style="padding:24px;color:var(--gray-500);">This flowchart is empty — tap Edit to add shapes.</div>';
  return `<div style="padding:10px; overflow:auto;">${flowCanvasSvg(state, {editable:false})}</div>`;
}
const FLOW_PALETTE = [
  {type:'start',    label:'Start',    icon:'<rect x="4" y="8" width="16" height="8" rx="4"/>'},
  {type:'input',    label:'Input',    icon:'<polygon points="7,6 20,6 17,18 4,18"/>'},
  {type:'process',  label:'Process',  icon:'<rect x="4" y="6" width="16" height="12" rx="2"/>'},
  {type:'decision', label:'Decision', icon:'<polygon points="12,4 20,12 12,20 4,12"/>'},
  {type:'output',   label:'Output',   icon:'<polygon points="7,6 20,6 17,18 4,18"/>'},
  {type:'end',      label:'End',      icon:'<rect x="4" y="8" width="16" height="8" rx="4"/>'}
];
/* Architecture-icon palette, built from FLOW_ARCH_ICONS above, appended
   after the original shape palette so system-design diagrams can be
   built the same way as regular flowcharts — drag, connect, label. */
const FLOW_ARCH_PALETTE = Object.keys(FLOW_ARCH_ICONS).map(type=>({
  type, label: FLOW_ARCH_ICONS[type].label, icon: FLOW_ARCH_ICONS[type].icon
}));
function flowEditorShell(f){
  const paletteBtns = FLOW_PALETTE.map(s=>`
    <button type="button" class="rte-btn flow-shape-btn" data-add-shape="${s.type}" title="Add ${s.label}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${s.icon}</svg>
    </button>`).join('');
  const archPaletteBtns = FLOW_ARCH_PALETTE.map(s=>`
    <button type="button" class="rte-btn flow-shape-btn" data-add-shape="${s.type}" title="Add ${s.label}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${s.icon}</svg>
    </button>`).join('');
  const erPaletteBtns = FLOW_ER_PALETTE.map(s=>`
    <button type="button" class="rte-btn flow-shape-btn" data-add-shape="${s.type}" title="Add ${s.label}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${s.icon}</svg>
    </button>`).join('');
  const tablePaletteBtns = FLOW_TABLE_PALETTE.map(s=>`
    <button type="button" class="rte-btn flow-shape-btn" data-add-shape="${s.type}" title="Add table (double-tap it to edit)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${s.icon}</svg>
    </button>`).join('');
  const bpmnPaletteBtns = FLOW_BPMN_PALETTE.map(s=>`
    <button type="button" class="rte-btn flow-shape-btn" data-add-shape="${s.type}" title="Add ${s.label}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${s.icon}</svg>
    </button>`).join('');
  return `
  <div class="rte-toolbar flow-toolbar">
    <button type="button" class="rte-btn" id="flow-ai-generate-btn" data-flow-ai-open title="Generate flowchart / architecture with AI" style="width:auto; padding:0 10px; gap:6px; display:inline-flex; align-items:center; background:var(--purple-light); color:var(--purple);">
      ${FLOW_AI_GEN_ICON}<span style="font-size:12.5px; font-weight:700;">AI Generate</span>
    </button>
    <span class="rte-sep"></span>
    <div class="flow-add-shape-wrap">
      <button type="button" class="rte-btn" id="flow-addshape-btn" title="Add a shape or icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M12 5v14M5 12h14"/></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:12px; height:12px; margin-left:2px;"><path stroke-linecap="round" stroke-linejoin="round" d="m6 9 6 6 6-6"/></svg>
      </button>
      <div class="flow-shape-panel" id="flow-shape-panel">
        <div class="flow-shape-panel-label">Flowchart shapes</div>
        <div class="flow-shape-grid">${paletteBtns}</div>
        <div class="flow-shape-panel-label">Architecture icons</div>
        <div class="flow-shape-grid">${archPaletteBtns}</div>
        <div class="flow-shape-panel-label">ER diagram (M / N / 1 = text)</div>
        <div class="flow-shape-grid">${erPaletteBtns}</div>
        <div class="flow-shape-panel-label">Relational table (double-tap to edit columns)</div>
        <div class="flow-shape-grid">${tablePaletteBtns}</div>
        <div class="flow-shape-panel-label">Swimlane / BPMN (double-tap a lane bar to rename)</div>
        <div class="flow-shape-grid">${bpmnPaletteBtns}</div>
      </div>
    </div>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" id="flow-connect-btn" title="Connect two shapes with an arrow">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M5 19 19 5"/><path stroke-linecap="round" stroke-linejoin="round" d="M13 5h6v6"/></svg>
    </button>
    <button type="button" class="rte-btn" id="flow-pencil-btn" title="Draw freehand with a pencil">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
    </button>
    <button type="button" class="rte-btn" id="flow-label-btn" title="Edit label of selected shape">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="m16.5 3.5 4 4L8 20H4v-4Z"/></svg>
    </button>
    <input type="text" id="flow-label-input" placeholder="Tap a shape to name it" disabled style="height:36px; padding:0 10px; border-radius:9px; border:1.5px solid var(--gray-300); font-size:13px; font-family:inherit; width:150px; background:var(--white); color:var(--gray-900);">
    <button type="button" class="rte-btn" id="flow-ai-btn" data-ai-open title="AI: suggest/enhance shape label" disabled>${AI_ASSIST_ICON}</button>
    <div class="flow-color-wrap" style="position:relative;">
      <button type="button" class="rte-btn" id="flow-color-btn" title="Shape color" disabled>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="13.5" cy="6.5" r="0.5" fill="currentColor"/><circle cx="17.5" cy="10.5" r="0.5" fill="currentColor"/><circle cx="8.5" cy="7.5" r="0.5" fill="currentColor"/><circle cx="6.5" cy="12.5" r="0.5" fill="currentColor"/><path d="M12 21a9 9 0 1 1 0-18c4 0 7 2.5 7 6 0 2-1.5 3-3.5 3H14c-1 0-1.5.7-1.5 1.5 0 .5.2.8.4 1.2.2.4.4.7.4 1.3 0 1.5-1.3 2-1.3 2s3 1 0 3Z"/></svg>
      </button>
      <div class="flow-color-panel" id="flow-color-panel"></div>
    </div>
    <button type="button" class="rte-btn" id="flow-delete-btn" title="Delete selected shape">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-8 0v12a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7"/></svg>
    </button>
    <button type="button" class="rte-btn" id="flow-duplicate-btn" title="Duplicate selected shape">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="8" y="8" width="12" height="12" rx="2"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 16V6a2 2 0 0 1 2-2h10"/></svg>
    </button>
    <button type="button" class="rte-btn" id="flow-undo-btn" title="Undo last change" disabled>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M9 14 4 9l5-5"/><path stroke-linecap="round" d="M4 9h10a6 6 0 0 1 0 12h-2"/></svg>
    </button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" id="flow-zoomout-btn" title="Zoom out">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path stroke-linecap="round" d="m21 21-4.35-4.35M8 11h6"/></svg>
    </button>
    <button type="button" class="rte-btn" id="flow-zoomin-btn" title="Zoom in">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path stroke-linecap="round" d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg>
    </button>
    <button type="button" class="rte-btn" id="flow-zoomreset-btn" title="Reset view">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M3 12a9 9 0 1 1 3 6.7M3 12v5h5"/></svg>
    </button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" id="flow-clear-btn" title="Clear canvas">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-8 0v12a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7"/></svg>
    </button>
  </div>
  <div style="padding:10px; overflow:hidden; touch-action:none; border-radius:var(--radius-sm);" id="flow-canvas-wrap">${flowCanvasSvg(flowParse(f), {editable:true})}</div>
  <style>
    .flow-toolbar{ flex-wrap:wrap; }
    .flow-shape-btn.active, #flow-connect-btn.active, #flow-pencil-btn.active{ background:var(--purple); color:#fff; }
    .flow-node.flow-selected .flow-node-shape{ stroke:var(--purple); stroke-width:2.6; }
    .flow-node.flow-connect-source .flow-node-shape{ stroke:var(--green); stroke-width:2.6; }
    .flow-add-shape-wrap{ position:relative; }
    #flow-addshape-btn{ width:auto; padding:0 8px; display:inline-flex; align-items:center; }
    .flow-shape-panel{ display:none; position:absolute; top:calc(100% + 6px); left:0; z-index:30; background:var(--white); border:1.5px solid var(--gray-300); border-radius:var(--radius-sm); box-shadow:0 12px 32px rgba(0,0,0,0.16); padding:10px; width:min(320px, 82vw); max-height:340px; overflow-y:auto; }
    .flow-shape-panel.open{ display:block; }
    .flow-shape-panel-label{ font-size:11px; font-weight:700; letter-spacing:.4px; text-transform:uppercase; color:var(--gray-500); margin:8px 2px 6px; }
    .flow-shape-panel-label:first-child{ margin-top:2px; }
    .flow-shape-grid{ display:flex; flex-wrap:wrap; gap:4px; }
    #flow-label-input:disabled, #flow-color-btn:disabled{ opacity:.45; cursor:not-allowed; }
    .flow-color-panel{ display:none; position:absolute; top:calc(100% + 6px); right:0; z-index:30; background:var(--white); border:1.5px solid var(--gray-300); border-radius:var(--radius-sm); box-shadow:0 12px 32px rgba(0,0,0,0.16); padding:8px; grid-template-columns:repeat(5, 26px); gap:6px; }
    .flow-color-panel.open{ display:grid; }
    .flow-color-swatch{ width:26px; height:26px; border-radius:8px; border:1.5px solid var(--gray-300); cursor:pointer; padding:0; }
    .flow-color-swatch.active{ outline:2px solid var(--purple); outline-offset:1px; }
    body.theme-dark .flow-color-panel{ background:#1c1c1f; border-color:#2c2c31; }
    body.theme-dark .flow-shape-panel{ background:#1c1c1f; border-color:#2c2c31; }
  </style>`;
}
function wireFlowEditor(scope, f){
  const state = flowParse(f);
  const wrap = scope.querySelector('#flow-canvas-wrap');
  let svg = scope.querySelector('#flow-svg');
  const pencilBtn = scope.querySelector('#flow-pencil-btn');
  const connectBtn = scope.querySelector('#flow-connect-btn');
  const addShapeBtn = scope.querySelector('#flow-addshape-btn');
  const shapePanel = scope.querySelector('#flow-shape-panel');
  const labelBtn = scope.querySelector('#flow-label-btn');
  const labelInput = scope.querySelector('#flow-label-input');
  const colorBtn = scope.querySelector('#flow-color-btn');
  const colorPanel = scope.querySelector('#flow-color-panel');
  const FLOW_COLORS = ['', '#FEE2E2', '#FEF3C7', '#FEF9C3', '#DCFCE7', '#CCFBF1', '#DBEAFE', '#EDE9FE', '#FCE7F3', '#F1F1F1'];
  if(colorPanel){
    colorPanel.innerHTML = FLOW_COLORS.map(c=>`<button type="button" class="flow-color-swatch" data-color="${c}" style="background:${c||'#fff'};" title="${c?'':'No fill'}"></button>`).join('');
  }
  const deleteBtn = scope.querySelector('#flow-delete-btn');
  const duplicateBtn = scope.querySelector('#flow-duplicate-btn');
  const zoomInBtn = scope.querySelector('#flow-zoomin-btn');
  const zoomOutBtn = scope.querySelector('#flow-zoomout-btn');
  const zoomResetBtn = scope.querySelector('#flow-zoomreset-btn');
  const clearBtn = scope.querySelector('#flow-clear-btn');
  const undoBtn = scope.querySelector('#flow-undo-btn');
  let selectedId = null, selectedEdgeId = null, connectMode = false, connectSourceId = null, pencilMode = false, currentStroke = null;
  let placeCounter = state.nodes.length;

  // ---- Undo history ----
  const history = [];
  const HISTORY_MAX = 50;
  function pushHistory(){
    history.push(JSON.stringify({nodes: state.nodes, edges: state.edges}));
    if(history.length > HISTORY_MAX) history.shift();
    if(undoBtn) undoBtn.disabled = false;
  }
  function undo(){
    if(!history.length) return;
    const prev = JSON.parse(history.pop());
    state.nodes = prev.nodes;
    state.edges = prev.edges;
    selectedId = null; selectedEdgeId = null; closeTableEditor();
    connectSourceId = null;
    if(undoBtn) undoBtn.disabled = history.length === 0;
    redraw();
  }
  if(undoBtn) undoBtn.addEventListener('click', undo);

  const BASE_W = 1400, BASE_H = 900;
  const vb = {x:0, y:0, w:BASE_W, h:BASE_H};
  const MIN_SCALE = 0.35, MAX_SCALE = 3;
  function clampVb(){
    // Keep the zoomed width within sane bounds so the user can never zoom
    // so far in/out that the canvas becomes unusable.
    const minW = BASE_W / MAX_SCALE, maxW = BASE_W / MIN_SCALE;
    vb.w = Math.min(Math.max(vb.w, minW), maxW);
    vb.h = vb.w * (BASE_H / BASE_W);
  }
  function applyVb(){
    if(svg) svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    if(selectedEdgeId) drawHandle();
    syncTblOverlay();
  }
  function zoomAt(factor, cx, cy){
    // cx, cy are in current SVG (viewBox) coordinates — the point under the
    // fingers/cursor stays fixed on screen while the surrounding view scales.
    const newW = vb.w / factor, newH = vb.h / factor;
    const ratio = (cx - vb.x) / vb.w, ratioY = (cy - vb.y) / vb.h;
    vb.x = cx - ratio * newW;
    vb.y = cy - ratioY * newH;
    vb.w = newW; vb.h = newH;
    clampVb();
    applyVb();
  }

  function redraw(){
    const editable = true;
    const _svgMarkup = flowCanvasSvg(state, {editable, vb});
    const _oldSvg = wrap.querySelector('#flow-svg');
    if(_oldSvg) _oldSvg.outerHTML = _svgMarkup; else wrap.insertAdjacentHTML('afterbegin', _svgMarkup);
    svg = scope.querySelector('#flow-svg');
    applySelectionStyles();
    wireCanvasEvents();
    syncTblOverlay();
  }
  function applySelectionStyles(){
    applyEdgeSelStyles(); updateEdgeUi();
    scope.querySelectorAll('.flow-node').forEach(g=>{
      const id = g.getAttribute('data-node-id');
      g.classList.toggle('flow-selected', id===selectedId && !connectMode);
      g.classList.toggle('flow-connect-source', id===connectSourceId);
    });
    const sel = selectedId ? nodeById(selectedId) : null;
    if(labelInput){
      const _isTbl = !!(sel && sel.type === 'table');
      labelInput.disabled = !sel || _isTbl;
      if(document.activeElement !== labelInput) labelInput.value = (sel && !_isTbl) ? (sel.label||'') : '';
      labelInput.placeholder = _isTbl ? 'Double-tap table to edit' : (sel ? 'Shape text' : 'Tap a shape to name it');
      const aiBtn = scope.querySelector('#flow-ai-btn');
      if(aiBtn) aiBtn.disabled = !sel;
    }
    if(colorBtn) colorBtn.disabled = !sel;
    if(colorPanel){
      colorPanel.classList.remove('open');
      colorPanel.querySelectorAll('.flow-color-swatch').forEach(sw=>{
        sw.classList.toggle('active', sel && (sel.color||'')===sw.dataset.color);
      });
    }
  }
  function svgPoint(evt){
    const pt = svg.createSVGPoint();
    pt.x = evt.clientX; pt.y = evt.clientY;
    const m = svg.getScreenCTM().inverse();
    const loc = pt.matrixTransform(m);
    return {x: loc.x, y: loc.y};
  }
  function nodeById(id){ return state.nodes.find(n=>n.id===id); }

  /* ---- Connector tools: style, arrow, dashed, bend handle ---- */
  wrap.style.position = 'relative';
  let defaultEdgeStyle = (f && f.type==='swimlane') ? 'elbow' : 'straight', defaultArrow = null, handleDrag = null;
  const EB = {
    label:'<text x="12" y="17" text-anchor="middle" font-size="14" font-weight="700" fill="currentColor" stroke="none">Aa</text>',
    straight:'<path stroke-linecap="round" d="M5 19 19 5"/>',
    curve:'<path stroke-linecap="round" d="M4 19C5 9 13 5 20 6"/>',
    elbow:'<path stroke-linecap="round" stroke-linejoin="round" d="M4 19h8V6h8"/>',
    none:'<path stroke-linecap="round" d="M4 12h16"/>',
    end:'<path stroke-linecap="round" stroke-linejoin="round" d="M4 12h15M14 7l5 5-5 5"/>',
    both:'<path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14M10 7l-5 5 5 5M14 7l5 5-5 5"/>',
    dash:'<path stroke-linecap="round" d="M3 12h3.5M10.3 12h3.4M17.5 12H21"/>',
    del:'<path stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-8 0v12a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7"/>'
  };
  const ebSvg = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9">${EB[k]}</svg>`;
  const bar = document.createElement('div');
  bar.className = 'flow-keep'; bar.id = 'flow-edge-bar';
  bar.style.cssText = 'position:absolute; top:10px; left:50%; transform:translateX(-50%); z-index:25; display:none; gap:4px; padding:4px; background:#fff; border:1px solid var(--gray-300); border-radius:12px; box-shadow:0 4px 14px rgba(0,0,0,.18); max-width:96%; flex-wrap:wrap; justify-content:center;';
  const ebBtn = (act, title, extra) => `<button type="button" data-eb="${act}" title="${title}" style="width:38px; height:38px; border:0; border-radius:9px; background:transparent; color:var(--gray-700); display:inline-flex; align-items:center; justify-content:center; cursor:pointer; ${extra||''}"></button>`;
  bar.innerHTML = ebBtn('straight','Straight line') + ebBtn('curve','Curved line') + ebBtn('elbow','Elbow (right-angle) line')
    + '<span style="width:1px; background:var(--gray-300); margin:4px 2px;"></span>'
    + ebBtn('arrow','Arrow heads: tap to change') + ebBtn('dash','Dashed / solid') + ebBtn('label','Text on arrow')
    + ebBtn('del','Delete this arrow','color:#D93025;');
  wrap.appendChild(bar);
  ['pointerdown','pointerup','pointermove','pointercancel','wheel'].forEach(t=>bar.addEventListener(t, ev=>ev.stopPropagation()));
  const ebEl = k => bar.querySelector(`[data-eb="${k}"]`);
  ['straight','curve','elbow','dash','del','label'].forEach(k=>{ ebEl(k).innerHTML = ebSvg(k==='del'?'del':k); });

  function selEdge(){ return selectedEdgeId ? state.edges.find(x=>x.id===selectedEdgeId) : null; }
  function edgeArrowOf(e){ return e.arrow || (flowEdgeNoArrow(nodeById(e.from), nodeById(e.to)) ? 'none' : 'end'); }
  function refreshBar(){
    const e = selEdge();
    bar.style.display = (e || connectMode) ? 'flex' : 'none';
    const st = e ? (e.style||'straight') : defaultEdgeStyle;
    const ar = e ? edgeArrowOf(e) : (defaultArrow || 'end');
    ['straight','curve','elbow'].forEach(k=>{
      const b = ebEl(k); const on = (k===st);
      b.style.background = on ? 'var(--purple)' : 'transparent'; b.style.color = on ? '#fff' : 'var(--gray-700)';
    });
    ebEl('arrow').innerHTML = ebSvg(ar);
    const d = ebEl('dash'); const dOn = !!(e && e.dash);
    d.style.background = dOn ? 'var(--purple-light)' : 'transparent'; d.style.color = dOn ? 'var(--purple)' : 'var(--gray-700)';
    ebEl('del').style.display = e ? 'inline-flex' : 'none';
    ebEl('dash').style.display = e ? 'inline-flex' : 'none';
    ebEl('label').style.display = e ? 'inline-flex' : 'none';
  }
  function updateEdgeUi(){ refreshBar(); drawHandle(); drawLaneHandle(); }
  function applyEdgeSelStyles(){
    scope.querySelectorAll('.flow-edge-g').forEach(g=>{
      const sel = g.getAttribute('data-edge-id') === selectedEdgeId;
      const v = g.querySelector('.flow-edge-vis');
      if(v){ v.setAttribute('stroke', sel ? 'var(--purple)' : 'var(--gray-700)'); v.setAttribute('stroke-width', sel ? '3' : '2'); }
    });
  }
  function newEdgeObj(from, to){
    const e = {id: uid(), from, to};
    if(defaultEdgeStyle !== 'straight'){
      e.style = defaultEdgeStyle;
      if(defaultEdgeStyle === 'curve'){ const b = flowDefaultBend(nodeById(from), nodeById(to)); e.ox = b.ox; e.oy = b.oy; }
    }
    if(defaultArrow) e.arrow = defaultArrow;
    return e;
  }
  function selectEdge(id){
    selectedEdgeId = id; selectedId = null; connectSourceId = null;
    applySelectionStyles();
  }
  function deleteSelectedEdge(){
    if(!selectedEdgeId) return;
    pushHistory();
    state.edges = state.edges.filter(x=>x.id!==selectedEdgeId);
    selectedEdgeId = null;
    redraw();
  }
  function wireEdgeHits(){
    scope.querySelectorAll('.flow-edge-hit').forEach(h=>{
      const eid = h.parentNode.getAttribute('data-edge-id');
      h.addEventListener('pointerdown', ev=>{
        if(!isRealPress(ev)) return;
        if(connectMode || pencilMode) return;
        ev.stopPropagation();
        selectEdge(eid);
      });
    });
  }
  function renderEdgesLayer(){
    const layer = scope.querySelector('#flow-edges-layer');
    if(!layer) return;
    const byId = {}; state.nodes.forEach(n=>byId[n.id]=n);
    layer.innerHTML = state.edges.map(e=>{ const a = byId[e.from], b = byId[e.to]; return (a && b) ? flowEdgeSvg(e,a,b) : ''; }).join('');
    applyEdgeSelStyles(); wireEdgeHits();
    if(selectedEdgeId) drawHandle();
  }
  function drawHandle(){
    if(!svg) return;
    let layer = svg.querySelector('#flow-handle-layer');
    const e = selEdge(), a = e && nodeById(e.from), b = e && nodeById(e.to);
    if(!e || !a || !b){ if(layer) layer.remove(); return; }
    const g = flowEdgeGeom(e,a,b);
    const ctm = svg.getScreenCTM(); const k = (ctm && ctm.a) || 1;
    if(!layer){
      const NS = 'http://www.w3.org/2000/svg';
      layer = document.createElementNS(NS,'g'); layer.setAttribute('id','flow-handle-layer');
      layer.style.touchAction = 'none';
      layer.innerHTML = '<circle class="fh-hit" fill="transparent"/><circle class="fh-dot" fill="#fff" stroke="#7C3AED" style="cursor:grab;"/>';
      svg.appendChild(layer);
      layer.addEventListener('pointerdown', ev=>{
        ev.stopPropagation(); ev.preventDefault();
        handleDrag = {snap: JSON.stringify({nodes: state.nodes, edges: state.edges}), moved:false};
        try{ layer.setPointerCapture(ev.pointerId); }catch(_){}
      });
      layer.addEventListener('pointermove', ev=>{
        if(!handleDrag) return;
        if(ev.pointerType !== 'touch' && ev.buttons !== 1){ handleDrag = null; return; }
        ev.stopPropagation();
        moveHandleTo(svgPoint(ev));
      });
      const endDrag = ()=>{
        if(handleDrag && handleDrag.moved){
          history.push(handleDrag.snap); if(history.length > HISTORY_MAX) history.shift();
          if(undoBtn) undoBtn.disabled = false;
        }
        handleDrag = null;
      };
      layer.addEventListener('pointerup', endDrag);
      layer.addEventListener('pointercancel', endDrag);
    }
    const hit = layer.querySelector('.fh-hit'), dot = layer.querySelector('.fh-dot');
    [hit,dot].forEach(c=>{ c.setAttribute('cx', g.hx); c.setAttribute('cy', g.hy); });
    hit.setAttribute('r', 26/k);
    dot.setAttribute('r', 9/k); dot.setAttribute('stroke-width', 3/k);
  }
  function moveHandleTo(pt){
    const e = selEdge(); if(!e) return;
    const a = nodeById(e.from), b = nodeById(e.to); if(!a || !b) return;
    handleDrag.moved = true;
    const g = flowEdgeGeom(e,a,b);
    if((e.style||'straight') === 'elbow'){
      if(g.axis === 'x') e.ox = Math.round(pt.x - g.base); else e.oy = Math.round(pt.y - g.base);
    } else {
      const C = {x: 2*pt.x - (g.p1.x+g.p2.x)/2, y: 2*pt.y - (g.p1.y+g.p2.y)/2};
      e.ox = Math.round((C.x - g.mx)/2); e.oy = Math.round((C.y - g.my)/2);
      if(e.style !== 'curve'){ e.style = 'curve'; refreshBar(); }   // dragging a straight line bends it automatically
    }
    renderEdgesLayer();
  }
  function setEdgeStyle(st){
    defaultEdgeStyle = st;
    const e = selEdge();
    if(!e){ refreshBar(); return; }
    pushHistory();
    e.style = st; e.ox = 0; e.oy = 0;
    if(st === 'curve'){ const bd = flowDefaultBend(nodeById(e.from), nodeById(e.to)); e.ox = bd.ox; e.oy = bd.oy; }
    redraw();
  }
  bar.addEventListener('click', ev=>{
    const btn = ev.target.closest('[data-eb]'); if(!btn) return;
    const act = btn.getAttribute('data-eb');
    if(act==='straight' || act==='curve' || act==='elbow'){ setEdgeStyle(act); return; }
    if(act==='del'){ deleteSelectedEdge(); return; }
    const e = selEdge();
    if(act==='arrow'){
      const order = ['end','both','none'];
      if(e){ pushHistory(); e.arrow = order[(order.indexOf(edgeArrowOf(e))+1) % 3]; defaultArrow = e.arrow; redraw(); }
      else { defaultArrow = order[(order.indexOf(defaultArrow||'end')+1) % 3]; refreshBar(); }
      return;
    }
    if(act==='dash' && e){ pushHistory(); e.dash = !e.dash; redraw(); }
    if(act==='label' && e){ const v = prompt('Text on arrow (e.g. Yes / No):', e.label||''); if(v===null) return; pushHistory(); e.label = v.trim() || undefined; redraw(); }
  });

  function editLabel(id){
    const n = nodeById(id);
    if(!n) return;
    if(n.type === 'table'){ openTableEditor(id); return; }
    const val = prompt('Label:', n.label||'');
    if(val===null) return;
    pushHistory();
    n.label = val;
    redraw();
    selectedId = n.id;
    applySelectionStyles();
  }

  let lastNodeTap = {id:null, ts:0};
  function onNodeTap(id){
    if(connectMode){
      if(!connectSourceId){ connectSourceId = id; applySelectionStyles(); return; }
      if(connectSourceId !== id){
        pushHistory();
        state.edges.push(newEdgeObj(connectSourceId, id));
      }
      connectSourceId = null;
      redraw();
      return;
    }
    const now = Date.now();
    if(lastNodeTap.id===id && (now - lastNodeTap.ts) < 350){
      lastNodeTap = {id:null, ts:0};
      editLabel(id);
      return;
    }
    lastNodeTap = {id, ts:now};
    selectedEdgeId = null;
    selectedId = (selectedId === id) ? null : id;
    applySelectionStyles();
  }

  // ---- Node drag (single pointer) ----
  let drag = null; // {id, startX, startY, nodeStartX, nodeStartY, moved}
  // ---- Canvas pinch-zoom / pan (tracked on the wrap element) ----
  const activePointers = new Map(); // pointerId -> {x, y} in screen space
  let pinch = null; // {startDist, startMidSvg, startVb}
  let pan = null; // {startClientX, startClientY, startVb}

  function dist(a, b){ return Math.hypot(a.x-b.x, a.y-b.y); }
  function midpoint(a, b){ return {x:(a.x+b.x)/2, y:(a.y+b.y)/2}; }

  // A connected OTG/USB mouse on Android can misreport hover movement as
  // pointerdown/pointerup pairs. Real presses always carry buttons===1
  // (or e.button===0 on the down event) — checking that stops the canvas
  // from reacting to the cursor just passing over a shape.
  function isRealPress(e){
    if(e.pointerType === 'touch') return true; // touch contact is always a real press
    return e.buttons === 1 || e.button === 0;
  }
  function wireCanvasEvents(){
    wireEdgeHits();
    scope.querySelectorAll('.flow-node').forEach(g=>{
      const id = g.getAttribute('data-node-id');
      g.addEventListener('pointerdown', e=>{
        if(!isRealPress(e)) return;
        e.stopPropagation();
        if(tblEditId && tblEditId !== id) closeTableEditor();
        if(activePointers.size >= 1){ return; } // a pinch is already starting on the canvas — don't also start a node drag
        if(connectMode){ onNodeTap(id); return; }
        const n = nodeById(id);
        const p = svgPoint(e);
        drag = { id, startX:p.x, startY:p.y, nodeStartX:n.x, nodeStartY:n.y, moved:false, beforeSnapshot: JSON.stringify({nodes: state.nodes, edges: state.edges}) };
        try{ g.setPointerCapture(e.pointerId); }catch(err){}
      });
      g.addEventListener('pointerup', e=>{
        if(drag && drag.id===id && !drag.moved){ onNodeTap(id); }
        if(drag && drag.moved && drag.beforeSnapshot){
          history.push(drag.beforeSnapshot);
          if(history.length > HISTORY_MAX) history.shift();
          if(undoBtn) undoBtn.disabled = false;
        }
        drag = null;
      });
      g.addEventListener('pointercancel', ()=>{ drag = null; });
    });
    svg.addEventListener('pointermove', e=>{
      if(!drag || activePointers.size >= 1) return;
      if(e.pointerType !== 'touch' && e.buttons !== 1){ drag = null; return; } // mouse button released mid-move (hover) — stop the drag
      const p = svgPoint(e);
      const dx = p.x - drag.startX, dy = p.y - drag.startY;
      if(Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
      const n = nodeById(drag.id);
      if(!n) return;
      n.x = Math.max(0, drag.nodeStartX + dx);
      n.y = Math.max(0, drag.nodeStartY + dy);
      const g = scope.querySelector(`.flow-node[data-node-id="${drag.id}"]`);
      if(g) g.setAttribute('transform', `translate(${n.x},${n.y})`);
      // Redraw just the edges layer so connectors track the node live.
      renderEdgesLayer();
    });
    svg.addEventListener('pointerleave', ()=>{ if(activePointers.size===0) drag = null; });
  }
  document.addEventListener('pointerup', ()=>{ drag = null; }, {once:false});

  // Pinch-zoom + single-finger pan on empty canvas, scoped to the wrap div
  // so it never interferes with node dragging (node handlers stopPropagation).
  wrap.addEventListener('pointerdown', e=>{
    if(!isRealPress(e)) return;
    if(e.target === svg) closeTableEditor();
    if(e.target === svg && selectedEdgeId){ selectedEdgeId = null; applySelectionStyles(); }
    if(pencilMode && e.target === svg){
      pushHistory();
      currentStroke = { id: uid(), points: [svgPoint(e)], color: '#1f2937', width: 3 };
      state.strokes = state.strokes || [];
      state.strokes.push(currentStroke);
      const layer = scope.querySelector('#flow-strokes-layer');
      if(layer){
        const poly = document.createElementNS('http://www.w3.org/2000/svg','polyline');
        poly.setAttribute('class','flow-stroke');
        poly.setAttribute('data-stroke-id', currentStroke.id);
        poly.setAttribute('fill','none');
        poly.setAttribute('stroke', currentStroke.color);
        poly.setAttribute('stroke-width', String(currentStroke.width));
        poly.setAttribute('stroke-linecap','round');
        poly.setAttribute('stroke-linejoin','round');
        layer.appendChild(poly);
      }
      try{ svg.setPointerCapture(e.pointerId); }catch(err){}
      return;
    }
    activePointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
    if(activePointers.size === 2){
      drag = null; // a second finger landed — cancel any in-progress node drag
      const pts = Array.from(activePointers.values());
      pinch = { startDist: dist(pts[0], pts[1]), startMid: midpoint(pts[0], pts[1]), startVb: {...vb} };
      pan = null;
    } else if(activePointers.size === 1 && !drag && e.target===svg){
      // single finger/mouse-button starting on empty canvas background → pan
      pan = { startClientX:e.clientX, startClientY:e.clientY, startVb:{...vb} };
    }
  });
  wrap.addEventListener('pointermove', e=>{
    if(currentStroke){
      currentStroke.points.push(svgPoint(e));
      const poly = scope.querySelector(`.flow-stroke[data-stroke-id="${currentStroke.id}"]`);
      if(poly) poly.setAttribute('points', currentStroke.points.map(p=>`${p.x},${p.y}`).join(' '));
      return;
    }
    if(!activePointers.has(e.pointerId)) return;
    if(e.pointerType !== 'touch' && e.buttons !== 1){ endPointer(e); return; } // mouse button released (hover) — stop panning
    activePointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
    if(activePointers.size === 2 && pinch){
      const pts = Array.from(activePointers.values());
      const newDist = dist(pts[0], pts[1]);
      const newMid = midpoint(pts[0], pts[1]);
      if(newDist > 0 && pinch.startDist > 0){
        const factor = newDist / pinch.startDist;
        vb.x = pinch.startVb.x; vb.y = pinch.startVb.y; vb.w = pinch.startVb.w; vb.h = pinch.startVb.h;
        const rect = svg.getBoundingClientRect();
        const svgMidX = vb.x + ((pinch.startMid.x - rect.left) / rect.width) * vb.w;
        const svgMidY = vb.y + ((pinch.startMid.y - rect.top) / rect.height) * vb.h;
        zoomAt(factor, svgMidX, svgMidY);
        // also pan by however much the pinch midpoint itself has moved
        const dxScreen = newMid.x - pinch.startMid.x, dyScreen = newMid.y - pinch.startMid.y;
        vb.x -= (dxScreen / rect.width) * vb.w;
        vb.y -= (dyScreen / rect.height) * vb.h;
        applyVb();
      }
    } else if(activePointers.size === 1 && pan){
      const rect = svg.getBoundingClientRect();
      const dxScreen = e.clientX - pan.startClientX, dyScreen = e.clientY - pan.startClientY;
      vb.x = pan.startVb.x - (dxScreen / rect.width) * pan.startVb.w;
      vb.y = pan.startVb.y - (dyScreen / rect.height) * pan.startVb.h;
      applyVb();
    }
  });
  function endPointer(e){
    if(currentStroke){ currentStroke = null; return; }
    activePointers.delete(e.pointerId);
    if(activePointers.size < 2) pinch = null;
    if(activePointers.size < 1) pan = null;
  }
  wrap.addEventListener('pointerup', endPointer);
  wrap.addEventListener('pointercancel', endPointer);

  // Desktop scroll-wheel zoom — plain scroll zooms in/out (no modifier key needed).
  wrap.addEventListener('wheel', e=>{
    e.preventDefault();
    const rect = svg.getBoundingClientRect();
    const svgX = vb.x + ((e.clientX - rect.left) / rect.width) * vb.w;
    const svgY = vb.y + ((e.clientY - rect.top) / rect.height) * vb.h;
    zoomAt(e.deltaY < 0 ? 1.12 : 1/1.12, svgX, svgY);
  }, {passive:false});

  zoomInBtn.addEventListener('click', ()=> zoomAt(1.25, vb.x+vb.w/2, vb.y+vb.h/2));
  zoomOutBtn.addEventListener('click', ()=> zoomAt(1/1.25, vb.x+vb.w/2, vb.y+vb.h/2));
  zoomResetBtn.addEventListener('click', ()=>{ vb.x=0; vb.y=0; vb.w=BASE_W; vb.h=BASE_H; applyVb(); });

  scope.querySelectorAll('.flow-shape-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const type = btn.dataset.addShape;
      const shape = FLOW_SHAPES[type];
      pushHistory();
      placeCounter++;
      const col = (placeCounter-1) % 4, row = Math.floor((placeCounter-1)/4);
      // Drop the new shape at the centre of what the user is currently looking at
      // (respects pan + zoom), nudging it if another shape already sits there.
      let px = Math.round(vb.x + vb.w/2 - shape.w/2), py = Math.round(vb.y + vb.h/2 - shape.h/2);
      for(let k=0; k<30 && state.nodes.some(o=>Math.abs(o.x-px)<20 && Math.abs(o.y-py)<20); k++){ px += 28; py += 28; }
      const n = { id: uid(), type, x: px, y: py, w: shape.w, h: shape.h, label: shape.label };
      state.nodes.push(n);
      if(shapePanel) shapePanel.classList.remove('open');
      redraw();
      if(type === 'table') openTableEditor(n.id);
    });
  });
  if(addShapeBtn && shapePanel){
    addShapeBtn.addEventListener('click', e=>{
      e.stopPropagation();
      shapePanel.classList.toggle('open');
    });
    shapePanel.addEventListener('click', e=>e.stopPropagation());
    // Scoped outside-click closer: only one such listener lives on
    // document at a time (replacing any previous instance's), so
    // reopening this editor never stacks up extra listeners.
    if(wireFlowEditor._outsideClickHandler){
      document.removeEventListener('click', wireFlowEditor._outsideClickHandler);
    }
    wireFlowEditor._outsideClickHandler = ()=>{ shapePanel.classList.remove('open'); };
    document.addEventListener('click', wireFlowEditor._outsideClickHandler);
  }
  connectBtn.addEventListener('click', ()=>{
    connectMode = !connectMode;
    connectSourceId = null;
    pencilMode = false;
    if(pencilBtn) pencilBtn.classList.remove('active');
    connectBtn.classList.toggle('active', connectMode);
    applySelectionStyles();
  });
  if(pencilBtn){
    pencilBtn.addEventListener('click', ()=>{
      pencilMode = !pencilMode;
      connectMode = false;
      connectSourceId = null;
      connectBtn.classList.remove('active');
      pencilBtn.classList.toggle('active', pencilMode);
      applySelectionStyles();
    });
  }
  labelBtn.addEventListener('click', ()=>{
    if(!selectedId){ showToast('Tap a shape first', true); return; }
    editLabel(selectedId);
  });
  const aiLabelBtn = scope.querySelector('#flow-ai-btn');
  if(aiLabelBtn){
    aiLabelBtn.addEventListener('mousedown', e=>e.preventDefault());
    aiLabelBtn.addEventListener('click', ()=>{
      if(!selectedId){ showToast('Tap a shape first', true); return; }
      openAIAssist(aiLabelBtn, {
        getText: ()=>{ const n = nodeById(selectedId); return n ? (n.label||'') : ''; },
        setText: (result)=>{
          const n = nodeById(selectedId);
          if(!n) return;
          pushHistory();
          n.label = result;
          if(labelInput) labelInput.value = result;
          redraw();
        }
      });
    });
  }
  const genBtn = scope.querySelector('#flow-ai-generate-btn');
  if(genBtn){
    genBtn.addEventListener('mousedown', e=>e.preventDefault());
    genBtn.addEventListener('click', ()=>{
      openFlowGenPanel(genBtn, {
        onGenerate: async (description)=>{
          const raw = await callGroqAI('flowchart', description, '');
          let parsed;
          try{ parsed = JSON.parse(raw); }
          catch(e){ throw new Error('AI returned invalid data — try again.'); }
          const aiNodes = Array.isArray(parsed && parsed.nodes) ? parsed.nodes : [];
          const aiEdges = Array.isArray(parsed && parsed.edges) ? parsed.edges : [];
          if(!aiNodes.length) throw new Error('AI did not return any shapes — try a more specific description.');
          if(state.nodes.length && !confirm('Replace the current diagram with the AI-generated one?')) return;
          pushHistory();
          const keyToId = {};
          const newNodes = aiNodes.slice(0, 40).map(n=>{
            const type = (n && FLOW_SHAPES[n.type]) ? n.type : 'process';
            const shape = FLOW_SHAPES[type];
            const id = uid();
            if(n && n.key!=null) keyToId[n.key] = id;
            const col = (n && Number.isFinite(n.col)) ? n.col : 0;
            const row = (n && Number.isFinite(n.row)) ? n.row : 0;
            const label = (n && n.label ? String(n.label) : shape.label).slice(0, 60);
            return {id, type, x: 40 + col*220, y: 30 + row*150, w: shape.w, h: shape.h, label};
          });
          const newEdges = aiEdges
            .filter(e=> e && keyToId[e.from] && keyToId[e.to])
            .map(e=> ({id: uid(), from: keyToId[e.from], to: keyToId[e.to]}));
          state.nodes = newNodes;
          state.edges = newEdges;
          selectedId = null; connectSourceId = null; connectMode = false;
          if(connectBtn) connectBtn.classList.remove('active');
          placeCounter = state.nodes.length;
          redraw();
        }
      });
    });
  }
  if(labelInput){
    let labelEditSnapshot = null;
    labelInput.addEventListener('focus', ()=>{
      if(!selectedId) return;
      labelEditSnapshot = JSON.stringify({nodes: state.nodes, edges: state.edges});
    });
    labelInput.addEventListener('input', ()=>{
      if(!selectedId) return;
      const n = nodeById(selectedId);
      if(!n) return;
      n.label = labelInput.value;
      redraw();
      labelInput.focus();
    });
    labelInput.addEventListener('blur', ()=>{
      if(labelEditSnapshot){
        history.push(labelEditSnapshot);
        if(history.length > HISTORY_MAX) history.shift();
        if(undoBtn) undoBtn.disabled = false;
        labelEditSnapshot = null;
      }
    });
  }
  if(colorBtn && colorPanel){
    colorBtn.addEventListener('click', e=>{
      e.stopPropagation();
      if(!selectedId) return;
      colorPanel.classList.toggle('open');
    });
    colorPanel.addEventListener('click', e=>e.stopPropagation());
    colorPanel.querySelectorAll('.flow-color-swatch').forEach(sw=>{
      sw.addEventListener('click', ()=>{
        if(!selectedId) return;
        const n = nodeById(selectedId);
        if(!n) return;
        pushHistory();
        n.color = sw.dataset.color || undefined;
        colorPanel.classList.remove('open');
        redraw();
      });
    });
    document.addEventListener('click', ()=>{ colorPanel.classList.remove('open'); });
  }
  deleteBtn.addEventListener('click', ()=>{
    if(selectedEdgeId && !selectedId){ deleteSelectedEdge(); return; }
    if(!selectedId){ showToast('Tap a shape first', true); return; }
    closeTableEditor();
    pushHistory();
    state.nodes = state.nodes.filter(n=>n.id!==selectedId);
    state.edges = state.edges.filter(e=>e.from!==selectedId && e.to!==selectedId);
    selectedId = null;
    redraw();
  });
  duplicateBtn.addEventListener('click', ()=>{
    if(!selectedId){ showToast('Tap a shape first', true); return; }
    const src = nodeById(selectedId);
    if(!src) return;
    pushHistory();
    const copy = { id: uid(), type: src.type, x: src.x + 24, y: src.y + 24, w: src.w, h: src.h, label: src.label };
    state.nodes.push(copy);
    selectedId = copy.id;
    redraw();
  });
  clearBtn.addEventListener('click', ()=>{
    if(!state.nodes.length && !state.edges.length) return;
    if(!confirm('Clear the entire canvas? This removes all shapes and connectors.')) return;
    pushHistory();
    state.nodes = [];
    state.edges = [];
    selectedId = null;
    connectSourceId = null;
    connectMode = false;
    connectBtn.classList.remove('active');
    redraw();
  });

  /* ---- Relational table: in-place visual editor ----
     Double-tap a table (or tap the pencil with it selected): its cells
     become editable right on the canvas. Enter = new row, PK = primary
     key (bold + underlined), x = delete row, Backspace on an empty row
     removes it. Stored in the same label string, so nothing else changes. */
  let tblEditId = null, tblOv = null, tblBox = null;
  const TB_FONT = "font-family:'DM Sans',sans-serif;";
  function tbMk(tag, css, props){ const el = document.createElement(tag); if(css) el.style.cssText = css; if(props) Object.assign(el, props); return el; }
  function tblModelOf(n){
    const t = flowTableParts(n.label);
    return {title: t.title, rows: t.rows.map(r=>({pk: r.charAt(0)==='*', text: r.replace(/^\*+/, '')}))};
  }
  function tblCommit(n, m){
    n.label = [m.title].concat(m.rows.map(r=>(r.pk?'*':'') + r.text)).join('|');
  }
  function tblReadDom(){
    const m = {title: tblOv.querySelector('.tb-title').value.replace(/\|/g,' '), rows: []};
    tblOv.querySelectorAll('.tb-row').forEach(r=>{
      m.rows.push({pk: r.dataset.pk === '1', text: r.querySelector('input').value.replace(/\|/g,' ').replace(/^\*+/, '')});
    });
    return m;
  }
  function tblApply(m, focusIdx){
    const n = nodeById(tblEditId); if(!n) return;
    tblCommit(n, m);
    redraw();
    buildTblOverlay(focusIdx);
  }
  function tblBuildRow(r, i){
    const row = tbMk('div', `position:relative; display:flex; align-items:center; height:${FLOW_TBL_ROW}px; box-sizing:border-box; border-top:1.2px solid var(--gray-300);`);
    row.className = 'tb-row'; row.dataset.pk = r.pk ? '1' : '0';
    const inp = tbMk('input', `flex:1; min-width:0; height:100%; box-sizing:border-box; border:0; outline:0; background:transparent; text-align:center; font-size:12px; color:var(--gray-900); padding:0 92px 0 10px; ${TB_FONT} ${r.pk?'font-weight:700; text-decoration:underline;':''}`);
    inp.value = r.text; inp.placeholder = 'column name'; inp.autocomplete = 'off'; inp.autocapitalize = 'off'; inp.spellcheck = false;
    const nm = r.text.trim(), nd = nodeById(tblEditId), cm = (nd.meta && nd.meta.cols && nd.meta.cols[nm]) || {};
    const tog = (k, on, right, title)=>tbMk('button', `position:absolute; right:${right}px; top:4px; padding:0; cursor:pointer; ${relPill(k,on)}`, {type:'button', textContent:k, title});
    const pk = tog('PK', r.pk, 24, 'Primary key'), uq = tog('UQ', cm.uq, 48, 'Unique key');
    const fk = tbMk('span', `position:absolute; right:72px; top:4px; ${relPill('FK',cm.fk)}`, {textContent:'FK', title:'Foreign key'});
    const sel = tbMk('select', 'position:absolute; left:0; top:0; width:100%; height:100%; opacity:0; cursor:pointer;');
    ['', ...new Set([...(cm.fk?[cm.fk]:[]), ...relRefs(state, nd)])].forEach(v=>sel.appendChild(new Option(v || 'No foreign key', v)));
    sel.value = cm.fk || ''; fk.appendChild(sel);
    uq.addEventListener('click', ()=>{ if(!nm) return; nd.meta = nd.meta||{}; nd.meta.cols = nd.meta.cols||{}; nd.meta.cols[nm] = {...cm, uq:!cm.uq}; tblApply(tblReadDom()); });
    sel.addEventListener('change', ()=>{ if(!nm) return; relSetFk(state, nd, nm, sel.value); tblApply(tblReadDom()); });
    const del = tbMk('button', 'position:absolute; right:3px; top:4px; width:18px; height:18px; border:0; border-radius:5px; background:#FEE2E2; color:#D93025; font-size:14px; line-height:1; cursor:pointer; padding:0;', {type:'button', textContent:'\u00d7', title:'Delete row'});
    inp.addEventListener('input', ()=>{
      const n = nodeById(tblEditId); if(!n) return;
      tblCommit(n, tblReadDom()); redraw(); syncTblOverlay();
    });
    inp.addEventListener('keydown', ev=>{
      if(ev.key === 'Enter'){
        ev.preventDefault();
        const m = tblReadDom(); m.rows.splice(i+1, 0, {pk:false, text:''}); tblApply(m, i+1);
      } else if(ev.key === 'Backspace' && inp.value === ''){
        ev.preventDefault();
        const m = tblReadDom(); m.rows.splice(i,1); tblApply(m, i-1);
      }
    });
    pk.addEventListener('click', ()=>{ const m = tblReadDom(); m.rows[i].pk = !m.rows[i].pk; tblApply(m, undefined); });
    del.addEventListener('click', ()=>{ const m = tblReadDom(); m.rows.splice(i,1); tblApply(m, undefined); });
    row.appendChild(inp); row.appendChild(fk); row.appendChild(uq); row.appendChild(pk); row.appendChild(del);
    return row;
  }
  function buildTblOverlay(focusIdx){
    const n = nodeById(tblEditId);
    if(!n || !tblOv){ closeTableEditor(); return; }
    const m = tblModelOf(n);
    tblOv.innerHTML = '';
    const box = tbMk('div', `position:relative; box-sizing:border-box; background:var(--white); outline:1.8px solid var(--gray-300); box-shadow:0 0 0 5px rgba(26,115,232,.25); ${TB_FONT}`);
    tblBox = box;
    const ti = tbMk('input', `display:block; width:100%; height:${FLOW_TBL_HEAD}px; box-sizing:border-box; border:0; outline:0; background:var(--purple-light); text-align:center; font-size:12.5px; font-weight:800; color:var(--gray-900); padding:0 8px; ${TB_FONT}`);
    ti.className = 'tb-title'; ti.value = m.title; ti.placeholder = 'Table name'; ti.autocomplete = 'off'; ti.spellcheck = false;
    ti.addEventListener('input', ()=>{ const nn = nodeById(tblEditId); if(!nn) return; tblCommit(nn, tblReadDom()); redraw(); syncTblOverlay(); });
    ti.addEventListener('keydown', ev=>{
      if(ev.key === 'Enter'){ ev.preventDefault(); const mm = tblReadDom(); mm.rows.unshift({pk:true, text:''}); tblApply(mm, 0); }
    });
    box.appendChild(ti);
    m.rows.forEach((r,i)=>box.appendChild(tblBuildRow(r,i)));
    const ctl = tbMk('div', 'position:absolute; left:0; top:100%; margin-top:10px; display:flex; gap:8px; white-space:nowrap;');
    const addB = tbMk('button', `height:34px; padding:0 14px; border:0; border-radius:10px; background:var(--purple); color:#fff; font-size:13px; font-weight:700; cursor:pointer; ${TB_FONT}`, {type:'button', textContent:'+ Add row'});
    const doneB = tbMk('button', `height:34px; padding:0 14px; border:0; border-radius:10px; background:var(--purple-light); color:var(--purple-dark); font-size:13px; font-weight:700; cursor:pointer; ${TB_FONT}`, {type:'button', textContent:'Done'});
    addB.addEventListener('click', ()=>{ const mm = tblReadDom(); mm.rows.push({pk:false, text:''}); tblApply(mm, mm.rows.length-1); });
    doneB.addEventListener('click', ()=>closeTableEditor());
    ctl.appendChild(addB); ctl.appendChild(doneB); box.appendChild(ctl);
    const sum = relSummary(n); sum.style.cssText += 'position:absolute; left:0; top:calc(100% + 44px);'; box.appendChild(sum);
    tblOv.appendChild(box);
    syncTblOverlay();
    if(focusIdx !== undefined){
      const el = focusIdx < 0 ? ti : tblOv.querySelectorAll('.tb-row input')[focusIdx];
      if(el){ el.focus(); if(el.select) el.select(); }
    }
  }
  function syncTblOverlay(){
    if(!tblEditId || !tblOv) return;
    const n = nodeById(tblEditId);
    if(!n){ closeTableEditor(); return; }
    if(tblBox){ tblBox.style.width = n.w + 'px'; tblBox.style.height = n.h + 'px'; }
    const m = svg && svg.getScreenCTM(); if(!m) return;
    const wr = wrap.getBoundingClientRect();
    tblOv.style.transform = `translate(${m.a*n.x + m.e - wr.left}px, ${m.d*n.y + m.f - wr.top}px) scale(${m.a})`;
  }
  function closeTableEditor(){
    if(tblOv) tblOv.remove();
    tblOv = null; tblBox = null; tblEditId = null;
  }
  function openTableEditor(id){
    closeTableEditor();
    const n = nodeById(id);
    if(!n || n.type !== 'table') return;
    pushHistory();
    selectedId = id; selectedEdgeId = null; tblEditId = id;
    tblOv = tbMk('div', 'position:absolute; left:0; top:0; transform-origin:0 0; z-index:30;');
    tblOv.className = 'flow-keep'; tblOv.id = 'flow-tbl-ov';
    ['pointerdown','pointerup','pointermove','pointercancel','wheel'].forEach(t=>tblOv.addEventListener(t, ev=>ev.stopPropagation()));
    wrap.appendChild(tblOv);
    applySelectionStyles();
    buildTblOverlay(undefined);
  }
  window.addEventListener('resize', syncTblOverlay);

  /* Lane resize: a circle at the bottom-right corner of the selected lane */
  function drawLaneHandle(){
    if(!svg) return;
    let L = svg.querySelector('#flow-lane-handle');
    const n = selectedId ? nodeById(selectedId) : null;
    if(!n || n.type !== 'lane'){ if(L) L.remove(); return; }
    const k = (svg.getScreenCTM() && svg.getScreenCTM().a) || 1;
    if(!L){
      L = document.createElementNS('http://www.w3.org/2000/svg','g'); L.setAttribute('id','flow-lane-handle');
      L.style.touchAction = 'none';
      L.innerHTML = '<circle class="lh-hit" fill="transparent"/><circle class="lh-dot" fill="#fff" stroke="#7C3AED" style="cursor:nwse-resize;"/>';
      svg.appendChild(L);
      let d = null;
      L.addEventListener('pointerdown', ev=>{ ev.stopPropagation(); ev.preventDefault(); d = {snap: JSON.stringify({nodes: state.nodes, edges: state.edges}), moved:false}; try{ L.setPointerCapture(ev.pointerId); }catch(_){} });
      L.addEventListener('pointermove', ev=>{
        if(!d) return;
        if(ev.pointerType !== 'touch' && ev.buttons !== 1){ d = null; return; }
        ev.stopPropagation();
        const ln = selectedId ? nodeById(selectedId) : null; if(!ln || ln.type !== 'lane') return;
        const pt = svgPoint(ev); d.moved = true;
        ln.w = Math.max(240, Math.round(pt.x - ln.x)); ln.h = Math.max(110, Math.round(pt.y - ln.y));
        const g = scope.querySelector(`.flow-node[data-node-id="${ln.id}"]`);
        if(g){
          const b = g.querySelector('.ln-body'), st = g.querySelector('.ln-strip'), tx = g.querySelector('.ln-text');
          if(b){ b.setAttribute('width', ln.w); b.setAttribute('height', ln.h); }
          if(st) st.setAttribute('height', ln.h);
          if(tx) tx.setAttribute('transform', `translate(${FLOW_LANE_HDR/2},${ln.h/2}) rotate(-90)`);
        }
        drawLaneHandle();
      });
      const end = ()=>{ if(d && d.moved){ history.push(d.snap); if(history.length > HISTORY_MAX) history.shift(); if(undoBtn) undoBtn.disabled = false; } d = null; };
      L.addEventListener('pointerup', end); L.addEventListener('pointercancel', end);
    }
    const hit = L.querySelector('.lh-hit'), dot = L.querySelector('.lh-dot');
    [hit,dot].forEach(c=>{ c.setAttribute('cx', n.x + n.w); c.setAttribute('cy', n.y + n.h); });
    hit.setAttribute('r', 28/k); dot.setAttribute('r', 10/k); dot.setAttribute('stroke-width', 3/k);
  }

  scope._flowState = state;
  wireCanvasEvents();
}
function flowExportToPng(f){
  try{
    const scope = document.getElementById('file-view-body');
    const state = (scope && scope._flowState) || flowParse(f);
    const svgMarkup = flowCanvasSvg(state, {editable:false});
    const wrap = document.createElement('div');
    wrap.innerHTML = svgMarkup;
    const svgEl = wrap.querySelector('svg');
    if(!svgEl){ showToast('Nothing to export', true); return; }
    const cs = getComputedStyle(document.documentElement);
    let outer = new XMLSerializer().serializeToString(svgEl).replace(/var\((--[a-zA-Z0-9-]+)\)/g, (m, varName)=>{
      const val = cs.getPropertyValue(varName);
      return val ? val.trim() : '#000000';
    });
    if(!/xmlns=/.test(outer)) outer = outer.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    const vb = (svgEl.getAttribute('viewBox')||'0 0 800 600').split(/\s+/).map(Number);
    const w = Math.max(1, Math.round(vb[2]||800));
    const h = Math.max(1, Math.round(vb[3]||600));
    const svgBlob = new Blob([outer], {type:'image/svg+xml;charset=utf-8'});
    const svgUrl = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = function(){
      const canvas = document.createElement('canvas');
      canvas.width = w * 2; canvas.height = h * 2;
      const ctx = canvas.getContext('2d');
      ctx.scale(2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(svgUrl);
      canvas.toBlob(function(pngBlob){
        if(!pngBlob){ showToast('Could not export flowchart', true); return; }
        const url = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = url; a.download = f.name && /\.(flow|module)$/.test(f.name) ? f.name.replace(/\.(flow|module)$/, '.png') : (f.name||'flowchart')+'.png';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(()=>URL.revokeObjectURL(url), 2000);
      }, 'image/png');
    };
    img.onerror = function(){
      URL.revokeObjectURL(svgUrl);
      showToast('Could not export flowchart', true);
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(outer);
  }catch(e){
    console.error(e);
    showToast('Could not export flowchart' + (e&&e.message?': '+e.message:''), true);
  }
}
async function downloadViewedFile(){
  const id = document.getElementById('file-view-id').value;
  const f = CACHE.files.find(x=>x.id===id);
  if(!f){ showToast('Nothing to download', true); return; }
  const ext = (f.ext||'').toLowerCase();
  if((ext==='doc'||ext==='docx') && f.editedHtml){
    try{
      const blob = htmlDocx.asBlob(`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${f.editedHtml}</body></html>`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(url), 2000);
      return;
    }catch(e){ console.error(e); }
  }
  if(ext==='ui'){
    uiExportAll(f);
    return;
  }
  if(ext==='flow'){
    flowExportToPng(f);
    return;
  }
  // For plain binary files (images, video, audio, zip, and anything else we
  // don't parse in-browser) just link straight to the Cloudinary URL instead
  // of round-tripping the whole file through a base64 data URI — that keeps
  // large files (tens of MB) from being pulled fully into memory just to
  // download them.
  const parsedExts = ['doc','docx','xls','xlsx','csv','ppt','pptx','pdf'];
  if(f.cloudUrl && !parsedExts.includes(ext)){
    const a = document.createElement('a');
    a.href = f.cloudUrl; a.download = f.name; a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    return;
  }
  if(!f.data && f.cloudUrl){
    try{ await ensureFileBytesLoaded(f); }catch(e){ console.error(e); }
  }
  if(!f.data){ showToast('Nothing to download yet — save first', true); return; }
  const a = document.createElement('a');
  a.href = `data:${f.mimeType||'application/octet-stream'};base64,${f.data}`;
  a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
}
async function deleteFileFromView(){
  const id = document.getElementById('file-view-id').value;
  if(!id) return;
  if(!confirm('Delete this file?')) return;
  try{
    const f = CACHE.files.find(x=>x.id===id);
    await withRetry(()=>dbFS.collection('files').doc(id).delete(), 8000, 'Delete');
    if(f && f.cloudPublicId) deleteFromCloudinary(f.cloudPublicId, f.cloudResourceType);
    closeModal('modal-file-view');
    showToast('File deleted');
  }catch(e){
    console.error(e);
    showToast('Could not delete file' + (e&&e.message?': '+e.message:''), true);
  }
}


function mdToPptxRuns(text){
  if(!text) return [{text:''}];
  const runs = [];
  const regex = /(\*\*([^*]+)\*\*)|(\*([^*]+)\*)|(_([^_]+)_)/g;
  let lastIndex = 0, m;
  while((m = regex.exec(text))){
    if(m.index > lastIndex) runs.push({text: text.slice(lastIndex, m.index)});
    if(m[1]) runs.push({text: m[2], options:{bold:true}});
    else if(m[3]) runs.push({text: m[4], options:{italic:true}});
    else if(m[5]) runs.push({text: m[6], options:{underline:true}});
    lastIndex = regex.lastIndex;
  }
  if(lastIndex < text.length) runs.push({text: text.slice(lastIndex)});
  if(!runs.length) runs.push({text:''});
  return runs;
}
async function buildPptxBlob(slides, fileId){
  const pptx = new PptxGenJS();
  for(const s of slides){
    const slide = pptx.addSlide();
    const align = s.align || 'left';
    const hasImage = !!s.imageUrl;
    const textW = hasImage ? 5.7 : 9;
    slide.addText(mdToPptxRuns(s.title||''), {x:0.5, y:0.4, w:textW, h:1, fontSize:28, bold:true, align});
    if(s.layout === 'two-col'){
      slide.addText(mdToPptxRuns(s.body||''), {x:0.5, y:1.6, w:textW*0.48, h:4, fontSize:16, align});
      slide.addText(mdToPptxRuns(s.body2||''), {x:0.5+textW*0.52, y:1.6, w:textW*0.48, h:4, fontSize:16, align});
    } else {
      slide.addText(mdToPptxRuns(s.body||''), {x:0.5, y:1.6, w:textW, h:4, fontSize:16, align});
    }
    if(hasImage){
      try{
        slide.addImage({ path: s.imageUrl, x:6.4, y:1.6, w:3.1, h:3.1, sizing:{type:'contain', w:3.1, h:3.1} });
      }catch(e){ console.error('pptx image embed failed', e); }
    }
  }
  const base64 = await pptx.write('base64');
  const pf = CACHE.files.find(x=>x.id===fileId);
  const pName = (pf && pf.name) || 'presentation.pptx';
  const pProjectId = (pf && pf.projectId) || currentProjectId;
  const cloud = await uploadBase64ToCloudinary(base64, pName, `pms/${pProjectId}`);
  if(pf && pf.cloudPublicId && pf.cloudPublicId !== cloud.publicId) deleteFromCloudinary(pf.cloudPublicId, pf.cloudResourceType);
  if(pf) pf.data = base64;
  await withRetry(()=>dbFS.collection('files').doc(fileId).set({cloudUrl: cloud.url, cloudPublicId: cloud.publicId, cloudResourceType: cloud.resourceType, updatedAt: Date.now(), updatedBy: currentUser.uid}, {merge:true}), 8000, 'Save');
}
/* Wraps (or unwraps) the current textarea/input selection with a
   Word-style marker (**bold**, *italic*, _underline_) so the slide
   editor's formatting buttons behave like a normal text toolbar. */
function pptxWrapSelection(el, marker){
  if(!el) return;
  const start = el.selectionStart, end = el.selectionEnd;
  const val = el.value;
  const selected = val.slice(start, end);
  const before = val.slice(0, start), after = val.slice(end);
  if(selected.length >= marker.length*2 && selected.startsWith(marker) && selected.endsWith(marker)){
    const inner = selected.slice(marker.length, selected.length - marker.length);
    el.value = before + inner + after;
    el.selectionStart = start; el.selectionEnd = start + inner.length;
  } else {
    el.value = before + marker + selected + marker + after;
    el.selectionStart = start; el.selectionEnd = start + marker.length*2 + selected.length;
  }
  el.dispatchEvent(new Event('input'));
  el.focus();
}
function pptxPrefixLines(el, prefix){
  if(!el) return;
  const start = el.selectionStart, end = el.selectionEnd;
  const val = el.value;
  const lineStart = val.lastIndexOf('\n', start-1) + 1;
  let lineEnd = val.indexOf('\n', end);
  if(lineEnd === -1) lineEnd = val.length;
  const block = val.slice(lineStart, lineEnd);
  const prefixed = block.split('\n').map(l=> l.startsWith(prefix) ? l : prefix + l).join('\n');
  el.value = val.slice(0, lineStart) + prefixed + val.slice(lineEnd);
  el.dispatchEvent(new Event('input'));
  el.focus();
}
function renderPptxEditor(f, body, saveBtn){
  let slides = [];
  try{ slides = JSON.parse(f.slidesJson||'[]'); }catch(e){ slides = []; }
  if(!slides.length) slides = [{title:'Title slide', body:''}];
  let activeIdx = 0;
  let lastTextEl = null;
  function draw(){
    if(activeIdx >= slides.length) activeIdx = slides.length - 1;
    const s = slides[activeIdx];
    const align = s.align || 'left';
    body.innerHTML = `
      <div class="rte-toolbar">
        <button type="button" class="rte-btn" title="Add slide" onclick="addPptxSlide()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 9v6M9 12h6"/></svg></button>
        <button type="button" class="rte-btn" title="Add two-column slide" onclick="addPptxSlideTwoCol()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg></button>
        <button type="button" class="rte-btn" title="Duplicate slide" onclick="duplicatePptxSlide()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="8" y="8" width="12" height="12" rx="2"/><path stroke-linecap="round" d="M4 16V4h12"/></svg></button>
        <button type="button" class="rte-btn" title="Delete slide" onclick="removePptxSlide()" ${slides.length<=1?'disabled':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-8 0v12a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7"/></svg></button>
        <span class="rte-sep"></span>
        <button type="button" class="rte-btn" title="Move slide up" onclick="movePptxSlide(-1)" ${activeIdx===0?'disabled':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 19V5M5 12l7-7 7 7"/></svg></button>
        <button type="button" class="rte-btn" title="Move slide down" onclick="movePptxSlide(1)" ${activeIdx===slides.length-1?'disabled':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14M5 12l7 7 7-7"/></svg></button>
        <span class="rte-sep"></span>
        <button type="button" class="rte-btn" title="Bold" onclick="pptxFormatSelection('bold')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 4h8a4 4 0 0 1 0 8H6zm0 8h9a4 4 0 0 1 0 8H6z"/></svg></button>
        <button type="button" class="rte-btn" title="Italic" onclick="pptxFormatSelection('italic')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" d="M10 4h6M4 20h6M14 4 8 20"/></svg></button>
        <button type="button" class="rte-btn" title="Underline" onclick="pptxFormatSelection('underline')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M6 3v8a6 6 0 0 0 12 0V3M4 21h16"/></svg></button>
        <button type="button" class="rte-btn" title="Bullet list" onclick="pptxFormatSelection('bullet')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/><path stroke-linecap="round" d="M9 6h11M9 12h11M9 18h11"/></svg></button>
        <span class="rte-sep"></span>
        <button type="button" class="rte-btn" title="Align left" onclick="pptxSetAlign('left')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6h16M4 12h10M4 18h13"/></svg></button>
        <button type="button" class="rte-btn" title="Align center" onclick="pptxSetAlign('center')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6h16M7 12h10M5.5 18h13"/></svg></button>
        <button type="button" class="rte-btn" title="Align right" onclick="pptxSetAlign('right')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6h16M10 12h10M7 18h13"/></svg></button>
        <span class="rte-sep"></span>
        <button type="button" class="rte-btn" title="Add image" onclick="pptxAddImage()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path stroke-linecap="round" stroke-linejoin="round" d="m21 15-5-5L5 21"/></svg></button>
        <span class="rte-sep"></span>
        <button type="button" class="rte-btn" data-ai-open title="AI Assist (title/body field)" onclick="pptxAIAssist(event)">${AI_ASSIST_ICON}</button>
        <button type="button" class="rte-btn" data-autogen-open title="AutoGenerate slides from topics (AI)" onclick="pptxAutoGen(event)">${AUTOGEN_ICON}</button>
        <span class="rte-sep"></span>
        <span style="font-size:12.5px; font-weight:700; color:var(--gray-500); padding:0 6px;">Slide ${activeIdx+1} of ${slides.length}</span>
      </div>
      <div id="pptx-slides" style="padding:18px; display:flex; flex-direction:column; gap:14px;"></div>`;
    const wrap = document.getElementById('pptx-slides');
    slides.forEach((s,i)=>{
      const card = document.createElement('div');
      const isActive = i === activeIdx;
      const cardAlign = s.align || 'left';
      card.style.cssText = `border:1.5px solid ${isActive?'var(--purple)':'var(--gray-300)'}; border-radius:var(--radius-md); padding:20px; background:#fff; aspect-ratio:16/9; display:flex; flex-direction:column; cursor:pointer;`;
      card.onclick = ()=>{ if(activeIdx!==i){ activeIdx=i; draw(); } };
      const bodyFieldsHtml = s.layout === 'two-col'
        ? `<div style="display:flex; gap:10px; flex:1;">
            <textarea data-i="${i}" data-field="body" class="pptx-body" rows="5" placeholder="Left column" style="width:100%; flex:1; text-align:${cardAlign}; border:1px solid var(--gray-300); border-radius:8px; padding:10px; font-family:inherit; font-size:14px; resize:vertical;">${escapeHtml(s.body||'')}</textarea>
            <textarea data-i="${i}" data-field="body2" class="pptx-body" rows="5" placeholder="Right column" style="width:100%; flex:1; text-align:${cardAlign}; border:1px solid var(--gray-300); border-radius:8px; padding:10px; font-family:inherit; font-size:14px; resize:vertical;">${escapeHtml(s.body2||'')}</textarea>
          </div>`
        : `<textarea data-i="${i}" data-field="body" class="pptx-body" rows="5" placeholder="Slide content" style="width:100%; flex:1; text-align:${cardAlign}; border:1px solid var(--gray-300); border-radius:8px; padding:10px; font-family:inherit; font-size:14px; resize:vertical;">${escapeHtml(s.body||'')}</textarea>`;
      card.innerHTML = `<div style="font-size:11px; color:var(--gray-500); font-weight:700; letter-spacing:.4px; text-transform:uppercase; margin-bottom:10px;">Slide ${i+1}${s.layout==='two-col'?' · Two columns':''}</div>
        <input data-i="${i}" data-field="title" class="pptx-title" value="${escapeHtml(s.title||'')}" placeholder="Slide title" style="width:100%; text-align:${cardAlign}; font-weight:800; font-size:20px; border:none; background:transparent; margin-bottom:10px; outline:none;">
        <div style="display:flex; gap:12px; flex:1; min-height:0;">
          <div style="flex:1; min-width:0;">${bodyFieldsHtml}</div>
          ${s.imageUrl ? `<div style="position:relative; width:120px; flex-shrink:0;">
              <img src="${s.imageUrl}" style="width:100%; height:100%; object-fit:cover; border-radius:8px; border:1px solid var(--gray-300);">
              <button type="button" onclick="event.stopPropagation(); pptxRemoveImage(${i})" title="Remove image" style="position:absolute; top:4px; right:4px; width:22px; height:22px; border-radius:50%; border:none; background:rgba(0,0,0,.55); color:#fff; display:flex; align-items:center; justify-content:center; cursor:pointer;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/></svg></button>
            </div>` : ''}
        </div>`;
      wrap.appendChild(card);
    });
    wrap.querySelectorAll('.pptx-title').forEach(inp=>{
      inp.oninput = e=>{ slides[+e.target.dataset.i].title = e.target.value; };
      inp.addEventListener('focus', e=>{ lastTextEl = e.target; });
    });
    wrap.querySelectorAll('.pptx-body').forEach(ta=>{
      ta.oninput = e=>{ slides[+e.target.dataset.i][e.target.dataset.field] = e.target.value; };
      ta.addEventListener('focus', e=>{ lastTextEl = e.target; });
    });
  }
  window.addPptxSlide = ()=>{ slides.splice(activeIdx+1, 0, {title:'New slide', body:''}); activeIdx++; draw(); };
  window.addPptxSlideTwoCol = ()=>{ slides.splice(activeIdx+1, 0, {title:'New slide', body:'', body2:'', layout:'two-col'}); activeIdx++; draw(); };
  window.duplicatePptxSlide = ()=>{ slides.splice(activeIdx+1, 0, {...slides[activeIdx]}); activeIdx++; draw(); };
  window.removePptxSlide = ()=>{ if(slides.length<=1) return; slides.splice(activeIdx,1); draw(); };
  window.movePptxSlide = (dir)=>{
    const to = activeIdx + dir;
    if(to < 0 || to >= slides.length) return;
    const [moved] = slides.splice(activeIdx, 1);
    slides.splice(to, 0, moved);
    activeIdx = to; draw();
  };
  window.pptxFormatSelection = (kind)=>{
    const el = lastTextEl;
    if(!el || !document.body.contains(el)) return;
    if(kind === 'bold') pptxWrapSelection(el, '**');
    else if(kind === 'italic') pptxWrapSelection(el, '*');
    else if(kind === 'underline') pptxWrapSelection(el, '_');
    else if(kind === 'bullet') pptxPrefixLines(el, '• ');
  };
  window.pptxSetAlign = (align)=>{ slides[activeIdx].align = align; draw(); };
  window.pptxAddImage = ()=>{
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = async ()=>{
      const file = input.files[0];
      if(!file) return;
      showToast('Uploading image…');
      try{
        const cloud = await uploadFileToCloudinary(file, `pms/${f.projectId||currentProjectId}`);
        slides[activeIdx].imageUrl = cloud.url;
        draw();
        showToast('Image added');
      }catch(e){
        console.error(e);
        showToast('Could not upload image' + (e&&e.message?': '+e.message:''), true);
      }
    };
    input.click();
  };
  window.pptxRemoveImage = (i)=>{ delete slides[i].imageUrl; draw(); };
  window.pptxAutoGen = (e)=>{
    openAutoGenPanel(e.currentTarget, {
      onGenerate: async (prompt)=>{
        const topics = prompt.split(',').map(t=>t.trim()).filter(Boolean);
        const instruction = 'For each topic create one slide with a short "title" and a "body" of 3-5 concise bullet lines, each starting with "- " and separated by \\n. Return ONLY valid JSON: an array of objects with keys "title" and "body" — no markdown fences, no extra text. Topics: ' + topics.join(', ');
        const raw = await callGroqAI('write', '', instruction);
        let newSlides;
        try{
          newSlides = JSON.parse(raw.replace(/```json/gi,'').replace(/```/g,'').trim());
        }catch(err){
          throw new Error('AI response could not be parsed');
        }
        if(!Array.isArray(newSlides) || !newSlides.length) throw new Error('No slides generated');
        newSlides.forEach(s=> slides.push({title: String((s&&s.title)||'Untitled'), body: String((s&&s.body)||'')}));
        activeIdx = slides.length - 1;
        draw();
      }
    });
  };
  window.pptxAIAssist = (e)=>{
    const el = lastTextEl;
    if(!el || !document.body.contains(el)){ showToast('Tap a title or body field first', true); return; }
    openAIAssist(e.currentTarget, {
      getText: ()=>{
        if(typeof el.selectionStart === 'number' && el.selectionStart !== el.selectionEnd){
          return el.value.substring(el.selectionStart, el.selectionEnd);
        }
        return el.value || '';
      },
      setText: (result)=>{
        if(typeof el.selectionStart === 'number' && el.selectionStart !== el.selectionEnd){
          const start = el.selectionStart, end = el.selectionEnd;
          el.value = el.value.slice(0, start) + result + el.value.slice(end);
        } else {
          el.value = result;
        }
        el.dispatchEvent(new Event('input', {bubbles:true}));
      }
    });
  };
  draw();
  saveBtn.style.display = 'inline-flex';
  saveBtn.onclick = async ()=>{
    await withRetry(()=>dbFS.collection('files').doc(f.id).set({slidesJson: JSON.stringify(slides), updatedAt: Date.now(), updatedBy: currentUser.uid}, {merge:true}), 8000, 'Save');
    await buildPptxBlob(slides, f.id);
    showToast('Presentation saved');
  };
}
/* Renders the PDF editor's live formatted HTML (bold/italic/colors/lists/
   alignment/highlight — everything the toolbar can do) into an actual PDF
   via jsPDF's html() renderer (backed by html2canvas), so what you see in
   the editor and the read-only preview is exactly what downloads as the
   .pdf. Falls back to a plain-text render only if that fails, so a save
   never silently produces an empty file. */
function renderPptxPreview(f, body){
  let slides = [];
  try{ slides = JSON.parse(f.slidesJson||'[]'); }catch(e){ slides = []; }
  if(!slides.length) slides = [{title:'Title slide', body:''}];
  body.innerHTML = `<div style="padding:16px; display:flex; flex-direction:column; gap:14px;">${slides.map((s,i)=>{
    const align = s.align || 'left';
    const bodyHtml = s.layout === 'two-col'
      ? `<div style="display:flex; gap:14px; text-align:${align};">
          <div style="flex:1; font-size:14px; color:var(--gray-700); white-space:pre-wrap; line-height:1.5;">${escapeHtml(s.body||'')}</div>
          <div style="flex:1; font-size:14px; color:var(--gray-700); white-space:pre-wrap; line-height:1.5;">${escapeHtml(s.body2||'')}</div>
        </div>`
      : `<div style="font-size:14px; color:var(--gray-700); white-space:pre-wrap; line-height:1.5; text-align:${align};">${escapeHtml(s.body||'')}</div>`;
    return `
    <div style="border:1.5px solid var(--gray-300); border-radius:var(--radius-sm); padding:20px; background:#fff; aspect-ratio:16/9; display:flex; flex-direction:column; justify-content:center;">
      <div style="font-size:11px; color:var(--gray-500); font-weight:700; letter-spacing:.4px; text-transform:uppercase; margin-bottom:10px;">Slide ${i+1}</div>
      <div style="font-weight:800; font-size:20px; margin-bottom:8px; text-align:${align};">${escapeHtml(s.title||'Untitled slide')}</div>
      <div style="display:flex; gap:14px; align-items:center;">
        <div style="flex:1;">${bodyHtml}</div>
        ${s.imageUrl ? `<img src="${s.imageUrl}" style="width:140px; height:140px; object-fit:cover; border-radius:8px; flex-shrink:0;">` : ''}
      </div>
    </div>`;
  }).join('')}</div>`;
}
/* ---- Minimal rich-text toolbar (execCommand-based) for the Word editor ---- */
function docxEditorShell(html){
  return `
  <div class="rte-toolbar">
    <button type="button" class="rte-btn" data-autofmt title="Turn Markdown symbols into headings, lists and tables" style="width:auto; padding:0 10px; gap:6px; white-space:nowrap; flex-shrink:0; font-weight:600; font-size:13px; color:var(--purple);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="width:18px; height:18px;"><path stroke-linecap="round" stroke-linejoin="round" d="m4 20 11-11M14 4v3M20 10h-3M18.5 5.5l-2 2M9 4v2M20 15v2"/></svg>Auto format</button>
    <button type="button" class="rte-btn" data-cmd="undo" title="Undo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-1"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="redo" title="Redo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="m15 14 5-5-5-5M20 9H9a5 5 0 0 0 0 10h1"/></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-cmd="bold" title="Bold"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 4h8a4 4 0 0 1 0 8H6zm0 8h9a4 4 0 0 1 0 8H6z"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="italic" title="Italic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" d="M10 4h6M4 20h6M14 4 8 20"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="underline" title="Underline"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M6 3v8a6 6 0 0 0 12 0V3M4 21h16"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="strikeThrough" title="Strikethrough"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M5 12h14M8 6.5C8 5 9.8 4 12 4s4 1 4 2.6M8 17.5c0 1.5 1.8 2.5 4 2.5s4-1 4-2.6"/></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-cmd="justifyLeft" title="Align left"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6h16M4 12h10M4 18h13"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="justifyCenter" title="Align center"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6h16M7 12h10M5.5 18h13"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="justifyRight" title="Align right"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6h16M10 12h10M7 18h13"/></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-cmd="insertUnorderedList" title="Bullet list"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/><path stroke-linecap="round" d="M9 6h11M9 12h11M9 18h11"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="insertOrderedList" title="Numbered list"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path stroke-linecap="round" d="M9 6h11M9 12h11M9 18h11"/><text x="1" y="8" font-size="6" fill="currentColor" stroke="none">1</text><text x="1" y="14" font-size="6" fill="currentColor" stroke="none">2</text><text x="1" y="20" font-size="6" fill="currentColor" stroke="none">3</text></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-cmd="hiliteColor" data-arg="yellow" title="Highlight"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="m9 11 6-6 4 4-6 6H9v-4Z"/><path stroke-linecap="round" stroke-linejoin="round" d="m5 21 3-3M4 21h5v-3"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="outdent" title="Decrease indent"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6h16M11 12h9M11 18h9"/><path stroke-linecap="round" stroke-linejoin="round" d="M8 9 4 12l4 3"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="indent" title="Increase indent"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6h16M11 12h9M11 18h9"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 9l4 3-4 3"/></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-cmd="superscript" title="Superscript"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6l8 12M12 6l-8 12"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 7h5M20 4l-5 3.5"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="subscript" title="Subscript"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6l8 12M12 6l-8 12"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5M20 20l-5-3.5"/></svg></button>
    <label class="rte-btn" id="rte-color-btn" title="Text color" style="position:relative; padding:0;">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="pointer-events:none;"><path stroke-linecap="round" stroke-linejoin="round" d="m6 15 5-11 5 11M7.5 11h7"/><path stroke-linecap="round" d="M4 20h16"/></svg>
      <input type="color" id="rte-color-input" value="#e11d48" style="position:absolute; inset:0; opacity:0; cursor:pointer;">
    </label>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-cmd="createLink" data-arg="prompt" title="Insert link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11 5m3 6a5 5 0 0 0-7.07 0l-2.83 2.83a5 5 0 0 0 7.07 7.07L13 19"/></svg></button>
    <button type="button" class="rte-btn" id="rte-image-btn" title="Insert image"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path stroke-linecap="round" stroke-linejoin="round" d="m21 15-5-5L5 21"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="removeFormat" title="Clear formatting"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="m4 7 6 6M4 4l16 16M14 4h6l-9 9"/></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" id="rte-ai-btn" data-ai-open title="AI Assist">${AI_ASSIST_ICON}</button>
    <button type="button" class="rte-btn" id="rte-autogen-btn" data-autogen-open title="AutoGenerate notes from topics (AI)">${AUTOGEN_ICON}</button>
  </div>
  <div id="docx-edit-area" class="rte-content" contenteditable="true">${html}</div>`;
}
/* PDF editor reuses the exact same Word-style toolbar/markup so both
   editors feel and behave the same way; the plain text extracted from it
   is what gets laid out into the generated PDF on save. */
function pdfEditorShell(f){
  const html = f.editedHtml || escapeHtml(f.pdfText||'').replace(/\n/g,'<br>');
  return docxEditorShell(html).replace('id="docx-edit-area"', 'id="pdf-edit-area"');
}
function wireRteToolbar(scope, areaId){
  areaId = areaId || 'docx-edit-area';
  const toolbar = scope.querySelector('.rte-toolbar');
  const area = scope.querySelector('#'+areaId);
  if(!toolbar || !area) return;
  toolbar.querySelectorAll('button.rte-btn').forEach(btn=>{
    if(btn.hasAttribute('data-ai-open')) return; // wired separately below
    btn.addEventListener('mousedown', e=>e.preventDefault()); // keep selection focus in editor
    btn.addEventListener('click', ()=>{
      area.focus();
      const cmd = btn.dataset.cmd;
      if(btn.dataset.arg === 'prompt'){
        const url = prompt('Link URL:', 'https://');
        if(url) document.execCommand(cmd, false, url);
      } else if(btn.dataset.arg){
        document.execCommand(cmd, false, btn.dataset.arg);
      } else {
        document.execCommand(cmd, false, null);
      }
    });
  });
  const colorInput = toolbar.querySelector('#rte-color-input');
  if(colorInput){
    colorInput.addEventListener('mousedown', e=>e.stopPropagation());
    colorInput.addEventListener('input', ()=>{
      area.focus();
      document.execCommand('foreColor', false, colorInput.value);
    });
  }
  const aiBtn = toolbar.querySelector('[data-ai-open]');
  if(aiBtn){
    aiBtn.addEventListener('mousedown', e=>e.preventDefault());
    aiBtn.addEventListener('click', ()=>{
      area.focus();
      openAIAssist(aiBtn, {
        getText: ()=>{
          const sel = window.getSelection();
          if(sel && !sel.isCollapsed && area.contains(sel.anchorNode)) return sel.toString();
          return area.innerText || '';
        },
        setText: (result)=>{
          area.focus();
          const sel = window.getSelection();
          if(sel && !sel.isCollapsed && area.contains(sel.anchorNode)){
            document.execCommand('insertText', false, result);
          } else {
            area.innerText = result;
          }
        }
      });
    });
  }
  const imageBtn = toolbar.querySelector('#rte-image-btn');
  if(imageBtn){
    let savedRange = null;
    area.addEventListener('mouseup', ()=>{
      const sel = window.getSelection();
      if(sel && sel.rangeCount && area.contains(sel.anchorNode)) savedRange = sel.getRangeAt(0);
    });
    area.addEventListener('keyup', ()=>{
      const sel = window.getSelection();
      if(sel && sel.rangeCount && area.contains(sel.anchorNode)) savedRange = sel.getRangeAt(0);
    });
    imageBtn.addEventListener('mousedown', e=>e.preventDefault());
    imageBtn.addEventListener('click', ()=>{
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'image/*';
      input.onchange = async ()=>{
        const file = input.files[0];
        if(!file) return;
        showToast('Uploading image…');
        try{
          const cloud = await uploadFileToCloudinary(file, `pms/${currentProjectId}`);
          area.focus();
          const sel = window.getSelection();
          if(savedRange && area.contains(savedRange.startContainer)){
            sel.removeAllRanges();
            sel.addRange(savedRange);
          }
          document.execCommand('insertHTML', false, `<img src="${cloud.url}" style="max-width:100%; height:auto;">`);
          area.dispatchEvent(new Event('input', {bubbles:true}));
          showToast('Image inserted');
        }catch(e){
          console.error(e);
          showToast('Could not upload image' + (e&&e.message?': '+e.message:''), true);
        }
      };
      input.click();
    });
  }
  const autoBtn = toolbar.querySelector('[data-autogen-open]');  if(autoBtn){
    autoBtn.addEventListener('mousedown', e=>e.preventDefault());
    autoBtn.addEventListener('click', ()=>{
      openAutoGenPanel(autoBtn, {
        onGenerate: async (prompt)=>{
          const generatedHtml = await aiGenerateNotesHtml(prompt);
          area.focus();
          area.insertAdjacentHTML('beforeend', generatedHtml);
          area.dispatchEvent(new Event('input', {bubbles:true}));
        }
      });
    });
  }
}
/* ---- Excel-style editor shell: a small toolbar with the handful of
   actions people actually reach for (bold/italic a cell, add/remove a
   row or column, undo) above the editable sheet. ---- */
function xlsxEditorShell(tableHtml){
  return `
  <div class="rte-toolbar">
    <button type="button" class="rte-btn" data-xcmd="undo" title="Undo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-1"/></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-cmd="bold" title="Bold"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 4h8a4 4 0 0 1 0 8H6zm0 8h9a4 4 0 0 1 0 8H6z"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="italic" title="Italic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" d="M10 4h6M4 20h6M14 4 8 20"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="underline" title="Underline"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M6 3v8a6 6 0 0 0 12 0V3M4 21h16"/></svg></button>
    <button type="button" class="rte-btn" data-cmd="justifyRight" title="Align right (numbers)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" d="M4 6h16M10 12h10M7 18h13"/></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-xcmd="clearCell" title="Clear cell content"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="1.5"/><path stroke-linecap="round" d="m9 9 6 6M15 9l-6 6"/></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-xcmd="addRowAbove" title="Insert row above"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="14" width="18" height="6" rx="1"/><path stroke-linecap="round" d="M12 3v6M9 6h6"/></svg></button>
    <button type="button" class="rte-btn" data-xcmd="addRow" title="Insert row below"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="6" rx="1"/><path stroke-linecap="round" d="M12 15v6M9 18h6"/></svg></button>
    <button type="button" class="rte-btn" data-xcmd="delRow" title="Delete row"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="6" rx="1"/><path stroke-linecap="round" d="M9 18h6"/></svg></button>
    <button type="button" class="rte-btn" data-xcmd="addColLeft" title="Insert column left"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="14" y="3" width="6" height="18" rx="1"/><path stroke-linecap="round" d="M3 12v6M6 15H0"/></svg></button>
    <button type="button" class="rte-btn" data-xcmd="addCol" title="Insert column right"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="3" width="6" height="18" rx="1"/><path stroke-linecap="round" d="M18 9v6M15 12h6"/></svg></button>
    <button type="button" class="rte-btn" data-xcmd="delCol" title="Delete column"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="3" width="6" height="18" rx="1"/><path stroke-linecap="round" d="M15 12h6"/></svg></button>
    <span class="rte-sep"></span>
    <button type="button" class="rte-btn" data-xcmd="aiAssist" data-ai-open title="AI Assist (selected cell)">${AI_ASSIST_ICON}</button>
    <button type="button" class="rte-btn" data-autogen-open title="AutoGenerate rows from topics (AI)">${AUTOGEN_ICON}</button>
  </div>
  <div style="padding:10px; overflow:auto;"><div id="xlsx-edit-area" contenteditable="true" style="outline:none; font-size:14px; line-height:1.4; -webkit-text-size-adjust:100%; text-size-adjust:100%;">${tableHtml}</div></div>
  <style>#xlsx-edit-area{caret-color:var(--purple);} #xlsx-edit-area table{border-collapse:collapse; font-size:14px; line-height:1.4;} #xlsx-edit-area td, #xlsx-edit-area th{border:1px solid var(--gray-300); padding:6px 10px; min-width:70px; min-height:1.4em; font-size:14px; line-height:1.4; -webkit-text-size-adjust:100%; text-size-adjust:100%; caret-color:var(--purple);} #xlsx-edit-area td.xlsx-cell-selected{background:var(--gray-100);} #xlsx-edit-area td:empty::after, #xlsx-edit-area th:empty::after{content:"\\00a0";}</style>`;
}
/* Expands a freshly-loaded sheet with blank rows/columns so the editor
   shows a full-size grid (like opening a real spreadsheet) instead of
   just the handful of cells that happened to have data. */
function padXlsxTableToMinSize(table, minRows, minCols){
  if(!table) return;
  const rows = Array.from(table.querySelectorAll('tr'));
  if(!rows.length) return;
  let colCount = rows[0].children.length;
  while(colCount < minCols){
    rows.forEach(tr=>{
      const ref = tr.children[0];
      const tag = ref ? ref.tagName.toLowerCase() : 'td';
      const td = document.createElement(tag);
      td.textContent = '';
      tr.appendChild(td);
    });
    colCount++;
  }
  while(rows.length < minRows){
    const tr = document.createElement('tr');
    for(let c=0;c<colCount;c++){
      const td = document.createElement('td');
      td.textContent = '';
      tr.appendChild(td);
    }
    table.appendChild(tr);
    rows.push(tr);
  }
}
function wireXlsxToolbar(scope){
  const toolbar = scope.querySelector('.rte-toolbar');
  const area = scope.querySelector('#xlsx-edit-area');
  if(!toolbar || !area) return;
  let activeCell = null;
  area.addEventListener('click', e=>{
    const cell = e.target.closest('td,th');
    if(cell){ if(activeCell) activeCell.classList.remove('xlsx-cell-selected'); activeCell = cell; cell.classList.add('xlsx-cell-selected'); }
  });
  toolbar.querySelectorAll('.rte-btn').forEach(btn=>{
    btn.addEventListener('mousedown', e=>e.preventDefault());
    btn.addEventListener('click', ()=>{
      if('autogenOpen' in btn.dataset){
        openAutoGenPanel(btn, {
          onGenerate: async (prompt)=>{
            const topics = prompt.split(',').map(t=>t.trim()).filter(Boolean);
            const instruction = 'Generate spreadsheet rows of notes. For each topic produce exactly one row with two columns: Topic, then a concise 1-2 sentence summary. Return ONLY the rows as plain text, one row per line, the two columns separated by " | " — no headers, no markdown, no extra commentary. Topics: ' + topics.join(', ');
            const raw = await callGroqAI('write', '', instruction);
            const lines = raw.split('\n').map(l=>l.trim()).filter(Boolean);
            const tableEl = area.querySelector('table');
            if(!tableEl || !lines.length) return;
            const lastRow = tableEl.querySelector('tr:last-child');
            const colCount = lastRow ? lastRow.children.length : 2;
            lines.forEach(line=>{
              const parts = line.split('|').map(s=>s.trim());
              const tr = document.createElement('tr');
              for(let i=0;i<colCount;i++){
                const td = document.createElement('td');
                td.textContent = parts[i] || '';
                tr.appendChild(td);
              }
              tableEl.appendChild(tr);
            });
          }
        });
        return;
      }
      area.focus();
      const cmd = btn.dataset.cmd;
      if(cmd){ document.execCommand(cmd, false, null); return; }
      const xcmd = btn.dataset.xcmd;
      const table = area.querySelector('table');
      if(!table) return;
      const cell = activeCell && table.contains(activeCell) ? activeCell : table.querySelector('td,th');
      const row = cell ? cell.closest('tr') : table.querySelector('tr');
      const colIndex = cell ? Array.from(row.children).indexOf(cell) : 0;
      if(xcmd === 'undo'){ document.execCommand('undo', false, null); }
      else if(xcmd === 'clearCell'){
        if(activeCell && table.contains(activeCell)) activeCell.textContent = '';
      }
      else if(xcmd === 'addRow'){
        const newRow = row.cloneNode(true);
        newRow.querySelectorAll('td,th').forEach(td=>{ td.textContent=''; td.classList.remove('xlsx-cell-selected'); });
        row.after(newRow);
      } else if(xcmd === 'addRowAbove'){
        const newRow = row.cloneNode(true);
        newRow.querySelectorAll('td,th').forEach(td=>{ td.textContent=''; td.classList.remove('xlsx-cell-selected'); });
        row.before(newRow);
      } else if(xcmd === 'delRow'){
        if(table.querySelectorAll('tr').length > 1) row.remove();
      } else if(xcmd === 'addCol'){
        table.querySelectorAll('tr').forEach(tr=>{
          const ref = tr.children[colIndex];
          const cellTag = ref ? ref.tagName.toLowerCase() : 'td';
          const newCell = document.createElement(cellTag);
          newCell.textContent = '';
          if(ref) ref.after(newCell); else tr.appendChild(newCell);
        });
      } else if(xcmd === 'addColLeft'){
        table.querySelectorAll('tr').forEach(tr=>{
          const ref = tr.children[colIndex];
          const cellTag = ref ? ref.tagName.toLowerCase() : 'td';
          const newCell = document.createElement(cellTag);
          newCell.textContent = '';
          if(ref) ref.before(newCell); else tr.appendChild(newCell);
        });
      } else if(xcmd === 'delCol'){
        if(row.children.length > 1){
          table.querySelectorAll('tr').forEach(tr=>{ if(tr.children[colIndex]) tr.children[colIndex].remove(); });
        }
      } else if(xcmd === 'aiAssist'){
        const targetCell = cell;
        openAIAssist(btn, {
          getText: ()=> (targetCell && table.contains(targetCell)) ? targetCell.textContent : '',
          setText: (result)=>{ if(targetCell && table.contains(targetCell)) targetCell.textContent = result; }
        });
      }
    });
  });
}
/* ---------------- AI Assist (Groq, via serverless function) ----------------
   One shared popover reused by the Word/PDF editor, Excel editor, Flowchart
   editor and Presentation editor. Each caller opens it with a small
   {getText, setText} context describing where the AI reads from and writes
   its result back to — the popover itself has no idea which editor it's in. */
const AI_ACTIONS = [
  {id:'summarize', label:'Summarize'},
  {id:'write', label:'Write'},
  {id:'edit', label:'Edit'},
  {id:'shorten', label:'Shorten'},
  {id:'describe', label:'Describe'},
  {id:'enhance', label:'Enhance'}
];
let aiAssistCtx = null;
function ensureAIPopover(){
  if(document.getElementById('ai-assist-popover')) return;
  const el = document.createElement('div');
  el.id = 'ai-assist-popover';
  el.className = 'ai-assist-popover';
  el.innerHTML = `
    <div class="ai-assist-title">AI Assist</div>
    <div class="ai-assist-actions">${AI_ACTIONS.map(a=>`<button type="button" class="ai-assist-chip" data-ai-action="${a.id}">${a.label}</button>`).join('')}</div>
    <textarea id="ai-assist-instruction" class="ai-assist-instruction" rows="2" placeholder="Optional instructions (tone, length, topic)…"></textarea>
    <div class="ai-assist-footer">
      <button type="button" class="ai-assist-cancel" id="ai-assist-cancel">Cancel</button>
      <span class="ai-assist-status" id="ai-assist-status"></span>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('mousedown', e=> e.stopPropagation());
  el.querySelectorAll('[data-ai-action]').forEach(btn=>{
    btn.addEventListener('click', ()=> runAIAssist(btn.dataset.aiAction));
  });
  document.getElementById('ai-assist-cancel').addEventListener('click', closeAIPopover);
  document.addEventListener('click', (e)=>{
    if(!el.classList.contains('open')) return;
    if(el.contains(e.target) || e.target.closest('[data-ai-open]')) return;
    closeAIPopover();
  });
}
function openAIAssist(anchorBtn, ctx){
  ensureAIPopover();
  aiAssistCtx = ctx;
  const pop = document.getElementById('ai-assist-popover');
  const rect = anchorBtn.getBoundingClientRect();
  const top = rect.bottom + window.scrollY + 6;
  const left = Math.max(8, Math.min(rect.left + window.scrollX, window.innerWidth - 276));
  pop.style.top = top + 'px';
  pop.style.left = left + 'px';
  document.getElementById('ai-assist-status').textContent = '';
  document.getElementById('ai-assist-instruction').value = '';
  pop.classList.add('open');
}
function closeAIPopover(){
  const pop = document.getElementById('ai-assist-popover');
  if(pop) pop.classList.remove('open');
  aiAssistCtx = null;
}
async function runAIAssist(action){
  if(!aiAssistCtx) return;
  const statusEl = document.getElementById('ai-assist-status');
  const instruction = document.getElementById('ai-assist-instruction').value.trim();
  const sourceText = (aiAssistCtx.getText() || '').toString();
  if(!sourceText.trim() && action !== 'write'){
    statusEl.textContent = 'Add or select text first.';
    return;
  }
  statusEl.textContent = 'Thinking…';
  try{
    const result = await callGroqAI(action, sourceText, instruction);
    aiAssistCtx.setText(result);
    statusEl.textContent = '';
    closeAIPopover();
  }catch(e){
    console.error(e);
    statusEl.textContent = (e && e.message) ? e.message : 'AI request failed.';
  }
}
async function callGroqAI(action, text, instruction){
  const res = await fetch('/api/ai', {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({action, text, instruction})
  });
  if(!res.ok){
    let msg = 'AI request failed: ' + res.status;
    try{ const errData = await res.json(); if(errData && errData.error) msg = errData.error; }catch(e){}
    throw new Error(msg);
  }
  const data = await res.json();
  if(!data || typeof data.result !== 'string') throw new Error('Malformed AI response');
  return data.result;
}
const AI_ASSIST_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v3M12 18v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M3 12h3M18 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 8a4 4 0 0 0 4 4 4 4 0 0 0-4 4 4 4 0 0 0-4-4 4 4 0 0 0 4-4Z"/></svg>';

/* ---------------- AutoGenerate (green, shared across Word/PDF/Excel/PowerPoint) ----------------
   One small panel: the person types comma-separated topics, and the caller's
   onGenerate(prompt) turns the AI's response into real content in whatever
   editor opened it (appends to the doc/PDF, appends rows to the sheet, or
   appends slides) — it never replaces or removes what's already there. */
const AUTOGEN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v3M12 18v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M3 12h3M18 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 8a4 4 0 0 0 4 4 4 4 0 0 0-4 4 4 4 0 0 0-4-4 4 4 0 0 0 4-4Z"/></svg>';
let autoGenCtx = null;
function ensureAutoGenPanel(){
  if(document.getElementById('autogen-panel')) return;
  const el = document.createElement('div');
  el.id = 'autogen-panel';
  el.className = 'ai-assist-popover';
  el.style.width = '300px';
  el.style.borderColor = '#16a34a';
  el.innerHTML = `
    <div class="ai-assist-title" style="color:#16a34a;">AutoGenerate</div>
    <textarea id="autogen-input" class="ai-assist-instruction" rows="3" placeholder="Topics, comma separated — e.g. Photosynthesis, Cell Division, DNA Replication"></textarea>
    <div class="ai-assist-footer">
      <button type="button" class="ai-assist-cancel" id="autogen-cancel">Cancel</button>
      <span class="ai-assist-status" id="autogen-status"></span>
    </div>
    <button type="button" class="btn-primary" id="autogen-submit" style="width:100%; padding:10px; border-radius:10px; border:none; background:#16a34a; color:#fff; font-weight:700; font-size:13px; cursor:pointer;">Generate</button>`;
  document.body.appendChild(el);
  el.addEventListener('mousedown', e=> e.stopPropagation());
  document.getElementById('autogen-cancel').addEventListener('click', closeAutoGenPanel);
  document.addEventListener('click', (e)=>{
    if(!el.classList.contains('open')) return;
    if(el.contains(e.target) || e.target.closest('[data-autogen-open]')) return;
    closeAutoGenPanel();
  });
}
function openAutoGenPanel(anchorBtn, ctx){
  ensureAutoGenPanel();
  autoGenCtx = ctx;
  const pop = document.getElementById('autogen-panel');
  const rect = anchorBtn.getBoundingClientRect();
  pop.style.top = (rect.bottom + window.scrollY + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(rect.left + window.scrollX, window.innerWidth - 316)) + 'px';
  document.getElementById('autogen-status').textContent = '';
  document.getElementById('autogen-input').value = '';
  pop.classList.add('open');
  const submitBtn = document.getElementById('autogen-submit');
  submitBtn.onclick = async ()=>{
    const statusEl = document.getElementById('autogen-status');
    const prompt = document.getElementById('autogen-input').value.trim();
    if(!prompt){ statusEl.textContent = 'Enter topics first.'; return; }
    if(!autoGenCtx) return;
    statusEl.textContent = 'Generating…';
    submitBtn.disabled = true;
    try{
      await autoGenCtx.onGenerate(prompt);
      statusEl.textContent = '';
      closeAutoGenPanel();
    }catch(e){
      console.error(e);
      statusEl.textContent = (e && e.message) ? e.message : 'Generation failed.';
    }finally{
      submitBtn.disabled = false;
    }
  };
  document.getElementById('autogen-input').focus();
}
function closeAutoGenPanel(){
  const pop = document.getElementById('autogen-panel');
  if(pop) pop.classList.remove('open');
  autoGenCtx = null;
}
/* Strips anything beyond a small safe tag set from an AI response before
   it's ever inserted into a live editor, so a stray script/style/attribute
   in the model's output can't touch layout, styling, or run code. */
function sanitizeAIHtml(html){
  const allowed = new Set(['H1','H2','H3','H4','P','UL','OL','LI','B','STRONG','I','EM','U','BR','TABLE','THEAD','TBODY','TR','TD','TH','SPAN','DIV']);
  const wrap = document.createElement('div');
  wrap.innerHTML = (html||'').replace(/```html/gi,'').replace(/```/g,'');
  (function clean(node){
    Array.from(node.childNodes).forEach(child=>{
      if(child.nodeType === 1){
        if(!allowed.has(child.tagName)){
          const parent = child.parentNode;
          while(child.firstChild) parent.insertBefore(child.firstChild, child);
          parent.removeChild(child);
          return;
        }
        Array.from(child.attributes).forEach(attr=>{
          if(!/^(colspan|rowspan)$/i.test(attr.name)) child.removeAttribute(attr.name);
        });
        clean(child);
      } else if(child.nodeType === 8){
        child.remove();
      }
    });
  })(wrap);
  return wrap.innerHTML;
}
/* Asks the existing /api/ai backend (action:'write') for clean notes HTML
   covering each comma-separated topic, then sanitizes it before use. */
async function aiGenerateNotesHtml(topicsPrompt){
  const topics = topicsPrompt.split(',').map(t=>t.trim()).filter(Boolean);
  const instruction = 'Create clear study notes as an HTML fragment only (no <html>, <head>, <body>, no markdown, no code fences, no commentary). For each topic below, output an <h3> heading with the topic name followed by a <ul> of 4-6 concise <li> bullet points explaining it. Use <b> for key terms. Topics: ' + topics.join(', ');
  const html = await callGroqAI('write', '', instruction);
  return sanitizeAIHtml(html);
}

/* ---- Flowchart / system-architecture full-diagram generator ----
   A separate, dedicated panel (distinct from the per-field AI Assist
   popover above): the user describes an app/workflow/system in plain
   language and the AI proposes a whole set of shapes + connections,
   which the caller (wireFlowEditor) turns into real canvas nodes. */
function ensureFlowGenPanel(){
  if(document.getElementById('flow-ai-gen-panel')) return;
  const el = document.createElement('div');
  el.id = 'flow-ai-gen-panel';
  el.className = 'ai-assist-popover';
  el.style.width = '300px';
  el.innerHTML = `
    <div class="ai-assist-title">Generate flowchart with AI</div>
    <textarea id="flow-ai-gen-input" class="ai-assist-instruction" rows="4" placeholder="Describe the app, workflow, or system — e.g. &quot;User signup flow with email verification&quot; or &quot;Generic microservice architecture with API gateway, auth, database and cache&quot;"></textarea>
    <div class="ai-assist-footer">
      <button type="button" class="ai-assist-cancel" id="flow-ai-gen-cancel">Cancel</button>
      <span class="ai-assist-status" id="flow-ai-gen-status"></span>
    </div>
    <button type="button" class="btn-primary" id="flow-ai-gen-submit" style="width:100%; padding:10px; border-radius:10px; border:none; background:var(--purple); color:#fff; font-weight:700; font-size:13px; cursor:pointer;">Generate</button>`;
  document.body.appendChild(el);
  el.addEventListener('mousedown', e=> e.stopPropagation());
  document.getElementById('flow-ai-gen-cancel').addEventListener('click', closeFlowGenPanel);
  document.addEventListener('click', (e)=>{
    if(!el.classList.contains('open')) return;
    if(el.contains(e.target) || e.target.closest('[data-flow-ai-open]')) return;
    closeFlowGenPanel();
  });
}
let flowGenCtx = null;
function openFlowGenPanel(anchorBtn, ctx){
  ensureFlowGenPanel();
  flowGenCtx = ctx;
  const pop = document.getElementById('flow-ai-gen-panel');
  const rect = anchorBtn.getBoundingClientRect();
  pop.style.top = (rect.bottom + window.scrollY + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(rect.left + window.scrollX, window.innerWidth - 316)) + 'px';
  document.getElementById('flow-ai-gen-status').textContent = '';
  document.getElementById('flow-ai-gen-input').value = '';
  pop.classList.add('open');
  const submitBtn = document.getElementById('flow-ai-gen-submit');
  submitBtn.onclick = async ()=>{
    const statusEl = document.getElementById('flow-ai-gen-status');
    const description = document.getElementById('flow-ai-gen-input').value.trim();
    if(!description){ statusEl.textContent = 'Describe it first.'; return; }
    if(!flowGenCtx) return;
    statusEl.textContent = 'Designing…';
    submitBtn.disabled = true;
    try{
      await flowGenCtx.onGenerate(description);
      statusEl.textContent = '';
      closeFlowGenPanel();
    }catch(e){
      console.error(e);
      statusEl.textContent = (e && e.message) ? e.message : 'Generation failed.';
    }finally{
      submitBtn.disabled = false;
    }
  };
  document.getElementById('flow-ai-gen-input').focus();
}
function closeFlowGenPanel(){
  const pop = document.getElementById('flow-ai-gen-panel');
  if(pop) pop.classList.remove('open');
  flowGenCtx = null;
}
const FLOW_AI_GEN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="4" width="7" height="6" rx="1.5"/><rect x="8.5" y="15" width="7" height="6" rx="1.5"/><path stroke-linecap="round" d="M6.5 10v2.5a2 2 0 0 0 2 2H9M17.5 10v2.5a2 2 0 0 0-2 2H15"/><path stroke-linecap="round" stroke-linejoin="round" d="M20 2.5v2.4M20 1.3v.2M20 5.8v.2M18.8 3.6h.2M21.9 3.6h.2"/></svg>';

/* ======================= .ui  —  UI Design / Wireframe editor ======================= */
(function(){
const FONT = "Inter,Roboto,'Segoe UI',system-ui,sans-serif";
const IC = {
home:'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10',search:'M3 11a8 8 0 1 0 16 0a8 8 0 1 0-16 0M21 21l-4.35-4.35',user:'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M8 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
settings:'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.8 1-1.1a5.5 5.5 0 0 0 0-7.7z',star:'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8 5.8 21.1 7 14.2 2 9.3l6.9-1z',
mail:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',camera:'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM8 13a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
plus:'M12 5v14M5 12h14',close:'M18 6L6 18M6 6l12 12',check:'M20 6L9 17l-5-5',menu:'M3 6h18M3 12h18M3 18h18','arrow-left':'M19 12H5M12 19l-7-7 7-7','arrow-right':'M5 12h14M12 5l7 7-7 7',
'chevron-right':'M9 18l6-6-6-6','chevron-down':'M6 9l6 6 6-6',share:'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13',bookmark:'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
trash:'M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2',edit:'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
lock:'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM7 11V7a5 5 0 0 1 10 0v4',eye:'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
calendar:'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18',clock:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M12 6v6l4 2',chat:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
phone:'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
pin:'M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0zM9 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0',cart:'M8 21a1 1 0 1 0 2 0a1 1 0 1 0-2 0M19 21a1 1 0 1 0 2 0a1 1 0 1 0-2 0M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6',
download:'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',upload:'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
image:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 8.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M21 15l-5-5L5 21',play:'M5 3l14 9-14 9z',
wifi:'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01M1.4 9a16 16 0 0 1 21.2 0',battery:'M3 7h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM23 11v2',
folder:'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',file:'M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM13 2v7h7',filter:'M22 3H2l8 9.5V19l4 2v-8.5z',
more:'M12 5v.01M12 12v.01M12 19v.01',info:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M12 16v-4M12 8h.01',grid:'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
send:'M22 2L11 13M22 2l-7 20-4-9-9-4z',sun:'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
moon:'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',globe:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M2 12h20M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20',mic:'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4',
refresh:'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',logout:'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',minus:'M5 12h14',square:'M4 4h16v16H4z',copy:'M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'
};
const PAL = ['#1A73E8','#4285F4','#0B57D0','#34A853','#188038','#FBBC04','#F9AB00','#EA4335','#D93025','#9C27B0','#673AB7','#E91E63','#FF6D00','#00ACC1','#007AFF','#34C759','#FF3B30','#AF52DE','#0078D4','#107C10','#202124','#5F6368','#9AA0A6','#DADCE0','#F1F3F4','#FFFFFF','#000000','#E8F0FE'];
const DEV = {
 android:{label:'Android',w:360,h:800,top:28,bot:24,r:30,presets:[['Pixel 360×800',360,800],['Compact 360×640',360,640],['Large 412×915',412,915]]},
 ios:{label:'iOS',w:390,h:844,top:54,bot:34,r:48,presets:[['iPhone 14 · 390×844',390,844],['iPhone SE · 375×667',375,667],['Pro Max · 430×932',430,932]]},
 windows:{label:'Windows',w:1280,h:800,top:32,bot:0,r:8,presets:[['Desktop 1280×800',1280,800],['Laptop 1024×768',1024,768],['Full HD 1920×1080',1920,1080]]}
};
const uid = ()=>'u'+Math.random().toString(36).slice(2,9);
const esc = s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const lum = h=>{h=(h||'#fff').replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');const n=parseInt(h,16)||0;return (.299*(n>>16&255)+.587*(n>>8&255)+.114*(n&255))/255;};
const DEF = {rect:{w:120,h:80,fill:'#E8F0FE',stroke:'#1A73E8',sw:1,r:8},ellipse:{w:80,h:80,fill:'#E8F0FE',stroke:'#1A73E8',sw:1},text:{w:160,h:24,text:'Text',fs:16,fw:400,color:'#202124',align:'left'},
 line:{w:120,h:0,stroke:'#9AA0A6',sw:2},icon:{w:24,h:24,icon:'star',color:'#202124',sw:1.8},button:{w:160,h:44,text:'Button',fill:'#1A73E8',color:'#FFFFFF',r:22,fs:15},
 input:{w:240,h:48,text:'Enter text',fill:'#FFFFFF',stroke:'#9AA0A6',color:'#80868B',r:8,fs:15},card:{w:240,h:120,fill:'#FFFFFF',stroke:'#E0E0E0',r:12,shadow:true},
 'switch':{w:44,h:24,on:true,fill:'#1A73E8'},checkbox:{w:22,h:22,on:true,fill:'#1A73E8'},chip:{w:90,h:32,text:'Chip',fill:'#E8F0FE',color:'#1A73E8',r:16,fs:13},
 avatar:{w:48,h:48,text:'A',fill:'#1A73E8',color:'#FFFFFF',fs:20},image:{w:200,h:120,fill:'#DADCE0',r:8},appbar:{w:360,h:56,text:'Title',fill:'#1A73E8',color:'#FFFFFF',fs:20},
 bottomnav:{w:360,h:64,fill:'#FFFFFF',color:'#1A73E8',act:0,items:'home,search,heart,user'},fab:{w:56,h:56,fill:'#1A73E8',color:'#FFFFFF',icon:'plus',shadow:true},
 sbar:{w:360,h:28,dev:'android',color:'#202124'},
 bubble:{w:250,h:58,text:'Hello! How can I help you today?',fill:'#F1F3F4',color:'#202124',r:18,fs:15},chatbar:{w:360,h:56,text:'Message AI…',fill:'#F1F3F4',color:'#80868B',acc:'#1A73E8',r:28,fs:15},
 typing:{w:64,h:36,fill:'#F1F3F4',color:'#80868B'},searchbar:{w:300,h:44,text:'Search',fill:'#F1F3F4',color:'#80868B',r:22,fs:15},tabs:{w:328,h:44,items:'Chats,Calls,Status',act:0,color:'#1A73E8',fs:14},
 progress:{w:240,h:8,val:60,fill:'#1A73E8'},slider:{w:240,h:20,val:50,fill:'#1A73E8'},badge:{w:26,h:20,text:'3',fill:'#EA4335',color:'#FFFFFF',fs:12},
 listitem:{w:340,h:64,text:'Title',sub:'Subtitle goes here',fill:'#1A73E8',color:'#202124',fs:16},dialog:{w:300,h:176,text:'Dialog title',sub:'Short supporting text for this dialog.',fill:'#FFFFFF',color:'#1A73E8',r:20,shadow:true,fs:18},
 sheet:{w:360,h:260,fill:'#FFFFFF',r:24,shadow:true},toast:{w:240,h:44,text:'Saved successfully',fill:'#323232',color:'#FFFFFF',r:22,fs:14},rating:{w:130,h:24,val:4,color:'#FBBC04'},
 statcard:{w:160,h:96,text:'Revenue',sub:'$12.4k',fill:'#FFFFFF',color:'#202124',r:14,shadow:true,fs:13},textarea:{w:280,h:96,text:'Write a message…',fill:'#FFFFFF',stroke:'#9AA0A6',color:'#80868B',r:10,fs:15},dropdown:{w:240,h:48,text:'Select option',fill:'#FFFFFF',stroke:'#9AA0A6',color:'#80868B',r:8,fs:15},notch:{w:124,h:35,fill:'#000000'},hbar:{w:134,h:5,fill:'#202124'},tbar:{w:1280,h:32,text:'Window',color:'#202124',fill:'#F3F3F3'}};
const NAMES = {rect:'Rectangle',ellipse:'Ellipse',text:'Text',line:'Line',icon:'Icon',button:'Button',input:'Input',card:'Card','switch':'Switch',checkbox:'Checkbox',chip:'Chip',avatar:'Avatar',image:'Image',appbar:'App bar',bottomnav:'Bottom nav',fab:'FAB',sbar:'Status bar',notch:'Camera / Island',hbar:'Home indicator',tbar:'Title bar',bubble:'Chat bubble',chatbar:'Chat input',typing:'Typing dots',searchbar:'Search bar',tabs:'Tabs',progress:'Progress',slider:'Slider',badge:'Badge',listitem:'List item',dialog:'Dialog',sheet:'Bottom sheet',toast:'Toast',rating:'Rating',statcard:'Stat card',textarea:'Text area',dropdown:'Dropdown'};
const mk = (t,o)=>Object.assign({id:uid(),t,x:20,y:80,name:NAMES[t]||t,op:1},JSON.parse(JSON.stringify(DEF[t]||{})),o||{});

function iconSvg(n,x,y,s,c,sw){const k=s/24;return `<path d="${IC[n]||IC.star}" transform="translate(${x} ${y}) scale(${k})" fill="none" stroke="${c}" stroke-width="${sw||1.8}" stroke-linecap="round" stroke-linejoin="round"/>`;}
function wrapText(t,w,fs){const mx=Math.max(1,Math.floor(w/(fs*.55))),out=[];String(t).split('\n').forEach(p=>{let l='';p.split(' ').forEach(wd=>{if((l+' '+wd).trim().length>mx&&l){out.push(l);l=wd;}else l=(l+' '+wd).trim();});out.push(l);});return out;}
function txt(t,x,y,fs,fw,c,anchor,extra){return `<text x="${x}" y="${y}" font-size="${fs}" font-weight="${fw}" fill="${c}" text-anchor="${anchor||'start'}" font-family="${FONT}" ${extra||''}>${esc(t)}</text>`;}
function renderEl(e){
 const {x,y,w,h}=e,o=e.op==null?1:e.op;let s='';const sh=e.shadow?`filter="url(#uie-sh)"`:'';
 switch(e.t){
 case 'rect':case 'card':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r||0}" fill="${e.fill||'none'}" stroke="${e.stroke||'none'}" stroke-width="${e.sw||1}" ${sh}/>`;break;
 case 'ellipse':s=`<ellipse cx="${x+w/2}" cy="${y+h/2}" rx="${w/2}" ry="${h/2}" fill="${e.fill||'none'}" stroke="${e.stroke||'none'}" stroke-width="${e.sw||1}" ${sh}/>`;break;
 case 'text':{const ls=wrapText(e.text||'',w,e.fs),ax=e.align==='center'?x+w/2:e.align==='right'?x+w:x,an=e.align==='center'?'middle':e.align==='right'?'end':'start';
  s=ls.map((l,i)=>txt(l,ax,y+e.fs*(1.05+i*1.3),e.fs,e.fw,e.color,an)).join('')+`<rect x="${x}" y="${y}" width="${w}" height="${Math.max(h,ls.length*e.fs*1.3)}" fill="transparent"/>`;break;}
 case 'line':s=`<line x1="${x}" y1="${y}" x2="${x+w}" y2="${y+(h||0)}" stroke="${e.stroke}" stroke-width="${e.sw||2}" stroke-linecap="round"/><rect x="${x}" y="${y-8}" width="${w}" height="${16+(h||0)}" fill="transparent"/>`;break;
 case 'icon':s=iconSvg(e.icon,x,y,Math.min(w,h),e.color,e.sw)+`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>`;break;
 case 'button':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}" stroke="${e.stroke||'none'}"/>`+txt(e.text,x+w/2,y+h/2+e.fs*.35,e.fs,600,e.color,'middle');break;
 case 'input':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}" stroke="${e.stroke}" stroke-width="1.2"/>`+txt(e.text,x+14,y+h/2+e.fs*.35,e.fs,400,e.color);break;
 case 'switch':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h/2}" fill="${e.on?e.fill:'#BDC1C6'}"/><circle cx="${e.on?x+w-h/2:x+h/2}" cy="${y+h/2}" r="${h/2-3}" fill="#fff"/>`;break;
 case 'checkbox':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${e.on?e.fill:'#fff'}" stroke="${e.on?e.fill:'#80868B'}" stroke-width="2"/>`+(e.on?iconSvg('check',x+w*.15,y+h*.15,w*.7,'#fff',3):'');break;
 case 'chip':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}"/>`+txt(e.text,x+w/2,y+h/2+e.fs*.35,e.fs,500,e.color,'middle');break;
 case 'avatar':s=`<circle cx="${x+w/2}" cy="${y+h/2}" r="${Math.min(w,h)/2}" fill="${e.fill}"/>`+txt((e.text||'A').slice(0,2),x+w/2,y+h/2+e.fs*.35,e.fs,600,e.color,'middle');break;
 case 'image':if(e.src){s=`<clipPath id="ci${e.id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r||0}"/></clipPath><image href="${e.src}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="${e.fit==='contain'?'xMidYMid meet':'xMidYMid slice'}" clip-path="url(#ci${e.id})"/>`;break;}s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r||0}" fill="${e.fill}"/>`+iconSvg('image',x+w/2-16,y+h/2-16,32,'#80868B',1.6);break;
 case 'appbar':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${e.fill}" ${sh}/>`+iconSvg('menu',x+16,y+h/2-12,24,e.color,2)+txt(e.text,x+60,y+h/2+e.fs*.35,e.fs,500,e.color)+iconSvg('more',x+w-40,y+h/2-12,24,e.color,2);break;
 case 'bottomnav':{const it=(e.items||'').split(',').filter(Boolean),cw=w/Math.max(1,it.length);
  s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${e.fill}" stroke="#E0E0E0" stroke-width=".8"/>`+it.map((n,i)=>iconSvg(n.trim(),x+cw*i+cw/2-12,y+h/2-16,24,i===+e.act?e.color:'#80868B',i===+e.act?2.2:1.7)+txt(n.trim().replace(/^./,c=>c.toUpperCase()),x+cw*i+cw/2,y+h/2+22,10.5,i===+e.act?600:400,i===+e.act?e.color:'#80868B','middle')).join('');break;}
 case 'fab':s=`<circle cx="${x+w/2}" cy="${y+h/2}" r="${w/2}" fill="${e.fill}" ${sh}/>`+iconSvg(e.icon,x+w/2-12,y+h/2-12,24,e.color,2.2);break;
 case 'bubble':{const ls=wrapText(e.text,w-28,e.fs);s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}"/>`+ls.map((l,i)=>txt(l,x+14,y+11+e.fs*(1+i*1.35),e.fs,400,e.color)).join('');break;}
 case 'chatbar':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}"/>`+iconSvg('plus',x+14,y+h/2-11,22,e.color,2)+txt(e.text,x+48,y+h/2+e.fs*.35,e.fs,400,e.color)+`<circle cx="${x+w-h/2}" cy="${y+h/2}" r="${h/2-7}" fill="${e.acc}"/>`+iconSvg('send',x+w-h/2-9,y+h/2-9,18,'#fff',2);break;
 case 'typing':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h/2}" fill="${e.fill}"/>`+[-14,0,14].map((d,i)=>`<circle cx="${x+w/2+d}" cy="${y+h/2}" r="3.5" fill="${e.color}" opacity="${[.5,.75,1][i]}"/>`).join('');break;
 case 'searchbar':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}"/>`+iconSvg('search',x+14,y+h/2-10,20,e.color,2)+txt(e.text,x+44,y+h/2+e.fs*.35,e.fs,400,e.color);break;
 case 'tabs':{const it=(e.items||'').split(',').filter(Boolean),cw=w/Math.max(1,it.length);s=`<line x1="${x}" y1="${y+h}" x2="${x+w}" y2="${y+h}" stroke="#DADCE0"/>`+it.map((n,i)=>txt(n.trim(),x+cw*i+cw/2,y+h/2+e.fs*.35,e.fs,i===+e.act?600:400,i===+e.act?e.color:'#5F6368','middle')).join('')+`<rect x="${x+cw*e.act+cw*.15}" y="${y+h-3}" width="${cw*.7}" height="3" rx="1.5" fill="${e.color}"/>`;break;}
 case 'progress':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h/2}" fill="#E0E0E0"/><rect x="${x}" y="${y}" width="${Math.max(h,w*e.val/100)}" height="${h}" rx="${h/2}" fill="${e.fill}"/>`;break;
 case 'slider':{const kx=x+h/2+(w-h)*e.val/100;s=`<rect x="${x}" y="${y+h/2-2}" width="${w}" height="4" rx="2" fill="#E0E0E0"/><rect x="${x}" y="${y+h/2-2}" width="${kx-x}" height="4" rx="2" fill="${e.fill}"/><circle cx="${kx}" cy="${y+h/2}" r="${h/2}" fill="${e.fill}"/>`;break;}
 case 'badge':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h/2}" fill="${e.fill}"/>`+txt(e.text,x+w/2,y+h/2+e.fs*.35,e.fs,600,e.color,'middle');break;
 case 'listitem':s=`<circle cx="${x+h/2}" cy="${y+h/2}" r="${h/2-8}" fill="${e.fill}"/>`+txt(e.text,x+h+4,y+h/2-3,e.fs,600,e.color)+txt(e.sub,x+h+4,y+h/2+16,e.fs-3,400,'#5F6368')+iconSvg('chevron-right',x+w-28,y+h/2-12,24,'#9AA0A6',2)+`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>`;break;
 case 'dialog':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}" ${sh}/>`+txt(e.text,x+22,y+40,e.fs,600,'#202124')+wrapText(e.sub,w-44,14).map((l,i)=>txt(l,x+22,y+68+i*20,14,400,'#5F6368')).join('')+txt('Cancel',x+w-110,y+h-24,14,600,e.color,'end')+txt('OK',x+w-24,y+h-24,14,600,e.color,'end');break;
 case 'sheet':s=`<path d="M${x} ${y+h}V${y+e.r}Q${x} ${y} ${x+e.r} ${y}H${x+w-e.r}Q${x+w} ${y} ${x+w} ${y+e.r}V${y+h}Z" fill="${e.fill}" ${sh}/><rect x="${x+w/2-20}" y="${y+10}" width="40" height="4" rx="2" fill="#DADCE0"/>`;break;
 case 'toast':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}"/>`+txt(e.text,x+w/2,y+h/2+e.fs*.35,e.fs,500,e.color,'middle');break;
 case 'rating':s=[0,1,2,3,4].map(i=>`<path d="${IC.star}" transform="translate(${x+i*(w/5)} ${y}) scale(${Math.min(w/5,h)/24})" fill="${i<e.val?e.color:'none'}" stroke="${e.color}" stroke-width="1.6" stroke-linejoin="round"/>`).join('');break;
 case 'statcard':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}" ${sh}/>`+txt(e.text,x+16,y+28,e.fs,500,'#5F6368')+txt(e.sub,x+16,y+62,28,700,e.color)+txt('▲ 12%',x+16,y+82,12,600,'#188038');break;
 case 'textarea':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}" stroke="${e.stroke}" stroke-width="1.2"/>`+wrapText(e.text,w-28,e.fs).map((l,i)=>txt(l,x+14,y+14+e.fs*(1+i*1.3),e.fs,400,e.color)).join('');break;
 case 'dropdown':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.r}" fill="${e.fill}" stroke="${e.stroke}" stroke-width="1.2"/>`+txt(e.text,x+14,y+h/2+e.fs*.35,e.fs,400,e.color)+iconSvg('chevron-down',x+w-34,y+h/2-12,24,'#5F6368',2);break;
 case 'sbar':{const c=e.color,ios=e.dev==='ios';s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>`+(ios?txt('9:41',x+34,y+30,16,600,c)+iconSvg('wifi',x+w-82,y+17,17,c,2.2)+iconSvg('battery',x+w-58,y+17,22,c,2):txt('9:30',x+20,y+18,12.5,500,c)+iconSvg('wifi',x+w-70,y+5,15,c,2)+iconSvg('battery',x+w-48,y+5,18,c,2));break;}
 case 'notch':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w,h)/2}" fill="${e.fill}"/>`;break;
 case 'hbar':s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h/2}" fill="${e.fill}" opacity=".7"/>`;break;
 case 'tbar':{const c=e.color;s=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${e.fill}"/>`+txt(e.text,x+36,y+20,12,400,c)+`<rect x="${x+12}" y="${y+9}" width="14" height="14" rx="3" fill="#0078D4"/><path d="M${x+w-134} ${y+16}h10M${x+w-88} ${y+11}h10v10h-10zM${x+w-38} ${y+11}l10 10M${x+w-28} ${y+11}l-10 10" stroke="${c}" stroke-width="1" fill="none"/>`;break;}
 }
 if((w<28||h<28)&&e.t!=='line')s+=`<rect x="${x-8}" y="${y-8}" width="${w+16}" height="${h+16}" fill="transparent"/>`;
 return `<g data-id="${e.id}" opacity="${o}">${s}</g>`;
}
const CH=['sbar','notch','hbar','tbar'];
function chromeEls(f){const d=f.device,c=lum(f.bg)<.45?'#FFFFFF':'#202124',W=f.w,H=f.h;
 if(d==='android')return [mk('sbar',{x:0,y:0,w:W,h:28,dev:'android',color:c}),mk('notch',{x:W/2-6,y:8,w:12,h:12,fill:'#111111'}),mk('hbar',{x:W/2-54,y:H-12,w:108,h:4,fill:c})];
 if(d==='ios')return [mk('sbar',{x:0,y:0,w:W,h:54,dev:'ios',color:c}),mk('notch',{x:W/2-62,y:11,w:124,h:35,fill:'#000000'}),mk('hbar',{x:W/2-67,y:H-13,w:134,h:5,fill:c})];
 return [mk('tbar',{x:0,y:0,w:W,h:32,text:f.name||'Window',color:c,fill:lum(f.bg)<.45?'#202020':'#F3F3F3'})];}
const bzOf=f=>f.device==='windows'||f.bezel===false?0:10;
function renderFrame(f,sel,opt){
 const D=DEV[f.device]||DEV.android,bz=bzOf(f),R=f.rad!=null?f.rad:D.r;
 let s=`<g data-fid="${f.id}" transform="translate(${f.x} ${f.y})">`;
 if(!opt||!opt.bare) s+=txt(f.name+' · '+D.label+' '+f.w+'×'+f.h,0,-14,13,600,'#5F6368','start','data-flabel="'+f.id+'" style="cursor:move"');
 if(bz) s+=`<rect x="${-bz}" y="${-bz}" width="${f.w+bz*2}" height="${f.h+bz*2}" rx="${R+bz}" fill="#14161A"/>`;
 s+=`<clipPath id="c${f.id}"><rect width="${f.w}" height="${f.h}" rx="${R}"/></clipPath><g clip-path="url(#c${f.id})"><rect data-bg="${f.id}" width="${f.w}" height="${f.h}" fill="${f.bg}"/>${f.els.filter(e=>!e.hidden).map(renderEl).join('')}</g>`;
 if(f.device==='windows') s+=`<rect width="${f.w}" height="${f.h}" rx="${R}" fill="none" stroke="#9AA0A6" stroke-width="1" pointer-events="none"/>`;
 if(sel&&sel===f.id) s+=`<rect x="-3" y="-3" width="${f.w+6}" height="${f.h+6}" rx="${R+3}" fill="none" stroke="#1A73E8" stroke-width="2" pointer-events="none"/>`;
 return s+'</g>';
}
const DEFS='<defs><filter id="uie-sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#000" flood-opacity=".18"/></filter></defs>';
function frameBox(f){const bz=bzOf(f);return {x:f.x-bz,y:f.y-bz-30,w:f.w+bz*2,h:f.h+bz*2+30};}
function newFrame(device,x,y,name){const D=DEV[device];const f={id:uid(),name:name||D.label+' screen',device,w:D.w,h:D.h,x:x||0,y:y||0,bg:'#FFFFFF',cm:1,els:[]};return f;}
/* ----- starter content per device ----- */
function starter(f){
 const D=DEV[f.device],t=D.top,W=f.w,P=f.device==='windows'?0:0,els=[];
 if(f.device==='windows'){
  els.push(mk('rect',{name:'Sidebar',x:0,y:t,w:240,h:f.h-t,fill:'#F3F3F3',stroke:'',sw:0,r:0}));
  ['home','folder','chat','settings'].forEach((n,i)=>{els.push(mk('icon',{icon:n,x:24,y:t+28+i*48,w:22,h:22,color:i?'#605E5C':'#0078D4'}),mk('text',{text:['Home','Files','Messages','Settings'][i],x:60,y:t+28+i*48,w:150,fs:15,fw:i?400:600,color:i?'#323130':'#0078D4'}));});
  els.push(mk('text',{text:'Welcome back',x:280,y:t+32,w:500,fs:30,fw:700,color:'#201F1E'}),mk('input',{x:280,y:t+88,w:380,text:'Search…',r:4}));
  for(let i=0;i<3;i++)els.push(mk('card',{x:280+i*300,y:t+168,w:280,h:150,name:'Card '+(i+1),r:8}),mk('text',{text:['Projects','Tasks','Reports'][i],x:304+i*300,y:t+190,w:200,fs:18,fw:600}),mk('text',{text:'12 items updated this week',x:304+i*300,y:t+226,w:230,fs:13,color:'#605E5C'}));
  els.push(mk('button',{text:'New project',x:280,y:t+350,w:150,h:40,r:4,fill:'#0078D4'}));
 }else{
  const ios=f.device==='ios';
  els.push(mk('text',{text:ios?'Welcome':'Welcome back',x:24,y:t+28,w:W-48,fs:ios?34:30,fw:700}),mk('text',{text:'Sign in to continue to your account',x:24,y:t+76,w:W-48,fs:15,color:'#5F6368'}),
   mk('input',{name:'Email',x:24,y:t+140,w:W-48,text:'Email address',r:ios?12:8}),mk('input',{name:'Password',x:24,y:t+204,w:W-48,text:'Password',r:ios?12:8}),
   mk('icon',{icon:'eye',x:W-58,y:t+216,w:22,h:22,color:'#80868B'}),
   mk('button',{text:'Sign in',x:24,y:t+288,w:W-48,h:50,r:ios?14:25,fill:ios?'#007AFF':'#1A73E8'}),
   mk('text',{text:'Forgot password?',x:24,y:t+356,w:W-48,fs:14,fw:600,color:ios?'#007AFF':'#1A73E8',align:'center'}),
   mk('line',{x:24,y:t+420,w:W-48}),mk('text',{text:'or continue with',x:24,y:t+436,w:W-48,fs:13,color:'#80868B',align:'center'}),
   mk('button',{text:'Continue with Google',x:24,y:t+476,w:W-48,h:48,r:ios?14:24,fill:'#FFFFFF',stroke:'#DADCE0',color:'#202124'}));
 }
 f.els=els.concat(chromeEls(f));
}
function starterDoc(){
 const a=newFrame('android',0,40,'Android · Login'),i=newFrame('ios',420,40,'iOS · Login'),w=newFrame('windows',850,40,'Windows · Dashboard');
 [a,i,w].forEach(starter);return {v:1,frames:[a,i,w]};
}
/* ----- templates (insert into selected frame) ----- */
function tplFeed(f){const D=DEV[f.device],t=D.top,W=f.w,out=[];
 out.push(mk('appbar',{x:0,y:t,w:W,fill:f.device==='ios'?'#FFFFFF':'#1A73E8',color:f.device==='ios'?'#007AFF':'#FFFFFF',text:'Home',shadow:f.device!=='ios'}));
 for(let k=0;k<3;k++){const y=t+76+k*150;out.push(mk('card',{x:16,y,w:W-32,h:132,name:'Item '+(k+1)}),mk('image',{x:28,y:y+12,w:84,h:84,r:10}),mk('text',{text:'Card title '+(k+1),x:126,y:y+14,w:W-170,fs:17,fw:600}),mk('text',{text:'Short description goes here for the item.',x:126,y:y+42,w:W-170,fs:13,color:'#5F6368'}),mk('chip',{x:126,y:y+90,w:70,text:'New'}));}
 out.push(mk('bottomnav',{x:0,y:f.h-D.bot-64,w:W}));return out;}
function tplSettings(f){const D=DEV[f.device],t=D.top,W=f.w,out=[mk('text',{text:'Settings',x:20,y:t+16,w:W-40,fs:30,fw:700})];
 [['user','Account'],['bell','Notifications'],['lock','Privacy'],['moon','Dark mode'],['globe','Language']].forEach((r,i)=>{const y=t+80+i*60;out.push(mk('icon',{icon:r[0],x:20,y:y+14,w:24,h:24,color:'#5F6368'}),mk('text',{text:r[1],x:62,y:y+14,w:W-160,fs:16}),r[0]==='moon'||r[0]==='bell'?mk('switch',{x:W-72,y:y+14,on:r[0]==='bell'}):mk('icon',{icon:'chevron-right',x:W-44,y:y+14,w:24,h:24,color:'#9AA0A6'}),mk('line',{x:62,y:y+58,w:W-82,stroke:'#E8EAED',sw:1}));});return out;}
function tplProfile(f){const D=DEV[f.device],t=D.top,W=f.w;return [mk('avatar',{x:W/2-44,y:t+40,w:88,h:88,fs:34,text:'JD'}),mk('text',{text:'Jane Doe',x:20,y:t+144,w:W-40,fs:24,fw:700,align:'center'}),mk('text',{text:'Product designer · Pune',x:20,y:t+180,w:W-40,fs:14,color:'#5F6368',align:'center'}),mk('button',{text:'Edit profile',x:W/2-70,y:t+216,w:140,h:40}),...['Posts','Followers','Following'].map((n,i)=>[mk('text',{text:['128','4.2k','310'][i],x:20+i*((W-40)/3),y:t+290,w:(W-40)/3,fs:22,fw:700,align:'center'}),mk('text',{text:n,x:20+i*((W-40)/3),y:t+322,w:(W-40)/3,fs:13,color:'#5F6368',align:'center'})]).flat()];}
function bub(f,text,me,y,ox,cw){const w=Math.round(cw*.74),fs=15,h=Math.round(wrapText(text,w-28,fs).length*fs*1.35+22);return mk('bubble',{text,x:me?ox+cw-16-w:ox+16,y,w,h,fill:me?'#1A73E8':'#F1F3F4',color:me?'#FFFFFF':'#202124',r:18,name:me?'User message':'AI message',fs});}
function tplAI(f){const D=DEV[f.device],t=D.top,W=f.w,H=f.h,cw=Math.min(W,640),ox=(W-cw)/2,o=[];
 o.push(mk('avatar',{x:ox+16,y:t+8,w:40,h:40,text:'AI',name:'AI avatar'}),mk('text',{text:'Assistant',x:ox+68,y:t+10,w:200,fs:17,fw:600}),mk('text',{text:'● Online',x:ox+68,y:t+31,w:200,fs:12,color:'#188038'}),mk('icon',{icon:'more',x:ox+cw-40,y:t+16,w:24,h:24}),mk('line',{x:ox,y:t+58,w:cw,stroke:'#E8EAED',sw:1}));
 let y=t+78;const m=[['Hi! I\'m your AI assistant. Ask me anything.',0],['Can you summarise my meeting notes?',1],['Sure — here are the 3 key points: decisions, owners and next steps. Want me to expand?',0]];
 m.forEach(([tx,me])=>{const b=bub(f,tx,me,y,ox,cw);o.push(b);y+=b.h+12;});
 o.push(mk('typing',{x:ox+16,y,name:'Typing'}));
 const by=H-D.bot-72;['Summarise','Draft email','Explain'].forEach((c,i)=>o.push(mk('chip',{text:c,x:ox+16+i*104,y:by-46,w:96,h:34,r:17,name:'Suggestion'})));
 o.push(mk('chatbar',{x:ox+12,y:by,w:cw-24,h:52}));return o;}
async function aiAgent(f,q){const D=DEV[f.device],W=f.w,H=f.h,T=Object.keys(DEF).filter(t=>!CH.includes(t));
 const ins='You are a senior mobile/desktop UI designer agent. Design ONE complete, polished, realistic screen for: "'+q+'". Canvas '+W+'x'+H+' px ('+D.label+'), keep content between y='+(D.top+8)+' and y='+(H-D.bot-8)+', x 0..'+W+', 16-24px margins, consistent 8px spacing grid, no overlaps, clear hierarchy, real domain-specific copy (no lorem/placeholder), pick a fitting accent color. Composite types (appbar,listitem,statcard,dialog,button,chip,input,searchbar) draw their own label via text/sub, so always set those and NEVER place a separate text element on top of them; keep text short so it fits its width. Return ONLY raw JSON, no markdown: {"els":[{"t":TYPE,"x":n,"y":n,"w":n,"h":n,...props}]} with 12-30 elements, ordered back-to-front (cards before their contents). TYPES: '+T.join(',')+'. Props: text,sub(string); fs,fw,r,val,act(number); fill,color,stroke(#hex); align(left|center|right); on(bool); icon(one of: '+Object.keys(IC).join(',')+'); items(comma list: tab labels for tabs, icon names for bottomnav).';
 const raw=await callGroqAI('ui_design',ins,''),m=raw.match(/\{[\s\S]*\}/);if(!m)throw 0;const js=JSON.parse(m[0]),arr=Array.isArray(js)?js:js.els;if(!Array.isArray(arr))throw 0;
 const N=(v,a,b,d)=>{v=+v;return isFinite(v)?Math.max(a,Math.min(b,v)):d},C=v=>/^#[0-9a-f]{3,8}$/i.test(v||'')?v:undefined,out=[];
 arr.slice(0,60).forEach(e=>{if(!e||!T.includes(e.t))return;const d=DEF[e.t]||{},o={x:N(e.x,-20,W,20),y:N(e.y,0,H,80),w:N(e.w,0,W+40,d.w||100),h:N(e.h,0,H,d.h||24)};
  ['text','sub'].forEach(k=>{if(typeof e[k]==='string')o[k]=e[k].slice(0,160);});['fs','fw','r','val','act'].forEach(k=>{if(e[k]!=null&&isFinite(+e[k]))o[k]=+e[k];});
  ['fill','color','stroke','acc'].forEach(k=>{const c=C(e[k]);if(c)o[k]=c;});if(['left','center','right'].includes(e.align))o.align=e.align;if(typeof e.on==='boolean')o.on=e.on;
  if(e.icon&&IC[e.icon])o.icon=e.icon;if(typeof e.items==='string')o.items=e.t==='bottomnav'?e.items.split(',').map(s=>s.trim()).filter(n=>IC[n]).join(','):e.items.slice(0,80);
  if(['appbar','listitem','statcard','dialog','button','chip','input','searchbar','chatbar','textarea','dropdown','toast'].includes(e.t)&&typeof e.text!=='string')o.text='';
  if(['listitem','statcard','dialog'].includes(e.t)&&typeof e.sub!=='string')o.sub='';
  if(o.w>0||e.t==='line')out.push(mk(e.t,o));});
 /* de-overlap: merge stray label texts into their composite host, clamp to canvas */
 out.forEach(h=>{if(!['appbar','listitem','statcard'].includes(h.t))return;out.filter(t=>t.t==='text'&&!t.drop&&t.x>=h.x-2&&t.x<h.x+h.w*.6&&t.y>=h.y-2&&t.y+4<=h.y+h.h).sort((a,b)=>a.y-b.y||a.x-b.x).forEach(t=>{if(!h.text)h.text=t.text;else if(h.t!=='appbar'&&!h.sub)h.sub=t.text;t.drop=1;});});
 const fin=out.filter(e=>!e.drop);fin.forEach(e=>{if(e.t==='line'||e.x<=0&&e.w>=W-1)return;if(e.x+e.w>W-8){if(e.t==='text'||e.t==='listitem'||e.t==='card'||e.t==='button'||e.t==='input'||e.t==='statcard')e.w=Math.max(24,W-8-e.x);else e.x=Math.max(0,W-8-e.w);}});
 if(fin.length<4)throw 0;return fin;}
function aiBuild(f,q){const D=DEV[f.device],t=D.top,W=f.w,H=f.h,cw=Math.min(W,640),ox=(W-cw)/2,o=[],L=ox+20,cW=cw-40,has=r=>r.test(q),ios=f.device==='ios',lim=H-D.bot-(f.device==='windows'?20:84);
 const AC=has(/red/)?'#E53935':has(/green|eco|plant/)?'#188038':has(/purple|violet/)?'#7C4DFF':has(/orange/)?'#FF6D00':has(/pink/)?'#E91E63':has(/teal|cyan/)?'#00ACC1':has(/black|dark/)?'#202124':ios?'#007AFF':'#1A73E8',LT=AC+'1A';
 const words=q.replace(/\b(make|create|build|design|generate|a|an|the|for|with|of|me|my|app|ui|screen|page|mobile|simple|modern|clean|dark|light|please|and|in|to)\b/g,' ').trim().split(/\s+/).filter(Boolean).slice(0,3),title=words.length?words.map(w=>w[0].toUpperCase()+w.slice(1)).join(' '):'My App';
 let y=t+16;const add=(e,h)=>{if(y+(h||e.h||24)>lim)return 0;o.push(e);return 1;},sec=tx=>{if(add(mk('text',{text:tx,x:L,y,w:cW,fs:16,fw:700,name:tx}),22))y+=32;};
 const dom=has(/shop|store|product|cart|fashion|ecom/)?'shop':has(/food|recipe|restaurant|delivery|cafe/)?'food':has(/music|song|playlist|podcast/)?'music':has(/travel|hotel|flight|trip|booking/)?'travel':has(/fitness|workout|health|gym/)?'fit':has(/financ|bank|wallet|crypto|expense|budget|payment/)?'fin':has(/task|todo|note|project/)?'task':has(/course|learn|study|edu|quiz/)?'learn':has(/news|blog|feed|social/)?'news':has(/weather/)?'weather':'gen';
 const V={shop:{c:'All,Shoes,Bags,Watches',i:['Sneakers','Leather Bag','Smart Watch'],s:['$89','$120','$199'],n:'home,search,cart,user',ic:'cart'},food:{c:'All,Pizza,Burger,Sushi',i:['Margherita Pizza','Cheese Burger','Salmon Roll'],s:['25 min · ₹249','20 min · ₹179','30 min · ₹399'],n:'home,search,heart,user',ic:'bell'},music:{c:'All,Pop,Lo-fi,Rock',i:['Midnight Drive','Ocean Eyes','Neon Lights'],s:['Artist · 3:24','Artist · 4:02','Artist · 2:58'],n:'home,search,heart,user',ic:'search'},travel:{c:'Flights,Hotels,Trains,Cabs',i:['Goa Beach Resort','Manali Retreat','Jaipur Palace'],s:['₹4,999 / night','₹3,200 / night','₹5,800 / night'],n:'home,search,bookmark,user',ic:'bell'},fit:{c:'Today,Week,Month',i:['Morning Run','Strength','Yoga Flow'],s:['5.2 km · 32 min','45 min · 320 kcal','20 min · Relax'],n:'home,calendar,heart,user',ic:'bell',st:['Steps:8,412','Calories:1,240']},fin:{c:'All,Income,Expense',i:['Salary','Groceries','Netflix'],s:['+₹45,000','-₹2,340','-₹649'],n:'home,grid,calendar,user',ic:'bell',st:['Balance:₹82,450','Spent:₹12,300']},task:{c:'Today,Upcoming,Done',i:['Design review','Write report','Team sync'],s:['10:00 AM · High','2:00 PM · Medium','5:30 PM · Low'],n:'home,calendar,check,user',ic:'plus',st:['Pending:8','Done:24']},learn:{c:'All,Design,Code,Data',i:['UI Fundamentals','JavaScript Basics','SQL Mastery'],s:['12 lessons · 60%','20 lessons · 35%','15 lessons · 80%'],n:'home,search,bookmark,user',ic:'bell',st:['Courses:6','Hours:42']},news:{c:'Top,Tech,Sports,World',i:['Breaking story today','Tech launch recap','Match highlights'],s:['2h ago · 4 min read','5h ago · 3 min read','1d ago · 6 min read'],n:'home,search,bookmark,user',ic:'bell'},weather:{c:'Today,Tomorrow,10 days',i:['Monday','Tuesday','Wednesday'],s:['Sunny · 31°','Cloudy · 27°','Rain · 24°'],n:'home,pin,calendar,settings',ic:'pin',st:['Humidity:62%','Wind:12 km/h']},gen:{c:'All,Recent,Popular',i:['First item','Second item','Third item'],s:['Short description','Short description','Short description'],n:'home,search,heart,user',ic:'bell'}}[dom];
 const auth=has(/login|sign ?in|signup|sign up|register|auth/),chat=has(/chat|assistant|bot|\bai\b|messag/)&&!has(/chat list|inbox/),setg=has(/setting|prefer/),prof=has(/profile|account/),form=has(/form|checkout|contact|feedback|book/);
 if(auth){const up=has(/signup|sign up|register/);add(mk('icon',{icon:'lock',x:L,y:y+8,w:36,h:36,color:AC}));y+=64;add(mk('text',{text:up?'Create account':'Welcome back',x:L,y,w:cW,fs:28,fw:700}));y+=42;add(mk('text',{text:(up?'Join ':'Sign in to ')+title,x:L,y,w:cW,fs:15,color:'#5F6368'}));y+=48;
  (up?['Full name','Email address','Password']:['Email address','Password']).forEach(p=>{if(add(mk('input',{text:p,x:L,y,w:cW,r:12,name:p})))y+=62;});add(mk('button',{text:up?'Sign up':'Sign in',x:L,y:y+8,w:cW,h:50,r:14,fill:AC}));y+=78;add(mk('text',{text:up?'Already have an account? Sign in':'Forgot password?',x:L,y,w:cW,fs:14,fw:600,color:AC,align:'center'}));return o;}
 if(chat){add(mk('avatar',{x:L-4,y:y,w:40,h:40,text:title.slice(0,2).toUpperCase(),fill:AC}));add(mk('text',{text:title,x:L+48,y:y+2,w:cW-90,fs:17,fw:600}));add(mk('text',{text:'● Online',x:L+48,y:y+23,w:150,fs:12,color:'#188038'}));add(mk('icon',{icon:'more',x:ox+cw-44,y:y+8,w:24,h:24,color:'#5F6368'}));y+=62;
  [['Hi! I\'m '+title+'. How can I help?',0],['Show me what you can do',1],['I can answer questions, draft text and plan tasks for you.',0]].forEach(([tx,me])=>{const b=bub(f,tx,me,y,ox,cw);b.fill=me?AC:'#F1F3F4';if(add(b))y+=b.h+12;});
  const by=H-D.bot-72;['Ideas','Summarise','Plan'].forEach((c,i)=>o.push(mk('chip',{text:c,x:L-4+i*96,y:by-46,w:88,h:34,r:17,fill:LT,color:AC,name:'Suggestion'})));o.push(mk('chatbar',{x:ox+12,y:by,w:cw-24,h:52,acc:AC}));return o;}
 add(mk('text',{text:prof?'Profile':setg?'Settings':title,x:L,y,w:cW-50,fs:title.length>14?22:28,fw:700,name:'Title'}));add(mk('icon',{icon:setg?'search':V.ic,x:ox+cw-46,y:y+4,w:24,h:24,color:'#202124'}));y+=40;
 if(!setg&&!prof){add(mk('text',{text:'Hello, good to see you 👋'.replace(' 👋',''),x:L,y,w:cW,fs:14,color:'#5F6368'}));y+=34;}
 if(prof){add(mk('avatar',{x:ox+cw/2-40,y,w:80,h:80,fs:30,text:'JD',fill:AC}));y+=92;add(mk('text',{text:'Jane Doe',x:L,y,w:cW,fs:22,fw:700,align:'center'}));y+=32;add(mk('button',{text:'Edit profile',x:ox+cw/2-70,y,w:140,h:40,r:20,fill:LT,color:AC}));y+=60;}
 if(setg||prof){[['user','Account'],['bell','Notifications'],['lock','Privacy'],['moon','Dark mode'],['globe','Language']].forEach((r,i)=>{if(y+52>lim)return;o.push(mk('icon',{icon:r[0],x:L,y:y+14,w:22,h:22,color:'#5F6368'}),mk('text',{text:r[1],x:L+40,y:y+14,w:cW-110,fs:16}),i%2?mk('icon',{icon:'chevron-right',x:ox+cw-44,y:y+12,w:24,h:24,color:'#9AA0A6'}):mk('switch',{x:ox+cw-64,y:y+14,on:i<3,fill:AC}),mk('line',{x:L,y:y+52,w:cW,stroke:'#EEEEEE',sw:1}));y+=56;});}
 if(form){sec(has(/checkout/)?'Shipping details':has(/book/)?'Book now':'Get in touch');['Full name','Email','Phone'].forEach(p=>{if(add(mk('input',{text:p,x:L,y,w:cW,r:10,name:p})))y+=60;});if(add(mk('textarea',{text:'Message…',x:L,y,w:cW,h:88})))y+=100;add(mk('button',{text:has(/checkout/)?'Place order':'Submit',x:L,y,w:cW,h:50,r:14,fill:AC}));y+=66;}
 if(!setg&&!prof&&!form){add(mk('searchbar',{x:L,y,w:cW,text:'Search '+title.toLowerCase()}));y+=60;
  if(dom!=='gen'){let cx=L;V.c.split(',').forEach((c,i)=>{const w=Math.max(64,c.length*9+28);if(cx+w>ox+cw-16)return;add(mk('chip',{text:c,x:cx,y,w,h:34,r:17,fill:i?'#F1F3F4':AC,color:i?'#5F6368':'#FFFFFF'}));cx+=w+8;});y+=50;}
  if(V.st){const sw=(cW-12)/2;V.st.forEach((c,i)=>{const[a,b]=c.split(':');add(mk('statcard',{x:L+i*(sw+12),y,w:sw,h:96,text:a,sub:b,color:i?'#202124':AC}));});y+=112;}
  if(/shop|food|travel|music|news|gen/.test(dom)){if(add(mk('card',{x:L,y,w:cW,h:150,fill:AC,stroke:'',r:18,name:'Hero'}))){o.push(mk('text',{text:dom==='shop'?'Summer Sale':dom==='food'?'50% off today':dom==='travel'?'Explore Goa':dom==='music'?'Daily Mix':'Featured',x:L+20,y:y+28,w:cW-40,fs:22,fw:700,color:'#FFFFFF'}),mk('text',{text:'Curated just for you',x:L+20,y:y+62,w:cW-40,fs:14,color:'#FFFFFF'}),mk('button',{text:dom==='shop'?'Shop now':'Explore',x:L+20,y:y+96,w:120,h:36,r:18,fill:'#FFFFFF',color:AC,fs:14}));y+=166;}}
  sec(dom==='fin'?'Recent transactions':dom==='task'?'Today':dom==='music'?'Top tracks':'Popular');
  V.i.forEach((n,i)=>{if(y+70>lim)return;o.push(mk('card',{x:L,y,w:cW,h:64,r:14,shadow:false,name:n}),mk('image',{x:L+10,y:y+10,w:44,h:44,r:10,fill:['#E8F0FE','#FCE8E6','#E6F4EA'][i]}),mk('icon',{icon:['star','heart','bookmark'][i],x:L+20,y:y+20,w:24,h:24,color:AC}),mk('text',{text:n,x:L+66,y:y+12,w:cW-110,fs:15,fw:600}),mk('text',{text:V.s[i],x:L+66,y:y+34,w:cW-110,fs:13,color:'#5F6368'}),mk('icon',{icon:dom==='task'?'check':'chevron-right',x:ox+cw-40,y:y+20,w:24,h:24,color:'#9AA0A6'}));y+=74;});
  if(/fit|learn|task/.test(dom)&&y+50<lim){add(mk('progress',{x:L,y,w:cW,fill:AC,val:65}));y+=16;add(mk('text',{text:'65% of weekly goal',x:L,y,w:cW,fs:13,color:'#5F6368'}));}}
 if(f.device!=='windows'&&!form)o.push(mk('bottomnav',{x:0,y:H-D.bot-64,w:W,items:V.n,color:AC}));
 if(o.length<4)o.push(mk('button',{text:'Get started',x:L,y:lim-56,w:cW,h:50,r:14,fill:AC}));return o;}
function tplChatList(f){const D=DEV[f.device],t=D.top,W=f.w,o=[mk('text',{text:'Chats',x:20,y:t+14,w:W-40,fs:30,fw:700}),mk('searchbar',{x:16,y:t+62,w:W-32,text:'Search chats'}),mk('tabs',{x:16,y:t+116,w:W-32,items:'All,Unread,Groups'})];
 ['Ava Patel','Design Team','AI Assistant','Rohan Mehta'].forEach((n,i)=>{o.push(mk('listitem',{x:8,y:t+174+i*70,w:W-16,text:n,sub:'Last message preview…',fill:['#1A73E8','#34A853','#9C27B0','#F9AB00'][i],name:n}));});
 o.push(mk('fab',{x:W-76,y:f.h-D.bot-90,icon:'edit'}));return o;}
function tplDash(f){const D=DEV[f.device],t=D.top,W=f.w,o=[mk('text',{text:'Dashboard',x:20,y:t+14,w:W-40,fs:28,fw:700})],cw=Math.min(190,(W-52)/2);
 ['Revenue:$12.4k','Users:8,214','Orders:1,092','Churn:2.1%'].forEach((c,i)=>{const[a,b]=c.split(':');o.push(mk('statcard',{x:20+(i%2)*(cw+12),y:t+70+Math.floor(i/2)*108,w:cw,h:96,text:a,sub:b}));});
 o.push(mk('text',{text:'Monthly goal',x:20,y:t+300,w:W-40,fs:16,fw:600}),mk('progress',{x:20,y:t+334,w:W-40}),mk('text',{text:'60% completed',x:20,y:t+352,w:W-40,fs:13,color:'#5F6368'}),mk('tabs',{x:20,y:t+390,w:W-40,items:'Day,Week,Month',act:1}),mk('bottomnav',{x:0,y:f.h-D.bot-64,w:W}));return o;}
function tplOnboard(f){const D=DEV[f.device],t=D.top,W=f.w,H=f.h;return [mk('image',{x:24,y:t+40,w:W-48,h:Math.round(H*.36),r:24,name:'Illustration'}),mk('text',{text:'Meet your AI copilot',x:24,y:t+60+Math.round(H*.36),w:W-48,fs:28,fw:700,align:'center'}),mk('text',{text:'Chat, create and get things done faster with smart suggestions.',x:32,y:t+104+Math.round(H*.36),w:W-64,fs:15,color:'#5F6368',align:'center'}),mk('progress',{x:W/2-30,y:H-D.bot-130,w:60,h:6,val:33,name:'Page dots'}),mk('button',{text:'Get started',x:24,y:H-D.bot-96,w:W-48,h:52,r:26}),mk('text',{text:'Skip for now',x:24,y:H-D.bot-30,w:W-48,fs:14,fw:600,color:'#1A73E8',align:'center'})];}
const TPL = {'AI Chat':tplAI,'Chat list':tplChatList,Dashboard:tplDash,Onboarding:tplOnboard,Feed:tplFeed,Settings:tplSettings,Profile:tplProfile};

/* ======================= editor ======================= */
function parse(f){try{const d=JSON.parse(f.uiJson||'');if(d&&d.frames){d.frames.forEach(fr=>{if(!fr.cm){if(fr.chrome!==false)fr.els.push(...chromeEls(fr));fr.cm=1;delete fr.chrome;}});return d;}}catch(e){}return starterDoc();}
window.uiNewDoc = ()=>JSON.stringify(starterDoc());
window.uiPreviewHTML = function(f){
 const d=parse(f);const out=d.frames.map(fr=>{const b=frameBox(fr),sc=Math.min(1,(fr.device==='windows'?560:300)/fr.w);
  return `<div style="flex:none"><svg width="${(b.w+20)*sc}" height="${(b.h+20)*sc}" viewBox="${b.x-10} ${b.y-10} ${b.w+20} ${b.h+20}">${DEFS}${renderFrame(fr,null)}</svg></div>`;}).join('');
 return `<div class="uie-pv">${out}</div>`;
};
function svgOf(fr){const b=frameBox(fr),bz=bzOf(fr);return {w:fr.w+bz*2,h:fr.h+bz*2,svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${(fr.w+bz*2)*2}" height="${(fr.h+bz*2)*2}" viewBox="${-bz} ${-bz} ${fr.w+bz*2} ${fr.h+bz*2}">${DEFS}${renderFrame({...fr,x:0,y:0},null,{bare:true})}</svg>`};}
function dl(name,blob){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);}
function pngOf(fr,name){const o=svgOf(fr),img=new Image();img.onload=()=>{const c=document.createElement('canvas');c.width=o.w*2;c.height=o.h*2;c.getContext('2d').drawImage(img,0,0,c.width,c.height);c.toBlob(b=>dl(name+'.png',b));};img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(o.svg);}
window.uiExportAll = function(f){const d=parse(f);d.frames.forEach((fr,i)=>setTimeout(()=>pngOf(fr,(f.name||'design').replace(/\.ui$/,'')+'-'+(fr.name||'frame').replace(/\W+/g,'_')),i*400));};

window.uiEditorMount = function(body,f){
 if(body._uieClean)body._uieClean();const _rm=[],_on=(t,ev,fn,o)=>{t.addEventListener(ev,fn,o);_rm.push(()=>t.removeEventListener(ev,fn,o));};body._uieClean=()=>{_rm.splice(0).forEach(r=>r());body._uieClean=null;};
 const doc=parse(f);let st={sel:[],fid:doc.frames[0]&&doc.frames[0].id,panel:'',tab:'add',vx:40,vy:60,k:.8,hand:false},hist=[],fut=[],lastKey='',lastT=0,clip=null,snap=true;
 body._uiState=doc;
 body.innerHTML=`<div class="uie"><div class="uie-bar" id="uie-bar"></div><div class="uie-main"><div class="uie-cv"><svg id="uie-svg"></svg><div class="uie-zoom"><button class="uie-b" data-z="-">−</button><span id="uie-zp" style="min-width:38px;text-align:center"></span><button class="uie-b" data-z="+">+</button><button class="uie-b" data-z="fit">Fit</button></div><div class="uie-fb" id="uie-fb"></div></div><div class="uie-drawer" id="uie-dr"></div><div class="uie-rail" id="uie-rail"></div></div></div>`;
 const $=s=>body.querySelector(s),svg=$('#uie-svg'),DR=$('#uie-dr');
 const fr=()=>doc.frames.find(x=>x.id===st.fid),els=()=>fr()?fr().els:[],byId=id=>els().find(e=>e.id===id),selEls=()=>st.sel.map(byId).filter(Boolean);
 function snapshot(key){const n=Date.now();if(key&&key===lastKey&&n-lastT<700){lastT=n;return;}hist.push(JSON.stringify(doc));if(hist.length>80)hist.shift();fut=[];lastKey=key||'';lastT=n;}
 function restore(j){const d=JSON.parse(j);doc.frames=d.frames;if(!fr())st.fid=doc.frames[0]&&doc.frames[0].id;st.sel=st.sel.filter(byId);all();}
 const undo=()=>{if(!hist.length)return;fut.push(JSON.stringify(doc));restore(hist.pop());},redo=()=>{if(!fut.length)return;hist.push(JSON.stringify(doc));restore(fut.pop());};
 const coarse=matchMedia('(pointer:coarse)').matches;
 const IL=n=>`<svg viewBox="0 0 24 24"><path d="${IC[n]}"/></svg>`,IP=p=>`<svg viewBox="0 0 24 24"><path d="${p}"/></svg>`;
 const ARW='M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l3 3';
 function setView(){const g=svg.querySelector('#uie-root');if(g)g.setAttribute('transform',`translate(${st.vx} ${st.vy}) scale(${st.k})`);$('#uie-zp').textContent=Math.round(st.k*100)+'%';}
 function mvHandle(cx,cy,tag){const r=(coarse?19:14)/st.k;return `<g data-h="${tag}" style="cursor:move"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#1A73E8" stroke="#fff" stroke-width="${2/st.k}"/><path d="${ARW}" transform="translate(${cx-r*.6} ${cy-r*.6}) scale(${r*1.2/24})" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>`;}
 function drawCanvas(){
  let s=DEFS+`<g id="uie-root" transform="translate(${st.vx} ${st.vy}) scale(${st.k})">`+doc.frames.map(x=>renderFrame(x,st.fid)).join('');const F=fr(),k=st.k;
  if(F){const es=selEls();
   if(es.length){const x1=Math.min(...es.map(e=>e.x)),y1=Math.min(...es.map(e=>e.y)),x2=Math.max(...es.map(e=>e.x+e.w)),y2=Math.max(...es.map(e=>e.y+Math.max(e.h,e.t==='line'?4:e.t==='text'?e.fs*1.3:0))),hs=(coarse?16:9)/k,ox=F.x,oy=F.y;
    s+=`<rect x="${ox+x1}" y="${oy+y1}" width="${x2-x1}" height="${y2-y1}" fill="none" stroke="#1A73E8" stroke-width="${1.5/k}" pointer-events="none"/>`;
    const hy=oy+y1-(coarse?34:28)/k,hx=ox+(x1+x2)/2;s+=`<line x1="${hx}" y1="${hy}" x2="${hx}" y2="${oy+y1}" stroke="#1A73E8" stroke-width="${1.5/k}" pointer-events="none"/>`+mvHandle(hx,hy,'move');
    if(es.length===1)[[x1,y1,'nw'],[x2,y1,'ne'],[x1,y2,'sw'],[x2,y2,'se'],[(x1+x2)/2,y1,'n'],[(x1+x2)/2,y2,'s'],[x1,(y1+y2)/2,'w'],[x2,(y1+y2)/2,'e']].forEach(h=>{s+=`<rect data-h="${h[2]}" x="${ox+h[0]-hs/2}" y="${oy+h[1]-hs/2}" width="${hs}" height="${hs}" rx="${hs/4}" fill="#fff" stroke="#1A73E8" stroke-width="${1.5/k}"/>`;});
   }else s+=mvHandle(F.x+F.w-24/k,F.y-(coarse?30:24)/k,'fmove');}
  svg.innerHTML=s+'</g>';$('#uie-zp').textContent=Math.round(k*100)+'%';
 }
 function drawBar(){$('#uie-bar').innerHTML=`<button class="uie-b" data-a="undo" ${hist.length?'':'disabled'}>↶ Undo</button><button class="uie-b" data-a="redo" ${fut.length?'':'disabled'}>↷ Redo</button><span class="uie-sep"></span><button class="uie-b" data-a="nf-android">+ Android</button><button class="uie-b" data-a="nf-ios">+ iOS</button><button class="uie-b" data-a="nf-windows">+ Windows</button><button class="uie-b uie-aib2" data-a="aigen"><svg viewBox="0 0 24 24" width="14" height="14" style="width:14px;height:14px;flex:none;vertical-align:-2px;margin-right:4px" fill="currentColor"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9zM5 15l.6 1.7 1.7.6-1.7.6L5 19.6l-.6-1.7L2.7 17.3l1.7-.6z"/></svg>AI Generate UI</button><span class="uie-sep"></span><button class="uie-b ${snap?'on':''}" data-a="snap">Snap</button><button class="uie-b" data-a="png">Export PNG</button><button class="uie-b" data-a="svgx">Export SVG</button>`;}
 function drawRail(){const b=(a,ic,l,on)=>`<button class="uie-rb ${on?'on':''}" ${a}>${ic}${l}</button>`;
  $('#uie-rail').innerHTML=b('data-tool="select"',IP('M5 3l14 8-6 2-2 6z'),'Select',!st.hand)+b('data-tool="hand"',IP('M8 13V5a1.5 1.5 0 0 1 3 0v6M11 11V3.5a1.5 1.5 0 0 1 3 0V11M14 11V5a1.5 1.5 0 0 1 3 0v8c0 4-2 7-6 7-3 0-4-1.5-6-4l-1.5-2.5a1.5 1.5 0 0 1 2.5-1.5L8 14'),'Pan',st.hand)+'<span class="uie-sep" style="height:1px;width:auto;align-self:auto;margin:2px 4px"></span>'+b('data-panel="add"',IL('plus'),'Add',st.panel==='add')+b('data-panel="layers"',IP('M12 2l10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5'),'Layers',st.panel==='layers')+b('data-panel="props"',IP('M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6'),'Style',st.panel==='props');}
 function drawFB(){const fb=$('#uie-fb'),b=(a,l,c)=>`<button class="uie-b ${c||''}" ${a}>${l}</button>`;
  fb.innerHTML=st.sel.length?b('data-a="dup"','Duplicate')+b('data-a="front"','Front')+b('data-a="back"','Back')+b('data-panel="props"','Style')+b('data-a="del"','Delete','red'):(fr()?b('data-panel="props"','Frame style')+b('data-a="fdup"','Duplicate frame')+b('data-a="fdel"','Delete frame','red'):'');}
 function fld(l,k,v,type,extra){return `<div class="uie-row"><label>${l}</label><input data-k="${k}" type="${type||'text'}" value="${esc(v==null?'':v)}" ${extra||''}></div>`;}
 function colorFld(l,k,v){return `<div class="uie-row"><label>${l}</label><input type="color" data-k="${k}" value="${/^#[0-9a-f]{6}$/i.test(v||'')?v:'#ffffff'}"><input data-k="${k}" value="${esc(v||'')}" placeholder="none"></div><div class="uie-sw">${PAL.map(c=>`<i data-sw="${k}" data-c="${c}" style="background:${c}"></i>`).join('')}</div>`;}
 const alignHtml=()=>`<div class="uie-h">Align to frame</div><div class="uie-row" style="flex-wrap:wrap">${['left','hcenter','right','top','vmiddle','bottom'].map(a=>`<button class="uie-b" data-al="${a}">${{left:'⇤ Left',hcenter:'↔ Center',right:'⇥ Right',top:'⤒ Top',vmiddle:'↕ Middle',bottom:'⤓ Bottom'}[a]}</button>`).join('')}</div>`;
 function addHtml(){return mockHtml()+`<div class="uie-h">Basics</div><div class="uie-grid">${['rect:square','ellipse:globe','text:edit','line:minus','image:image','icon:star'].map(p=>{const[a,b]=p.split(':');return `<div class="uie-it" data-add="${a}">${IL(b)}${NAMES[a]}</div>`;}).join('')}</div><div class="uie-h">Components</div><div class="uie-grid">${[['button','play'],['input','edit'],['card','square'],['switch','check'],['checkbox','check'],['chip','bookmark'],['avatar','user'],['appbar','menu'],['bottomnav','grid'],['fab','plus'],['searchbar','search'],['tabs','menu'],['listitem','list'],['dropdown','chevron-down'],['textarea','edit'],['slider','minus'],['progress','minus'],['badge','bell'],['rating','star'],['statcard','grid'],['dialog','info'],['sheet','download'],['toast','info']].map(p=>`<div class="uie-it" data-add="${p[0]}">${IL(p[1]==='list'?'menu':p[1])}${NAMES[p[0]]}</div>`).join('')}</div><div class="uie-h">AI / Chat</div><div class="uie-grid">${[['bubble','chat'],['chatbar','send'],['typing','more']].map(p=>`<div class="uie-it" data-add="${p[0]}">${IL(p[1])}${NAMES[p[0]]}</div>`).join('')}</div><div class="uie-h">Screen templates</div><div class="uie-grid">${Object.keys(TPL).map(n=>`<div class="uie-it" data-tpl="${n}">${IL('file')}${n}</div>`).join('')}</div><div class="uie-h">Icons</div><div class="uie-grid">${Object.keys(IC).map(n=>`<div class="uie-it" data-ic="${n}">${IL(n)}</div>`).join('')}</div>`;}
 function layersHtml(){return `<div class="uie-h">Frames</div>${doc.frames.map(x=>`<div class="uie-ly ${x.id===st.fid&&!st.sel.length?'on':''}" data-fsel="${x.id}"><span>▣ ${esc(x.name)}</span></div>`).join('')}<div class="uie-h">Layers · ${esc(fr()?fr().name:'')}</div>`+els().slice().reverse().map(e=>`<div class="uie-ly ${st.sel.includes(e.id)?'on':''}" data-lsel="${e.id}"><span>${esc(e.name||e.t)}</span><b data-lup="${e.id}">▲</b><b data-ldn="${e.id}">▼</b><b data-vis="${e.id}" style="opacity:${e.hidden?.35:1}">◉</b><b data-ldel="${e.id}">🗑</b></div>`).join('');}
 function propsHtml(){const F=fr(),es=selEls();let h='';if(!F)return 'No frame';
  if(!es.length){const D=DEV[F.device];h=`<div class="uie-h">Frame</div>${fld('Name','name',F.name)}<div class="uie-row"><label>Device</label><select data-k="device">${Object.keys(DEV).map(d=>`<option value="${d}" ${F.device===d?'selected':''}>${DEV[d].label}</option>`).join('')}</select></div><div class="uie-row"><label>Size</label><select data-preset="1"><option>Preset…</option>${D.presets.map((p,i)=>`<option value="${i}">${p[0]}</option>`).join('')}</select></div><div class="uie-row"><label>W × H</label><input data-k="w" type="number" value="${F.w}"><input data-k="h" type="number" value="${F.h}"></div>${fld('Corner','rad',F.rad!=null?F.rad:D.r,'number')}${colorFld('Background','bg',F.bg)}<div class="uie-row"><label>Bezel</label><input type="checkbox" data-k="bezel" ${F.bezel!==false&&F.device!=='windows'?'checked':''} style="flex:0 0 auto;width:auto"> <span>phone body outline</span></div><div class="uie-row"><button class="uie-b" data-a="chrome">Reset status/nav bars</button></div><div class="uie-row"><button class="uie-b" data-a="fdup">Duplicate frame</button><button class="uie-b red" data-a="fdel" ${doc.frames.length>1?'':'disabled'}>Delete frame</button></div>`;}
  else if(es.length>1)h=`<div class="uie-h">${es.length} selected</div><div class="uie-row"><button class="uie-b" data-a="dup">Duplicate</button><button class="uie-b red" data-a="del">Delete</button></div>`+alignHtml();
  else{const e=es[0],T=['text','button','input','chip','avatar','appbar','tbar','bubble','chatbar','searchbar','badge','listitem','dialog','toast','statcard','textarea','dropdown'],FS=['text','button','input','chip','avatar','appbar','bubble','chatbar','searchbar','badge','listitem','dialog','toast','statcard','textarea','dropdown','tabs'];
   h=`<div class="uie-h">${esc(NAMES[e.t]||e.t)}</div>${fld('Name','name',e.name)}<div class="uie-row"><label>X Y</label><input data-k="x" type="number" value="${Math.round(e.x)}"><input data-k="y" type="number" value="${Math.round(e.y)}"></div><div class="uie-row"><label>W H</label><input data-k="w" type="number" value="${Math.round(e.w)}"><input data-k="h" type="number" value="${Math.round(e.h)}"></div>`;
   if(T.includes(e.t))h+=`<div class="uie-row"><label>Text</label><textarea data-k="text" rows="2">${esc(e.text)}</textarea></div>`;
   if(['listitem','dialog','statcard'].includes(e.t))h+=`<div class="uie-row"><label>Subtext</label><textarea data-k="sub" rows="2">${esc(e.sub)}</textarea></div>`;if(['tabs'].includes(e.t))h+=fld('Tabs','items',e.items)+fld('Active','act',e.act,'number');if(['progress','slider','rating'].includes(e.t))h+=fld('Value','val',e.val,'number');if(FS.includes(e.t))h+=fld('Font','fs',e.fs,'number')+(e.t==='text'?`<div class="uie-row"><label>Weight</label><select data-k="fw">${[300,400,500,600,700,800].map(w=>`<option ${+e.fw===w?'selected':''}>${w}</option>`).join('')}</select></div><div class="uie-row"><label>Align</label><select data-k="align">${['left','center','right'].map(a=>`<option ${e.align===a?'selected':''}>${a}</option>`).join('')}</select></div>`:'');
   if(['rect','ellipse','button','input','card','chip','avatar','image','appbar','bottomnav','switch','checkbox','fab','hbar','notch','tbar','bubble','chatbar','typing','searchbar','progress','slider','badge','listitem','dialog','sheet','toast','statcard','textarea','dropdown'].includes(e.t))h+=colorFld('Fill','fill',e.fill);
   if(['rect','ellipse','card','input','button','line','textarea','dropdown'].includes(e.t))h+=colorFld('Stroke','stroke',e.stroke)+fld('Stroke W','sw',e.sw,'number','step=".5"');
   if(['text','icon','button','input','chip','avatar','appbar','bottomnav','fab','sbar','tbar','bubble','chatbar','typing','searchbar','tabs','badge','listitem','dialog','toast','rating','statcard','textarea','dropdown'].includes(e.t))h+=colorFld(e.t==='text'?'Color':'Content','color',e.color);
   if(['rect','card','button','input','chip','image','bubble','chatbar','searchbar','dialog','sheet','toast','statcard','textarea','dropdown'].includes(e.t))h+=fld('Radius','r',e.r,'number');
   if(['switch','checkbox'].includes(e.t))h+=`<div class="uie-row"><label>On</label><input type="checkbox" data-k="on" ${e.on?'checked':''} style="flex:0 0 auto;width:auto"></div>`;
   if(['rect','ellipse','card','appbar','fab','dialog','sheet','statcard'].includes(e.t))h+=`<div class="uie-row"><label>Shadow</label><input type="checkbox" data-k="shadow" ${e.shadow?'checked':''} style="flex:0 0 auto;width:auto"></div>`;
   if(['icon','fab'].includes(e.t))h+=`<div class="uie-h">Icon</div><div class="uie-grid">${Object.keys(IC).map(n=>`<div class="uie-it" data-seticon="${n}" style="${e.icon===n?'border-color:var(--purple);color:var(--purple)':''}">${IL(n)}</div>`).join('')}</div>`;
   if(e.t==='bottomnav')h+=fld('Icons','items',e.items)+fld('Active','act',e.act,'number');
   if(e.t==='image')h+=imgProps(e);h+=fld('Opacity','op',e.op,'number','step=".1" min="0" max="1"')+`<div class="uie-row"><button class="uie-b" data-a="front">Front</button><button class="uie-b" data-a="back">Back</button></div>`+alignHtml()+`<div class="uie-row"><button class="uie-b" data-a="dup">Duplicate</button><button class="uie-b red" data-a="del">Delete</button></div>`;}
  return h;}
 function drawDrawer(){if(!st.panel){DR.classList.remove('show');return;}DR.classList.add('show');
  DR.innerHTML=`<div class="uie-dh"><span>${{add:'Add',layers:'Layers',props:'Style'}[st.panel]}</span><button class="uie-b" data-panel="">✕</button></div><div class="uie-scroll">${st.panel==='add'?addHtml():st.panel==='layers'?layersHtml():propsHtml()}</div>`;}
 function all(){drawBar();drawRail();drawFB();drawDrawer();drawCanvas();}
 function addEl(t,o){const F=fr();if(!F)return;snapshot();const e=mk(t,o),D=DEV[F.device];e.x=Math.round((F.w-e.w)/2);e.y=Math.round(D.top+40+(F.els.length%8)*14);
  if(t==='appbar'){e.x=0;e.y=D.top;e.w=F.w;}if(t==='bottomnav'){e.x=0;e.w=F.w;e.y=F.h-D.bot-e.h;}if(t==='chatbar'){e.x=12;e.w=F.w-24;e.y=F.h-D.bot-e.h-12;}if(t==='sheet'){e.x=0;e.w=F.w;e.y=F.h-D.bot-e.h+D.bot;}if(t==='tabs'||t==='searchbar'){e.x=16;e.w=F.w-32;}if(t==='bubble')e.h=Math.round(wrapText(e.text,e.w-28,e.fs).length*e.fs*1.35+22);F.els.push(e);st.sel=[e.id];all();}
 const set=(k,v)=>selEls().forEach(e=>{e[k]=v;});
 function frameSet(k,v){const F=fr();if(!F)return;F[k]=v;if(k==='bg'){const c=lum(v)<.45?'#FFFFFF':'#202124';F.els.forEach(e=>{if(['sbar','hbar','tbar'].includes(e.t)){if(e.color)e.color=c;if(e.t==='hbar')e.fill=c;if(e.t==='tbar')e.fill=lum(v)<.45?'#202020':'#F3F3F3';}});}}
 function applyChrome(F){F.els=F.els.filter(e=>!CH.includes(e.t)).concat(chromeEls(F));}
 function dup(){const F=fr();if(!F||!st.sel.length)return;snapshot();const n=selEls().map(e=>{const c=JSON.parse(JSON.stringify(e));c.id=uid();c.x+=16;c.y+=16;return c;});F.els.push(...n);st.sel=n.map(e=>e.id);all();}
 function del(){const F=fr();if(!F||!st.sel.length)return;snapshot();F.els=F.els.filter(e=>!st.sel.includes(e.id));st.sel=[];all();}

 function aiGen(){const F=fr(),cv=$('.uie-cv');if(!F||body._ai||!cv)return;
  const bx=document.createElement('div');bx.className='uie-aip';
  bx.innerHTML='<div class="uie-aipb"><b><svg viewBox="0 0 24 24" width="14" height="14" style="width:14px;height:14px;flex:none;vertical-align:-2px;margin-right:4px" fill="currentColor"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9zM5 15l.6 1.7 1.7.6-1.7.6L5 19.6l-.6-1.7L2.7 17.3l1.7-.6z"/></svg>AI Generate UI</b><div class="uie-aim"><button class="uie-b on" data-m="new">New design</button><button class="uie-b" data-m="edit">Customise current</button></div><input placeholder="e.g. AI chat app, dashboard, settings…" maxlength="300"><div><button class="uie-b" data-x="0">Cancel</button><button class="uie-b on" data-x="1">Generate</button></div></div>';
  cv.appendChild(bx);const inp=bx.querySelector('input');let md='new';const go=()=>{const v=inp.value;bx.remove();md==='edit'?aiEdit(v):aiRun(v);};inp.focus();
  bx.addEventListener('click',e=>{const mb=e.target.closest('[data-m]');if(mb){md=mb.dataset.m;bx.querySelectorAll('[data-m]').forEach(b=>b.classList.toggle('on',b===mb));inp.placeholder=md==='edit'?'e.g. make the button red, add a logout icon…':'e.g. AI chat app, dashboard, settings…';inp.focus();return;}const x=e.target.closest('[data-x]');if(x)x.dataset.x==='1'?go():bx.remove();});
  inp.addEventListener('keydown',e=>{if(e.key==='Enter')go();});}
 async function aiEdit(q){const F=fr(),cv=$('.uie-cv');if(!F||body._ai||!cv||!q.trim())return;body._ai=1;body.classList.add('uie-ailock');
  const ov=document.createElement('div');ov.className='uie-ai';const th=document.createElement('div');th.className='uie-aith';th.textContent='AI agent is editing…';ov.appendChild(th);cv.appendChild(ov);
  const T=Object.keys(DEF).filter(t=>!CH.includes(t)),cur=F.els.filter(e=>!CH.includes(e.t)).map(e=>{const o={};for(const k in e)if(!['name','op','hidden','src'].includes(k)&&e[k]!==''&&e[k]!=null)o[k]=typeof e[k]==='number'?Math.round(e[k]):e[k];return o;});
  const ins='You edit an existing UI screen ('+F.w+'x'+F.h+'). Current elements JSON: '+JSON.stringify(cur)+'\nUser request: "'+q+'"\nApply ONLY exactly what the user asked. Do NOT change, move, restyle, add or delete anything else. Return ONLY raw JSON: {"ops":[...]} using minimal ops: {"op":"update","id":ID,...changed props only} | {"op":"add","t":TYPE,"x":n,"y":n,"w":n,"h":n,...props} | {"op":"delete","id":ID}. TYPES: '+T.join(',')+'. icon names: '+Object.keys(IC).join(',')+'. Colors as #hex.';
  try{const raw=await callGroqAI('ui_edit',ins,''),m=raw.match(/\{[\s\S]*\}/),ops=m&&JSON.parse(m[0]).ops;if(!Array.isArray(ops)||!ops.length)throw 0;snapshot();
   const C=v=>/^#[0-9a-f]{3,8}$/i.test(v||''),ok=(k,v)=>['x','y','w','h','fs','fw','r','val','act','sw'].includes(k)?isFinite(+v):['fill','color','stroke','acc'].includes(k)?C(v):k==='icon'?!!IC[v]:['text','sub','items','align'].includes(k)?typeof v==='string':k==='on'?typeof v==='boolean':false,touched=[];
   ops.slice(0,30).forEach(o=>{if(!o)return;if(o.op==='delete'){F.els=F.els.filter(e=>e.id!==o.id||CH.includes(e.t));}
    else if(o.op==='update'){const e=F.els.find(e=>e.id===o.id);if(!e||CH.includes(e.t))return;for(const k in o)if(ok(k,o[k]))e[k]=['x','y','w','h','fs','fw','r','val','act','sw'].includes(k)?+o[k]:o[k];touched.push(e.id);}
    else if(o.op==='add'&&T.includes(o.t)){const p={};for(const k in o)if(ok(k,o[k]))p[k]=typeof DEF[o.t][k]==='number'||['x','y','w','h'].includes(k)?+o[k]:o[k];const e=mk(o.t,p);F.els.push(e);touched.push(e.id);}});
   st.sel=touched;th.textContent='Done';}catch(_){th.textContent='Edit failed, try again';await new Promise(r=>setTimeout(r,1200));}
  ov.remove();body.classList.remove('uie-ailock');body._ai=0;all();}
 async function aiRun(q){const F=fr(),cv=$('.uie-cv');if(!F||body._ai||!cv)return;body._ai=1;q=(q||'').toLowerCase();
  snapshot();fit();st.sel=[];body.classList.add('uie-ailock');
  const base=F.els.filter(e=>CH.includes(e.t)),want=[],fin=new Map(),placed=new Set(),aligned=new Set();let k=1;
  F.els=base.slice();
  const ov=document.createElement('div');ov.className='uie-ai';let stop=0;
  const sb=document.createElement('button');sb.className='uie-b uie-ai-stop';sb.textContent='Skip ▸▸';sb.onclick=()=>{stop=1;};ov.appendChild(sb);
  const NS='http://www.w3.org/2000/svg',tsv=document.createElementNS(NS,'svg');tsv.setAttribute('class','uie-trs');ov.appendChild(tsv);
  const AG=['#111111','#E53935','#1E9E4A','#F9AB00'].map((c,i)=>{const d=document.createElement('div');d.className='uie-cur';d.style.transition='none';
   d.innerHTML='<svg viewBox="0 0 22 20" width="22" height="20"><path d="M1.5 1.5L20.5 10 1.5 18.5 5.5 10Z" fill="'+c+'" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';ov.appendChild(d);
   const ps=[.18,.38,.6,.85].map(op=>{const p=document.createElementNS(NS,'path');p.setAttribute('fill','none');p.setAttribute('stroke',c);p.setAttribute('stroke-width','2');p.setAttribute('stroke-dasharray','6 6');p.setAttribute('stroke-linecap','round');p.setAttribute('opacity',op);tsv.appendChild(p);return p;});
   const ag={d,ps,x:20,y:20+i*28,a:0,tr:[],m:null};d.style.transform='translate3d('+ag.x+'px,'+ag.y+'px,0)';return ag;});
  cv.appendChild(ov);drawCanvas();
  const th=document.createElement('div');th.className='uie-aith';th.textContent='AI agent is designing…';ov.appendChild(th);
  let gen;try{gen=await aiAgent(F,q);}catch(_){gen=aiBuild(F,q);}th.remove();want.push(...gen);k=Math.min(1,26/want.length);
  want.forEach(e=>fin.set(e.id,JSON.parse(JSON.stringify(e))));
  let dq=0;const draw=()=>{if(!dq)dq=requestAnimationFrame(()=>{dq=0;drawCanvas();});},sl=ms=>new Promise(r=>setTimeout(r,ms*k));
  const pt=e=>[st.vx+(F.x+e.x+e.w/2)*st.k,st.vy+(F.y+e.y+Math.max(e.h,12)/2)*st.k],ez=u=>u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2,TL=650;
  let raf=0,live=1;const tick=now=>{let busy=0;for(const ag of AG){const m=ag.m;if(m){const u=Math.min(1,(now-m.t0)/m.ms),v=ez(u),w=1-v,
     x=w*w*w*m.p[0]+3*w*w*v*m.p[2]+3*w*v*v*m.p[4]+v*v*v*m.p[6],y=w*w*w*m.p[1]+3*w*w*v*m.p[3]+3*w*v*v*m.p[5]+v*v*v*m.p[7],
     tx=3*w*w*(m.p[2]-m.p[0])+6*w*v*(m.p[4]-m.p[2])+3*v*v*(m.p[6]-m.p[4]),ty=3*w*w*(m.p[3]-m.p[1])+6*w*v*(m.p[5]-m.p[3])+3*v*v*(m.p[7]-m.p[5]);
     if(Math.abs(tx)+Math.abs(ty)>.01){let n=Math.atan2(ty,tx)*180/Math.PI;while(n-ag.a>180)n-=360;while(n-ag.a<-180)n+=360;ag.a+=(n-ag.a)*.18;}
     ag.x=x;ag.y=y;ag.tr.push([x,y,now]);ag.d.style.transform='translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0) rotate('+ag.a.toFixed(1)+'deg)';if(u>=1){ag.m=null;m.r();}}
    while(ag.tr.length&&now-ag.tr[0][2]>TL)ag.tr.shift();const T=ag.tr,n=T.length;if(n)busy=1;
    ag.ps.forEach((p,q)=>{const a=Math.floor(n*q/4),b=Math.min(n,Math.floor(n*(q+1)/4)+1);let s='';for(let z=a;z<b;z++)s+=(z===a?'M':'L')+T[z][0].toFixed(1)+' '+T[z][1].toFixed(1);p.setAttribute('d',s);});if(m)busy=1;}
   raf=live?requestAnimationFrame(tick):0;};raf=requestAnimationFrame(tick);
  const mv=(ag,e)=>new Promise(r=>{const[x,y]=pt(e),dx=x-ag.x,dy=y-ag.y,dist=Math.hypot(dx,dy);if(dist<2){ag.x=x;ag.y=y;return r();}
   const ms=Math.max(600,Math.min(1150,dist*2))*k,bn=(Math.random()<.5?-1:1)*dist*(.18+Math.random()*.17),nx=-dy/dist*bn,ny=dx/dist*bn;
   ag.m={t0:performance.now(),ms,r,p:[ag.x,ag.y,ag.x+dx*.3+nx,ag.y+dy*.3+ny,ag.x+dx*.7+nx*.6,ag.y+dy*.7+ny*.6,x,y]};});
  const role=t=>/^(appbar|bottomnav|line|tabs|chatbar|searchbar|fab|sheet|hbar|tbar|sbar|notch)$/.test(t)?0:/^(text|button|chip|badge|input|textarea|dropdown|checkbox)$/.test(t)?1:2,Q=[[],[],[]];
  want.forEach(e=>Q[role(e.t)].push(e));
  const build=async i=>{for(const o of Q[i]){if(stop)return;const f=fin.get(o.id),jx=(Math.random()-.5)*60,jy=(Math.random()-.5)*60;
    await mv(AG[i],{x:f.x+jx,y:f.y+jy,w:f.w,h:f.h});if(stop)return;
    o.x=f.x+jx;o.y=f.y+jy;o.op=.4;['fill','color','stroke'].forEach(p=>{if(o[p])o[p]='#DADCE0';});placed.add(o.id);F.els=want.filter(e=>placed.has(e.id)).concat(base);draw();
    await sl(110);await mv(AG[i],f);if(stop)return;o.x=f.x;o.y=f.y;aligned.add(o.id);draw();await sl(60);}};
  const styl=async()=>{for(const o of want){while(!aligned.has(o.id)&&!stop)await new Promise(r=>setTimeout(r,50));if(stop)return;await mv(AG[3],fin.get(o.id));if(stop)return;Object.assign(o,fin.get(o.id));draw();await sl(50);}};
  await Promise.all([build(0),build(1),build(2),styl()]);
  want.forEach(o=>Object.assign(o,fin.get(o.id)));F.els=want.concat(base);
  if(!stop)await new Promise(r=>setTimeout(r,350));
  live=0;cancelAnimationFrame(raf);AG.forEach(g=>{if(g.m)g.m.r();});cancelAnimationFrame(dq);ov.remove();body.classList.remove('uie-ailock');body._ai=0;all();}
 _on(body,'click',ev=>{
  const t=ev.target.closest('[data-a],[data-add],[data-tpl],[data-ic],[data-lsel],[data-fsel],[data-vis],[data-sw],[data-seticon],[data-al],[data-z],[data-panel],[data-tool],[data-lup],[data-ldn],[data-ldel]');if(!t||!body.contains(t))return;const D=t.dataset,F=fr();
  if(D.panel!==undefined){st.panel=(D.panel&&st.panel===D.panel)?'':D.panel;drawRail();drawDrawer();return;}
  if(D.tool){st.hand=D.tool==='hand';drawRail();return;}
  if(D.add){addEl(D.add);return;}if(D.ic){addEl('icon',{icon:D.ic});return;}
  if(D.tpl){if(!F)return;snapshot();F.els=F.els.filter(e=>CH.includes(e.t));F.els.unshift(...TPL[D.tpl](F));st.sel=[];all();return;}
  if(D.lup||D.ldn||D.ldel){const i=F.els.findIndex(e=>e.id===(D.lup||D.ldn||D.ldel));if(i<0)return;snapshot();if(D.ldel){F.els.splice(i,1);st.sel=st.sel.filter(x=>x!==D.ldel);}else{const j=D.lup?i+1:i-1;if(j>=0&&j<F.els.length){const e=F.els.splice(i,1)[0];F.els.splice(j,0,e);}}all();ev.stopPropagation();return;}
  if(D.vis){const e=byId(D.vis);if(e){snapshot();e.hidden=!e.hidden;all();}ev.stopPropagation();return;}
  if(D.lsel){st.sel=ev.shiftKey?(st.sel.includes(D.lsel)?st.sel.filter(i=>i!==D.lsel):[...st.sel,D.lsel]):[D.lsel];all();return;}
  if(D.fsel){st.fid=D.fsel;st.sel=[];all();return;}
  if(D.sw){snapshot('sw');if(st.sel.length)set(D.sw,D.c);else frameSet(D.sw,D.c);all();return;}
  if(D.seticon){snapshot();set('icon',D.seticon);all();return;}
  if(D.al){snapshot();selEls().forEach(e=>{const w=Math.max(e.w,0),h=Math.max(e.h,0);if(D.al==='left')e.x=0;if(D.al==='hcenter')e.x=Math.round((F.w-w)/2);if(D.al==='right')e.x=F.w-w;if(D.al==='top')e.y=0;if(D.al==='vmiddle')e.y=Math.round((F.h-h)/2);if(D.al==='bottom')e.y=F.h-h;});all();return;}
  if(D.z){if(D.z==='fit')fit();else zoomAt(D.z==='+'?1.2:1/1.2,svg.clientWidth/2,svg.clientHeight/2);return;}
  const a=D.a;
  if(a==='undo')undo();else if(a==='redo')redo();else if(a==='aigen')aiGen();
  else if(a&&a.startsWith('nf-')){snapshot();const last=doc.frames[doc.frames.length-1],nf=newFrame(a.slice(3),last?last.x+last.w+80:0,40);doc.frames.push(nf);starter(nf);st.fid=nf.id;st.sel=[];all();fit(1);}
  else if(a==='dup')dup();else if(a==='del')del();else if(a==='snap'){snap=!snap;drawBar();}
  else if(a==='front'||a==='back'){snapshot();selEls().forEach(e=>{const i=F.els.indexOf(e);F.els.splice(i,1);a==='front'?F.els.push(e):F.els.unshift(e);});all();}
  else if(a==='chrome'&&F){snapshot();applyChrome(F);all();}
  else if(a==='fdup'&&F){snapshot();const c=JSON.parse(JSON.stringify(F));c.id=uid();c.x=F.x+F.w+80;c.name=F.name+' copy';c.els.forEach(e=>e.id=uid());doc.frames.push(c);st.fid=c.id;all();}
  else if(a==='fdel'&&doc.frames.length>1){snapshot();doc.frames=doc.frames.filter(x=>x!==F);st.fid=doc.frames[0].id;st.sel=[];all();}
  else if(a==='png'){const T=F||doc.frames[0];pngOf(T,(T.name||'frame').replace(/\W+/g,'_'));}
  else if(a==='svgx'){const T=F||doc.frames[0];dl((T.name||'frame').replace(/\W+/g,'_')+'.svg',new Blob([svgOf(T).svg],{type:'image/svg+xml'}));}
 });
 _on(body,'input',ev=>{const t=ev.target;
  if(t.dataset.preset){const F=fr(),p=DEV[F.device].presets[+t.value];if(p){snapshot();F.w=p[1];F.h=p[2];applyChrome(F);all();}return;}
  const k=t.dataset.k;if(!k)return;const v=t.type==='checkbox'?t.checked:t.type==='number'?+t.value:t.value;
  if(t.type==='color'){const sib=t.parentNode.querySelector('input:not([type=color])');if(sib)sib.value=v;}
  snapshot(k+(st.sel[0]||st.fid));
  if(st.sel.length){set(k,v);selEls().forEach(e=>{if(e.t==='bubble'&&['text','w','fs'].includes(k))e.h=Math.round(wrapText(e.text,e.w-28,e.fs).length*e.fs*1.35+22);});}else if(k==='device'){const F=fr(),D=DEV[v];F.device=v;F.w=D.w;F.h=D.h;if(!F.els.some(e=>!CH.includes(e.t)))starter(F);else applyChrome(F);}else{frameSet(k,v);if(k==='name'&&fr().device==='windows')fr().els.forEach(e=>{if(e.t==='tbar')e.text=v;});}
  if(t.type==='checkbox'||t.tagName==='SELECT'||t.type==='color'&&false)drawDrawer();drawCanvas();if(k==='name')drawFB();
 });
 const pts=new Map();let drag=null,pinch=null;
 const toWorld=(cx,cy)=>{const r=svg.getBoundingClientRect();return {x:(cx-r.left-st.vx)/st.k,y:(cy-r.top-st.vy)/st.k};};
 function zoomAt(f,cx,cy){const nk=Math.min(4,Math.max(.05,st.k*f)),r=nk/st.k;st.vx=cx-(cx-st.vx)*r;st.vy=cy-(cy-st.vy)*r;st.k=nk;drawCanvas();}
 function fit(one){if(!doc.frames.length)return;const bs=((one===1&&fr())?[fr()]:doc.frames).map(frameBox),x1=Math.min(...bs.map(b=>b.x)),y1=Math.min(...bs.map(b=>b.y)),x2=Math.max(...bs.map(b=>b.x+b.w)),y2=Math.max(...bs.map(b=>b.y+b.h)),W=svg.clientWidth||600,H=svg.clientHeight||400;
  st.k=Math.min(2,Math.min((W-40)/(x2-x1),(H-110)/(y2-y1)));st.vx=(W-(x2-x1)*st.k)/2-x1*st.k;st.vy=(H-(y2-y1)*st.k)/2-y1*st.k+10;drawCanvas();}
 svg.addEventListener('pointerdown',ev=>{
  svg.setPointerCapture(ev.pointerId);pts.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});
  if(pts.size===2){const [a,b]=[...pts.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y),mx:(a.x+b.x)/2,my:(a.y+b.y)/2};drag=null;return;}
  const tg=ev.target,w=toWorld(ev.clientX,ev.clientY),hg=tg.closest('[data-h]'),fl=tg.closest('[data-flabel]'),eg=tg.closest('[data-id]'),fg=tg.closest('[data-fid]'),pan={m:'pan',sx:ev.clientX,sy:ev.clientY,vx:st.vx,vy:st.vy};
  if(st.hand){drag=pan;return;}
  if(hg){const h=hg.dataset.h,F=fr();snapshot();
   if(h==='move'){drag={m:'mv',w,o:selEls().map(e=>[e,e.x,e.y])};return;}
   if(h==='fmove'){drag={m:'fm',w,F,ox:F.x,oy:F.y};return;}
   const e=selEls()[0];drag={m:'rs',h,w,o:{x:e.x,y:e.y,w:e.w,h:e.h},e};return;}
  if(fl){const F=doc.frames.find(x=>x.id===fl.dataset.flabel);st.fid=F.id;st.sel=[];snapshot();drag={m:'fm',w,F,ox:F.x,oy:F.y};all();return;}
  if(eg){const fid=eg.closest('[data-fid]').dataset.fid;if(fid!==st.fid){st.fid=fid;st.sel=[];}const id=eg.dataset.id;
   if(ev.shiftKey)st.sel=st.sel.includes(id)?st.sel.filter(i=>i!==id):[...st.sel,id];else if(!st.sel.includes(id))st.sel=[id];
   snapshot();drag={m:'mv',w,o:selEls().map(e=>[e,e.x,e.y])};drawRail();drawFB();drawDrawer();drawCanvas();return;}
  if(fg){st.fid=fg.dataset.fid;st.sel=[];all();drag=pan;return;}
  st.sel=[];all();drag=pan;
 });
 svg.addEventListener('pointermove',ev=>{
  if(pts.has(ev.pointerId))pts.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});
  if(pinch&&pts.size===2){const [a,b]=[...pts.values()],d=Math.hypot(a.x-b.x,a.y-b.y),mx=(a.x+b.x)/2,my=(a.y+b.y)/2,r=svg.getBoundingClientRect();st.vx+=mx-pinch.mx;st.vy+=my-pinch.my;zoomAt(d/pinch.d,mx-r.left,my-r.top);pinch={d,mx,my};return;}
  if(!drag)return;const w=toWorld(ev.clientX,ev.clientY),dx=w.x-drag.w.x,dy=w.y-drag.w.y,sn=v=>snap?Math.round(v/4)*4:Math.round(v);
  if(drag.m==='pan'){st.vx=drag.vx+ev.clientX-drag.sx;st.vy=drag.vy+ev.clientY-drag.sy;setView();}
  else if(drag.m==='fm'){drag.F.x=Math.round(drag.ox+dx);drag.F.y=Math.round(drag.oy+dy);drawCanvas();}
  else if(drag.m==='mv'){drag.o.forEach(([e,x,y])=>{e.x=sn(x+dx);e.y=sn(y+dy);});drawCanvas();}
  else if(drag.m==='rs'){const o=drag.o,e=drag.e,h=drag.h;let x=o.x,y=o.y,W=o.w,H=o.h;if(h.includes('e'))W=o.w+dx;if(h.includes('s'))H=o.h+dy;if(h.includes('w')){x=o.x+dx;W=o.w-dx;}if(h.includes('n')){y=o.y+dy;H=o.h-dy;}
   if(e.t==='icon'||e.t==='avatar'||e.t==='fab'){const m=Math.max(W,H);W=H=m;}e.x=sn(x);e.y=sn(y);e.w=Math.max(4,sn(W));e.h=e.t==='line'?0:Math.max(4,sn(H));drawCanvas();}
 });
 const up=ev=>{pts.delete(ev.pointerId);if(pts.size<2)pinch=null;if(drag&&drag.m!=='pan'){drawDrawer();drawBar();}drag=null;};
 svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
 svg.addEventListener('dblclick',ev=>{const eg=ev.target.closest('[data-id]');if(!eg)return;const e=byId(eg.dataset.id);if(e&&'text' in e){const v=prompt('Edit text',e.text);if(v!=null){snapshot();e.text=v;all();}}});
 svg.addEventListener('wheel',ev=>{ev.preventDefault();const r=svg.getBoundingClientRect();if(ev.ctrlKey||ev.metaKey)zoomAt(ev.deltaY<0?1.1:1/1.1,ev.clientX-r.left,ev.clientY-r.top);else{st.vx-=ev.deltaX;st.vy-=ev.deltaY;setView();}},{passive:false});
 const key=ev=>{if(!document.body.contains(body)){document.removeEventListener('keydown',key);return;}
  if(/INPUT|TEXTAREA|SELECT/.test((ev.target||{}).tagName))return;const m=ev.ctrlKey||ev.metaKey,kk=ev.key.toLowerCase();
  if(m&&kk==='z'){ev.preventDefault();ev.shiftKey?redo():undo();}else if(m&&kk==='y'){ev.preventDefault();redo();}else if(m&&kk==='d'){ev.preventDefault();dup();}
  else if(m&&kk==='c'){clip=JSON.stringify(selEls());}
  else if(m&&kk==='v'&&clip){const F=fr();snapshot();const n=JSON.parse(clip).map(e=>{e.id=uid();e.x+=16;e.y+=16;return e;});F.els.push(...n);st.sel=n.map(e=>e.id);all();}
  else if(ev.key==='Delete'||ev.key==='Backspace'){if(st.sel.length){ev.preventDefault();del();}}
  else if(ev.key.startsWith('Arrow')&&st.sel.length){ev.preventDefault();snapshot('arrow');const s=ev.shiftKey?10:1;selEls().forEach(e=>{if(ev.key==='ArrowLeft')e.x-=s;if(ev.key==='ArrowRight')e.x+=s;if(ev.key==='ArrowUp')e.y-=s;if(ev.key==='ArrowDown')e.y+=s;});drawCanvas();drawDrawer();}
  else if(ev.key==='Escape'){st.sel=[];all();}};
  /* ---- custom image upload + device mockups ---- */
 function mockHtml(){const g=(a,ic,l)=>`<div class="uie-it" data-img="${a}">${IL(ic)}${l}</div>`;
  return `<div class="uie-h">Your images &amp; mockups</div><div class="uie-grid">${g('add','upload','Upload image')}${g('mock-android','image','Android mockup from image')}${g('mock-ios','image','iOS mockup from image')}${g('mock-windows','image','Windows mockup from image')}${g('blank-android','square','Blank Android')}${g('blank-ios','square','Blank iOS')}${g('blank-windows','square','Blank Windows')}</div>`;}
 function imgProps(e){return `<div class="uie-h">Image</div><div class="uie-row"><button class="uie-b" data-imgact="replace">Upload / replace</button><button class="uie-b" data-imgact="fill">Fill screen</button></div><div class="uie-row"><label>Fit</label><select data-k="fit"><option value="cover" ${e.fit!=='contain'?'selected':''}>Fill (crop)</option><option value="contain" ${e.fit==='contain'?'selected':''}>Fit (no crop)</option></select>${e.src?'<button class="uie-b red" data-imgact="clear">Remove</button>':''}</div>`;}
 function loadImg(file){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{URL.revokeObjectURL(u);res(i);};i.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('bad image'));};i.src=u;});}
 async function imgData(file){
  const im=await loadImg(file),iw=im.naturalWidth||im.width||512,ih=im.naturalHeight||im.height||512,alpha=/png|webp|gif|svg/.test(file.type);let m=1400,out='',w=iw,h=ih;
  for(let n=0;n<6;n++){const s=Math.min(1,m/Math.max(iw,ih));w=Math.max(1,Math.round(iw*s));h=Math.max(1,Math.round(ih*s));
   const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');if(!alpha){x.fillStyle='#fff';x.fillRect(0,0,w,h);}x.drawImage(im,0,0,w,h);
   out=c.toDataURL(alpha?'image/webp':'image/jpeg',.85);if(alpha&&out.indexOf('data:image/webp')!==0)out=c.toDataURL('image/png');
   if(out.length<260000)break;m=Math.round(m*.72);}
  if(out.length>420000)throw new Error('too big');return {src:out,w,h};}
 function pickImg(cb){const i=document.createElement('input');i.type='file';i.accept='image/*';i.onchange=async()=>{const f=i.files&&i.files[0];if(!f)return;if(!/^image\//.test(f.type)){showToast('Please choose an image file',true);return;}
  try{showToast('Processing image…');cb(await imgData(f),f);}catch(e){console.error(e);showToast('Could not use this image (too large or unreadable)',true);}};i.click();}
 function putImg(r,f,rep){const F=fr();if(!F)return;snapshot();
  if(rep){rep.src=r.src;all();return;}
  const sc=Math.min(1,(F.w*.8)/r.w,(F.h*.6)/r.h),w=Math.max(8,Math.round(r.w*sc)),h=Math.max(8,Math.round(r.h*sc));
  const n=mk('image',{src:r.src,w,h,fit:'cover',r:0,name:((f&&f.name)||'Image').slice(0,30),x:Math.round((F.w-w)/2),y:Math.round((F.h-h)/2)});F.els.push(n);st.sel=[n.id];all();}
 function mkMock(dev,r){snapshot();const last=doc.frames[doc.frames.length-1],nf=newFrame(dev,last?last.x+last.w+80:0,40,DEV[dev].label+' mockup');
  if(r)nf.els.push(mk('image',{src:r.src,x:0,y:0,w:nf.w,h:nf.h,fit:'cover',r:0,name:'Screenshot'}));
  nf.els.push(...chromeEls(nf));doc.frames.push(nf);st.fid=nf.id;st.sel=[];all();fit(1);}
 _on(body,'click',ev=>{const t=ev.target.closest('[data-img],[data-imgact]');if(!t||!body.contains(t))return;const a=t.dataset.img||t.dataset.imgact;
  if(a==='add')pickImg((r,f)=>putImg(r,f));
  else if(a.startsWith('mock-'))pickImg(r=>mkMock(a.slice(5),r));
  else if(a.startsWith('blank-'))mkMock(a.slice(6));
  else if(a==='replace'){const e=selEls()[0];if(e)pickImg(r=>putImg(r,null,e));}
  else if(a==='fill'){const e=selEls()[0],F=fr();if(e&&F){snapshot();e.x=0;e.y=0;e.w=F.w;e.h=F.h;e.r=0;e.fit='cover';const i=F.els.indexOf(e);F.els.splice(i,1);F.els.unshift(e);all();}}
  else if(a==='clear'){const e=selEls()[0];if(e){snapshot();delete e.src;all();}}
 });
 _on(document,'keydown',key);
 all();requestAnimationFrame(()=>requestAnimationFrame(()=>fit(matchMedia('(max-width:760px)').matches?1:0)));
};

window.uiSave = async function(fileId){
 const body=document.getElementById('file-view-body'),d=body&&body._uiState;if(!d){showToast('Nothing to save',true);return;}
 if(JSON.stringify(d).length>950000){showToast('Design is too large to save. Remove or shrink some images.',true);return;}
 try{await withRetry(()=>dbFS.collection('files').doc(fileId).set({uiJson:JSON.stringify(d),updatedAt:Date.now(),updatedBy:currentUser.uid},{merge:true}),8000,'Save');showToast('UI design saved');}
 catch(e){console.error(e);showToast('Could not save UI design'+(e&&e.message?': '+e.message:''),true);}
};
window.newUiFile = async function(){
 if(!currentProjectId){showToast('Open a project first',true);return;}
 const name=prompt('Name your UI design:','New Design.ui');if(!name)return;
 const rec={id:uid(),uploadedBy:currentUser.uid,projectId:currentProjectId,folderId:currentFolderId,name:name.toLowerCase().endsWith('.ui')?name:name+'.ui',type:'ui',ext:'ui',uiJson:window.uiNewDoc(),updatedAt:Date.now(),updatedBy:currentUser.uid};
 try{await withRetry(()=>dbFS.collection('files').doc(rec.id).set(rec,{merge:true}),8000,'Create');showToast('UI design created');openFileEdit(rec.id);}
 catch(e){console.error(e);showToast('Could not create UI design',true);}
};
})();
async function savePdfEdits(fileId){
  const area = document.getElementById('pdf-edit-area');
  if(!area) return;
  const html = area.innerHTML;
  const plainText = area.innerText || '';
  const { jsPDF } = window.jspdf;
  let base64;
  try{
    const doc = new jsPDF({unit:'pt', format:'a4'});
    const renderEl = document.createElement('div');
    renderEl.innerHTML = html || '&nbsp;';
    renderEl.style.cssText = 'width:520pt; font-family:Helvetica,Arial,sans-serif; font-size:12pt; line-height:1.5; color:#111; word-wrap:break-word;';
    renderEl.querySelectorAll('*').forEach(n=>{ n.style.maxWidth = '100%'; });
    document.body.appendChild(renderEl);
    await doc.html(renderEl, { x:36, y:36, width:520, windowWidth:800, autoPaging:'text' });
    document.body.removeChild(renderEl);
    base64 = doc.output('datauristring').split(',')[1];
  }catch(e){
    console.error('Formatted PDF render failed, falling back to plain text', e);
    const doc = new jsPDF();
    const lines = doc.splitTextToSize(plainText || ' ', 180);
    doc.text(lines, 15, 20);
    base64 = doc.output('datauristring').split(',')[1];
  }
  const pf = CACHE.files.find(x=>x.id===fileId);
  const pName = (pf && pf.name) || 'document.pdf';
  const pProjectId = (pf && pf.projectId) || currentProjectId;
  try{
    const cloud = await uploadBase64ToCloudinary(base64, pName, `pms/${pProjectId}`);
    if(pf && pf.cloudPublicId && pf.cloudPublicId !== cloud.publicId) deleteFromCloudinary(pf.cloudPublicId, pf.cloudResourceType);
    if(pf) pf.data = base64; // keep the freshly-saved bytes cached in memory for an instant re-preview
    await withRetry(()=>dbFS.collection('files').doc(fileId).set({cloudUrl: cloud.url, cloudPublicId: cloud.publicId, cloudResourceType: cloud.resourceType, editedHtml: html, pdfText: plainText, mimeType:'application/pdf', updatedAt: Date.now(), updatedBy: currentUser.uid}, {merge:true}), 8000, 'Save');
    showToast('PDF saved');
  }catch(e){
    console.error(e);
    showToast('Could not save PDF', true);
  }
}

const $ = id => document.getElementById(id);
const paths = {
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2 6 6 6',
  book:'M3 4h6q3 0 3 3v14q0-3-3-3H3ZM21 4h-6q-3 0-3 3v14q0-3 3-3h6Z',
  chart:'M3 3v18h18M8 16v-4m5 4V6m5 10V9',
  upload:'M4 15v5h16v-5M12 16V3m-5 5 5-5 5 5',
  arrow:'M4 12h16m-7-7 7 7-7 7',
  layers:'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  cpu:'M5 5h14v14H5ZM9 9h6v6H9ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  close:'M5 5l14 14M5 19 19 5',
  file:'M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6m-6 4h6',
  copy:'M9 9h12v12H9ZM5 15H3V3h12v2',
  spark:'M10 3q0 9 8 10-8 1-8 9-1-8-8-9 7-1 8-10ZM19 2v6m-3-3h6',
  check:'m5 12 4 4L20 5',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  down:'m6 9 6 6 6-6'
};
const icon = name => '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon));
const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
let docs = [], version = 0;
async function api(path, data){
  const options = data ? {method:'POST', headers:{'X-TrailDesk':'1'}, body:data} : {};
  if(data && !(data instanceof FormData)){
    options.headers['Content-Type']='application/json';
    options.body=JSON.stringify(data);
  }
  const res=await fetch('/api/'+path,options);
  if(!res.headers.get('content-type')?.includes('application/json')) throw Error('The server could not process this request.');
  const result=await res.json();
  if(!res.ok) throw Error(result.error);
  return result;
}
function error(e){ $('notice').hidden=false; $('notice').textContent=e.message; }
function page(name){
  document.querySelectorAll('[data-page]').forEach(b=>{
    b.classList.toggle('active',b.dataset.page===name);
    $(b.dataset.page).hidden=b.dataset.page!==name;
  });
  $('notice').hidden=true;
  window.scrollTo(0,0);
}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>page(b.dataset.page));
document.querySelector('.logo').onclick=()=>page('search');
const label = name => esc(name.replace(/\.(txt|docx|pdf)$/i,''));
async function refresh(scope='all'){
  docs=await api('library');
  $('count').textContent=docs.length;
  $('scope').replaceChildren(new Option('All documents','all'));
  if(docs.some(d=>!d.demo)) $('scope').add(new Option('My uploads','uploads'));
  $('docs').innerHTML='';
  docs.forEach(d=>{
    $('scope').add(new Option(d.name,d.name));
    const row=document.createElement('div');
    row.className='panel doc';
    row.innerHTML='<div class="fileicon">'+icon('file')+'</div><div class="grow"><b>'+esc(d.name)+'</b><small>'+(d.demo?'Demo':'Your upload')+' · '+d.count+' passage'+(d.count===1?'':'s')+'</small></div>';
    if(!d.demo){
      const remove=document.createElement('button');
      remove.textContent='Remove';
      remove.onclick=async()=>{
        if(!confirm('Remove this document from local memory?')) return;
        try{ await api('remove',{name:d.name}); await refresh(); resetSearch(); }catch(e){error(e)}
      };
      row.append(remove);
    }
    const b=document.createElement('button');
    b.innerHTML='Search '+icon('arrow');
    b.onclick=()=>{ $('scope').value=d.name; page('search'); resetSearch(); };
    row.append(b); $('docs').append(row);
  });
  $('scope').value=scope;
  examples();
}
function examples(){
  document.querySelector('.examples').hidden=$('scope').value!=='all';
}
function resetSearch(){
  examples();
  version++;
  $('query').value='';
  $('results').innerHTML='<div class="panel muted">Ask a question above to search this collection.</div>';
  $('query').focus();
}
function evidence(h,selected=[]){
  const block=document.createElement('div');
  block.className='extract';
  let rest=h.text;
  for(const sentence of selected){
    const at=rest.indexOf(sentence);
    if(at<0)continue;
    const m=document.createElement('mark');
    m.textContent=sentence;
    block.append(rest.slice(0,at),m);
    rest=rest.slice(at+sentence.length);
  }
  block.append(rest);
  return block;
}
function render(a){
  const best=a.hits[0];
  const review=a.review;
  if(!a.summary){
    $('results').innerHTML='<div class="panel empty"><h2>No close match found</h2><p>Try a more specific question, select another document or add a relevant policy.</p></div>';
    return;
  }
  $('results').innerHTML=`
    <article class="panel answer">
      <div class="line"><h3>${icon('spark')}${review?'Related passage only':'Policy summary'}</h3><button id="copy" ${review?'hidden':''}>${icon('copy')} Copy</button></div>
      ${review ? '<p class="warn">The match is weak. Check whether the policy answers your question or try a more specific search.</p>' : ''}
      <p class="answertext">${esc(a.summary)} <button id="cite" aria-label="View first source">[1]</button></p>
      <div class="meta"><span>${icon('check')} Extracted from source 1</span><span>${icon('clock')} ${a.ms} ms</span></div>
      <div class="sourcehead"><h3>Source passage</h3><small id="location"></small></div>
      <div id="excerpt"></div>
    </article>
    <aside class="panel"><h3>Matching passages <span class="num">${a.hits.length}</span></h3><div id="links"></div>
      <details><summary>How are matches scored?</summary><p>MiniLM compares meaning using cosine similarity. A higher score means closer wording or meaning. Below 0.38 we show no match. From 0.38 to below 0.55 we only offer a passage for review. It does not measure answer accuracy. FLAN-T5 helps select up to two adjacent sentences from the first match. Verify the passage before replying.</p></details>
    </aside>`;
  const select=i=>{
    const h=a.hits[i];
    [...$('links').children].forEach((button,j)=>button.setAttribute('aria-pressed',j===i));
    $('location').textContent='['+(i+1)+']  '+(h.file.toLowerCase().endsWith('.pdf')?'Page '+h.page+' · ':'')+'Passage '+h.number;
    $('excerpt').replaceChildren(evidence(h,i===0?a.selected:[]));
    const f=document.createElement('small');
    f.textContent=h.file+'  /  '+h.title;
    $('excerpt').append(f);
  };
  a.hits.forEach((h,i)=>{
    const b=document.createElement('button');
    b.innerHTML=`<span class="rank">${i+1}</span><div class="grow"><b>${esc(h.title)===label(h.file)?("Passage "+h.number):esc(h.title)}</b><small>${icon('file')}${label(h.file)}</small></div><span class="score">${h.score.toFixed(2)}</span>`;
    b.onclick=()=>{select(i); if(innerWidth<800)$('excerpt').scrollIntoView({block:'center'});};
    $('links').append(b);
  });
  select(0);
  $('cite').onclick=()=>{select(0);$('excerpt').scrollIntoView({block:'nearest'});};
  $('copy').onclick=async()=>{
    const btn=$('copy');
    try{
      await navigator.clipboard.writeText(a.summary+'\nSource: '+best.file+' — '+best.title+' ('+(best.file.toLowerCase().endsWith('.pdf')?'page '+best.page+', ':'')+'passage '+best.number+')');
      btn.innerHTML=icon('check')+'Copied';
    }catch{btn.textContent='Select text to copy';}
    setTimeout(()=>btn.innerHTML=icon('copy')+'Copy',1800);
  };
}
async function run(){
  if(!$('ask').reportValidity())return;
  const id=++version;
  $('notice').hidden=true;
  $('results').innerHTML='<div class="panel muted">Searching local documents…</div>';
  try{
    const a=await api('search',{query:$('query').value,scope:$('scope').value});
    if(id===version)render(a);
  }catch(e){if(id===version){$('results').innerHTML='';error(e)}}
}
$('ask').onsubmit=e=>{e.preventDefault();run()};
$('query').oninput=()=>{
  version++;
  $('notice').hidden=true;
  $('results').innerHTML='<div class="panel muted">Press Enter or choose Search to see matching passages.</div>';
};
$('scope').onchange=()=>{examples();if($('query').value.trim())run();else resetSearch()};
document.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{
  $('scope').value='all'; $('query').value=b.dataset.q;run();
});
$('upload').onclick=()=>{$('status').textContent='';$('modal').showModal()};
$('close').onclick=()=>$('modal').close();
async function upload(file){
  if(!file || $('file').disabled)return;
  $('file').disabled=true;
  $('status').textContent='Extracting text and indexing passages…';
  try{
    const data=new FormData();data.append('file',file);
    const result=await api('upload',data);
    await refresh(result.name);
    $('modal').close();page('search');resetSearch();
    $('results').textContent=result.name+' is ready to search. Indexed passages: '+result.count+'.';
  }catch(e){$('status').textContent=e.message}
  finally{$('file').value='';$('file').disabled=false}
}
$('file').onchange=()=>upload($('file').files[0]);
$('drop').ondragover=e=>e.preventDefault();
$('drop').ondrop=e=>{e.preventDefault();upload(e.dataTransfer.files[0])};
async function stats(){
  const m=await api('metrics');
  const stress=await api('stress');
  const fields=[[m.queries,'Test questions'],[(100*m['precision@1']).toFixed(0)+'%','Precision @ 1'],[(100*m['recall@3']).toFixed(0)+'%','Recall @ 3'],[m.median_ms+' ms','Median query time']];
  $('stats').innerHTML='<div class="grid">'+fields.map(([v,k])=>'<div class="panel"><small>'+k+'</small><h2>'+v+'</h2></div>').join('')+`</div>
  <div class="panel stress"><h2>Harder questions</h2>
  <p>For ${stress.challenge.total} indirect questions the right section came first ${stress.challenge.correct} times. On a separate set of ${stress.holdout.total} questions, ${stress.holdout.section} found the right section and ${stress.holdout.correct} extracts contained the required fact.</p>
  <p>Of ${stress.holdout_absent.total} missing answers on that separate set, the search declined ${stress.holdout_absent.correct}. A weak match still counts as a returned passage here. Check the source before replying.</p></div>
  <div class="panel"><h2>Does grounding help?</h2><p>We compared the generated draft and the final extract against a separately written reference for each question.</p>
  <table><thead><tr><th>Output</th><th>ROUGE-L</th><th>BLEU</th></tr></thead>
  <tbody><tr><td>FLAN-T5 draft</td><td>${m.draft_rougeL}</td><td>${m.draft_bleu}</td></tr>
  <tr><td>Source extract</td><td>${m.summary_rougeL}</td><td>${m.summary_bleu}</td></tr></tbody></table>
  <p>These scores measure text overlap. A good match may still miss an exception. Conditional perplexity on the references was ${m.conditional_ppl}.</p>
  <p>Each question has one labeled passage, so precision at three is capped at 33.3%. This small synthetic test does not predict live support accuracy.</p></div>`;
}
refresh().then(run).catch(error);stats().catch(error);

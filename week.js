// Week-specific page logic; mirrors server/fallback behavior from main.js but scoped to one section
(function(){
  const params = new URLSearchParams(location.search);
  const section = params.get('section') || 'Semana 1';

  const wTitle = document.getElementById('weekTitle');
  const wSection = document.getElementById('wSection');
  const wTotal = document.getElementById('wTotal');
  const wPDF = document.getElementById('wPDF');
  const wPNG = document.getElementById('wPNG');
  const wPrint = document.getElementById('wPrint');

  const wDrop = document.getElementById('wDrop');
  const wInput = document.getElementById('wInput');
  const wBrowse = document.getElementById('wBrowse');
  const wNotice = document.getElementById('wNotice');
  const wType = document.getElementById('wType');
  const wReload = document.getElementById('wReload');
  const wGrid = document.getElementById('wGrid');

  const viewerModal = document.getElementById('viewerModal');
  const viewerTitle = document.getElementById('viewerTitle');
  const viewerBody = document.getElementById('viewerBody');
  const viewerClose = document.getElementById('viewerClose');
  const viewerDownload = document.getElementById('viewerDownload');

  let serverAvailable = false;
  let allItems = [];

  wTitle.textContent = `📁 Evidencias: ${section}`;
  wSection.textContent = section;

  function blobToObjectURL(blob) { return URL.createObjectURL(blob); }

  async function detectServer() {
    try {
      const res = await fetch('/assets-list', { cache: 'no-store' });
      serverAvailable = res.ok;
    } catch { serverAvailable = false; }
  }
  async function serverList() {
    const res = await fetch('/assets-list', { cache: 'no-store' });
    const data = await res.json();
    return (data.items || []).filter(i => i.section === section);
  }
  async function serverUpload(files) {
    const fd = new FormData();
    fd.append('section', section);
    Array.from(files).forEach(f => fd.append('files', f));
    await fetch('/upload', { method: 'POST', body: fd });
  }
  async function serverDelete(name) {
    const url = `/asset?section=${encodeURIComponent(section)}&name=${encodeURIComponent(name)}`;
    await fetch(url, { method: 'DELETE' });
  }

  // Fallback: IndexedDB minimal
  const DB_NAME = 'portfolio_db_v1';
  const STORE = 'assets';
  let db;
  function openDB(){
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const os = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
          os.createIndex('section', 'section', { unique: false });
          os.createIndex('type', 'type', { unique: false });
          os.createIndex('lastModified', 'lastModified', { unique: false });
        }
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
    });
  }
  function tx(mode='readonly'){ return db.transaction(STORE, mode).objectStore(STORE); }
  function getAll(){ return new Promise((resolve,reject)=>{ const r=tx().getAll(); r.onsuccess=()=>resolve(r.result||[]); r.onerror=()=>reject(r.error); }); }
  function addAsset(a){ return new Promise((resolve,reject)=>{ const r=tx('readwrite').add(a); r.onsuccess=()=>resolve(); r.onerror=()=>reject(r.error); }); }
  function deleteAsset(id){ return new Promise((resolve,reject)=>{ const r=tx('readwrite').delete(id); r.onsuccess=()=>resolve(); r.onerror=()=>reject(r.error); }); }

  function render(items){
    const typeVal = wType.value || 'Todos';
    const filtered = items.filter(it => typeVal==='Todos' || it.type===typeVal);
    wTotal.textContent = String(items.length);
    wPDF.textContent = String(items.filter(i=>i.type==='application/pdf').length);
    wPNG.textContent = String(items.filter(i=>i.type==='image/png').length);

    wGrid.innerHTML = '';
    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'col-span-full text-center text-gray-500 py-8';
      empty.textContent = 'No hay archivos en esta semana.';
      wGrid.appendChild(empty);
      return;
    }

    filtered.sort((a,b)=>(b.lastModified||0)-(a.lastModified||0)).forEach(item => {
      const card = document.createElement('div');
      card.className = 'group relative rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden flex flex-col';
      const top = document.createElement('div');
      top.className = 'aspect-video bg-gray-100 flex items-center justify-center overflow-hidden';
      if (item.type==='image/png') {
        const img=document.createElement('img'); img.className='w-full h-full object-cover'; img.src=item.url||blobToObjectURL(item.blob); top.appendChild(img);
      } else {
        const d=document.createElement('div'); d.className='text-sm text-gray-600'; d.textContent='PDF'; top.appendChild(d);
      }
      const body=document.createElement('div'); body.className='p-3 flex-1 flex flex-col gap-1';
      const title=document.createElement('div'); title.className='font-medium text-gray-900 line-clamp-2'; title.textContent=item.name; body.appendChild(title);
      const meta=document.createElement('div'); meta.className='text-xs text-gray-500'; meta.textContent=`${item.type}`; body.appendChild(meta);
      const actions=document.createElement('div'); actions.className='mt-2 flex items-center gap-2';
      const view=document.createElement('button'); view.className='px-2 py-1 rounded-md bg-blue-600 text-white text-sm hover:bg-blue-700'; view.textContent='Ver';
      const dl=document.createElement('a'); dl.className='px-2 py-1 rounded-md border border-gray-300 text-sm hover:bg-gray-50'; dl.textContent='Descargar'; dl.download=item.name; dl.href=item.url||blobToObjectURL(item.blob);
      const del=document.createElement('button'); del.className='ml-auto px-2 py-1 rounded-md border border-red-200 text-red-700 text-sm hover:bg-red-50'; del.textContent='Eliminar';
      actions.appendChild(view); actions.appendChild(dl); actions.appendChild(del);
      body.appendChild(actions);
      card.appendChild(top); card.appendChild(body); wGrid.appendChild(card);
      view.addEventListener('click',()=>openViewer(item));
      del.addEventListener('click', async ()=>{ if(!confirm('¿Eliminar?')) return; if(serverAvailable&&item.url){ await serverDelete(item.name);} else if(typeof item.id!=='undefined'){ await deleteAsset(item.id);} await load(); });
    });
  }

  function openViewer(item){
    const url=item.url||blobToObjectURL(item.blob);
    viewerTitle.textContent=item.name; viewerBody.innerHTML='';
    if(item.type==='image/png'){ const img=document.createElement('img'); img.src=url; img.className='w-full h-full object-contain'; viewerBody.appendChild(img); }
    else { const iframe=document.createElement('iframe'); iframe.src=url; iframe.className='w-full h-full'; iframe.setAttribute('loading','lazy'); viewerBody.appendChild(iframe); }
    viewerDownload.href=url; viewerDownload.download=item.name;
    viewerModal.classList.remove('hidden'); viewerModal.classList.add('flex');
  }
  function closeViewer(){ viewerModal.classList.add('hidden'); viewerModal.classList.remove('flex'); viewerBody.innerHTML=''; }

  async function load(){
    if(serverAvailable){
      try{ allItems = await serverList(); } catch { allItems=[]; }
    } else {
      const items = await getAll();
      allItems = items.filter(i=>i.section===section);
    }
    render(allItems);
  }

  function wire(){
    wBrowse.addEventListener('click', ()=>wInput.click());
    wInput.addEventListener('change', async (e)=>{ const files=Array.from(e.target.files||[]).filter(f=>['application/pdf','image/png'].includes(f.type)); if(!files.length) return; if(serverAvailable) await serverUpload(files); else { for(const f of files){ const buf=await f.arrayBuffer(); await addAsset({ name:f.name, type:f.type, size:f.size, lastModified:f.lastModified||Date.now(), section, blob:new Blob([buf],{type:f.type}) }); } } await load(); });
    ;['dragenter','dragover'].forEach(ev=>wDrop.addEventListener(ev, (e)=>{ e.preventDefault(); e.stopPropagation(); wDrop.classList.add('ring-2','ring-blue-400'); }));
    ;['dragleave','drop'].forEach(ev=>wDrop.addEventListener(ev, (e)=>{ e.preventDefault(); e.stopPropagation(); wDrop.classList.remove('ring-2','ring-blue-400'); }));
    wDrop.addEventListener('drop', async (e)=>{ const dt=e.dataTransfer; const files=Array.from(dt?.files||[]).filter(f=>['application/pdf','image/png'].includes(f.type)); if(!files.length) return; if(serverAvailable) await serverUpload(files); else { for(const f of files){ const buf=await f.arrayBuffer(); await addAsset({ name:f.name, type:f.type, size:f.size, lastModified:f.lastModified||Date.now(), section, blob:new Blob([buf],{type:f.type}) }); } } await load(); });
    wType.addEventListener('change', ()=>render(allItems));
    wReload.addEventListener('click', load);
    viewerClose.addEventListener('click', closeViewer);
    viewerModal.addEventListener('click', (e)=>{ if(e.target===viewerModal) closeViewer(); });
    document.addEventListener('keydown', (e)=>{ if(e.key==='Escape'&&!viewerModal.classList.contains('hidden')) closeViewer(); });
    wPrint.addEventListener('click', ()=>window.print());
  }

  (async ()=>{
    await detectServer();
    if(!serverAvailable){ try{ await openDB(); } catch{} }
    if(!serverAvailable && wNotice){ wNotice.classList.remove('hidden'); wNotice.textContent='El servidor local no está activo. Se usará almacenamiento alternativo solo en este navegador.'; }
    wire();
    await load();
  })();
})();

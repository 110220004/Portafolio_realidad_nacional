// Minimal local portfolio manager for PDF/PNG using IndexedDB
// Data model: { id, name, type, size, lastModified, section, blob }

(function () {
	const DB_NAME = 'portfolio_db_v1';
	const STORE = 'assets';
	let db;
	let serverAvailable = false;
	let lastItems = [];

	// Elements
	const fileInput = document.getElementById('fileInput');
	const browseBtn = document.getElementById('browseBtn');
	const dropzone = document.getElementById('dropzone');
	const sectionSelect = document.getElementById('sectionSelect');
	const filterSection = document.getElementById('filterSection');
	const filterType = document.getElementById('filterType');
	const assetsGrid = document.getElementById('assetsGrid');
	const countInfo = document.getElementById('countInfo');
	const clearAllBtn = document.getElementById('clearAllBtn');
	const reloadBtn = document.getElementById('reloadBtn');

	const viewerModal = document.getElementById('viewerModal');
	const viewerTitle = document.getElementById('viewerTitle');
	const viewerBody = document.getElementById('viewerBody');
	const viewerClose = document.getElementById('viewerClose');
	const viewerDownload = document.getElementById('viewerDownload');

		// Proyecto Integrador elements
		const integradorDrop = document.getElementById('integradorDrop');
		const integradorInput = document.getElementById('integradorInput');
		const integradorBrowse = document.getElementById('integradorBrowse');
		const integradorList = document.getElementById('integradorList');
		const integradorRefresh = document.getElementById('integradorRefresh');
		const integradorNotice = document.getElementById('integradorNotice');

	// Extend main.js with weeks grid generation and stats + print action
	// After DB init and refresh methods are defined, wire extra UI similar to the reference site.
	(function enhanceUI(){
		const weeksGrid = document.getElementById('weeksGrid');
		const tpl = document.getElementById('weekCardTemplate');
		const statsTotal = document.getElementById('statsTotal');
		const statsPDF = document.getElementById('statsPDF');
		const statsPNG = document.getElementById('statsPNG');
		const statsWeeks = document.getElementById('statsWeeks');
		const printBtn = document.getElementById('printBtn');

		if (!weeksGrid || !tpl) return;

		function ensureWeeks() {
			weeksGrid.innerHTML = '';
			for (let i = 1; i <= 15; i++) {
				const node = tpl.content.cloneNode(true);
				const card = node.querySelector('div');
				card.dataset.week = `Semana ${i}`;
				card.querySelector('h3').textContent = `Semana ${i}`;
				const addBtn = card.querySelector('.week-add');
				const viewBtn = card.querySelector('.week-view');
				addBtn.addEventListener('click', () => {
					// Preselect section to this week and trigger file input
					const sectionSelect = document.getElementById('sectionSelect');
					sectionSelect.value = `Semana ${i}`;
					const fileInput = document.getElementById('fileInput');
					fileInput.click();
				});
				viewBtn.addEventListener('click', () => {
					// Open dedicated week page in a new tab
					const url = `week.html?section=${encodeURIComponent('Semana ' + i)}`;
					window.open(url, '_blank');
				});
				weeksGrid.appendChild(node);
			}
		}

		async function updateStats() {
			if (!window.indexedDB) return;
			try {
				// Re-open the DB used by the main module
				const req = indexedDB.open('portfolio_db_v1');
				req.onsuccess = () => {
					const db = req.result;
					const t = db.transaction('assets', 'readonly');
					const store = t.objectStore('assets');
					const getAll = store.getAll();
					getAll.onsuccess = () => {
						const items = getAll.result || [];
						statsTotal && (statsTotal.textContent = String(items.length));
						const pdf = items.filter(i => i.type === 'application/pdf').length;
						const png = items.filter(i => i.type === 'image/png').length;
						statsPDF && (statsPDF.textContent = String(pdf));
						statsPNG && (statsPNG.textContent = String(png));
						const weekSet = new Set(items.map(i => i.section).filter(s => /^Semana \d+$/.test(s || '')));
						statsWeeks && (statsWeeks.textContent = String(weekSet.size));
						// Update counts on each week card
						const counts = {};
						items.forEach(i => { counts[i.section] = (counts[i.section] || 0) + 1; });
						weeksGrid.querySelectorAll('[data-week]').forEach(card => {
							const w = card.getAttribute('data-week');
							const n = counts[w] || 0;
							const el = card.querySelector('.week-count');
							if (el) el.textContent = String(n);
						});
					};
				};
			} catch {}
		}

		ensureWeeks();
		updateStats();
		document.getElementById('reloadBtn')?.addEventListener('click', updateStats);
		document.getElementById('clearAllBtn')?.addEventListener('click', () => setTimeout(updateStats, 50));
		document.addEventListener('click', (e) => {
			if ((e.target)?.id === 'viewerClose') setTimeout(updateStats, 50);
		});
		document.addEventListener('portfolio:refreshed', updateStats);
		printBtn?.addEventListener('click', () => window.print());
	})();

	// Guards for pages without the UI (if user removes the section)
	if (!assetsGrid) return;

	// Open DB
	function openDB() {
		return new Promise((resolve, reject) => {
			const req = indexedDB.open(DB_NAME, 1);
			req.onupgradeneeded = (e) => {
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

		function tx(storeMode = 'readonly') {
		const t = db.transaction(STORE, storeMode);
		return t.objectStore(STORE);
	}

	function addAsset(asset) {
		return new Promise((resolve, reject) => {
			const r = tx('readwrite').add(asset);
			r.onsuccess = () => resolve(r.result);
			r.onerror = () => reject(r.error);
		});
	}

	function deleteAsset(id) {
		return new Promise((resolve, reject) => {
			const r = tx('readwrite').delete(id);
			r.onsuccess = () => resolve();
			r.onerror = () => reject(r.error);
		});
	}

	function clearAll() {
		return new Promise((resolve, reject) => {
			const r = tx('readwrite').clear();
			r.onsuccess = () => resolve();
			r.onerror = () => reject(r.error);
		});
	}

		function getAll() {
		return new Promise((resolve, reject) => {
			const r = tx('readonly').getAll();
			r.onsuccess = () => resolve(r.result || []);
			r.onerror = () => reject(r.error);
		});
	}

		// Server helpers
		async function detectServer() {
			try {
				const res = await fetch('/assets-list', { cache: 'no-store' });
				serverAvailable = res.ok;
			} catch {
				serverAvailable = false;
			}
		}

		async function serverList() {
			const res = await fetch('/assets-list', { cache: 'no-store' });
			if (!res.ok) throw new Error('No se pudieron obtener los archivos');
			const data = await res.json();
			return data.items || [];
		}

		async function serverUpload(section, files) {
			const fd = new FormData();
			fd.append('section', section);
			Array.from(files).forEach(f => fd.append('files', f));
			const res = await fetch('/upload', { method: 'POST', body: fd });
			if (!res.ok) throw new Error('Fallo al subir');
			return res.json();
		}

		async function serverDelete(section, name) {
			const url = `/asset?section=${encodeURIComponent(section)}&name=${encodeURIComponent(name)}`;
			const res = await fetch(url, { method: 'DELETE' });
			if (!res.ok) throw new Error('Fallo al eliminar');
			return res.json();
		}

	function blobToObjectURL(blob) {
		return URL.createObjectURL(blob);
	}

	function formatBytes(bytes) {
		if (!bytes && bytes !== 0) return '';
		const sizes = ['B', 'KB', 'MB', 'GB'];
		const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), sizes.length - 1);
		const v = bytes / Math.pow(1024, i);
		return `${v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2)} ${sizes[i]}`;
	}

		function renderItems(items) {
		// Filters
		const sectionVal = filterSection.value || 'Todos';
		const typeVal = filterType.value || 'Todos';
		const filtered = items.filter((it) => {
			const okSection = sectionVal === 'Todos' || it.section === sectionVal;
			const okType = typeVal === 'Todos' || it.type === typeVal;
			return okSection && okType;
		});

		countInfo.textContent = `${filtered.length} elemento${filtered.length === 1 ? '' : 's'}`;

		assetsGrid.innerHTML = '';
		if (filtered.length === 0) {
			const empty = document.createElement('div');
			empty.className = 'col-span-full text-center text-gray-500 py-8';
			empty.textContent = 'No hay elementos. Sube tus archivos para empezar.';
			assetsGrid.appendChild(empty);
			return;
		}

		filtered
			.sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0))
			.forEach((item) => {
				const card = document.createElement('div');
				card.className = 'group relative rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden flex flex-col';

				const thumbWrap = document.createElement('div');
				thumbWrap.className = 'aspect-video bg-gray-100 flex items-center justify-center overflow-hidden';
				let thumb;
						if (item.type === 'image/png') {
					thumb = document.createElement('img');
					thumb.className = 'w-full h-full object-cover';
					thumb.loading = 'lazy';
							thumb.src = item.url || blobToObjectURL(item.blob);
				} else if (item.type === 'application/pdf') {
					thumb = document.createElement('div');
					thumb.className = 'w-full h-full flex items-center justify-center text-gray-600';
					thumb.innerHTML = '<span class="text-sm">PDF</span>';
				} else {
					thumb = document.createElement('div');
					thumb.className = 'w-full h-full flex items-center justify-center text-gray-600';
					thumb.textContent = item.type || 'archivo';
				}
				thumbWrap.appendChild(thumb);

				const body = document.createElement('div');
				body.className = 'p-3 flex-1 flex flex-col gap-1';
				const title = document.createElement('div');
				title.className = 'font-medium text-gray-900 line-clamp-2';
				title.textContent = item.name;
				const meta = document.createElement('div');
				meta.className = 'text-xs text-gray-500';
				const dateText = item.lastModified ? new Date(item.lastModified).toLocaleString() : '';
				meta.textContent = `${item.section} • ${item.type} • ${formatBytes(item.size)}${dateText ? ' • ' + dateText : ''}`;

				const actions = document.createElement('div');
				actions.className = 'mt-2 flex items-center gap-2';
				const viewBtn = document.createElement('button');
				viewBtn.className = 'px-2 py-1 rounded-md bg-blue-600 text-white text-sm hover:bg-blue-700';
				viewBtn.textContent = 'Ver';
				const dlBtn = document.createElement('a');
				dlBtn.className = 'px-2 py-1 rounded-md border border-gray-300 text-sm hover:bg-gray-50';
				dlBtn.textContent = 'Descargar';
			dlBtn.download = item.name;
			dlBtn.href = item.url || blobToObjectURL(item.blob);

				const delBtn = document.createElement('button');
				delBtn.className = 'ml-auto px-2 py-1 rounded-md border border-red-200 text-red-700 text-sm hover:bg-red-50';
				delBtn.textContent = 'Eliminar';

				actions.appendChild(viewBtn);
				actions.appendChild(dlBtn);
				actions.appendChild(delBtn);

				body.appendChild(title);
				body.appendChild(meta);
				body.appendChild(actions);

				card.appendChild(thumbWrap);
				card.appendChild(body);
				assetsGrid.appendChild(card);

				// Handlers
				viewBtn.addEventListener('click', () => openViewer(item));
						delBtn.addEventListener('click', async () => {
					if (!confirm('¿Eliminar este elemento?')) return;
							if (serverAvailable && item.url) {
								await serverDelete(item.section, item.name);
							} else if (typeof item.id !== 'undefined') {
								await deleteAsset(item.id);
							}
					await refresh();
				});
			});
	}

		function openViewer(item) {
		viewerTitle.textContent = item.name;
		viewerBody.innerHTML = '';
			const url = item.url || blobToObjectURL(item.blob);
			viewerDownload.href = url;
			viewerDownload.download = item.name;

		if (item.type === 'image/png') {
			const img = document.createElement('img');
			img.src = url;
			img.alt = item.name;
			img.className = 'w-full h-full object-contain';
			viewerBody.appendChild(img);
		} else if (item.type === 'application/pdf') {
			// Use iframe; most browsers can render inline locally
			const iframe = document.createElement('iframe');
			iframe.src = url;
			iframe.title = item.name;
			iframe.className = 'w-full h-full';
			iframe.setAttribute('loading', 'lazy');
			viewerBody.appendChild(iframe);
		} else {
			const p = document.createElement('p');
			p.className = 'p-4 text-sm text-gray-600';
			p.textContent = 'Tipo no soportado para vista previa.';
			viewerBody.appendChild(p);
		}

		viewerModal.classList.remove('hidden');
		viewerModal.classList.add('flex');
		document.documentElement.classList.add('modal-open');
	}

	function closeViewer() {
		viewerModal.classList.add('hidden');
		viewerModal.classList.remove('flex');
		viewerBody.innerHTML = '';
		document.documentElement.classList.remove('modal-open');
	}

		async function refresh() {
			let items;
			if (serverAvailable) {
				try { items = await serverList(); } catch { items = []; }
			} else {
				items = await getAll();
			}
			lastItems = items;
			renderItems(items);
		// Notify others (e.g., stats) that a refresh happened
		try { document.dispatchEvent(new CustomEvent('portfolio:refreshed')); } catch {}
	}

		async function handleFiles(fileList) {
			const section = sectionSelect.value || 'General';
			const allowed = ['application/pdf', 'image/png'];
			const files = Array.from(fileList || []);
			const toSave = files.filter(f => allowed.includes(f.type));
			const skipped = files.filter(f => !allowed.includes(f.type));
			if (skipped.length) alert(`Se omitieron ${skipped.length} archivo(s) por tipo no soportado.`);

			if (serverAvailable) {
				if (toSave.length) await serverUpload(section, toSave);
			} else {
				for (const f of toSave) {
					const buf = await f.arrayBuffer();
					const blob = new Blob([buf], { type: f.type });
					await addAsset({ name: f.name, type: f.type, size: f.size, lastModified: f.lastModified || Date.now(), section, blob });
				}
			}
			await refresh();
		}

	// Wire UI
	browseBtn?.addEventListener('click', () => fileInput?.click());
	fileInput?.addEventListener('change', (e) => handleFiles(e.target.files));

	;['dragenter', 'dragover'].forEach((ev) => {
		dropzone?.addEventListener(ev, (e) => {
			e.preventDefault();
			e.stopPropagation();
			dropzone.classList.add('ring-2', 'ring-blue-400');
		});
	});
	;['dragleave', 'drop'].forEach((ev) => {
		dropzone?.addEventListener(ev, (e) => {
			e.preventDefault();
			e.stopPropagation();
			dropzone.classList.remove('ring-2', 'ring-blue-400');
		});
	});
	dropzone?.addEventListener('drop', (e) => {
		const dt = e.dataTransfer;
		if (dt?.files?.length) handleFiles(dt.files);
	});

	filterSection?.addEventListener('change', refresh);
	filterType?.addEventListener('change', refresh);

	clearAllBtn?.addEventListener('click', async () => {
		if (!confirm('¿Borrar todos los elementos guardados localmente?')) return;
		await clearAll();
		await refresh();
	});
	reloadBtn?.addEventListener('click', refresh);

	viewerClose?.addEventListener('click', closeViewer);
	viewerModal?.addEventListener('click', (e) => {
		if (e.target === viewerModal) closeViewer();
	});
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && !viewerModal.classList.contains('hidden')) closeViewer();
	});

		// Integrador helpers
		function populateIntegradorList() {
			if (!integradorList) return;
			const items = (lastItems || []).filter(i => i.section === 'Proyecto Integrador' && i.type === 'application/pdf');
			integradorList.innerHTML = '';
			if (!items.length) {
				const li = document.createElement('li');
				li.className = 'text-gray-500';
				li.textContent = 'Sin PDFs aún.';
				integradorList.appendChild(li);
				return;
			}
			items.forEach(it => {
				const li = document.createElement('li');
				li.className = 'flex items-center gap-2';
				const name = document.createElement('span');
				name.className = 'flex-1 truncate';
				name.textContent = it.name;
				const view = document.createElement('button');
				view.className = 'px-2 py-0.5 rounded-md bg-blue-600 text-white text-xs hover:bg-blue-700';
				view.textContent = 'Ver';
				view.addEventListener('click', () => openViewer(it));
				const dl = document.createElement('a');
				dl.className = 'px-2 py-0.5 rounded-md border border-gray-300 text-xs hover:bg-gray-50';
				dl.textContent = 'Descargar';
				dl.href = it.url || (it.blob ? URL.createObjectURL(it.blob) : '#');
				dl.download = it.name;
				li.appendChild(name); li.appendChild(view); li.appendChild(dl);
				integradorList.appendChild(li);
			});
		}

		function wireIntegrador() {
			if (!integradorDrop) return;
			const showNotice = (msg, variant = 'info') => {
				if (!integradorNotice) return;
				integradorNotice.textContent = msg;
				integradorNotice.classList.remove('hidden');
				integradorNotice.classList.toggle('text-amber-700', variant !== 'error');
				integradorNotice.classList.toggle('bg-amber-50', variant !== 'error');
				integradorNotice.classList.toggle('border-amber-200', variant !== 'error');
				integradorNotice.classList.toggle('text-red-700', variant === 'error');
				integradorNotice.classList.toggle('bg-red-50', variant === 'error');
				integradorNotice.classList.toggle('border-red-200', variant === 'error');
			};
			if (!serverAvailable) {
				showNotice('Subidas directas requieren el servidor local (node server.js). Sin servidor, se usará un modo local alternativo y no funcionará en Vercel.');
			}

			integradorBrowse?.addEventListener('click', () => integradorInput?.click());
			integradorInput?.addEventListener('change', async (e) => {
				const files = Array.from(e.target.files || []).filter(f => f.type === 'application/pdf');
				if (!files.length) return;
				if (serverAvailable) await serverUpload('Proyecto Integrador', files);
				else await handleFiles(files); // fallback
				await refresh();
				populateIntegradorList();
			});
			;['dragenter', 'dragover'].forEach(ev => integradorDrop.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); integradorDrop.classList.add('ring-2','ring-blue-400'); }));
			;['dragleave', 'drop'].forEach(ev => integradorDrop.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); integradorDrop.classList.remove('ring-2','ring-blue-400'); }));
			integradorDrop.addEventListener('drop', async (e) => {
				const dt = e.dataTransfer;
				const files = Array.from(dt?.files || []).filter(f => f.type === 'application/pdf');
				if (!files.length) return;
				if (serverAvailable) await serverUpload('Proyecto Integrador', files);
				else await handleFiles(files);
				await refresh();
				populateIntegradorList();
			});
			integradorRefresh?.addEventListener('click', async () => { await refresh(); populateIntegradorList(); });
		}

		// Init
		(async () => {
			await detectServer();
			// Try open DB only if server not available (fallback)
			if (!serverAvailable) {
				try { await openDB(); } catch (err) { console.error('IndexedDB error:', err); }
			}
			await refresh();
			wireIntegrador();
			populateIntegradorList();
		})();
})();


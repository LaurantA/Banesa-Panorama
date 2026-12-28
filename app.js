'use strict';
/* ---------- Ndihmës ---------- */
const $ = (s, r = document) => r.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
};
const pad = n => String(n).padStart(2, '0');
const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dmy = s => s ? s.split('-').reverse().join('.') : '';
const stamp = t => { const d = new Date(t); return `${dmy(isoDay(d))}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fotoN = n => n === 1 ? '1 foto' : `${n} foto`;
let toastT; const toastEl = $('#toast');
function toast(msg) { const t = toastEl, d = $('#dlg'); (d.open ? d : document.body).append(t); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }

/* ---------- Ruajtja në pajisje (IndexedDB) ---------- */
let dbp;
const db = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('banesa-panorama', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function tx(stores, mode, fn) {
  const d = await db();
  return new Promise((ok, no) => { const t = d.transaction(stores, mode); let out; const r = fn(t); if (r) r.onsuccess = () => { out = r.result; }; t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error); });
}
const getFile = n => tx('files', 'readonly', t => t.objectStore('files').get(n));
const mime = n => /\.png$/i.test(n) ? 'image/png' : 'image/jpeg';
const urls = new Map();
async function fileUrl(n) {
  if (!urls.has(n)) { const f = await getFile(n); if (!f) return ''; if (!urls.has(n)) urls.set(n, URL.createObjectURL(new Blob([f], { type: mime(n) }))); }
  return urls.get(n);
}
function dropUrls() { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); }

let P = null;           // projekti
let saveT, saveChain = Promise.resolve();
function saveNow() {
  clearTimeout(saveT); saveT = null;
  if (!P) return saveChain;
  const snap = JSON.parse(JSON.stringify(P));
  saveChain = saveChain.catch(() => {}).then(() => tx('kv', 'readwrite', t => { t.objectStore('kv').put(snap, 'project'); }));
  saveChain.catch(e => { console.error(e); toast('Ruajtja dështoi. Ruaje projektin si ZIP.'); });
  return saveChain;
}
function touch() { P.changed = Date.now(); header(); clearTimeout(saveT); saveT = setTimeout(saveNow, 300); }
addEventListener('pagehide', () => { if (saveT) saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && saveT) saveNow(); });

/* ---------- Dialog ---------- */
const dlg = $('#dlg');
function openDlg(...kids) { dlg.replaceChildren(...kids); if (!dlg.open) dlg.showModal(); dlg.focus({ preventScroll: true }); dlg.scrollTop = 0; }
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
dlg.addEventListener('close', () => { if (toastEl.parentNode === dlg) document.body.append(toastEl); });
function ask(title, text, yes, danger) {
  return new Promise(ok => {
    let ans = false;
    openDlg(h('h2', {}, title), h('p', {}, text), h('div', { class: 'acts' },
      h('button', { class: 'btn', onclick: () => dlg.close() }, 'Anulo'),
      h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { ans = true; dlg.close(); } }, yes)));
    dlg.addEventListener('close', () => ok(ans), { once: true });
  });
}

/* ---------- ZIP ---------- */
const str = (v, d = '') => typeof v === 'string' ? v : d;
const arr = v => Array.isArray(v) ? v : [];
function clean(j, has) { // vetëm fushat e njohura, me tipe të sigurta
  if (!j || j.format !== 'banesa-panorama' || !Array.isArray(j.sections)) throw new Error('format');
  const num = (v, d = 0) => Number.isFinite(v) ? v : d;
  const sections = j.sections.map((s, i) => ({
    id: str(s.id, 's' + i), title: str(s.title), intro: str(s.intro),
    works: s.works ? arr(s.works).map((w, k) => ({ id: str(w.id, 'w' + k), task: str(w.task), decide: str(w.decide), decideBy: str(w.decideBy), start: str(w.start) })) : undefined,
    items: arr(s.items).map((t, k) => ({ id: str(t.id, `s${i}-${k}`), text: str(t.text), lead: str(t.lead), group: str(t.group), urgent: !!t.urgent, status: ['ok', 'problem'].includes(t.status) ? t.status : 'open', note: str(t.note), who: str(t.who), due: str(t.due), custom: !!t.custom, updated: num(t.updated) }))
  }));
  const plans = arr(j.plans).filter(p => has(p.file)).map(p => ({ id: str(p.id), kind: ['plan', 'rryma', '3d'].includes(p.kind) ? p.kind : 'plan', title: str(p.title), sub: str(p.sub), file: p.file, group: str(p.group, str(p.id)), w: num(p.w, 1000), h: num(p.h, 700), legend: has(p.legend) ? p.legend : '' }));
  const photos = arr(j.photos).filter(f => has(f.file)).map((f, i) => ({ id: str(f.id, 'f' + i), n: num(f.n, i + 1), file: f.file, ts: num(f.ts, Date.now()), caption: str(f.caption), item: str(f.item), w: num(f.w, 4), h: num(f.h, 3), pin: f.pin && plans.some(p => p.id === f.pin.plan) ? { plan: f.pin.plan, x: num(f.pin.x), y: num(f.pin.y) } : null }));
  return { format: 'banesa-panorama', version: 1, title: str(j.title, 'Projekti'), subtitle: str(j.subtitle), date: str(j.date), present: str(j.present), notes: str(j.notes), nextPhoto: Math.max(num(j.nextPhoto, 1), ...photos.map(f => f.n + 1)), changed: num(j.changed), zipped: num(j.zipped), sections, plans, photos };
}
async function importZip(file) {
  if (P && !await ask('Të hapet projekti tjetër?', P.changed > (P.zipped || 0)
    ? 'Projekti i tanishëm ka ndryshime që nuk janë ruajtur në ZIP. Nëse vazhdon, ato humben.'
    : 'Projekti i tanishëm zëvendësohet në këtë pajisje.', 'Hape', true)) return;
  toast('Po hapet projekti…');
  try {
    const all = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: f => !f.name.includes('__MACOSX') });
    const key = Object.keys(all).filter(n => n.endsWith('projekti.json')).sort((a, b) => a.length - b.length)[0];
    if (!key) throw new Error('format');
    const pre = key.slice(0, -'projekti.json'.length), own = (n) => typeof n === 'string' && n && Object.hasOwn(all, pre + n);
    const next = clean(JSON.parse(fflate.strFromU8(all[key])), own);
    const names = new Set([...next.plans.flatMap(p => [p.file, p.legend]), ...next.photos.map(f => f.file)].filter(Boolean));
    clearTimeout(saveT); saveT = null; await saveChain.catch(() => {});
    await tx(['kv', 'files'], 'readwrite', t => {
      const fs = t.objectStore('files'); fs.clear();
      names.forEach(n => fs.put(all[pre + n].slice().buffer, n));
      t.objectStore('kv').put(next, 'project');
    });
    dropUrls(); P = next; openItem = null; filter = 'all'; plan = null; views.clear();
    navigator.storage?.persist?.().catch(() => {});
    show('lista'); toast('Projekti u hap.');
  } catch (e) {
    console.error(e);
    toast(e.message === 'format' ? 'Ky ZIP nuk është projekt i këtij aplikacioni.' : e.name === 'QuotaExceededError' ? 'Nuk ka vend të mjaftueshëm në pajisje.' : 'Skedari nuk mund të hapej.');
  }
}
const fname = (ext) => { const d = new Date(); return `Banesa_Panorama_${isoDay(d)}_${pad(d.getHours())}${pad(d.getMinutes())}.${ext}`; };
async function exportZip() {
  await saveNow();
  const now = Date.now(), out = { 'projekti.json': [fflate.strToU8(JSON.stringify({ ...P, zipped: now }, null, 1)), { level: 6 }] };
  for (const n of new Set([...P.plans.flatMap(p => [p.file, p.legend]), ...P.photos.map(f => f.file)].filter(Boolean))) {
    const f = await getFile(n); if (!f) throw new Error('mungon ' + n); out[n] = [new Uint8Array(f), { level: 0 }];
  }
  return { file: new File([fflate.zipSync(out)], fname('zip'), { type: 'application/zip' }), done: () => { P.zipped = now; saveNow(); if (tab === 'raporti') renderReport(); } };
}
function offer(file, title, text, done) {
  const mb = (file.size / 1e6).toFixed(1).replace('.', ',');
  const can = !!navigator.canShare?.({ files: [file] });
  openDlg(h('h2', {}, title), h('p', {}, `${text} (${mb} MB)`), h('div', { class: 'acts' },
    can && h('button', { class: 'btn primary', onclick: async () => { try { await navigator.share({ files: [file] }); done?.(); dlg.close(); } catch (e) { if (e.name !== 'AbortError') toast('Ndarja nuk funksionoi. Provo «Shkarko».'); } } }, 'Ndaj ose ruaj'),
    h('button', { class: 'btn' + (can ? '' : ' primary'), onclick: () => { const u = URL.createObjectURL(file); const a = h('a', { href: u, download: file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); done?.(); dlg.close(); } }, 'Shkarko'),
    h('button', { class: 'btn', onclick: () => dlg.close() }, 'Mbyll')));
}

/* ---------- Të dhënat ---------- */
const items = () => P.sections.flatMap(s => s.items);
const itemOf = id => items().find(i => i.id === id);
const photosOf = id => P.photos.filter(f => f.item === id);
const title = i => i.lead ? `${i.lead}: ${i.text}` : i.text;
const short = (s, n = 60) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;

function header() {
  const a = items(), ok = a.filter(i => i.status === 'ok').length, bad = a.filter(i => i.status === 'problem').length;
  $('#ptitle').textContent = P.title;
  $('#count').textContent = `${ok} nga ${a.length}` + (bad ? ` · ${bad} problem${bad > 1 ? 'e' : ''}` : '');
  $('#bar-ok').style.width = 100 * ok / (a.length || 1) + '%'; $('#bar-bad').style.width = 100 * bad / (a.length || 1) + '%';
}

/* ---------- Skedat ---------- */
let tab = 'lista';
const tabs = { lista: renderList, planet: renderPlans, foto: renderPhotos, raporti: renderReport };
const scrolls = {};
function show(t) {
  if (tab !== 'planet') scrolls[tab] = scrollY;
  if (tab === 'planet' && t !== 'planet') setPlacing(null);
  tab = t; $('#start').hidden = true; $('#app').hidden = false; header();
  for (const k in tabs) { $('#v-' + k).hidden = k !== t; $(`[data-tab=${k}]`).setAttribute('aria-current', k === t ? 'page' : 'false'); }
  tabs[t](); scrollTo(0, scrolls[t] || 0);
}

/* ---------- Lista ---------- */
let filter = 'all', openItem = null;
const tick = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', 'M5 12.5l4.5 4.5L19 7.5'); s.append(p); return s; };
function renderList() {
  const a = items(), c = { all: a.length, open: a.filter(i => i.status === 'open').length, problem: a.filter(i => i.status === 'problem').length };
  const chips = h('div', { class: 'chips' }, [['all', 'Të gjitha'], ['open', 'Të hapura'], ['problem', 'Probleme']].map(([k, l]) =>
    h('button', { class: 'chip', 'aria-pressed': String(filter === k), onclick: () => { filter = k; renderList(); } }, `${l} ${c[k]}`)));
  const secs = P.sections.map(s => {
    const list = s.items.filter(i => filter === 'all' || i.status === filter || i.id === openItem);
    if (filter !== 'all' && !list.length) return null;
    const out = [h('h2', {}, s.title)];
    if (filter === 'all' && s.intro) out.push(h('details', { class: 'intro' }, h('summary', {}, 'Sqarim'), h('p', {}, s.intro)));
    if (filter === 'all' && s.works) out.push(h('ul', { class: 'works' }, s.works.map(w => h('li', {}, h('div', {}, h('strong', {}, w.task), h('p', {}, w.decide)),
      h('div', { class: 'two' }, field('Vendimi deri më', 'date', w, 'decideBy'), field('Fillimi i punës', 'date', w, 'start'))))));
    let g = '', ul = null;
    for (const i of list) { if (i.group !== g || !ul) { g = i.group; if (g) out.push(h('h3', { class: 'grp' }, g)); out.push(ul = h('ul', { class: 'items' })); } ul.append(itemEl(i, s)); }
    if (filter === 'all') out.push(h('button', { class: 'add', onclick: () => addItem(s) }, '+ Shto pikë'));
    return h('section', { class: 'sec' }, out);
  }).filter(Boolean);
  $('#v-lista').replaceChildren(chips, ...(secs.length ? secs : [h('p', { class: 'empty' }, filter === 'problem' ? 'Nuk ka probleme të shënuara.' : 'Nuk ka pika të hapura.')]));
}
function field(label, type, obj, key, after) {
  const inp = type === 'area' ? h('textarea', { value: obj[key], rows: 3 }) : h('input', { type, value: obj[key], autocomplete: 'off' });
  inp.addEventListener('input', () => { obj[key] = inp.value; after?.(); touch(); });
  return h('label', { class: 'f' }, label, inp);
}
function itemEl(i, s) {
  const li = h('li', { class: 'item ' + i.status });
  const redraw = () => li.replaceWith(itemEl(i, s));
  const set = st => { i.status = st; i.updated = Date.now(); touch(); redraw(); };
  const open = openItem === i.id, ph = photosOf(i.id);
  const meta = h('div', { class: 'meta' });
  const drawMeta = () => meta.replaceChildren(...[i.urgent && h('span', { class: 'tag u' }, 'Urgjente'), ph.length > 0 && h('span', { class: 'tag' }, fotoN(ph.length)), i.who && h('span', { class: 'tag' }, i.who), i.due && h('span', { class: 'tag' }, 'deri ' + dmy(i.due)), !open && i.note && h('span', { class: 'tag n' }, i.note)].filter(Boolean));
  drawMeta();
  li.append(h('div', { class: 'row' },
    h('button', { class: 'check', role: 'checkbox', 'aria-checked': String(i.status === 'ok'), 'aria-label': 'E kryer: ' + short(title(i)), onclick: () => set(i.status === 'ok' ? 'open' : 'ok') }, h('i', {}, i.status === 'ok' ? tick() : i.status === 'problem' ? '!' : '')),
    h('button', { class: 'body', 'aria-expanded': String(open), onclick: () => { openItem = open ? null : i.id; renderList(); } }, h('span', { class: 'txt' }, i.lead && h('strong', {}, i.lead + ': '), i.text), meta)));
  if (open) {
    const ch = () => { i.updated = Date.now(); drawMeta(); };
    li.append(h('div', { class: 'edit' },
      field('Përgjigjja ose vendimi', 'area', i, 'note', ch),
      h('div', { class: 'two' }, field('Kush', 'text', i, 'who', ch), field('Deri kur', 'date', i, 'due', ch)),
      ph.length > 0 && thumbs(ph),
      h('div', { class: 'acts' },
        h('button', { class: 'btn primary', onclick: () => pick('cam', { item: i.id }) }, 'Bëj foto'),
        h('button', { class: 'btn', onclick: () => pick('gal', { item: i.id }) }, 'Nga galeria'),
        h('button', { class: 'btn flag', 'aria-pressed': String(i.status === 'problem'), onclick: () => set(i.status === 'problem' ? 'open' : 'problem') }, 'Problem'),
        i.custom && h('button', { class: 'btn danger', onclick: async () => { if (await ask('Të fshihet pika?', 'Fotot e saj mbeten te «Foto».', 'Fshije', true)) { s.items.splice(s.items.indexOf(i), 1); ph.forEach(f => { f.item = ''; }); touch(); renderList(); } } }, 'Fshije pikën'))));
  }
  return li;
}
function addItem(s) {
  const t = h('textarea', { rows: 3 });
  openDlg(h('h2', {}, 'Pikë e re'), h('div', { class: 'stack' }, h('label', { class: 'f' }, s.title, t), h('div', { class: 'acts' },
    h('button', { class: 'btn', onclick: () => dlg.close() }, 'Anulo'),
    h('button', { class: 'btn primary', onclick: () => { const v = t.value.trim(); if (!v) return t.focus(); s.items.push({ id: 'c' + Date.now(), text: v, lead: '', group: s.items.at(-1)?.group || '', urgent: false, status: 'open', note: '', who: '', due: '', custom: true, updated: Date.now() }); touch(); dlg.close(); renderList(); } }, 'Shto'))));
  t.focus();
}

/* ---------- Fotot ---------- */
let target = null;
function pick(which, t) { target = t; const i = $(which === 'cam' ? '#in-cam' : '#in-gal'); i.value = ''; i.click(); }
async function shrink(file) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { const u = URL.createObjectURL(file); try { src = new Image(); src.src = u; await src.decode(); } finally { setTimeout(() => URL.revokeObjectURL(u), 10000); } }
  const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height, k = Math.min(1, 2200 / Math.max(W, H));
  const c = h('canvas', { width: Math.round(W * k), height: Math.round(H * k) });
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); src.close?.();
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .84)); if (!b) throw new Error('foto');
  const out = { buf: await b.arrayBuffer(), w: c.width, h: c.height }; c.width = c.height = 0; return out;
}
async function addPhotos(files, cam) {
  const t = target || {}; target = null; let last, bad = 0;
  if (files.length) toast('Po ruhet fotoja…');
  for (const f of files) {
    try {
      const s = await shrink(f), n = P.nextPhoto++, rec = { id: `f${Date.now()}-${n}`, n, file: `foto/foto-${String(n).padStart(3, '0')}.jpg`, ts: cam ? Date.now() : f.lastModified || Date.now(), caption: '', item: t.item || '', w: s.w, h: s.h, pin: t.pin ? { ...t.pin } : null };
      await tx('files', 'readwrite', x => { x.objectStore('files').put(s.buf, rec.file); });
      P.photos.push(rec); P.changed = Date.now(); await saveNow(); last = rec;
    } catch (e) { console.error(e); bad++; }
  }
  if (!last && !bad) return;
  tabs[tab]();
  toast(bad ? `${fotoN(bad)} nuk u ruajt${bad > 1 ? 'ën' : ''}. Provo përsëri.` : files.length > 1 ? `U ruajtën ${files.length} foto.` : `Foto ${last.n} u ruajt.`);
  if (last && files.length === 1 && !bad) viewPhoto(last);
}
$('#in-cam').addEventListener('change', e => addPhotos([...e.target.files], true));
$('#in-gal').addEventListener('change', e => addPhotos([...e.target.files], false));
$('#in-zip').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importZip(f); });

function thumbs(list) {
  return h('div', { class: 'thumbs' }, list.map(f => { const im = h('img', { alt: '', loading: 'lazy' }); fileUrl(f.file).then(u => { im.src = u; }); return h('button', { class: 'th', 'aria-label': `Hap foton ${f.n}`, onclick: () => viewPhoto(f) }, im, h('b', {}, String(f.n)), f.pin && h('em', { title: 'E shënuar në plan' })); }));
}
function renderPhotos() {
  const by = new Map(); [...P.photos].sort((a, b) => b.ts - a.ts).forEach(f => { const d = dmy(isoDay(new Date(f.ts))); by.has(d) ? by.get(d).push(f) : by.set(d, [f]); });
  $('#v-foto').replaceChildren(h('div', { class: 'pad big stack' },
    h('div', { class: 'acts' }, h('button', { class: 'btn primary', onclick: () => pick('cam', {}) }, 'Bëj foto'), h('button', { class: 'btn', onclick: () => pick('gal', {}) }, 'Nga galeria')),
    by.size ? [...by].map(([d, l]) => h('div', {}, h('h2', {}, d), thumbs(l))) : h('p', { class: 'empty' }, 'Ende nuk ka foto. Mund t’i bësh këtu, te një pikë e listës ose direkt në plan.')));
}
async function viewPhoto(f) {
  const im = h('img', { class: 'shot', alt: `Foto ${f.n}` }); im.src = await fileUrl(f.file);
  const cap = field('Përshkrimi', 'text', f, 'caption');
  const sel = h('select', { onchange: () => { f.item = sel.value; touch(); } }, h('option', { value: '' }, 'Pa pikë'), P.sections.map(s => h('optgroup', { label: s.title }, s.items.map(i => h('option', { value: i.id }, short(title(i), 70))))));
  sel.value = itemOf(f.item) ? f.item : '';
  const pl = f.pin && P.plans.find(p => p.id === f.pin.plan);
  openDlg(im, h('div', { class: 'stack' }, h('strong', {}, `Foto ${f.n} · ${stamp(f.ts)}`), cap, h('label', { class: 'f' }, 'Pika në listë', sel),
    h('div', { class: 'acts' },
      h('button', { class: 'btn primary', onclick: () => dlg.close() }, 'Në rregull'),
      pl && h('button', { class: 'btn', onclick: () => { dlg.close(); setPlan(pl); show('planet'); centre(f.pin); } }, 'Shiko në plan'),
      h('button', { class: 'btn', onclick: () => { dlg.close(); if (pl) setPlan(pl); show('planet'); setPlacing({ photo: f }); } }, pl ? 'Zhvendos' : 'Vendos në plan'),
      h('button', { class: 'btn danger', onclick: async () => {
        if (!await ask(`Të fshihet foto ${f.n}?`, 'Fotoja fshihet nga ky projekt dhe nuk kthehet.', 'Fshije', true)) return;
        P.photos.splice(P.photos.indexOf(f), 1); P.changed = Date.now(); await saveNow();
        await tx('files', 'readwrite', t => { t.objectStore('files').delete(f.file); }); const u = urls.get(f.file); if (u) { URL.revokeObjectURL(u); urls.delete(f.file); }
        tabs[tab]();
      } }, 'Fshije'))));
  dlg.addEventListener('close', () => { if (P.photos.includes(f)) tabs[tab](); }, { once: true });
}

/* ---------- Planet ---------- */
let plan = null, V = { k: 1, x: 0, y: 0 }, placing = null, lastAxo = null;
const views = new Map(), stage = $('#stage'), pimg = $('#plan-img');
function setPlan(p) {
  if (plan) views.set(plan.group, { ...V });
  plan = p; if (p.kind === '3d') lastAxo = p;
}
async function renderPlans() {
  if (!plan) plan = P.plans.find(p => p.kind === 'plan') || P.plans[0];
  if (!plan) return;
  const axos = P.plans.filter(p => p.kind === '3d'), sel = $('#axo');
  $('#seg').querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.kind === plan.kind)); b.disabled = !P.plans.some(p => p.kind === b.dataset.kind); });
  sel.hidden = plan.kind !== '3d'; sel.replaceChildren(...axos.map(p => h('option', { value: p.id }, p.title))); if (plan.kind === '3d') sel.value = plan.id;
  $('#plan-sub').textContent = plan.kind === '3d' ? plan.sub : `${plan.title} · ${plan.sub}`;
  $('#legend').hidden = !plan.legend; if (plan.legend) $('#legend-img').src = await fileUrl(plan.legend);
  const cur = plan, u = await fileUrl(plan.file); if (cur !== plan) return;
  if (pimg.src !== u) pimg.src = u; pimg.alt = plan.title;
  const v = views.get(plan.group); if (v) V = { ...v }; else fit();
  apply();
}
const fitK = () => Math.min(stage.clientWidth / plan.w, stage.clientHeight / plan.h);
function fit() { const k = fitK(); V = { k, x: (stage.clientWidth - plan.w * k) / 2, y: (stage.clientHeight - plan.h * k) / 2 }; }
function apply() {
  if (!plan) return;
  const f = fitK(), W = stage.clientWidth, H = stage.clientHeight; if (!W) return;
  V.k = Math.min(Math.max(V.k, f), Math.max(f * 12, 2));
  const w = plan.w * V.k, hh = plan.h * V.k;
  V.x = w <= W ? (W - w) / 2 : Math.min(W * .3, Math.max(W * .7 - w, V.x)); V.y = hh <= H ? (H - hh) / 2 : Math.min(H * .3, Math.max(H * .7 - hh, V.y));
  pimg.style.width = w + 'px'; pimg.style.height = hh + 'px'; pimg.style.transform = `translate(${V.x}px,${V.y}px)`;
  views.set(plan.group, { ...V });
  const box = $('#pins'), list = P.photos.filter(p => p.pin && P.plans.find(q => q.id === p.pin.plan)?.group === plan.group);
  if (box.children.length !== list.length || list.some((p, i) => box.children[i]._f !== p)) box.replaceChildren(...list.map(p => { const b = h('button', { class: 'pin', 'aria-label': `Foto ${p.n}` }, String(p.n)); b._f = p; return b; }));
  list.forEach((p, i) => { const s = box.children[i].style; s.left = V.x + p.pin.x * w + 'px'; s.top = V.y + p.pin.y * hh + 'px'; });
}
function zoomAt(cx, cy, r) { const k = Math.min(Math.max(V.k * r, fitK()), Math.max(fitK() * 12, 2)), q = k / V.k; V = { k, x: cx - (cx - V.x) * q, y: cy - (cy - V.y) * q }; apply(); }
function centre(pin) { V.k = Math.max(V.k, fitK() * 3); V.x = stage.clientWidth / 2 - pin.x * plan.w * V.k; V.y = stage.clientHeight / 2 - pin.y * plan.h * V.k; apply(); }
function setPlacing(p) { placing = p; $('#place-hint').hidden = !p; $('#fab').hidden = !!p; stage.classList.toggle('placing', !!p); }
$('#seg').addEventListener('click', e => { const k = e.target.dataset.kind; if (!k || k === plan.kind) return; setPlan(k === '3d' ? (P.plans.includes(lastAxo) ? lastAxo : P.plans.find(p => p.kind === '3d')) : P.plans.find(p => p.kind === k)); renderPlans(); });
$('#axo').addEventListener('change', e => { setPlan(P.plans.find(p => p.id === e.target.value)); renderPlans(); });
const ptr = new Map(); let moved = false, tapT = 0, tapXY = [0, 0], down = null;
const at = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const ui = e => e.target.closest('.zoom,.fab,#place-hint,#legend');
stage.addEventListener('pointerdown', e => { if (ui(e)) return; ptr.set(e.pointerId, at(e)); if (ptr.size === 1) { moved = false; down = at(e); } else moved = true; try { stage.setPointerCapture(e.pointerId); } catch {} down && (down.pin = e.target.closest('.pin')); });
stage.addEventListener('pointermove', e => {
  if (!ptr.has(e.pointerId)) return; const a = [...ptr.values()], now = at(e), old = ptr.get(e.pointerId);
  if (ptr.size === 1) { if (!moved && Math.hypot(now[0] - down[0], now[1] - down[1]) < 8) return; moved = true; V.x += now[0] - old[0]; V.y += now[1] - old[1]; ptr.set(e.pointerId, now); apply(); }
  else if (ptr.size === 2) { const o = a.find(p => p !== old), d0 = Math.hypot(old[0] - o[0], old[1] - o[1]) || 1, d1 = Math.hypot(now[0] - o[0], now[1] - o[1]) || 1; V.x += (now[0] - old[0]) / 2; V.y += (now[1] - old[1]) / 2; ptr.set(e.pointerId, now); zoomAt((now[0] + o[0]) / 2, (now[1] + o[1]) / 2, d1 / d0); }
});
const up = e => { ptr.delete(e.pointerId); };
stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', e => { up(e); moved = true; });
stage.addEventListener('click', e => { // «click» lejon hapjen e kamerës
  const key = e.detail === 0;
  if (ui(e) || (moved && !key) || !plan) return;
  const [x, y] = at(e);
  if (placing) {
    const px = (x - V.x) / (plan.w * V.k), py = (y - V.y) / (plan.h * V.k);
    if (px < 0 || py < 0 || px > 1 || py > 1) return;
    const pin = { plan: plan.id, x: px, y: py }, p = placing; setPlacing(null);
    if (p.photo) { p.photo.pin = pin; touch(); apply(); toast(`Foto ${p.photo.n} u vendos në plan.`); }
    else openDlg(h('h2', {}, 'Foto në këtë vend'), h('div', { class: 'acts' }, h('button', { class: 'btn primary', onclick: () => { dlg.close(); pick('cam', { pin }); } }, 'Bëj foto'), h('button', { class: 'btn', onclick: () => { dlg.close(); pick('gal', { pin }); } }, 'Nga galeria'), h('button', { class: 'btn', onclick: () => dlg.close() }, 'Anulo')));
    return;
  }
  const pin = (!key && down?.pin) || e.target.closest('.pin'); if (pin) return viewPhoto(pin._f);
  const t = Date.now(); if (t - tapT < 320 && Math.hypot(x - tapXY[0], y - tapXY[1]) < 30) { zoomAt(x, y, 2.2); tapT = 0; } else { tapT = t; tapXY = [x, y]; }
});
stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(...at(e), Math.exp(-e.deltaY * .0016)); }, { passive: false });
new ResizeObserver(() => { if (tab === 'planet' && plan && views.has(plan.group)) apply(); }).observe(stage);

/* ---------- Raporti ---------- */
let scope = 'all';
function renderReport() {
  const today = isoDay(new Date()), nT = P.photos.filter(f => isoDay(new Date(f.ts)) === today).length;
  const radio = (v, l) => h('button', { class: 'chip', 'aria-pressed': String(scope === v), onclick: () => { scope = v; renderReport(); } }, l);
  const busy = async (b, label, fn) => { const o = b.textContent; b.disabled = true; b.textContent = label; await new Promise(r => setTimeout(r, 40)); try { await fn(); } catch (e) { console.error(e); toast('Nuk u krijua. Provo përsëri.'); } finally { b.disabled = false; b.textContent = o; } };
  const unsaved = P.changed > (P.zipped || 0);
  $('#v-raporti').replaceChildren(
    h('div', { class: 'block stack' }, h('h2', {}, 'Raporti PDF'), field('Titulli', 'text', P, 'title'), field('Data', 'date', P, 'date'), field('Të pranishëm', 'text', P, 'present'), field('Shënime të përgjithshme', 'area', P, 'notes'),
      h('div', { class: 'acts' }, radio('all', `Të gjitha fotot (${P.photos.length})`), radio('today', `Vetëm sot (${nT})`)),
      h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, 'Po krijohet PDF…', async () => { const f = await makePdf(scope); offer(f, 'Raporti është gati', f.name); }) }, 'Krijo PDF')),
    h('div', { class: 'block stack' }, h('h2', {}, 'Projekti (ZIP)'), h('p', { class: 'small', style: 'margin:0' }, P.zipped ? `Ruajtur së fundi: ${stamp(P.zipped)}.${unsaved ? ' Ka ndryshime të reja.' : ''}` : 'Ende nuk është ruajtur në ZIP. Fotot janë vetëm në këtë pajisje.'),
      h('button', { class: 'btn' + (unsaved ? ' primary' : ''), onclick: e => busy(e.currentTarget, 'Po krijohet ZIP…', async () => { const z = await exportZip(); offer(z.file, 'Projekti është gati', z.file.name, z.done); }) }, 'Ruaj projektin (ZIP)'),
      h('button', { class: 'btn', onclick: () => $('#in-zip').click() }, 'Hap projekt tjetër')));
}
const loadJs = src => new Promise((ok, no) => { document.head.append(h('script', { src, onload: ok, onerror: no })); });
const b64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
let fontData;
async function makePdf(scope) {
  if (!window.jspdf) await loadJs('vendor/jspdf.js');
  fontData ||= await Promise.all(['400', '700'].map(async w => { const r = await fetch(`fonts/Barlow-${w}.ttf`); if (!r.ok) throw new Error('font'); return b64(await r.arrayBuffer()); }));
  const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
  ['normal', 'bold'].forEach((st, i) => { doc.addFileToVFS(`B${i}.ttf`, fontData[i]); doc.addFont(`B${i}.ttf`, 'Barlow', st); });
  const INK = [20, 33, 27], MUTE = [90, 102, 96], OK = [31, 127, 55], BAD = [179, 38, 30], LINE = [205, 212, 208];
  const L = 18, R = 192, B = 278; let y = 20;
  const safe = s => String(s).replace(/[\u{10000}-\u{10FFFF}\uFE0F\u200D]/gu, '').replace(/\t/g, ' ');
  const font = (sz, st = 'normal', c = INK) => { doc.setFont('Barlow', st); doc.setFontSize(sz); doc.setTextColor(...c); };
  const lh = sz => sz * .3528 * 1.28;
  const need = n => { if (y + n > B) { doc.addPage('a4', 'portrait'); y = 20; } };
  const para = (s, x, w, sz, st, c) => { font(sz, st, c); for (const l of doc.splitTextToSize(safe(s), w)) { need(lh(sz)); font(sz, st, c); doc.text(l, x, y + sz * .3528 * .8); y += lh(sz); } };
  const photos = P.photos.filter(f => scope === 'all' || isoDay(new Date(f.ts)) === isoDay(new Date())).sort((a, b) => a.n - b.n), inc = new Set(photos);
  const a = items(), nOk = a.filter(i => i.status === 'ok').length, nBad = a.filter(i => i.status === 'problem').length;

  para(P.title, L, R - L, 24, 'bold'); if (P.subtitle) para(P.subtitle, L, R - L, 13, 'normal', MUTE); y += 4;
  [['Data', dmy(P.date)], ['Të pranishëm', P.present], ['Gjendja', `${nOk} të kryera, ${nBad} me problem, ${a.length - nOk - nBad} të hapura (gjithsej ${a.length})`], ['Foto', String(photos.length)]].forEach(([k, v]) => { if (!v) return; font(10.5, 'bold'); doc.text(k, L, y + 3); const y0 = y; para(v, L + 32, R - L - 32, 10.5); y = Math.max(y, y0 + 5) + .8; });
  if (P.notes.trim()) { y += 3; para('Shënime', L, R - L, 12, 'bold'); para(P.notes, L, R - L, 10.5); }

  const mark = (st, x, yy) => {
    doc.setLineWidth(.35);
    if (st === 'open') { doc.setDrawColor(...MUTE); doc.rect(x, yy, 4, 4); return; }
    doc.setFillColor(...(st === 'ok' ? OK : BAD)); doc.rect(x, yy, 4, 4, 'F'); doc.setDrawColor(255, 255, 255); doc.setLineWidth(.6);
    if (st === 'ok') { doc.line(x + .8, yy + 2.1, x + 1.7, yy + 3); doc.line(x + 1.7, yy + 3, x + 3.2, yy + 1.1); } else { doc.line(x + 2, yy + .7, x + 2, yy + 2.4); doc.line(x + 2, yy + 3.1, x + 2, yy + 3.3); }
  };
  for (const s of P.sections) {
    y += 6; need(24); para(s.title, L, R - L, 14, 'bold'); y += 1.5;
    if (s.works) {
      const cols = [L, L + 48, L + 124, L + 150], ws = [46, 74, 24, 24];
      const row = (c, head) => {
        font(9, head ? 'bold' : 'normal'); const t = c.map((v, i) => doc.splitTextToSize(safe(v || ''), ws[i])), hh = Math.max(...t.map(v => v.length)) * lh(9) + 2.4; need(hh); font(9, head ? 'bold' : 'normal');
        t.forEach((v, i) => v.forEach((l, k) => doc.text(l, cols[i], y + 3.6 + k * lh(9)))); y += hh; doc.setDrawColor(...LINE); doc.setLineWidth(.2); doc.line(L, y, R, y);
      };
      row(['Puna', 'Çka duhet të vendosim para saj', 'Vendimi deri', 'Fillimi'], true); s.works.forEach(w => row([w.task, w.decide, dmy(w.decideBy), dmy(w.start)])); y += 4;
    }
    let g = '';
    for (const i of s.items) {
      if (i.group && i.group !== g) { g = i.group; y += 1; need(14); para(g, L, R - L, 10.5, 'bold'); y += 1; }
      font(10.5); need(Math.min(3, doc.splitTextToSize(safe(title(i)), R - L - 8).length) * lh(10.5) + 1);
      mark(i.status, L, y + .1); para(title(i), L + 8, R - L - 8, 10.5, 'normal', INK);
      if (i.note.trim()) para(i.note, L + 8, R - L - 8, 10.5, 'bold');
      const fs = photosOf(i.id).filter(f => inc.has(f)).map(f => f.n).sort((p, q) => p - q), m = [i.status === 'problem' && 'PROBLEM', i.who && 'Kush: ' + i.who, i.due && 'Deri: ' + dmy(i.due), fs.length && 'Foto ' + fs.join(', ')].filter(Boolean).join('   ');
      if (m) para(m, L + 8, R - L - 8, 9.5, 'normal', i.status === 'problem' ? BAD : MUTE); y += 2.2;
    }
  }
  // Planet me shenja
  const used = P.plans.filter(p => photos.some(f => f.pin?.plan === p.id));
  for (const p of used) {
    const im = new Image(); im.src = await fileUrl(p.file); await im.decode();
    const k = Math.min(1, 3000 / p.w), c = h('canvas', { width: Math.round(p.w * k), height: Math.round(p.h * k) }), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    const r = c.width / 75; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${r * 1.15}px Barlow, sans-serif`;
    photos.filter(f => f.pin?.plan === p.id).forEach(f => { const px = f.pin.x * c.width, py = f.pin.y * c.height; x.strokeStyle = '#14211b'; x.lineWidth = r / 7; x.beginPath(); x.moveTo(px, py); x.lineTo(px, py - r); x.stroke(); x.beginPath(); x.arc(px, py - r * 2, r, 0, 7); x.fillStyle = '#b3261e'; x.fill(); x.strokeStyle = '#fff'; x.stroke(); x.fillStyle = '#fff'; x.fillText(String(f.n), px, py - r * 1.96); });
    doc.addPage('a4', 'landscape'); font(14, 'bold'); doc.text(safe(p.title), 14, 16); font(9.5, 'normal', MUTE); doc.text(safe(p.sub) + '. Numrat tregojnë vendin e fotove.', 14, 21.5);
    const s = Math.min(269 / p.w, 168 / p.h); doc.addImage(c.toDataURL('image/jpeg', .86), 'JPEG', 14 + (269 - p.w * s) / 2, 26, p.w * s, p.h * s, undefined, 'NONE'); c.width = 0;
  }
  // Fotot: dy në faqe
  for (let i = 0; i < photos.length; i++) {
    const f = photos[i], slot = i % 2, top = 18 + slot * 132; if (!slot) doc.addPage('a4', 'portrait');
    const buf = await getFile(f.file); if (!buf) continue;
    const s = Math.min((R - L) / f.w, 104 / f.h), w = f.w * s, hh = f.h * s;
    doc.addImage(new Uint8Array(buf), 'JPEG', L, top, w, hh, undefined, 'NONE');
    y = top + hh + 1.5; font(11, 'bold'); doc.text(`Foto ${f.n}`, L, y + 4); font(9.5, 'normal', MUTE); doc.text(stamp(f.ts), L + 18, y + 4); y += 6;
    const it = itemOf(f.item), line = (t, st, c) => { font(9.5, st, c); doc.splitTextToSize(safe(t), R - L).slice(0, 2).forEach(l => { doc.text(l, L, y + 3); y += lh(9.5); }); };
    if (f.caption.trim()) line(f.caption, 'normal', INK); if (it) line('Pika: ' + title(it), 'normal', MUTE);
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(); font(8.5, 'normal', MUTE); doc.text(safe(short(P.title, 80)), 18, H - 9); doc.text(`${i} / ${n}`, W - 18, H - 9, { align: 'right' }); }
  doc.setProperties({ title: P.title });
  return new File([doc.output('blob')], fname('pdf'), { type: 'application/pdf' });
}

/* ---------- Veprimet ---------- */
const mid = r => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, r);
const acts = { 'open-zip': () => $('#in-zip').click(), 'zoom-in': () => mid(1.6), 'zoom-out': () => mid(1 / 1.6), 'zoom-fit': () => { fit(); apply(); }, 'place-new': () => setPlacing({}), 'place-cancel': () => setPlacing(null) };
document.addEventListener('click', e => { const b = e.target.closest('[data-act],[data-tab]'); if (!b) return; if (b.dataset.tab) show(b.dataset.tab); else acts[b.dataset.act]?.(); });

(async () => {
  try { P = await tx('kv', 'readonly', t => t.objectStore('kv').get('project')); } catch (e) { console.error(e); toast('Ky shfletues nuk lejon ruajtjen. Mos përdor dritare private.'); }
  if (P) show('lista'); else $('#start').hidden = false;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

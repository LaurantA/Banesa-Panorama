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
const skicaN = n => n === 1 ? '1 skicë' : `${n} skica`;
const VERSION = 'panorama-2';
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
  const planOk = id => plans.some(p => p.id === id), n01 = v => Math.min(1, Math.max(0, num(v)));
  const rect = c => c && num(c.w) > 0 && num(c.h) > 0 ? { x: n01(c.x), y: n01(c.y), w: n01(c.w), h: n01(c.h) } : null;
  const strokes = a => arr(a).filter(s => s && ['pen', 'line', 'arrow', 'text'].includes(s.t) && arr(s.p).length >= 2 && s.p.every(Number.isFinite)).map(s => ({ t: s.t, c: /^#[0-9a-f]{6}$/i.test(s.c) ? s.c : '#d4281c', w: num(s.w, .002), p: s.p, ...(s.t === 'text' ? { s: str(s.s) } : {}) }));
  const sketches = arr(j.sketches).filter(k => has(k.file) && planOk(k.plan) && rect(k.crop)).map((k, i) => ({ id: str(k.id, 'k' + i), n: num(k.n, i + 1), file: k.file, ts: num(k.ts, Date.now()), caption: str(k.caption), item: str(k.item), plan: k.plan, crop: rect(k.crop), strokes: strokes(k.strokes), w: num(k.w, 4), h: num(k.h, 3) }));
  const d = j.draft, draft = d && planOk(d.plan) ? { plan: d.plan, item: str(d.item), edit: str(d.edit), step: 'draw', crop: rect(d.crop), strokes: strokes(d.strokes) } : null;
  return { format: 'banesa-panorama', version: 2, sketches, draft, nextSketch: Math.max(num(j.nextSketch, 1), ...sketches.map(k => k.n + 1)), title: str(j.title, 'Projekti'), subtitle: str(j.subtitle), date: str(j.date), present: str(j.present), notes: str(j.notes), nextPhoto: Math.max(num(j.nextPhoto, 1), ...photos.map(f => f.n + 1)), changed: num(j.changed), zipped: num(j.zipped), sections, plans, photos };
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
    const names = new Set([...next.plans.flatMap(p => [p.file, p.legend]), ...next.photos.map(f => f.file), ...next.sketches.map(f => f.file)].filter(Boolean));
    clearTimeout(saveT); saveT = null; await saveChain.catch(() => {});
    await tx(['kv', 'files'], 'readwrite', t => {
      const fs = t.objectStore('files'); fs.clear();
      names.forEach(n => fs.put(all[pre + n].slice().buffer, n));
      t.objectStore('kv').put(next, 'project');
    });
    dropUrls(); P = next; sk = P.draft; hist = []; redo = []; drawing = null; openItem = null; filter = 'all'; plan = null; views.clear();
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
  for (const n of new Set([...P.plans.flatMap(p => [p.file, p.legend]), ...P.photos.map(f => f.file), ...P.sketches.map(f => f.file)].filter(Boolean))) {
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
const sketchesOf = id => P.sketches.filter(f => f.item === id);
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
  const open = openItem === i.id, ph = photosOf(i.id), sks = sketchesOf(i.id);
  const meta = h('div', { class: 'meta' });
  const drawMeta = () => meta.replaceChildren(...[i.urgent && h('span', { class: 'tag u' }, 'Urgjente'), ph.length > 0 && h('span', { class: 'tag' }, fotoN(ph.length)), sks.length > 0 && h('span', { class: 'tag' }, skicaN(sks.length)), i.who && h('span', { class: 'tag' }, i.who), i.due && h('span', { class: 'tag' }, 'deri ' + dmy(i.due)), !open && i.note && h('span', { class: 'tag n' }, i.note)].filter(Boolean));
  drawMeta();
  li.append(h('div', { class: 'row' },
    h('button', { class: 'check', role: 'checkbox', 'aria-checked': String(i.status === 'ok'), 'aria-label': 'E kryer: ' + short(title(i)), onclick: () => set(i.status === 'ok' ? 'open' : 'ok') }, h('i', {}, i.status === 'ok' ? tick() : i.status === 'problem' ? '!' : '')),
    h('button', { class: 'body', 'aria-expanded': String(open), onclick: () => { openItem = open ? null : i.id; renderList(); } }, h('span', { class: 'txt' }, i.lead && h('strong', {}, i.lead + ': '), i.text), meta)));
  if (open) {
    const ch = () => { i.updated = Date.now(); drawMeta(); };
    li.append(h('div', { class: 'edit' },
      field('Përgjigjja ose vendimi', 'area', i, 'note', ch),
      h('div', { class: 'two' }, field('Kush', 'text', i, 'who', ch), field('Deri kur', 'date', i, 'due', ch)),
      ph.length + sks.length > 0 && thumbs([...sks, ...ph]),
      h('div', { class: 'acts' },
        h('button', { class: 'btn primary', onclick: () => pick('cam', { item: i.id }) }, 'Bëj foto'),
        h('button', { class: 'btn', onclick: () => pick('gal', { item: i.id }) }, 'Nga galeria'),
        h('button', { class: 'btn', onclick: () => startSketch(i.id) }, 'Skico në plan'),
        h('button', { class: 'btn flag', 'aria-pressed': String(i.status === 'problem'), onclick: () => set(i.status === 'problem' ? 'open' : 'problem') }, 'Problem'),
        i.custom && h('button', { class: 'btn danger', onclick: async () => { if (await ask('Të fshihet pika?', 'Fotot dhe skicat e saj mbeten te «Foto».', 'Fshije', true)) { s.items.splice(s.items.indexOf(i), 1); [...ph, ...sks].forEach(f => { f.item = ''; }); touch(); renderList(); } } }, 'Fshije pikën'))));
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
  return h('div', { class: 'thumbs' }, list.map(f => { const im = h('img', { alt: '', loading: 'lazy' }); fileUrl(f.file).then(u => { im.src = u; }); const k = !!f.strokes; return h('button', { class: 'th' + (k ? ' sk' : ''), 'aria-label': k ? `Hap skicën ${f.n}` : `Hap foton ${f.n}`, onclick: () => k ? viewSketch(f) : viewPhoto(f) }, im, h('b', {}, (k ? 'S' : '') + f.n), f.pin && h('em', { title: 'E shënuar në plan' })); }));
}
function renderPhotos() {
  const by = new Map(); [...P.photos].sort((a, b) => b.ts - a.ts).forEach(f => { const d = dmy(isoDay(new Date(f.ts))); by.has(d) ? by.get(d).push(f) : by.set(d, [f]); });
  $('#v-foto').replaceChildren(h('div', { class: 'pad big stack' },
    h('div', { class: 'acts' }, h('button', { class: 'btn primary', onclick: () => pick('cam', {}) }, 'Bëj foto'), h('button', { class: 'btn', onclick: () => pick('gal', {}) }, 'Nga galeria')),
    P.sketches.length > 0 && h('div', {}, h('h2', {}, 'Skicat'), thumbs([...P.sketches].sort((a, b) => b.n - a.n))),
    by.size ? [...by].map(([d, l]) => h('div', {}, h('h2', {}, d), thumbs(l))) : h('p', { class: 'empty' }, 'Ende nuk ka foto. Mund t’i bësh këtu, te një pikë e listës ose direkt në plan.')));
}
function itemSelect(f) {
  const sel = h('select', { onchange: () => { f.item = sel.value; touch(); } }, h('option', { value: '' }, 'Pa pikë'), P.sections.map(s => h('optgroup', { label: s.title }, s.items.map(i => h('option', { value: i.id }, short(title(i), 70))))));
  sel.value = itemOf(f.item) ? f.item : '';
  return h('label', { class: 'f' }, 'Pika në listë', sel);
}
async function viewPhoto(f) {
  const im = h('img', { class: 'shot', alt: `Foto ${f.n}` }); im.src = await fileUrl(f.file);
  const cap = field('Përshkrimi', 'text', f, 'caption');
  const pl = f.pin && P.plans.find(p => p.id === f.pin.plan);
  openDlg(im, h('div', { class: 'stack' }, h('strong', {}, `Foto ${f.n} · ${stamp(f.ts)}`), cap, itemSelect(f),
    h('div', { class: 'acts' },
      h('button', { class: 'btn primary', onclick: () => dlg.close() }, 'Në rregull'),
      pl && h('button', { class: 'btn', onclick: () => { dlg.close(); if (busySketch()) return; setPlan(pl); show('planet'); centre(f.pin); } }, 'Shiko në plan'),
      h('button', { class: 'btn', onclick: () => { dlg.close(); if (busySketch()) return; if (pl) setPlan(pl); show('planet'); setPlacing({ photo: f }); } }, pl ? 'Zhvendos' : 'Vendos në plan'),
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
  if (sk) { const p = P.plans.find(q => q.id === sk.plan); if (p !== plan) setPlan(p); }
  if (!plan) plan = P.plans.find(p => p.kind === 'plan') || P.plans[0];
  if (!plan) return;
  const axos = P.plans.filter(p => p.kind === '3d'), sel = $('#axo');
  $('#seg').querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.kind === plan.kind)); b.disabled = !P.plans.some(p => p.kind === b.dataset.kind); });
  sel.hidden = plan.kind !== '3d'; sel.replaceChildren(...axos.map(p => h('option', { value: p.id }, p.title))); if (plan.kind === '3d') sel.value = plan.id;
  $('#plan-sub').textContent = plan.kind === '3d' ? plan.sub : `${plan.title} · ${plan.sub}`;
  syncMode(); if (plan.legend) $('#legend-img').src = await fileUrl(plan.legend);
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
  const g = p => P.plans.find(q => q.id === p)?.group === plan.group;
  const list = sk ? [] : [...(showSk ? P.sketches.filter(q => g(q.plan)) : []), ...P.photos.filter(p => p.pin && g(p.pin.plan))], box = $('#pins');
  if (box.children.length !== list.length || list.some((p, i) => box.children[i]._f !== p)) box.replaceChildren(...list.map(p => { const k = !!p.strokes, b = h('button', { class: 'pin' + (k ? ' sk' : ''), 'aria-label': k ? `Skica ${p.n}` : `Foto ${p.n}` }, (k ? 'S' : '') + p.n); b._f = p; return b; }));
  list.forEach((p, i) => { const s = box.children[i].style, a = p.pin || p.crop; s.left = V.x + a.x * w + 'px'; s.top = V.y + a.y * hh + 'px'; });
  drawInk(); placeCrop();
}
function zoomAt(cx, cy, r) { const k = Math.min(Math.max(V.k * r, fitK()), Math.max(fitK() * 12, 2)), q = k / V.k; V = { k, x: cx - (cx - V.x) * q, y: cy - (cy - V.y) * q }; apply(); }
function centre(pin) { V.k = Math.max(V.k, fitK() * 3); V.x = stage.clientWidth / 2 - pin.x * plan.w * V.k; V.y = stage.clientHeight / 2 - pin.y * plan.h * V.k; apply(); }
function setPlacing(p) { placing = p; stage.classList.toggle('placing', !!p); syncMode(); }
function switchPlan(p) {
  if (sk) { // skica mbetet në të njëjtin vizatim; Plani dhe Rryma përputhen
    if (p.group !== plan.group) { if (sk.strokes.length) { toast('Përfundo ose anulo skicën së pari.'); return renderPlans(); } sk.crop = null; }
    sk.plan = p.id; touch();
  }
  setPlan(p); renderPlans();
}
$('#seg').addEventListener('click', e => { const k = e.target.dataset.kind; if (!k || k === plan.kind) return; switchPlan(k === '3d' ? (P.plans.includes(lastAxo) ? lastAxo : P.plans.find(p => p.kind === '3d')) : P.plans.find(p => p.kind === k)); });
$('#axo').addEventListener('change', e => switchPlan(P.plans.find(p => p.id === e.target.value)));
const ptr = new Map(); let moved = false, tapT = 0, tapXY = [0, 0], down = null;
const at = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const ui = e => e.target.closest('.zoom,.fabs,.strip,#legend,#crop,#sk-toggle');
stage.addEventListener('pointerdown', e => { if (ui(e) || inkDown(e)) return; ptr.set(e.pointerId, at(e)); if (ptr.size === 1) { moved = false; down = at(e); } else moved = true; try { stage.setPointerCapture(e.pointerId); } catch {} down && (down.pin = e.target.closest('.pin')); });
stage.addEventListener('pointermove', e => {
  if (inkMove(e)) return;
  if (!ptr.has(e.pointerId)) return; const a = [...ptr.values()], now = at(e), old = ptr.get(e.pointerId);
  if (ptr.size === 1) { if (!moved && Math.hypot(now[0] - down[0], now[1] - down[1]) < 8) return; moved = true; V.x += now[0] - old[0]; V.y += now[1] - old[1]; ptr.set(e.pointerId, now); apply(); }
  else if (ptr.size === 2) { const o = a.find(p => p !== old), d0 = Math.hypot(old[0] - o[0], old[1] - o[1]) || 1, d1 = Math.hypot(now[0] - o[0], now[1] - o[1]) || 1; V.x += (now[0] - old[0]) / 2; V.y += (now[1] - old[1]) / 2; ptr.set(e.pointerId, now); zoomAt((now[0] + o[0]) / 2, (now[1] + o[1]) / 2, d1 / d0); }
});
const up = e => { if (!inkUp(e)) ptr.delete(e.pointerId); };
stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', e => { up(e); moved = true; });
stage.addEventListener('click', e => { // «click» lejon hapjen e kamerës
  const key = e.detail === 0;
  if (ui(e) || (moved && !key) || !plan) return;
  const [x, y] = at(e);
  if (sk) { if (sk.step === 'draw' && tool === 'text') askText((x - V.x) / (plan.w * V.k), (y - V.y) / (plan.h * V.k)); return; }
  if (placing) {
    const px = (x - V.x) / (plan.w * V.k), py = (y - V.y) / (plan.h * V.k);
    if (px < 0 || py < 0 || px > 1 || py > 1) return;
    const pin = { plan: plan.id, x: px, y: py }, p = placing; setPlacing(null);
    if (p.photo) { p.photo.pin = pin; touch(); apply(); toast(`Foto ${p.photo.n} u vendos në plan.`); }
    else openDlg(h('h2', {}, 'Foto në këtë vend'), h('div', { class: 'acts' }, h('button', { class: 'btn primary', onclick: () => { dlg.close(); pick('cam', { pin }); } }, 'Bëj foto'), h('button', { class: 'btn', onclick: () => { dlg.close(); pick('gal', { pin }); } }, 'Nga galeria'), h('button', { class: 'btn', onclick: () => dlg.close() }, 'Anulo')));
    return;
  }
  const pin = (!key && down?.pin) || e.target.closest('.pin'); if (pin) return pin._f.strokes ? viewSketch(pin._f) : viewPhoto(pin._f);
  const t = Date.now(); if (t - tapT < 320 && Math.hypot(x - tapXY[0], y - tapXY[1]) < 30) { zoomAt(x, y, 2.2); tapT = 0; } else { tapT = t; tapXY = [x, y]; }
});
stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(...at(e), Math.exp(-e.deltaY * .0016)); }, { passive: false });
new ResizeObserver(() => { if (tab === 'planet' && plan && views.has(plan.group)) apply(); }).observe(stage);

/* ---------- Skicat ---------- */
const INKS = ['#d4281c', '#1c5fd4', '#14211b'];
let sk = null, tool = 'pen', color = INKS[0], thick = 0, hist = [], redo = [], drawing = null, showSk = true;
let penSeen = false, finger = false; // pas përdorimit të Apple Pencil gishti lëviz planin
try { penSeen = localStorage.getItem('pen') === '1'; } catch {}
const ink = $('#ink'), crop = $('#crop');
const r5 = v => Math.round(v * 1e5) / 1e5;
const busySketch = () => { if (!sk) return false; show('planet'); toast('Përfundo ose anulo skicën së pari.'); return true; };

function paint(x, list, X, Y, W) {
  x.lineCap = x.lineJoin = 'round';
  for (const s of list) {
    const p = s.p, lw = Math.max(s.w * W, .6); x.strokeStyle = x.fillStyle = s.c; x.lineWidth = lw;
    if (s.t === 'text') {
      x.font = `700 ${lw}px Barlow, sans-serif`; x.textBaseline = 'top'; x.textAlign = 'left'; x.strokeStyle = '#fff'; x.lineWidth = lw * .24;
      s.s.split('\n').forEach((l, i) => { const a = X(p[0]), b = Y(p[1]) + i * lw * 1.15; x.strokeText(l, a, b); x.fillText(l, a, b); }); continue;
    }
    x.beginPath();
    if (p.length < 4) { x.arc(X(p[0]), Y(p[1]), lw / 2, 0, 7); x.fill(); continue; }
    x.moveTo(X(p[0]), Y(p[1]));
    if (s.t === 'pen') { for (let i = 2; i < p.length - 2; i += 2) x.quadraticCurveTo(X(p[i]), Y(p[i + 1]), X((p[i] + p[i + 2]) / 2), Y((p[i + 1] + p[i + 3]) / 2)); }
    const ex = X(p.at(-2)), ey = Y(p.at(-1)); x.lineTo(ex, ey);
    if (s.t === 'arrow') { const a = Math.atan2(ey - Y(p[1]), ex - X(p[0])), l = Math.min(lw * 4.5 + 3, Math.hypot(ex - X(p[0]), ey - Y(p[1]))); for (const t of [a + 2.6, a - 2.6]) { x.moveTo(ex, ey); x.lineTo(ex + Math.cos(t) * l, ey + Math.sin(t) * l); } }
    x.stroke();
  }
}
function drawInk() {
  const d = Math.min(devicePixelRatio || 1, 2.5), W = stage.clientWidth, H = stage.clientHeight, x = ink.getContext('2d');
  if (ink.width !== Math.round(W * d) || ink.height !== Math.round(H * d)) { ink.width = Math.round(W * d); ink.height = Math.round(H * d); }
  x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H);
  const w = plan.w * V.k, hh = plan.h * V.k, X = v => V.x + v * w, Y = v => V.y + v * hh;
  if (sk) paint(x, drawing?.stroke ? [...sk.strokes, drawing.stroke] : sk.strokes, X, Y, w);
  else if (showSk) P.sketches.forEach(s => { if (P.plans.find(q => q.id === s.plan)?.group === plan.group) paint(x, s.strokes, X, Y, w); });
}
function syncMode() {
  const draw = sk?.step === 'draw', cr = sk?.step === 'crop';
  $('#place-hint').hidden = !placing; $('#sk-draw').hidden = !draw; $('#tools').hidden = !draw; $('#sk-crop').hidden = !cr; crop.hidden = !cr;
  $('#fabs').hidden = !!placing || !!sk; $('#zoom').hidden = draw; $('#legend').hidden = !!sk || !!placing || !plan?.legend;
  const n = plan ? P.sketches.filter(s => P.plans.find(q => q.id === s.plan)?.group === plan.group).length : 0, tg = $('#sk-toggle');
  tg.hidden = !!sk || !!placing || !n; tg.setAttribute('aria-pressed', String(showSk)); tg.textContent = `Skicat (${n})`;
  stage.classList.toggle('drawing', draw); if (sk) $('#sk-draw strong').textContent = P.sketches.find(q => q.id === sk.edit) ? `Skica ${P.sketches.find(q => q.id === sk.edit).n}` : 'Skicë e re';
  document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
  document.querySelectorAll('[data-ink]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ink === color)));
  document.querySelectorAll('[data-thick]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.thick === thick)));
  $('[data-act=undo]').disabled = !hist.length; $('[data-act=redo]').disabled = !redo.length;
  const f = $('#finger'); f.hidden = !penSeen; f.setAttribute('aria-pressed', String(finger));
}
function startSketch(item = '', old) {
  if (sk) return busySketch();
  if (placing) setPlacing(null);
  if (old) setPlan(P.plans.find(p => p.id === old.plan)); else if (!plan) plan = P.plans.find(p => p.kind === 'plan') || P.plans[0];
  sk = P.draft = { plan: plan.id, item: old ? old.item : item, edit: old ? old.id : '', step: 'draw', crop: old ? { ...old.crop } : null, strokes: old ? structuredClone(old.strokes) : [] };
  hist = []; redo = []; drawing = null; touch(); show('planet');
  if (old) zoomTo(old.crop);
}
function endSketch() { sk = P.draft = null; hist = []; redo = []; drawing = null; touch(); }
function change(next) { hist.push(sk.strokes); if (hist.length > 100) hist.shift(); redo = []; sk.strokes = next; touch(); syncMode(); drawInk(); }
const norm = ([x, y]) => [r5((x - V.x) / (plan.w * V.k)), r5((y - V.y) / (plan.h * V.k))];

function inkDown(e) {
  if (sk?.step !== 'draw') return false;
  const touchy = e.pointerType === 'touch';
  if (e.pointerType === 'pen' && !penSeen) { penSeen = true; try { localStorage.setItem('pen', '1'); } catch {} syncMode(); }
  if (tool === 'text') return false;
  if (drawing) {
    if (!touchy) { if (drawing.type !== 'touch') return true; cancelInk(); } // lapsi fiton ndaj pëllëmbës
    else if (drawing.type !== 'touch') return true;
    else { ptr.set(drawing.id, drawing.last); cancelInk(); return false; } // dy gishta: zmadho
  } else if (touchy && (ptr.size || (penSeen && !finger))) return false;
  if (e.button > 0) return true;
  ptr.clear(); const a = at(e); moved = true;
  drawing = { id: e.pointerId, type: e.pointerType, last: a, stroke: null, before: null };
  if (tool === 'erase') { drawing.before = sk.strokes; erase(a); }
  else { drawing.stroke = { t: tool, c: color, w: r5([3, 7][thick] / (plan.w * V.k)) || 1e-5, p: norm(a) }; drawInk(); }
  try { stage.setPointerCapture(e.pointerId); } catch {}
  return true;
}
function cancelInk() { if (drawing?.before) sk.strokes = drawing.before; drawing = null; drawInk(); }
function inkMove(e) {
  if (!drawing || e.pointerId !== drawing.id) return false;
  const evs = tool === 'pen' && e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
  for (const v of evs) {
    const a = at(v), l = drawing.last; if (Math.hypot(a[0] - l[0], a[1] - l[1]) < 1.2) continue; drawing.last = a;
    if (drawing.before) erase(a); else if (tool === 'pen') drawing.stroke.p.push(...norm(a)); else drawing.stroke.p = [...drawing.stroke.p.slice(0, 2), ...norm(a)];
  }
  drawInk(); return true;
}
function inkUp(e) {
  if (!drawing || e.pointerId !== drawing.id) return false;
  const d = drawing; drawing = null;
  if (d.before) { const now = sk.strokes; sk.strokes = d.before; if (now.length !== d.before.length) change(now); else drawInk(); }
  else if (d.stroke && (d.stroke.t === 'pen' || d.stroke.p.length === 4)) change([...sk.strokes, d.stroke]); else drawInk();
  return true;
}
function box1(s) { // kutia e një vije, në njësi të planit
  if (s.t === 'text') { const x = ink.getContext('2d'); x.save(); x.font = '700 100px Barlow, sans-serif'; const L = s.s.split('\n'), w = Math.max(...L.map(l => x.measureText(l).width)) / 100 * s.w; x.restore(); return [s.p[0], s.p[1], s.p[0] + w, s.p[1] + L.length * 1.15 * s.w * plan.w / plan.h]; }
  const xs = s.p.filter((_, i) => !(i % 2)), ys = s.p.filter((_, i) => i % 2); return [xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)), ys.reduce((a, b) => Math.max(a, b))];
}
function erase([x, y]) {
  const w = plan.w * V.k, hh = plan.h * V.k, R = 13;
  const hit = s => {
    if (s.t === 'text') { const b = box1(s); return x > V.x + b[0] * w - 6 && x < V.x + b[2] * w + 6 && y > V.y + b[1] * hh - 6 && y < V.y + b[3] * hh + 6; }
    const p = s.p; for (let i = 0; i < p.length; i += 2) {
      const ax = V.x + p[i] * w, ay = V.y + p[i + 1] * hh, k = i + 2 < p.length ? i + 2 : i, bx = V.x + p[k] * w - ax, by = V.y + p[k + 1] * hh - ay, l = bx * bx + by * by, t = l ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / l)) : 0;
      if (Math.hypot(x - ax - t * bx, y - ay - t * by) < R + s.w * w / 2) return true;
    } return false;
  };
  const left = sk.strokes.filter(s => !hit(s)); if (left.length !== sk.strokes.length) { sk.strokes = left; drawInk(); }
}
function askText(px, py) {
  if (px < 0 || py < 0 || px > 1 || py > 1) return;
  const w = r5([18, 30][thick] / (plan.w * V.k)), t = h('textarea', { rows: 2 });
  openDlg(h('h2', {}, 'Tekst në plan'), h('div', { class: 'stack' }, h('label', { class: 'f' }, 'Teksti', t), h('div', { class: 'acts' },
    h('button', { class: 'btn', onclick: () => dlg.close() }, 'Anulo'),
    h('button', { class: 'btn primary', onclick: () => { const v = t.value.trim(); if (!v) return t.focus(); dlg.close(); change([...sk.strokes, { t: 'text', c: color, w, p: [r5(px), r5(py)], s: v }]); } }, 'Vendose'))));
  t.focus();
}

/* Prerja */
function zoomTo(c) { const W = stage.clientWidth, H = stage.clientHeight; V.k = Math.min(W / (c.w * plan.w), H / (c.h * plan.h)) * .78; V.k = Math.min(Math.max(V.k, fitK()), Math.max(fitK() * 12, 2)); V.x = W / 2 - (c.x + c.w / 2) * plan.w * V.k; V.y = H / 2 - (c.y + c.h / 2) * plan.h * V.k; apply(); }
function toCrop() {
  if (!sk.strokes.length) return toast('Skica është bosh.');
  const b = sk.strokes.map(box1), pad = .05, ar = plan.w / plan.h, m = .16;
  let x0 = Math.min(...b.map(v => v[0])) - pad, y0 = Math.min(...b.map(v => v[1])) - pad * ar, x1 = Math.max(...b.map(v => v[2])) + pad, y1 = Math.max(...b.map(v => v[3])) + pad * ar;
  if (x1 - x0 < m) { const c = (x0 + x1) / 2; x0 = c - m / 2; x1 = c + m / 2; } if (y1 - y0 < m) { const c = (y0 + y1) / 2; y0 = c - m / 2; y1 = c + m / 2; }
  if (sk.crop) { // korniza e ruajtur zgjerohet vetëm në anën ku vizatimi del jashtë
    const c = sk.crop, R = [Math.min(...b.map(v => v[0])), Math.min(...b.map(v => v[1])), Math.max(...b.map(v => v[2])), Math.max(...b.map(v => v[3]))];
    x0 = R[0] < c.x + .005 ? Math.min(x0, c.x) : c.x; y0 = R[1] < c.y + .005 ? Math.min(y0, c.y) : c.y; x1 = R[2] > c.x + c.w - .005 ? Math.max(x1, c.x + c.w) : c.x + c.w; y1 = R[3] > c.y + c.h - .005 ? Math.max(y1, c.y + c.h) : c.y + c.h;
  }
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1);
  sk.crop = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; sk.step = 'crop'; touch(); syncMode(); zoomTo(sk.crop);
}
function placeCrop() { if (sk?.step !== 'crop' || !sk.crop) return; const w = plan.w * V.k, hh = plan.h * V.k, c = sk.crop; Object.assign(crop.style, { left: V.x + c.x * w + 'px', top: V.y + c.y * hh + 'px', width: c.w * w + 'px', height: c.h * hh + 'px' }); }
let cd = null;
crop.addEventListener('pointerdown', e => { if (cd) return; cd = { id: e.pointerId, c: e.target.dataset.c || 'move', at: at(e), r: { ...sk.crop } }; try { crop.setPointerCapture(e.pointerId); } catch {} e.preventDefault(); });
crop.addEventListener('pointermove', e => {
  if (!cd || cd.id !== e.pointerId) return; const a = at(e), w = plan.w * V.k, hh = plan.h * V.k, dx = (a[0] - cd.at[0]) / w, dy = (a[1] - cd.at[1]) / hh, r = cd.r, mx = Math.min(56 / w, r.w), my = Math.min(56 / hh, r.h);
  let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
  if (cd.c === 'move') { x0 = Math.min(1 - r.w, Math.max(0, x0 + dx)); y0 = Math.min(1 - r.h, Math.max(0, y0 + dy)); x1 = x0 + r.w; y1 = y0 + r.h; }
  else { if (cd.c.includes('w')) x0 = Math.min(x1 - mx, Math.max(0, x0 + dx)); if (cd.c.includes('e')) x1 = Math.max(x0 + mx, Math.min(1, x1 + dx)); if (cd.c.includes('n')) y0 = Math.min(y1 - my, Math.max(0, y0 + dy)); if (cd.c.includes('s')) y1 = Math.max(y0 + my, Math.min(1, y1 + dy)); }
  sk.crop = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; placeCrop();
});
['pointerup', 'pointercancel'].forEach(t => crop.addEventListener(t, e => { if (cd?.id === e.pointerId) { cd = null; touch(); } }));
let savingSk = false;
async function saveSketch() {
  if (savingSk) return; savingSk = true;
  try {
    const p = plan, c = sk.crop, im = new Image(); im.src = await fileUrl(p.file); await im.decode(); await document.fonts.load('700 20px Barlow');
    const cw = c.w * p.w, ch = c.h * p.h, s = Math.min(3, 2400 / Math.max(cw, ch)), cv = h('canvas', { width: Math.round(cw * s), height: Math.round(ch * s) }), x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, c.x * p.w, c.y * p.h, cw, ch, 0, 0, cv.width, cv.height);
    paint(x, sk.strokes, v => (v - c.x) * p.w * s, v => (v - c.y) * p.h * s, p.w * s);
    const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', .9)); if (!b) throw new Error('skica'); const buf = await b.arrayBuffer();
    let rec = P.sketches.find(q => q.id === sk.edit); const isNew = !rec, n = rec ? rec.n : P.nextSketch;
    const file = rec ? rec.file : `skica/skica-${String(n).padStart(3, '0')}.jpg`;
    await tx('files', 'readwrite', t => { t.objectStore('files').put(buf, file); });
    const u = urls.get(file); if (u) { URL.revokeObjectURL(u); urls.delete(file); }
    if (isNew) { rec = { id: `k${Date.now()}-${n}`, n, file, caption: '', item: sk.item }; P.sketches.push(rec); P.nextSketch = n + 1; }
    Object.assign(rec, { ts: Date.now(), plan: p.id, crop: { ...c }, strokes: sk.strokes, w: cv.width, h: cv.height }); cv.width = 0;
    endSketch(); await saveNow(); showSk = true; syncMode(); apply(); toast(`Skica ${n} u ruajt.`); viewSketch(rec);
  } catch (e) { console.error(e); toast('Skica nuk u ruajt. Provo përsëri.'); } finally { savingSk = false; }
}
async function viewSketch(f) {
  const im = h('img', { class: 'shot light', alt: `Skica ${f.n}` }), pl = P.plans.find(p => p.id === f.plan); im.src = await fileUrl(f.file);
  openDlg(im, h('div', { class: 'stack' }, h('strong', {}, `Skica ${f.n} · ${stamp(f.ts)}`), h('span', { class: 'small' }, pl.title), field('Përshkrimi', 'text', f, 'caption'), itemSelect(f), h('div', { class: 'acts' },
    h('button', { class: 'btn primary', onclick: () => dlg.close() }, 'Në rregull'),
    h('button', { class: 'btn', onclick: () => { dlg.close(); startSketch('', f); } }, 'Ndrysho'),
    tab !== 'planet' && h('button', { class: 'btn', onclick: () => { dlg.close(); if (busySketch()) return; showSk = true; setPlan(pl); show('planet'); zoomTo(f.crop); } }, 'Shiko në plan'),
    h('button', { class: 'btn danger', onclick: async () => {
      if (!await ask(`Të fshihet skica ${f.n}?`, 'Skica fshihet nga ky projekt dhe nuk kthehet.', 'Fshije', true)) return;
      P.sketches.splice(P.sketches.indexOf(f), 1); if (sk?.edit === f.id) sk.edit = ''; P.changed = Date.now(); await saveNow();
      await tx('files', 'readwrite', t => { t.objectStore('files').delete(f.file); }); const u = urls.get(f.file); if (u) { URL.revokeObjectURL(u); urls.delete(f.file); }
      tabs[tab]();
    } }, 'Fshije'))));
  dlg.addEventListener('close', () => { if (P.sketches.includes(f)) tabs[tab](); }, { once: true });
}
$('#tools').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tool) tool = b.dataset.tool; else if (b.dataset.ink) { color = b.dataset.ink; if (tool === 'erase') tool = 'pen'; } else if (b.dataset.thick) thick = +b.dataset.thick; else if (b.id === 'finger') finger = !finger; syncMode(); });
stage.addEventListener('touchmove', e => { if (sk) e.preventDefault(); }, { passive: false });

/* ---------- Raporti ---------- */
let scope = 'all';
function renderReport() {
  const today = isoDay(new Date()), isT = f => isoDay(new Date(f.ts)) === today, cnt = f => { const p = P.photos.filter(f).length, k = P.sketches.filter(f).length; return fotoN(p) + (k ? ', ' + skicaN(k) : ''); };
  const radio = (v, l) => h('button', { class: 'chip', 'aria-pressed': String(scope === v), onclick: () => { scope = v; renderReport(); } }, l);
  const busy = async (b, label, fn) => { const o = b.textContent; b.disabled = true; b.textContent = label; await new Promise(r => setTimeout(r, 40)); try { await fn(); } catch (e) { console.error(e); toast('Nuk u krijua. Provo përsëri.'); } finally { b.disabled = false; b.textContent = o; } };
  const unsaved = P.changed > (P.zipped || 0);
  $('#v-raporti').replaceChildren(
    h('div', { class: 'block stack' }, h('h2', {}, 'Raporti PDF'), field('Titulli', 'text', P, 'title'), field('Data', 'date', P, 'date'), field('Të pranishëm', 'text', P, 'present'), field('Shënime të përgjithshme', 'area', P, 'notes'),
      h('div', { class: 'acts' }, radio('all', `Të gjitha (${cnt(() => true)})`), radio('today', `Vetëm sot (${cnt(isT)})`)),
      h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, 'Po krijohet PDF…', async () => { const f = await makePdf(scope); offer(f, 'Raporti është gati', f.name); }) }, 'Krijo PDF')),
    h('div', { class: 'block stack' }, h('h2', {}, 'Projekti (ZIP)'), h('p', { class: 'small', style: 'margin:0' }, P.zipped ? `Ruajtur së fundi: ${stamp(P.zipped)}.${unsaved ? ' Ka ndryshime të reja.' : ''}` : 'Ende nuk është ruajtur në ZIP. Fotot dhe skicat janë vetëm në këtë pajisje.'),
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
  const photos = P.photos.filter(f => scope === 'all' || isoDay(new Date(f.ts)) === isoDay(new Date())).sort((a, b) => a.n - b.n), sketches = P.sketches.filter(f => scope === 'all' || isoDay(new Date(f.ts)) === isoDay(new Date())).sort((a, b) => a.n - b.n), inc = new Set([...photos, ...sketches]);
  const a = items(), nOk = a.filter(i => i.status === 'ok').length, nBad = a.filter(i => i.status === 'problem').length;

  para(P.title, L, R - L, 24, 'bold'); if (P.subtitle) para(P.subtitle, L, R - L, 13, 'normal', MUTE); y += 4;
  [['Data', dmy(P.date)], ['Të pranishëm', P.present], ['Gjendja', `${nOk} të kryera, ${nBad} me problem, ${a.length - nOk - nBad} të hapura (gjithsej ${a.length})`], ['Foto', String(photos.length)], ['Skica', sketches.length ? String(sketches.length) : '']].forEach(([k, v]) => { if (!v) return; font(10.5, 'bold'); doc.text(k, L, y + 3); const y0 = y; para(v, L + 32, R - L - 32, 10.5); y = Math.max(y, y0 + 5) + .8; });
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
      const fs = photosOf(i.id).filter(f => inc.has(f)).map(f => f.n).sort((p, q) => p - q), ks = sketchesOf(i.id).filter(f => inc.has(f)).map(f => f.n).sort((p, q) => p - q), m = [i.status === 'problem' && 'PROBLEM', i.who && 'Kush: ' + i.who, i.due && 'Deri: ' + dmy(i.due), fs.length && 'Foto ' + fs.join(', '), ks.length && 'Skica ' + ks.join(', ')].filter(Boolean).join('   ');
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
  // Skicat, pastaj fotot: dy në faqe
  for (const group of [sketches, photos]) for (let i = 0; i < group.length; i++) {
    const f = group[i], isSk = !!f.strokes, slot = i % 2, top = 18 + slot * 132; if (!slot) doc.addPage('a4', 'portrait');
    const buf = await getFile(f.file); if (!buf) continue;
    const s = Math.min((R - L) / f.w, 104 / f.h), w = f.w * s, hh = f.h * s;
    doc.addImage(new Uint8Array(buf), 'JPEG', L, top, w, hh, undefined, 'NONE'); if (isSk) { doc.setDrawColor(...LINE); doc.setLineWidth(.25); doc.rect(L, top, w, hh); }
    y = top + hh + 1.5; font(11, 'bold'); doc.text(`${isSk ? 'Skica' : 'Foto'} ${f.n}`, L, y + 4); font(9.5, 'normal', MUTE); doc.text(safe(stamp(f.ts) + (isSk ? ' · ' + (P.plans.find(p => p.id === f.plan)?.title || '') : '')), L + 20, y + 4); y += 6;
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
const acts = { 'open-zip': () => $('#in-zip').click(), 'zoom-in': () => mid(1.6), 'zoom-out': () => mid(1 / 1.6), 'zoom-fit': () => { fit(); apply(); }, 'place-new': () => setPlacing({}), 'place-cancel': () => setPlacing(null),
  'sketch': () => startSketch(), 'sk-done': toCrop, 'sk-back': () => { sk.step = 'draw'; touch(); syncMode(); }, 'sk-all': () => { sk.crop = { x: 0, y: 0, w: 1, h: 1 }; touch(); zoomTo(sk.crop); }, 'sk-save': saveSketch,
  'sk-cancel': async () => { if (sk.strokes.length && !await ask(sk.edit ? 'Të hiqen ndryshimet?' : 'Të hiqet skica?', sk.edit ? 'Skica mbetet siç ishte para ndryshimit.' : 'Çka ke vizatuar nuk ruhet.', 'Hiqe', true)) return; endSketch(); syncMode(); apply(); },
  'sk-toggle': () => { showSk = !showSk; syncMode(); apply(); },
  'undo': () => { if (!hist.length) return; redo.push(sk.strokes); sk.strokes = hist.pop(); touch(); syncMode(); drawInk(); }, 'redo': () => { if (!redo.length) return; hist.push(sk.strokes); sk.strokes = redo.pop(); touch(); syncMode(); drawInk(); } };
document.addEventListener('click', e => { const b = e.target.closest('[data-act],[data-tab]'); if (!b) return; if (b.dataset.tab) show(b.dataset.tab); else acts[b.dataset.act]?.(); });

(async () => {
  try { P = await tx('kv', 'readonly', t => t.objectStore('kv').get('project')); } catch (e) { console.error(e); toast('Ky shfletues nuk lejon ruajtjen. Mos përdor dritare private.'); }
  if (P) { P.sketches ||= []; P.nextSketch ||= 1; P.version = 2; sk = P.draft ||= null; if (sk) sk.step = 'draw'; show('lista'); } else $('#start').hidden = false;
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data?.v && e.data.v !== VERSION) toast('Ka version të ri. Mbylle aplikacionin dhe hape përsëri.'); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

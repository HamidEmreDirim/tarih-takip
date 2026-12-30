import { openStore, cloud, localRecords, clearLocal } from './store.js';
import { today, status, leftText, fmt, nextDate, REPEAT, importRows, toCSV, toICS, iso, daysLeft } from './util.js';

const $ = s => document.querySelector(s);
const e = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const low = s => String(s ?? '').toLocaleLowerCase('tr');
const DEF = { title: 'Tarih takibi', warn: 7, green: '#bfe8c4', yellow: '#ffe58a', red: '#ff9f97', accent: '#4b3fe0', theme: 'auto', paint: 'full', layout: 'cards', fields: [] };
const NAMES = { green: 'Uzak', yellow: 'Yaklaşan', red: 'Geldi' };
const PALETTES = { Yumuşak: ['#bfe8c4', '#ffe58a', '#ff9f97'], Canlı: ['#4ccb5f', '#ffd21f', '#ff4d4d'], Pastel: ['#d6efe0', '#fbeec1', '#f8cfd3'] };

const S = { user: undefined, recs: [], set: { ...DEF }, view: 'list', tab: 'all', q: '', sort: 'date', label: '', month: today().slice(0, 7), ready: false };
let store, day = today();

function clean(s = {}) {
  const o = { ...DEF, ...s };
  for (const k of ['green', 'yellow', 'red', 'accent']) if (!/^#[0-9a-f]{6}$/i.test(o[k])) o[k] = DEF[k];
  o.warn = Math.min(365, Math.max(1, Math.round(+o.warn) || DEF.warn));
  o.title = String(o.title || DEF.title).slice(0, 60);
  o.fields = (Array.isArray(o.fields) ? o.fields : []).filter(f => f?.id && f?.name).slice(0, 8);
  return o;
}
const I = {
  list: '<rect x="4" y="4" width="16" height="16" rx="5"/><path d="m8.5 12 2.5 2.5 4.5-5"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="4"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  done: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>', set: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>', search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>', filter: '<path d="M5 8h14M8 12h8M10.5 16h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', dots: '<path d="M12 6h.01M12 12h.01M12 18h.01" stroke-width="3"/>', date: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16"/>',
  tag: '<path d="M4 5v6l9 9 7-7-9-9H5z"/><path d="M8.5 8.5h.01" stroke-width="3"/>', rep: '<path d="M5 11a7 7 0 0 1 12-4l2 2M19 13a7 7 0 0 1-12 4l-2-2M19 4v5h-5M5 20v-5h5"/>', out: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M4 12h11M11 8l4 4-4 4"/>'
};
const ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const face = '<svg viewBox="0 0 24 24" aria-hidden="true" class="face"><rect x="2" y="4" width="20" height="18" rx="6"/><path d="M8 2v4M16 2v4M8 12v1.5M16 12v1.5M9.5 16.5q2.5 2 5 0"/></svg>';
const full = r => `${r.first} ${r.last}`.trim();
const avatar = n => { const h = [...n].reduce((a, c) => (a * 31 + c.codePointAt(0)) % 360, 7); return `<span class="av" style="--h:${h}">${e((Array.from(n)[0] || '?').toLocaleUpperCase('tr'))}</span>`; };
const ink = hex => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b > .18 ? '#17171a' : '#ffffff'; };
const active = () => S.recs.filter(r => !r.done);
const st = r => status(r, S.set.warn, day);

let toastT;
function toast(msg, undo) {
  const t = $('#toast'); t.innerHTML = `<span>${e(msg)}</span>${undo ? '<button>Geri al</button>' : ''}`; t.className = 'on';
  if (undo) t.querySelector('button').onclick = () => { t.className = ''; undo(); };
  clearTimeout(toastT); toastT = setTimeout(() => t.className = '', undo ? 7000 : 3500);
}
const fail = err => { console.error(err); toast(err?.code === 'permission-denied' ? 'Veritabanı izin vermedi. Firestore kurallarını kontrol edin.' : 'İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.'); };
const run = p => Promise.resolve(p).catch(fail);
const saveSet = patch => { S.set = clean({ ...S.set, ...patch }); theme(); run(store.settings(S.set)); };

function theme() {
  const r = document.documentElement, s = S.set;
  r.dataset.theme = s.theme;
  for (const k of ['green', 'yellow', 'red', 'accent']) { r.style.setProperty(`--${k}`, s[k]); r.style.setProperty(`--${k}-ink`, ink(s[k])); }
  document.title = s.title;
}
function filtered(list) {
  const q = low(S.q).trim();
  return list.filter(r => (!S.label || r.label === S.label) && (!q || low([full(r), r.label, r.note, fmt(r.date), ...Object.values(r.extra || {})].join(' ')).includes(q)))
    .sort((a, b) => S.sort === 'name' ? full(a).localeCompare(full(b), 'tr') : S.sort === 'new' ? (b.at || 0) - (a.at || 0) : a.date.localeCompare(b.date) || full(a).localeCompare(full(b), 'tr'));
}
const meta = r => [`<span>${ic('date')}${fmt(r.date)}</span>`, r.done ? '' : `<b>${leftText(r.date, day)}</b>`, r.label && `<span>${ic('tag')}${e(r.label)}</span>`, r.repeat !== 'none' && REPEAT[r.repeat] && `<span>${ic('rep')}${REPEAT[r.repeat]}</span>`,
  ...S.set.fields.map(f => r.extra?.[f.id] && `<span>${e(f.name)}: ${e(r.extra[f.id])}</span>`), r.note && `<span class="note">${e(r.note)}</span>`].filter(Boolean).join('<i>•</i>');
const check = r => `<input type="checkbox" data-act="done" data-id="${e(r.id)}" ${r.done ? 'checked' : ''} aria-label="${e(full(r))} tamamlandı">`;
const kebab = r => `<button class="icon" data-act="menu" data-id="${e(r.id)}" aria-label="${e(full(r))} seçenekleri">${ic('dots')}</button>`;
const cls = r => r.done ? 'isdone' : `${st(r)} ${S.set.paint}`;
const card = r => `<article class="card ${cls(r)}">${check(r)}<button class="body" data-act="edit" data-id="${e(r.id)}"><strong>${e(full(r))}</strong><span class="meta">${meta(r)}</span></button>${avatar(full(r))}${kebab(r)}</article>`;
const table = l => `<div class="scroll"><table><thead><tr><th></th><th>İsim</th><th>Soyisim</th><th>Tarih</th><th>Durum</th><th>Etiket</th>${S.set.fields.map(f => `<th>${e(f.name)}</th>`).join('')}<th></th></tr></thead><tbody>${l.map(r => `<tr class="${cls(r)}"><td>${check(r)}</td><td><button class="link" data-act="edit" data-id="${e(r.id)}">${e(r.first || '—')}</button></td><td>${e(r.last)}</td><td>${fmt(r.date)}</td><td>${r.done ? 'Tamamlandı' : leftText(r.date, day)}</td><td>${e(r.label)}</td>${S.set.fields.map(f => `<td>${e(r.extra?.[f.id])}</td>`).join('')}<td>${kebab(r)}</td></tr>`).join('')}</tbody></table></div>`;
const rows = l => S.set.layout === 'table' ? table(l) : `<div class="cards">${l.map(card).join('')}</div>`;
const empty = (t, p, b = '') => `<div class="empty">${face}<h2>${t}</h2><p>${p}</p>${b}</div>`;

const V = {
  list() {
    const base = filtered(active()), n = k => base.filter(r => k === 'all' || st(r) === k).length, l = base.filter(r => S.tab === 'all' || st(r) === S.tab);
    return `<div class="headrow"><h1>${e(S.set.title)}</h1><div class="seg small" role="group" aria-label="Görünüm">${[['cards', 'Kart'], ['table', 'Tablo']].map(([k, t]) => `<button data-act="layout" data-v="${k}" aria-pressed="${S.set.layout === k}">${t}</button>`).join('')}</div></div>
    <div class="seg" role="group" aria-label="Duruma göre">${[['all', 'Tümü'], ...Object.entries(NAMES)].map(([k, t]) => `<button data-act="tab" data-v="${k}" aria-pressed="${S.tab === k}">${k !== 'all' ? `<u class="dot ${k}"></u>` : ''}${t} <small>${n(k)}</small></button>`).join('')}</div>
    ${!S.ready ? '<p class="muted">Yükleniyor…</p>' : l.length ? rows(l) : active().length ? empty('Eşleşen kayıt yok', 'Aramayı, filtreyi veya üstteki sekmeyi değiştirin.') : empty('Henüz kayıt yok', 'İsim ve tarih ekleyin, rengi kendiliğinden ayarlansın.', '<div class="btns"><button class="create" data-act="add">Kayıt ekle</button><button class="plain" data-act="import">Excel’den aktar</button></div>')}`;
  },
  done() {
    const l = filtered(S.recs.filter(r => r.done));
    return `<h1>Tamamlananlar</h1>${l.length ? rows(l) : empty('Burada kayıt yok', 'Listede işaretlediğiniz kayıtlar burada durur.')}`;
  },
  cal() {
    const [y, m] = S.month.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, by = {};
    filtered(active()).forEach(r => (by[r.date] ||= []).push(r));
    const name = new Intl.DateTimeFormat('tr', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, 1));
    return `<div class="headrow"><h1>${name}</h1><div class="btns"><button class="plain" data-act="month" data-v="-1" aria-label="Önceki ay">‹</button><button class="plain" data-act="month" data-v="0">Bugün</button><button class="plain" data-act="month" data-v="1" aria-label="Sonraki ay">›</button></div></div>
    <div class="cal">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(d => `<div class="dow">${d}</div>`).join('')}${'<div></div>'.repeat(lead)}${Array.from({ length: n }, (_, i) => { const d = iso(y, m, i + 1); return `<div class="day${d === day ? ' now' : ''}"><button class="num" data-act="add" data-date="${d}" aria-label="${fmt(d)} için kayıt ekle">${i + 1}</button>${(by[d] || []).map(r => `<button class="chip ${st(r)}" data-act="edit" data-id="${e(r.id)}">${e(full(r))}</button>`).join('')}</div>`; }).join('')}</div>`;
  },
  set() {
    const s = S.set, col = (k, t) => `<label>${t}<input type="color" data-set="${k}" value="${s[k]}"></label>`, sel = (k, o) => `<select data-set="${k}">${Object.entries(o).map(([v, t]) => `<option value="${v}" ${s[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    return `<h1>Ayarlar</h1>
    <section><h2>Takip</h2><label>Başlık<input data-set="title" maxlength="60" value="${e(s.title)}"></label><label>Kaç gün kala sarı olsun?<input type="number" min="1" max="365" data-set="warn" value="${s.warn}"></label></section>
    <section><h2>Renkler</h2><div class="btns">${Object.entries(PALETTES).map(([n, c]) => `<button class="plain" data-act="palette" data-v="${n}">${c.map(x => `<u class="dot" style="background:${x}"></u>`).join('')}${n}</button>`).join('')}</div>${col('green', 'Uzak tarih')}${col('yellow', 'Yaklaşan tarih')}${col('red', 'Gelen tarih')}${col('accent', 'Vurgu rengi')}<label>Boyama${sel('paint', { full: 'Satırın tamamı', edge: 'Yalnızca kenar' })}</label><label>Tema${sel('theme', { auto: 'Cihaza göre', light: 'Açık', dark: 'Koyu' })}</label></section>
    <section><h2>Ek alanlar</h2><p class="muted">Telefon, poliçe no gibi kendi alanlarınızı ekleyin. En fazla 8.</p>${s.fields.map(f => `<div class="row"><input data-field="${e(f.id)}" maxlength="40" value="${e(f.name)}" aria-label="Alan adı"><button class="plain" data-act="delfield" data-id="${e(f.id)}">Kaldır</button></div>`).join('')}${s.fields.length < 8 ? '<form id="ff" class="row"><input name="n" maxlength="40" required placeholder="Yeni alan adı" aria-label="Yeni alan adı"><button class="plain">Alan ekle</button></form>' : ''}</section>
    <section><h2>Veriler</h2><div class="btns"><button class="plain" data-act="import">Excel’den aktar</button><button class="plain" data-act="csv">Excel için indir (CSV)</button><button class="plain" data-act="ics">Takvime aktar (ICS)</button></div><p class="muted">ICS dosyasını telefon takviminize eklerseniz ${s.warn} gün önce ve o gün hatırlatma alırsınız.</p><button class="plain danger" data-act="wipe">Tüm kayıtları sil</button></section>
    ${cloud ? `<section><h2>Hesap</h2><p class="muted">${e(S.user?.email)}</p><button class="plain" data-act="signout">Çıkış yap</button></section>` : ''}`;
  }
};

function frame() {
  const nav = [['list', 'Kayıtlar', 'list'], ['cal', 'Takvim', 'cal'], ['done', 'Tamamlananlar', 'done'], ['set', 'Ayarlar', 'set']], b = ([v, t, i]) => `<button class="icon" data-act="view" data-v="${v}" aria-label="${t}" title="${t}" ${S.view === v ? 'aria-current="page"' : ''}>${ic(i)}</button>`;
  const due = active().filter(r => st(r) === 'red').length, who = S.user?.name;
  $('#rail').innerHTML = nav.slice(0, 3).map(b).join('') + '<span class="grow"></span>' + b(nav[3]) + (who ? `<button class="icon" data-act="signout" title="Çıkış yap" aria-label="Çıkış yap">${ic('out')}</button>${avatar(who)}` : '');
  $('#dock').innerHTML = `<span class="mob">${b(nav[0])}${b(nav[1])}</span><button class="icon" data-act="add" aria-label="Kayıt ekle" title="Kayıt ekle">${ic('plus')}</button><button class="icon desk" data-act="focus" aria-label="Ara" title="Ara">${ic('search')}</button><button class="icon" data-act="summary" aria-label="Günün özeti" title="Günün özeti">${face}${due ? `<em>${due}</em>` : ''}</button><span class="mob">${b(nav[2])}${b(nav[3])}</span>`;
  $('#back').innerHTML = ic('back'); $('#back').style.visibility = S.view === 'list' ? 'hidden' : '';
  $('#searchIcon').innerHTML = ic('search');
  const n = (S.sort !== 'date') + !!S.label;
  $('#filterBtn').innerHTML = ic('filter') + (n ? `<em>${n}</em>` : '');
  $('#crumb').textContent = nav.find(x => x[0] === S.view)[1];
  $('#search').style.visibility = $('#filterBtn').style.visibility = S.view === 'set' ? 'hidden' : '';
  const loc = cloud && S.ready && S.user ? localRecords().length : 0;
  $('#banner').innerHTML = !cloud ? '<p>Google girişi henüz bağlı değil. Kayıtlar yalnızca bu tarayıcıda duruyor.</p>' : loc ? `<p>Bu tarayıcıda ${loc} eski kayıt var. <button class="link" data-act="migrate">Hesabıma aktar</button></p>` : '';
}
function render(force) {
  if (S.user === undefined) return;
  $('#login').hidden = !!S.user; $('#shell').hidden = !S.user;
  theme();
  if (!S.user) { $('#login').innerHTML = `<div class="box">${face}<h1>Tarih Takip</h1><p>Yaklaşan tarihleri renklerle takip edin. Kayıtlarınızı yalnızca siz görürsünüz.</p><button class="google" data-act="signin"><svg viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.7H9v3.3h4.8a4 4 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z"/><path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-3-2.2a5.4 5.4 0 0 1-8-2.900H1v2.300A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M4 10.700a5.400 5.400 0 0 1 0-3.400V5H1a9 9 0 0 0 0 8z"/><path fill="#EA4335" d="M9 3.600c1.300 0 2.500.5 3.400 1.300L15 2.300A9 9 0 0 0 1 5l3 2.300a5.400 5.400 0 0 1 5-3.700z"/></svg>Google ile giriş yap</button></div>`; return; }
  frame();
  // Ayarlarda yazarken odağın kaybolmaması için ekran yalnızca gerektiğinde yeniden çizilir.
  if (S.view !== 'set' || force) $('#main').innerHTML = V[S.view]();
}

function form(r, date) {
  const x = r || { first: '', last: '', date: date || '', label: '', note: '', repeat: 'none', extra: {} }, d = $('#dlg');
  const labels = [...new Set(S.recs.map(r => r.label).filter(Boolean))];
  d.innerHTML = `<form id="rf"><h2>${r ? 'Kaydı düzenle' : 'Yeni kayıt'}</h2><div class="two"><label>İsim<input name="first" required maxlength="80" value="${e(x.first)}" autocomplete="off"></label><label>Soyisim<input name="last" maxlength="80" value="${e(x.last)}" autocomplete="off"></label></div><div class="two"><label>Tarih<input name="date" type="date" required min="1900-01-01" max="2999-12-31" value="${e(x.date)}"></label><label>Tekrar<select name="repeat">${Object.entries(REPEAT).map(([k, t]) => `<option value="${k}" ${x.repeat === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div><label>Etiket<input name="label" maxlength="40" list="labels" value="${e(x.label)}" placeholder="Doğum günü, sözleşme…"></label><datalist id="labels">${labels.map(l => `<option value="${e(l)}">`).join('')}</datalist>${S.set.fields.map(f => `<label>${e(f.name)}<input name="x_${e(f.id)}" maxlength="200" value="${e(x.extra?.[f.id])}"></label>`).join('')}<label>Not<textarea name="note" rows="2" maxlength="1000">${e(x.note)}</textarea></label><div class="btns end"><button type="button" class="plain" data-act="close">Vazgeç</button><button class="create">Kaydet</button></div></form>`;
  $('#rf').onsubmit = ev => {
    ev.preventDefault(); const f = new FormData(ev.target), g = k => String(f.get(k) || '').trim(), dt = g('date');
    if (!g('first')) return toast('İsim yazın.');
    const extra = { ...x.extra }; S.set.fields.forEach(q => extra[q.id] = g('x_' + q.id));
    run(store.put([{ ...x, id: r?.id || crypto.randomUUID(), at: x.at || Date.now(), done: !!x.done, first: g('first'), last: g('last'), date: dt, day: r && r.date === dt ? r.day || +dt.slice(8) : +dt.slice(8), label: g('label'), note: g('note'), repeat: g('repeat'), extra }]));
    d.close();
  };
  d.showModal();
}
function importForm() {
  const d = $('#dlg');
  d.innerHTML = `<form id="imp"><h2>Excel’den aktar</h2><p class="muted">Excel’de satırları seçip kopyalayın ve buraya yapıştırın. Sıra: İsim, Soyisim, Tarih. İsterseniz CSV dosyası da seçebilirsiniz.</p><textarea name="t" rows="7" placeholder="Ayşe&#9;Yılmaz&#9;15.03.2027" aria-label="Yapıştırılan satırlar"></textarea><input type="file" accept=".csv,.txt,.tsv" aria-label="CSV dosyası"><div class="btns end"><button type="button" class="plain" data-act="close">Vazgeç</button><button class="create">Aktar</button></div></form>`;
  const f = $('#imp');
  f.querySelector('[type=file]').onchange = async ev => { if (ev.target.files[0]) f.t.value = await ev.target.files[0].text(); };
  f.onsubmit = ev => {
    ev.preventDefault(); const { good, bad } = importRows(f.t.value, S.set.fields);
    if (!good.length) return toast('Okunabilen satır yok. Tarihi 15.03.2027 biçiminde yazın.');
    run(store.put(good.map(r => ({ ...r, id: crypto.randomUUID(), at: Date.now(), done: false, day: +r.date.slice(8) })))); d.close();
    toast(`${good.length} kayıt eklendi${bad ? `, ${bad} satır okunamadı` : ''}.`);
  };
  d.showModal();
}
function pop(anchor, html) {
  const p = $('#pop'), b = anchor.getBoundingClientRect(); p.innerHTML = html; p.hidden = false;
  const w = p.offsetWidth, h = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(b.right - w, innerWidth - w - 8)) + 'px';
  p.style.top = (b.bottom + h + 12 > innerHeight ? Math.max(8, b.top - h - 6) : b.bottom + 6) + 'px';
}
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
function confirmBox(title, text, yes, fn) {
  const d = $('#dlg'); d.innerHTML = `<form method="dialog"><h2>${title}</h2><p>${text}</p><div class="btns end"><button class="plain">Vazgeç</button><button class="plain danger" value="y">${yes}</button></div></form>`;
  d.onclose = () => { d.onclose = null; if (d.returnValue === 'y') fn(); }; d.returnValue = ''; d.showModal();
}

const A = {
  view: t => { S.view = t.dataset.v; render(true); scrollTo(0, 0); }, tab: t => { S.tab = t.dataset.v; render(); }, layout: t => { saveSet({ layout: t.dataset.v }); render(); },
  add: t => form(null, t.dataset.date), edit: (t, r) => form(r), close: () => $('#dlg').close(), import: importForm,
  focus: () => { if (S.view === 'set') { S.view = 'list'; render(); } $('#q').focus(); },
  done(t, r) {
    if (!r.done && (r.repeat === 'month' || r.repeat === 'year')) { const n = { ...r, date: nextDate(r.date, r.repeat, r.day || +r.date.slice(8), day) }; run(store.put([n])); toast(`Sonraki tarih: ${fmt(n.date)}`, () => run(store.put([r]))); }
    else { run(store.put([{ ...r, done: !r.done }])); toast(r.done ? 'Listeye geri alındı.' : 'Tamamlandı.', () => run(store.put([r]))); }
  },
  menu: (t, r) => pop(t, `<button data-act="edit" data-id="${e(r.id)}">Düzenle</button><button data-act="copy" data-id="${e(r.id)}">Kopyasını oluştur</button><button class="danger" data-act="del" data-id="${e(r.id)}">Sil</button>`),
  copy: (t, r) => run(store.put([{ ...r, id: crypto.randomUUID(), at: Date.now(), done: false }])),
  del: (t, r) => { run(store.remove([r.id])); toast(`${full(r)} silindi.`, () => run(store.put([r]))); },
  filter: t => { const l = [...new Set(S.recs.map(r => r.label).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr')); pop(t, `<label>Sırala<select data-flt="sort">${[['date', 'Tarihe göre'], ['name', 'İsme göre'], ['new', 'Son eklenen']].map(([k, n]) => `<option value="${k}" ${S.sort === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Etiket<select data-flt="label"><option value="">Tüm etiketler</option>${l.map(x => `<option ${S.label === x ? 'selected' : ''}>${e(x)}</option>`).join('')}</select></label>`); },
  summary: t => { const g = k => filteredByStatus(k), line = r => `<button data-act="edit" data-id="${e(r.id)}"><u class="dot ${st(r)}"></u>${e(full(r))}<small>${leftText(r.date, day)}</small></button>`, a = [...g('red'), ...g('yellow')]; pop(t, `<h3>${a.length ? `${g('red').length} geldi, ${g('yellow').length} yaklaşıyor` : 'Yaklaşan tarih yok'}</h3>${a.slice(0, 8).map(line).join('')}`); },
  month: t => { const v = +t.dataset.v, [y, m] = S.month.split('-').map(Number), i = y * 12 + m - 1 + v; S.month = v ? `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}` : day.slice(0, 7); render(); },
  palette: t => { const [green, yellow, red] = PALETTES[t.dataset.v]; saveSet({ green, yellow, red }); render(true); },
  delfield: t => { const old = S.set.fields; saveSet({ fields: old.filter(f => f.id !== t.dataset.id) }); render(true); toast('Alan kaldırıldı.', () => { saveSet({ fields: old }); render(true); }); },
  csv: () => download('tarih-takip.csv', toCSV(S.recs, S.set.fields), 'text/csv'), ics: () => download('tarih-takip.ics', toICS(active(), S.set.warn), 'text/calendar'),
  wipe: () => S.recs.length ? confirmBox('Tüm kayıtlar silinsin mi?', `${S.recs.length} kayıt kalıcı olarak silinir. Önce CSV indirmeniz iyi olur.`, 'Tümünü sil', () => run(store.remove(S.recs.map(r => r.id)))) : toast('Silinecek kayıt yok.'),
  migrate: async () => { try { await store.put(localRecords()); clearLocal(); toast('Kayıtlar hesabınıza aktarıldı.'); render(); } catch (x) { fail(x); } },
  signin: async () => { try { await store.signIn(); } catch (x) { if (/popup-closed|cancelled-popup/.test(x.code)) return; console.error(x); toast(x.code === 'auth/unauthorized-domain' ? 'Bu adres Firebase’de yetkili alan olarak ekli değil.' : x.code === 'auth/popup-blocked' ? 'Tarayıcı giriş penceresini engelledi. İzin verip tekrar deneyin.' : 'Giriş yapılamadı. Tekrar deneyin.'); } },
  signout: () => run(store.signOut())
};
const filteredByStatus = k => active().filter(r => st(r) === k).sort((a, b) => daysLeft(a.date, day) - daysLeft(b.date, day));

document.addEventListener('click', ev => {
  const t = ev.target.closest('[data-act]'), inPop = ev.target.closest('#pop');
  if (!inPop || t) $('#pop').hidden = true;
  if (!t) return;
  const r = t.dataset.id && S.recs.find(x => x.id === t.dataset.id);
  if (t.dataset.id && !r && t.dataset.act !== 'delfield') return;
  A[t.dataset.act]?.(t, r);
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.dataset.flt) { S[t.dataset.flt] = t.value; render(); }
  if (t.dataset.set) { saveSet({ [t.dataset.set]: t.value }); if (t.type !== 'color') t.value = S.set[t.dataset.set]; }
  if (t.dataset.field) { const n = t.value.trim(); if (n) saveSet({ fields: S.set.fields.map(f => f.id === t.dataset.field ? { ...f, name: n } : f) }); }
});
document.addEventListener('submit', ev => { if (ev.target.id !== 'ff') return; ev.preventDefault(); const n = ev.target.n.value.trim(); if (n) { saveSet({ fields: [...S.set.fields, { id: crypto.randomUUID().slice(0, 8), name: n }] }); render(true); } });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') $('#pop').hidden = true; });
$('#q').oninput = ev => { S.q = ev.target.value; render(); };
const tick = () => { if (today() !== day) { day = today(); render(); } };
setInterval(tick, 60000); document.addEventListener('visibilitychange', tick);

try {
  store = await openStore({
    user: u => { if (!u || u.email !== S.user?.email) Object.assign(S, { recs: [], set: clean(), ready: false, view: 'list', q: '', label: '', tab: 'all' }); S.user = u; $('#q').value = S.q; if ($('#dlg').open) $('#dlg').close(); render(true); },
    settings: s => { S.set = clean(s); render(); }, records: r => { S.recs = r; S.ready = true; render(); }, error: fail
  });
} catch (x) { console.error(x); $('#login').hidden = false; $('#login').innerHTML = '<div class="box"><h1>Uygulama açılamadı</h1><p>Bağlantınızı kontrol edip sayfayı yenileyin.</p></div>'; }

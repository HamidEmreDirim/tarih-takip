const pad = n => String(n).padStart(2, '0');
export const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const today = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
const utc = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const daysLeft = (s, t = today()) => Math.round((utc(s) - utc(t)) / 864e5);
export const status = (r, warn, t = today()) => { const n = daysLeft(r.date, t); return n <= 0 ? 'red' : n <= warn ? 'yellow' : 'green'; };
export const leftText = (s, t = today()) => { const n = daysLeft(s, t); return n === 0 ? 'Bugün' : n === 1 ? 'Yarın' : n > 0 ? `${n} gün kaldı` : `${-n} gün geçti`; };
export const fmt = s => new Intl.DateTimeFormat('tr', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(utc(s));

// "15.03.2027", "15/3/2027" ya da "2027-03-15"; geçersizse null
export function parseDate(v) {
  v = String(v).trim(); let y, m, d, x;
  if (x = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)) [, y, m, d] = x;
  else if (x = v.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)) [, d, m, y] = x;
  else return null;
  [y, m, d] = [y, m, d].map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? iso(y, m, d) : null;
}
// Bugünden sonraki ilk tekrar. day: ilk girilen gün (31 Ocak -> 28 Şubat -> 31 Mart)
export function nextDate(s, repeat, day, t = today()) {
  let [y, m] = s.split('-').map(Number), out;
  do {
    if (repeat === 'year') y++; else if (++m > 12) { m = 1; y++; }
    out = iso(y, m, Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate()));
  } while (out <= t);
  return out;
}
export const REPEAT = { none: 'Tekrar yok', month: 'Her ay', year: 'Her yıl' };

export function parseTable(text) {
  text = text.replace(/^\uFEFF/, '');
  const head = text.split(/\r?\n/, 1)[0];
  const sep = ['\t', ';', ','].find(c => head.includes(c)) || ';';
  const rows = [[]]; let cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}
const low = s => s.toLocaleLowerCase('tr');
export function importRows(text, fields) {
  const rows = parseTable(text), names = ['isim', 'soyisim', 'tarih', 'etiket', 'not', 'tekrar', ...fields.map(f => low(f.name))];
  let cols = [0, 1, 2, 3, 4, 5, ...fields.map((_, i) => 6 + i)];
  if (rows[0] && rows[0].some(c => low(c) === 'tarih')) { const h = rows.shift().map(low); cols = names.map(n => h.indexOf(n)); }
  const good = []; let bad = 0;
  for (const r of rows) {
    const g = i => (r[cols[i]] || '').replace(/^'(?=[=+\-@])/, ''), date = parseDate(g(2));
    if (!date || !(g(0) || g(1))) { bad++; continue; }
    const rep = Object.keys(REPEAT).find(k => low(REPEAT[k]) === low(g(5))) || 'none';
    good.push({ first: g(0), last: g(1), date, label: g(3), note: g(4), repeat: rep, extra: Object.fromEntries(fields.map((f, i) => [f.id, g(6 + i)])) });
  }
  return { good, bad };
}
export function toCSV(list, fields) {
  // Excel'in hücreyi formül sanmaması için baştaki = + - @ işaretlenir.
  const q = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const d = s => s.split('-').reverse().join('.');
  return '\uFEFF' + [['İsim', 'Soyisim', 'Tarih', 'Etiket', 'Not', 'Tekrar', ...fields.map(f => f.name)],
    ...list.map(r => [r.first, r.last, d(r.date), r.label, r.note, REPEAT[r.repeat] || '', ...fields.map(f => r.extra?.[f.id])])].map(r => r.map(q).join(';')).join('\r\n');
}
export function toICS(list, warn) {
  const t = v => String(v || '').replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const fold = l => { const a = Array.from(l), o = []; while (a.length) o.push(a.splice(0, 18).join('')); return o.join('\r\n '); };
  const c = s => s.replaceAll('-', ''), stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tarih Takip//TR'];
  for (const r of list) {
    L.push('BEGIN:VEVENT', `UID:${r.id}@tarih-takip`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${c(r.date)}`, `SUMMARY:${t(`${r.first} ${r.last}`.trim())}`);
    if (r.note) L.push(`DESCRIPTION:${t(r.note)}`);
    if (r.repeat === 'year' || r.repeat === 'month') L.push(`RRULE:FREQ=${r.repeat === 'year' ? 'YEARLY' : 'MONTHLY'}`);
    for (const trig of [`-P${warn}D`, 'PT9H']) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${t(r.first)}`, `TRIGGER:${trig}`, 'END:VALARM');
    L.push('END:VEVENT');
  }
  return [...L, 'END:VCALENDAR', ''].map(l => l.length > 60 ? fold(l) : l).join('\r\n');
}

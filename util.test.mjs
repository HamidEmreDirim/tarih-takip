import test from 'node:test'; import assert from 'node:assert/strict';
import { status, nextDate, parseDate, importRows, toCSV, daysLeft, toICS } from './util.js';
const T = '2026-12-30';
test('renkler', () => {
  assert.deepEqual(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-06', '2027-01-07'].map(date => status({ date }, 7, T)), ['red', 'red', 'yellow', 'yellow', 'green']);
  assert.equal(daysLeft('2027-04-01', '2027-03-01'), 31);
});
test('tekrar', () => {
  assert.equal(nextDate('2027-01-31', 'month', 31, T), '2027-02-28');
  assert.equal(nextDate('2027-02-28', 'month', 31, T), '2027-03-31');
  assert.equal(nextDate('2024-02-29', 'year', 29, T), '2027-02-28');
});
test('tarih okuma', () => {
  assert.equal(parseDate('5.3.2027'), '2027-03-05'); assert.equal(parseDate('31.02.2027'), null);
});
test('içe ve dışa aktarma aynı veriyi verir', () => {
  const f = [{ id: 'x', name: 'Telefon' }];
  const r = { first: 'Ayşe', last: 'Işık; "A"', date: '2027-03-05', label: 'İş', note: '=1+1\niki', repeat: 'year', extra: { x: '+90' } };
  const out = importRows(toCSV([r], f), f);
  assert.deepEqual(out, { good: [r], bad: 0 });
  assert.equal(importRows('Ali\tKaya\t01.02.2027\nVeli\tCan\tyarın', []).bad, 1);
});
test('ics satırları 75 baytı aşmaz', () => {
  const s = toICS([{ id: 'a', first: 'Ş'.repeat(90), last: '', date: '2027-01-01', repeat: 'year' }], 7);
  assert.ok(s.split('\r\n').every(l => Buffer.byteLength(l) <= 75)); assert.match(s, /FREQ=YEARLY/);
});

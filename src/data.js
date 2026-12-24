/* Reading, cleaning and exporting share prices. Pure functions, no dependencies.
   A series is a list of rows { d, o, h, l, c, a, v, div, split } in date order:
   d is the day (YYYY-MM-DD), a the close adjusted for dividends and splits. */
(function (root) {
'use strict';
const DAY = 864e5, day = s => Math.round(Date.parse(s + 'T00:00:00Z') / DAY), iso = n => new Date(n * DAY).toISOString().slice(0, 10);
const pos = v => (Number.isFinite(v) && v > 0 ? v : null);
function tidy(rows) { // one row a day, in order, only days with a price
  const m = new Map(); for (const r of rows) if (pos(r.c)) m.set(r.d, { o: null, h: null, l: null, a: null, v: null, div: null, split: null, ...r }); return [...m.values()].sort((a, b) => (a.d < b.d ? -1 : 1)); }

/* ---------- sources ---------- */
function yahoo(j) { // reply of Yahoo Finance's chart service
  const e = j?.chart?.error; if (e) throw Object.assign(new Error(e.description || e.code), { final: /not found|no data|doesn't exist|delisted/i.test(e.code + ' ' + e.description) });
  const r = j?.chart?.result?.[0]; if (!r) throw new Error('unexpected reply'); const m = r.meta || {}, off = m.gmtoffset || 0, t = r.timestamp || [], q = r.indicators?.quote?.[0] || {}, adj = r.indicators?.adjclose?.[0]?.adjclose || [];
  const on = s => iso(Math.floor((s + off) / 86400)), rows = tidy(t.map((s, i) => ({ d: on(s), o: pos(q.open?.[i]), h: pos(q.high?.[i]), l: pos(q.low?.[i]), c: pos(q.close?.[i]), a: pos(adj[i]), v: q.volume?.[i] ?? null })));
  const at = new Map(rows.map(r => [r.d, r])); for (const x of Object.values(r.events?.dividends || {})) { const k = at.get(on(x.date)); if (k) k.div = x.amount; } for (const x of Object.values(r.events?.splits || {})) { const k = at.get(on(x.date)); if (k) k.split = x.splitRatio || `${x.numerator}:${x.denominator}`; }
  return { rows, meta: { currency: m.currency, name: m.longName || m.shortName, exchange: m.fullExchangeName || m.exchangeName, first: m.firstTradeDate != null ? on(m.firstTradeDate) : null, type: m.instrumentType, zone: m.exchangeTimezoneName } }; }
function twelve(j) { if (j?.status === 'error' || !j?.values) throw Object.assign(new Error(j?.message || 'unexpected reply'), { final: true });
  return { rows: tidy(j.values.map(v => ({ d: v.datetime.slice(0, 10), o: +v.open, h: +v.high, l: +v.low, c: +v.close, v: v.volume == null ? null : +v.volume }))), meta: { currency: j.meta?.currency, exchange: j.meta?.exchange, type: j.meta?.type } }; }

function unsplit(rows) { // exchange files hold raw prices: find splits and bonus issues from the overnight gap and rescale earlier prices
  const R = [[1, 2], [1, 3], [1, 4], [1, 5], [1, 10], [2, 3], [2, 5], [1, 6], [1, 8], [1, 20]], out = rows.map(r => ({ ...r })), found = [];
  for (let i = 1; i < out.length; i++) { const g = (out[i].o || out[i].c) / rows[i - 1].c; if (g > 0.72 || (day(out[i].d) - day(out[i - 1].d) || 0) > 10) continue; let b = null; for (const [p, q] of R) { const e = Math.abs(Math.log(g * q / p)); if (!b || e < b.e) b = { p, q, e }; } if (b.e > 0.035) continue;
    out[i].split = `${b.q}:${b.p}`; found.push({ d: out[i].d, ratio: out[i].split }); const f = b.p / b.q; for (let k = 0; k < i; k++) { for (const c of ['o', 'h', 'l', 'c']) if (out[k][c] != null) out[k][c] *= f; if (out[k].v != null) out[k].v = Math.round(out[k].v / f); } }
  return { rows: out, found }; }

/* ---------- spreadsheets saved as CSV, from any exchange ---------- */
function split(text) { const first = text.split(/\r?\n/, 1)[0], sep = [',', ';', '\t'].map(s => [first.split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1], rows = []; let r = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === sep) { r.push(f); f = ''; } else if (c === '\n') { r.push(f); rows.push(r); r = []; f = ''; } else if (c !== '\r') f += c; }
  if (f || r.length) { r.push(f); rows.push(r); } return { rows: rows.filter(x => x.some(v => v.trim())), sep }; }
const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), p2 = n => String(n).padStart(2, '0');
function csv(text) {
  const { rows, sep } = split(text.replace(/^\uFEFF/, '')), key = s => s.trim().toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const isDate = s => /^(date\d?|trade date|trading date|datetime|time|timestamp|day)$/.test(s), hi = rows.findIndex(r => r.some(c => isDate(key(c)))); if (hi < 0) throw new Error('no column called Date was found');
  const H = rows[hi].map(key), find = (...n) => { for (const k of n) { const i = H.indexOf(k); if (i >= 0) return i; } return -1; };
  const C = { d: H.findIndex(isDate), o: find('open', 'open price', 'opening price'), h: find('high', 'high price'), l: find('low', 'low price'), c: find('close', 'close price', 'closing price', 'price', 'close last', 'last', 'ltp', 'last price'), a: find('adj close', 'adjusted close', 'adjclose'), v: find('volume', 'vol', 'total traded quantity', 'ttl trd qnty', 'no of shares', 'shares traded', 'quantity'), s: find('series') };
  if (C.c < 0) throw new Error('no column called Close or Price was found');
  let body = rows.slice(hi + 1); if (C.s >= 0 && body.some(r => r[C.s]?.trim() === 'EQ')) body = body.filter(r => r[C.s]?.trim() === 'EQ');
  const num = s => { if (s == null) return null; s = s.trim().replace(/[^\d.,\-KMBkmb]/g, ''); if (sep === ';' && /,\d+$/.test(s) ) s = s.replace(/\./g, '').replace(',', '.'); s = s.replace(/,/g, ''); if (!s || s === '-') return null; const u = { K: 1e3, M: 1e6, B: 1e9 }[s.slice(-1).toUpperCase()] || 1, v = parseFloat(s) * u; return Number.isFinite(v) ? v : null; };
  const raw = body.map(r => (r[C.d] || '').trim()), parts = raw.map(s => s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})/)).filter(Boolean), monthFirst = parts.some(m => +m[2] > 12) && !parts.some(m => +m[1] > 12), sure = parts.some(m => +m[1] > 12 || +m[2] > 12) || !parts.length;
  const date = s => { let m; const Y = y => (y.length === 2 ? (+y > 69 ? '19' : '20') + y : y); if ((m = s.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/))) return `${m[1]}-${p2(m[2])}-${p2(m[3])}`; if ((m = s.match(/^(\d{4})(\d\d)(\d\d)$/))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})/))) return monthFirst ? `${Y(m[3])}-${p2(m[1])}-${p2(m[2])}` : `${Y(m[3])}-${p2(m[2])}-${p2(m[1])}`;
    if ((m = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[a-z]*[\s\-,]+(\d{4}|\d{2})/))) return `${Y(m[3])}-${p2(MON.indexOf(m[2].toLowerCase()) + 1)}-${p2(m[1])}`; if ((m = s.match(/^([A-Za-z]{3})[a-z]*\.?\s(\d{1,2}),?\s(\d{4})/))) return `${m[3]}-${p2(MON.indexOf(m[1].toLowerCase()) + 1)}-${p2(m[2])}`; return null; };
  const at = (r, k) => (C[k] < 0 ? null : num(r[C[k]])), out = tidy(body.map((r, i) => ({ d: date(raw[i]), o: pos(at(r, 'o')), h: pos(at(r, 'h')), l: pos(at(r, 'l')), c: pos(at(r, 'c')), a: pos(at(r, 'a')), v: at(r, 'v') })).filter(r => r.d && !Number.isNaN(Date.parse(r.d + 'T00:00:00Z'))));
  return { rows: out, order: sure ? null : 'day first' }; }

/* ---------- continuous series ---------- */
function continuous(rows, last) { // every calendar day; a missing day repeats the previous available prices, with no volume
  const out = []; let k = 0, p; if (!rows.length) return out; const end = Math.max(day(rows[rows.length - 1].d), last ?? 0);
  for (let n = day(rows[0].d); n <= end; n++) { const d = iso(n); if (rows[k]?.d === d) { p = rows[k++]; out.push({ ...p, o: p.o ?? p.c, h: p.h ?? p.c, l: p.l ?? p.c, real: true }); } else { const q = out[out.length - 1]; out.push({ d, o: q.o, h: q.h, l: q.l, c: q.c, a: q.a, v: p.v == null ? null : 0, div: null, split: null, real: false }); } }
  return out; }

/* ---------- features computed from the prices, on trading days ---------- */
const roll = (a, k, f) => a.map((_, i) => (i >= k - 1 ? f(a.slice(i - k + 1, i + 1)) : null)), avg = w => w.reduce((s, v) => s + v, 0) / w.length, sdev = w => { const m = avg(w); return Math.sqrt(w.reduce((s, v) => s + (v - m) ** 2, 0) / (w.length - 1)); };
const ema = (a, k) => { let e; return a.map((v, i) => (e = i ? e + 2 / (k + 1) * (v - e) : v)); };
function rsi(p, k = 14) { let g = 0, l = 0; return p.map((v, i) => { if (!i) return null; const c = v - p[i - 1], u = Math.max(c, 0), d = Math.max(-c, 0); if (i <= k) { g += u / k; l += d / k; if (i < k) return null; } else { g = (g * (k - 1) + u) / k; l = (l * (k - 1) + d) / k; } return g + l ? 100 * g / (g + l) : 50; }); }
function features(rows) { const c = rows.map(r => r.c), ret = c.map((v, i) => (i ? 100 * Math.log(v / c[i - 1]) : null)), r1 = ret.slice(1), m12 = ema(c, 12), m26 = ema(c, 26), macd = m12.map((v, i) => v - m26[i]), sg = ema(macd, 9), mid = roll(c, 20, avg), sd = roll(c, 20, sdev);
  const tr = rows.map((r, i) => (r.h == null || r.l == null ? null : i ? Math.max(r.h - r.l, Math.abs(r.h - c[i - 1]), Math.abs(r.l - c[i - 1])) : r.h - r.l)), hasTR = tr.every(v => v != null), hasV = rows.every(r => r.v != null); let ob = 0, top = 0;
  const vol = [null, ...roll(r1, 30, w => sdev(w) * Math.sqrt(252))], S = { 'Daily change, %': ret, '20-day average': mid, '50-day average': roll(c, 50, avg), '200-day average': roll(c, 200, avg), '30-day volatility, % a year': vol, 'RSI (14)': rsi(c), 'MACD (12, 26)': macd, 'MACD signal (9)': sg, 'Bollinger upper': mid.map((v, i) => (v == null ? null : v + 2 * sd[i])), 'Bollinger lower': mid.map((v, i) => (v == null ? null : v - 2 * sd[i])) };
  if (hasTR) S['Average true range (14)'] = roll(tr, 14, avg); if (hasV) S['On-balance volume'] = rows.map((r, i) => (ob += i ? Math.sign(c[i] - c[i - 1]) * r.v : 0)); S['Fall from highest close, %'] = c.map(v => { top = Math.max(top, v); return 100 * (v / top - 1); }); return S; }

/* ---------- Excel (.xlsx) writer ---------- */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
async function zip(files) { const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  for (const [name, text] of files) { const n = enc.encode(name), raw = enc.encode(text), z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()), w = (sig, extra) => { const b = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)); let p = 0; const u = (s, v) => { s === 2 ? b.setUint16(p, v, true) : b.setUint32(p, v, true); p += s; }; u(4, sig); if (extra) u(2, 20); u(2, 20); u(2, 0x800); u(2, 8); u(2, 0); u(2, 0x21); u(4, crc(raw)); u(4, z.length); u(4, raw.length); u(2, n.length); u(2, 0); if (extra) { u(2, 0); u(2, 0); u(2, 0); u(4, 0); u(4, off); } return new Uint8Array(b.buffer); };
    const h = w(0x04034b50); dir.push(w(0x02014b50, true), n); parts.push(h, n, z); off += h.length + n.length + z.length; }
  const size = dir.reduce((s, b) => s + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true); return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); }
const xe = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), colName = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
/* sheets: [{ name, head: [..], rows: [[..]], kinds: ['date'|'price'|'int'|'text'|'num'], widths, note }] */
function xlsx(sheets) { const ST = { text: 0, date: 2, price: 3, int: 4, num: 5 };
  const ws = s => { const ks = s.kinds || [], cell = (v, r, c, st) => { if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return ''; const ref = colName(c) + r, k = ks[c]; if (st == null) st = ST[k] ?? 0; if (k === 'date' && st === 2) return `<c r="${ref}" s="2"><v>${day(v) + 25569}</v></c>`; return typeof v === 'number' ? `<c r="${ref}" s="${st || 5}"><v>${v}</v></c>` : `<c r="${ref}" s="${st === 1 ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`; };
    const n = s.head.length, last = colName(n - 1) + (s.rows.length + 1); return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.head.map((h, i) => `<col min="${i + 1}" max="${i + 1}" width="${s.widths?.[i] || Math.max(12, Math.min(30, h.length + 3))}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${s.head.map((h, c) => cell(h, 1, c, 1)).join('')}</row>${s.rows.map((r, i) => `<row r="${i + 2}">${r.map((v, c) => cell(v, i + 2, c)).join('')}</row>`).join('')}</sheetData>${s.rows.length && s.filter !== false ? `<autoFilter ref="A1:${last}"/>` : ''}</worksheet>`; };
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', O = 'http://schemas.openxmlformats.org/', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return zip([['[Content_Types].xml', `${X}<Types xmlns="${O}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${O}package/2006/relationships"><Relationship Id="rId1" Type="${O}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${O}spreadsheetml/2006/main" xmlns:r="${O}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xe(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${O}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${O}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${O}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${O}spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="#,##0.00##"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF00574F"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="3" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, ws(s)])]); }

const api = { yahoo, twelve, csv, unsplit, continuous, features, rsi, xlsx, tidy, day, iso };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ShareData = api;
})(typeof self !== 'undefined' ? self : this);

// Fit and backtest every model on every built-in NSE share, daily and trading weekdays.
// Usage: node tests/models_nse.js DATA.json PART PARTS
const M = require('../src/models.js'), D = require('../src/data.js'), B = JSON.parse(require('fs').readFileSync(process.argv[2])).built, [part, parts] = process.argv.slice(3).map(Number), ids = [...Object.keys(M.MODELS), 'ensemble'], u = {}, bad = [];
Object.keys(B).filter((_, i) => i % parts === part).forEach(s => { const r = D.continuous(D.unsplit(D.csv('date,open,high,low,close,volume\n' + B[s]).rows).rows);
  for (const wk of [0, 1]) { const q = wk ? r.filter(z => ![0, 6].includes(new Date(z.d).getUTCDay())) : r, y = q.map(z => Math.log(z.c)), lv = q.map(z => (z.v ? Math.log(z.v) : null)), x = [lv.map((v, i) => { if (v == null) return 0; const w = lv.slice(Math.max(0, i - 20), i).filter(z => z != null); return w.length ? v - w.reduce((a, b) => a + b, 0) / w.length : 0; }), q.map(z => (z.real ? Math.log(z.h / z.l) : 0))];
    const f = M.forecastAll(y, 30, ids, { x }), b = M.backtest(y, 30, ids, { folds: 8, x }); for (const i of ids) { if (!f[i] || f[i].error || !f[i].se.every(v => v >= 0) || b.scores[i].error) bad.push([s, wk, i, f[i]?.error]); else (u[(wk ? 'weekdays ' : 'daily ') + i] ??= []).push([b.scores[i].u, b.scores[i].coverage]); } } });
console.log(JSON.stringify({ bad, u }));

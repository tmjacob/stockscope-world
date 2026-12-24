/* Time series models for share prices. Pure functions, no dependencies.
   Every model works on y = ln(price) and returns, for each step ahead, the point
   forecast and its standard error on the log scale:
   { mean:[h], se:[h], params:{...}, resid:[...] }                                  */
(function (root) {
'use strict';
const sum = a => { let s = 0; for (const x of a) s += x; return s; };
const mean = a => sum(a) / a.length;
const variance = (a, m = mean(a)) => a.reduce((s, x) => s + (x - m) * (x - m), 0) / Math.max(1, a.length - 1);
const diff = a => a.slice(1).map((x, i) => x - a[i]);
const range = n => Array.from({ length: n }, (_, i) => i);

function rng(seed) { // mulberry32: seeded, so every run gives the same answer
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------- numerical tools ---------- */
function nelderMead(f, x0, { step = 0.1, maxIter = 400, tol = 1e-9 } = {}) {
  const n = x0.length;
  const S = [x0.slice()];
  for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += Array.isArray(step) ? step[i] : step; S.push(p); }
  let F = S.map(f);
  for (let it = 0; it < maxIter; it++) {
    const o = range(n + 1).sort((a, b) => F[a] - F[b]);
    const S2 = o.map(i => S[i]), F2 = o.map(i => F[i]);
    for (let i = 0; i <= n; i++) { S[i] = S2[i]; F[i] = F2[i]; }
    if (Math.abs(F[n] - F[0]) <= tol * (Math.abs(F[0]) + tol)) break;
    const c = range(n).map(j => sum(S.slice(0, n).map(p => p[j])) / n);
    const at = t => c.map((cj, j) => cj + t * (S[n][j] - cj));
    const r = at(-1), fr = f(r);
    if (fr < F[0]) { const e = at(-2), fe = f(e); if (fe < fr) { S[n] = e; F[n] = fe; } else { S[n] = r; F[n] = fr; } }
    else if (fr < F[n - 1]) { S[n] = r; F[n] = fr; }
    else {
      const k = fr < F[n] ? at(-0.5) : at(0.5), fk = f(k);
      if (fk < Math.min(fr, F[n])) { S[n] = k; F[n] = fk; }
      else for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => S[0][j] + 0.5 * (v - S[0][j])); F[i] = f(S[i]); }
    }
  }
  let b = 0; for (let i = 1; i <= n; i++) if (F[i] < F[b]) b = i;
  return { x: S[b], f: F[b] };
}

function ols(X, y) { // least squares through the normal equations
  const k = X[0].length, n = X.length;
  const A = range(k).map(() => new Float64Array(k)), b = new Float64Array(k);
  for (let t = 0; t < n; t++) { const r = X[t]; for (let i = 0; i < k; i++) { b[i] += r[i] * y[t]; for (let j = i; j < k; j++) A[i][j] += r[i] * r[j]; } }
  for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i];
  const M = A.map((r, i) => [...r, ...range(k).map(j => (i === j ? 1 : 0))]);
  for (let i = 0; i < k; i++) {
    let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    const d = M[i][i] || 1e-300;
    for (let j = 0; j < 2 * k; j++) M[i][j] /= d;
    for (let r = 0; r < k; r++) if (r !== i) { const q = M[r][i]; if (q) for (let j = 0; j < 2 * k; j++) M[r][j] -= q * M[i][j]; }
  }
  const inv = M.map(r => r.slice(k));
  const beta = inv.map(r => r.reduce((s, v, j) => s + v * b[j], 0));
  const resid = y.map((v, t) => v - X[t].reduce((s, x, j) => s + x * beta[j], 0));
  const s2 = sum(resid.map(e => e * e)) / Math.max(1, n - k);
  return { beta, resid, s2, se: inv.map((r, i) => Math.sqrt(Math.max(0, r[i] * s2))) };
}

/* ---------- distributions ---------- */
function lnGamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const v of c) s += v / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
function chi2sf(x, k) { // upper tail of the chi-squared distribution
  if (!(x > 0)) return 1; const a = k / 2; x /= 2; const g = Math.exp(-x + a * Math.log(x) - lnGamma(a));
  if (x < a + 1) { let s = 1 / a, d = s, n = a; for (let i = 0; i < 1000; i++) { d *= x / ++n; s += d; if (d < s * 1e-14) break; } return Math.max(0, 1 - s * g); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) { const an = -i * (i - a); b += 2; d = 1 / (an * d + b || 1e-300); c = b + an / c || 1e-300; const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-14) break; }
  return g * h; }
function zFor(level) { // two-sided normal quantile by bisection on the chi-squared tail
  let lo = 0, hi = 10; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (1 - chi2sf(m * m, 1) < level) lo = m; else hi = m; } return (lo + hi) / 2; }

/* ---------- diagnostics ---------- */
function acf(x, L) { const m = mean(x), n = x.length; let c0 = 0; for (const v of x) c0 += (v - m) ** 2;
  return range(L + 1).map(k => { let c = 0; for (let t = k; t < n; t++) c += (x[t] - m) * (x[t - k] - m); return c0 ? c / c0 : 0; }); }
function pacf(x, L) { const r = acf(x, L), out = [1]; let p = [];
  for (let k = 1; k <= L; k++) { let a = r[k], b = 1; for (let j = 0; j < k - 1; j++) { a -= p[j] * r[k - 1 - j]; b -= p[j] * r[j + 1]; }
    const f = b ? a / b : 0; const q = p.map((v, j) => v - f * p[k - 2 - j]); q.push(f); p = q; out.push(f); } return out; }
function ljungBox(x, L, fitted = 0) { const r = acf(x, L), n = x.length; let q = 0; for (let k = 1; k <= L; k++) q += r[k] ** 2 / (n - k);
  q *= n * (n + 2); return { stat: q, df: L - fitted, p: chi2sf(q, L - fitted) }; }
function adf(y, lags) { // augmented Dickey-Fuller with a constant; MacKinnon (2010) critical values
  const d = diff(y), k = lags ?? Math.min(30, Math.floor(12 * Math.pow(y.length / 100, 0.25)));
  const X = [], z = [];
  for (let t = k; t < d.length; t++) { const r = [1, y[t]]; for (let j = 1; j <= k; j++) r.push(d[t - j]); X.push(r); z.push(d[t]); }
  const m = ols(X, z), n = X.length, stat = m.beta[1] / m.se[1];
  const cv = { '1%': -3.43035 - 6.5393 / n - 16.786 / n ** 2, '5%': -2.86154 - 2.8903 / n - 4.234 / n ** 2, '10%': -2.56677 - 1.5384 / n - 2.809 / n ** 2 };
  return { stat, lags: k, n, cv, stationary: stat < cv['5%'] }; }
function describe(r) { const n = r.length, m = mean(r), s0 = Math.sqrt(sum(r.map(x => (x - m) ** 2)) / n) || 1e-300;
  const skew = sum(r.map(x => ((x - m) / s0) ** 3)) / n, kurt = sum(r.map(x => ((x - m) / s0) ** 4)) / n;
  const jb = n / 6 * (skew ** 2 + (kurt - 3) ** 2 / 4); return { n, mean: m, sd: Math.sqrt(variance(r, m)), skew, kurt, jb, jbp: chi2sf(jb, 2) }; }

/* ---------- models ---------- */
function naive(y, h) { const d = diff(y), s2 = mean(d.map(x => x * x));
  return { mean: range(h).map(() => y[y.length - 1]), se: range(h).map(i => Math.sqrt(s2 * (i + 1))), params: { sigma: Math.sqrt(s2) }, resid: d }; }

function drift(y, h) { const d = diff(y), n = d.length, b = mean(d), s2 = variance(d, b), e = d.map(x => x - b);
  return { mean: range(h).map(i => y[y.length - 1] + b * (i + 1)), se: range(h).map(i => Math.sqrt(s2 * (i + 1) * (1 + (i + 1) / n))), params: { drift: b, sigma: Math.sqrt(s2) }, resid: e }; }

const logistic = x => 1 / (1 + Math.exp(-x)), logit = p => Math.log(p / (1 - p));
function sesRun(y, a, l0) { let l = l0, s = 0; const e = new Array(y.length); for (let t = 0; t < y.length; t++) { e[t] = y[t] - l; s += e[t] * e[t]; l += a * e[t]; } return { l, s, e }; }
function sesFit(y) { let best = null; for (const a0 of [0.3, 0.9]) { const o = nelderMead(p => sesRun(y, logistic(p[0]), y[0]).s, [logit(a0)], { step: 0.7, maxIter: 120 }); if (!best || o.f < best.f) best = o; }
  const alpha = logistic(best.x[0]); return { alpha, ...sesRun(y, alpha, y[0]) }; }
function ses(y, h) { const m = sesFit(y), s2 = m.s / Math.max(1, y.length - 2);
  return { mean: range(h).map(() => m.l), se: range(h).map(i => Math.sqrt(s2 * (1 + i * m.alpha ** 2))), params: { alpha: m.alpha }, resid: m.e.slice(1) }; }

function holt(y, h) { // damped trend, ETS(A,Ad,N) in error-correction form
  const n = y.length, k = Math.min(n - 1, 30), b0 = (y[k] - y[0]) / k;
  const run = (a, b, phi, keep) => { let l = y[0] - b0, g = b0, s = 0; const e = keep ? [] : null;
    for (let t = 0; t < n; t++) { const f = l + phi * g, er = y[t] - f; s += er * er; if (keep) e.push(er); l = f + a * er; g = phi * g + b * er; } return { l, g, s, e }; };
  const map = p => { const a = logistic(p[0]); return [a, a * logistic(p[1]), 0.8 + 0.18 * logistic(p[2])]; };
  let best = null; for (const s of [[2, -4, 0], [0, -2, 1]]) { const o = nelderMead(p => run(...map(p)).s, s, { step: 0.7, maxIter: 250 }); if (!best || o.f < best.f) best = o; }
  const [a, b, phi] = map(best.x), m = run(a, b, phi, true), s2 = m.s / Math.max(1, n - 5);
  const mu = [], se = []; let g = 0, c = 0, v = 1;
  for (let i = 1; i <= h; i++) { g += phi ** i; mu.push(m.l + g * m.g); se.push(Math.sqrt(s2 * v)); c += phi ** i; v += (a + b * c) ** 2; }
  return { mean: mu, se, params: { alpha: a, beta: b, phi }, resid: m.e.slice(1) }; }

function theta(y, h) { // standard theta method: SES plus half the fitted linear trend
  const n = y.length, tm = (n - 1) / 2; let sxy = 0, sxx = 0; const ym = mean(y); for (let t = 0; t < n; t++) { sxy += (t - tm) * (y[t] - ym); sxx += (t - tm) ** 2; }
  const b = sxy / sxx, m = sesFit(y), a = m.alpha, s2 = m.s / Math.max(1, n - 2), k = (1 - (1 - a) ** n) / a;
  return { mean: range(h).map(i => m.l + b / 2 * (i + k)), se: range(h).map(i => Math.sqrt(s2 * (1 + i * a * a))), params: { alpha: a, trend: b }, resid: m.e.slice(1) }; }

/* ARIMA by conditional sum of squares. Partial autocorrelations in (-1,1) keep the
   AR part stationary and the MA part invertible during the search. */
function fromPacf(u) { let p = []; u.forEach((r, k) => { const q = p.map((v, j) => v - r * p[k - 1 - j]); q.push(r); p = q; }); return p; }
function arimaFit(y, p, d, q, c) {
  let w = y; for (let i = 0; i < d; i++) w = diff(w);
  const n = w.length, m0 = c ? mean(w) : 0, sd = Math.sqrt(variance(w, mean(w))) || 1e-12;
  const run = (ar, ma, mu, keep) => { const e = new Float64Array(n); let s = 0;
    for (let t = p; t < n; t++) { let f = mu; for (let i = 0; i < p; i++) f += ar[i] * (w[t - 1 - i] - mu); for (let j = 0; j < q && j < t; j++) f += ma[j] * e[t - 1 - j]; e[t] = w[t] - f; s += e[t] * e[t]; }
    return keep ? { s, e } : s; };
  const un = x => [fromPacf(x.slice(0, p).map(v => 0.995 * Math.tanh(v))), fromPacf(x.slice(p, p + q).map(v => 0.995 * Math.tanh(v))).map(v => -v), c ? m0 + sd * x[p + q] : 0];
  const k = p + q + (c ? 1 : 0);
  let x = [];
  if (k) { const r = d === 0 && p ? acf(w, 1)[1] : 0; const x0 = new Array(k).fill(0); if (p) x0[0] = Math.atanh(Math.max(-0.99, Math.min(0.99, r))); else if (q) x0[0] = 0.05;
    x = nelderMead(v => run(...un(v)), x0, { step: 0.12, maxIter: 90 * k, tol: 1e-10 }).x; }
  const [ar, ma, mu] = k ? un(x) : [[], [], 0];
  const f = run(ar, ma, mu, true), m = n - p, s2 = f.s / Math.max(1, m - k), ll = -m / 2 * (Math.log(2 * Math.PI * f.s / m) + 1), K = k + 1;
  // compare orders on the same footing: per-observation likelihood scaled to n
  const aicc = -2 * ll * n / m + 2 * K + 2 * K * (K + 1) / Math.max(1, n - K - 1);
  return { p, d, q, c, ar, ma, mu, s2, aicc, w, e: Array.from(f.e) }; }
function arimaSelect(y, maxP = 3, maxQ = 3) { // stepwise search in the spirit of Hyndman & Khandakar (2008)
  const d = adf(y).stationary ? 0 : 1, seen = new Map(); let best = null;
  const go = (p, q, c) => { if (p < 0 || q < 0 || p > maxP || q > maxQ) return false; if (d === 0 && !c) return false; const key = [p, q, c] + ''; if (seen.has(key)) return false; const m = arimaFit(y, p, d, q, c); seen.set(key, m); if (!best || m.aicc < best.aicc - 1e-6) { best = m; return true; } return false; };
  const c0 = d === 0; go(0, 0, c0); go(1, 0, c0); go(0, 1, c0); go(2, 2, c0); if (d === 1) go(0, 0, true);
  for (let moved = true; moved;) { const { p, q, c } = best; moved = false; for (const [a, b, k] of [[p + 1, q, c], [p - 1, q, c], [p, q + 1, c], [p, q - 1, c], [p + 1, q + 1, c], [p - 1, q - 1, c], [p, q, !c]]) moved = go(a, b, k) || moved; }
  return { p: best.p, d, q: best.q, c: best.c, tried: seen.size }; }
function arima(y, h, o = {}) {
  const s = o.order || arimaSelect(y), m = arimaFit(y, s.p, s.d, s.q, s.c), w = m.w.slice(), e = m.e.slice(), n = w.length, f = [];
  for (let i = 0; i < h; i++) { let v = m.mu; m.ar.forEach((a, j) => { v += a * (w[n + i - 1 - j] - m.mu); }); m.ma.forEach((b, j) => { v += b * (e[n + i - 1 - j] || 0); }); w.push(v); e.push(0); f.push(v); }
  let mu = f; const lasts = []; let t = y; for (let i = 0; i < s.d; i++) { lasts.push(t[t.length - 1]); t = diff(t); }
  for (let i = s.d - 1; i >= 0; i--) { let l = lasts[i]; mu = mu.map(v => (l += v)); }
  let psi = [1]; for (let i = 1; i < h; i++) { let v = m.ma[i - 1] || 0; m.ar.forEach((a, j) => { if (i - 1 - j >= 0) v += a * psi[i - 1 - j]; }); psi.push(v); }
  for (let k = 0; k < s.d; k++) { let a = 0; psi = psi.map(v => (a += v)); }
  let v = 0; const se = psi.map(q => Math.sqrt(m.s2 * (v += q * q)));
  return { mean: mu, se, params: { order: [s.p, s.d, s.q], constant: s.c, ar: m.ar, ma: m.ma, mu: m.mu, aicc: m.aicc }, resid: m.e.slice(s.p), order: s }; }

function garch(y, h) { // AR(1) mean for returns, GARCH(1,1) variance by quasi maximum likelihood
  const r = diff(y), X = r.slice(0, -1).map(v => [1, v]), m = ols(X, r.slice(1)), [c, f] = m.beta, sc = Math.sqrt(m.s2) || 1e-12, e = m.resid.map(v => v / sc), n = e.length, v0 = mean(e.map(x => x * x));
  const un = x => { const per = 0.9999 * logistic(x[1]), a = per * logistic(x[2]); return [Math.exp(x[0]), a, per - a]; };
  const nll = x => { const [w, a, b] = un(x); let s = v0, L = 0; for (let t = 0; t < n; t++) { if (t) s = w + a * e[t - 1] ** 2 + b * s; L += Math.log(s) + e[t] * e[t] / s; } return Number.isFinite(L) ? L : 1e12; };
  let best = null; for (const s of [[Math.log(0.05), 3, -2.2], [Math.log(0.2), 1.4, -1]]) { const o = nelderMead(nll, s, { step: 0.5, maxIter: 400 }); if (!best || o.f < best.f) best = o; }
  const [w, a, b] = un(best.x), sig = []; let s = v0; for (let t = 0; t < n; t++) { if (t) s = w + a * e[t - 1] ** 2 + b * s; sig.push(s); }
  const fv = [w + a * e[n - 1] ** 2 + b * s]; for (let i = 1; i < h; i++) fv.push(w + (a + b) * fv[i - 1]);
  const mu = [], se = []; let l = y[y.length - 1], g = r[r.length - 1]; for (let i = 0; i < h; i++) { g = c + f * g; mu.push(l += g); }
  const cum = []; let q = 0; for (let i = 0; i < h; i++) cum.push(q += f ** i);
  for (let i = 0; i < h; i++) { let v = 0; for (let j = 0; j <= i; j++) v += cum[i - j] ** 2 * fv[j]; se.push(sc * Math.sqrt(v)); }
  return { mean: mu, se, params: { constant: c, phi: f, omega: w * sc * sc, alpha: a, beta: b, persistence: a + b }, resid: e.map((v, t) => v / Math.sqrt(sig[t])), vol: sig.map(v => sc * Math.sqrt(v)), volF: fv.map(v => sc * Math.sqrt(v)) }; }

function harmonic(y, h, o = {}) { // linear trend + two annual sine/cosine pairs, AR(1) errors
  const n = y.length, P = o.period || 365.25, K = n >= 2 * P ? 2 : 0;
  const row = t => { const r = [1, t / n]; for (let k = 1; k <= K; k++) r.push(Math.sin(2 * Math.PI * k * t / P), Math.cos(2 * Math.PI * k * t / P)); return r; };
  const m = ols(range(n).map(row), y), u = m.resid; let a = 0, b = 0; for (let t = 1; t < n; t++) { a += u[t] * u[t - 1]; b += u[t - 1] ** 2; }
  const rho = Math.max(0, Math.min(0.9999, b ? a / b : 0)), e = u.slice(1).map((v, t) => v - rho * u[t]), s2 = variance(e, 0);
  return { mean: range(h).map(i => row(n + i).reduce((s, x, j) => s + x * m.beta[j], 0) + rho ** (i + 1) * u[n - 1]), se: range(h).map(i => Math.sqrt(s2 * (1 - rho ** (2 * (i + 1))) / (1 - rho * rho))), params: { trend: m.beta[1] / n, rho, harmonics: K }, resid: e }; }

function nnar(y, h, o = {}) { // small neural network on lagged returns, average of several seeded fits
  const L = o.lags || 7, H = 5, R = o.nets || 5, d = diff(y).slice(-1500), sd = Math.sqrt(variance(d)) || 1e-12, m = mean(d), z = d.map(v => (v - m) / sd), n = z.length - L;
  const W = L + 1, np = H * W + H + 1, nets = [];
  const fwd = (w, x, hid) => { let out = w[np - 1]; for (let j = 0; j < H; j++) { let a = w[j * W + L]; for (let i = 0; i < L; i++) a += w[j * W + i] * x[i]; const v = Math.tanh(a); hid[j] = v; out += w[H * W + j] * v; } return out; };
  const Xs = range(n).map(t => range(L).map(i => z[t + L - 1 - i])), hid = new Float64Array(H), lam = 0.02;
  for (let r = 0; r < R; r++) { const u = rng(101 + r), w = Float64Array.from({ length: np }, () => (u() - 0.5) * 0.6), g = new Float64Array(np), M = new Float64Array(np), V = new Float64Array(np); let k = 0;
    const B = 32, E = Math.max(12, Math.min(60, Math.round(30000 / n)));
    for (let ep = 0; ep < E; ep++) for (let s = 0; s < n; s += B) { g.fill(0); const q = Math.min(B, n);
      for (let b = 0; b < q; b++) { const t = Math.floor(u() * n), x = Xs[t], er = fwd(w, x, hid) - z[t + L]; g[np - 1] += er; for (let j = 0; j < H; j++) { g[H * W + j] += er * hid[j]; const c = er * w[H * W + j] * (1 - hid[j] * hid[j]); for (let i = 0; i < L; i++) g[j * W + i] += c * x[i]; g[j * W + L] += c; } }
      k++; for (let i = 0; i < np; i++) { const G = g[i] / q + lam * w[i]; M[i] = 0.9 * M[i] + 0.1 * G; V[i] = 0.999 * V[i] + 0.001 * G * G; w[i] -= 0.005 * (M[i] / (1 - 0.9 ** k)) / (Math.sqrt(V[i] / (1 - 0.999 ** k)) + 1e-8); } }
    nets.push(w); }
  const pred = x => { let s = 0; for (const w of nets) s += fwd(w, x, hid); return s / R; };
  const res = Xs.map((x, t) => z[t + L] - pred(x)), last = range(L).map(i => z[z.length - 1 - i]);
  const mu = []; let x = last.slice(), l = y[y.length - 1]; for (let i = 0; i < h; i++) { const v = pred(x); mu.push(l += m + sd * v); x = [v, ...x.slice(0, L - 1)]; }
  const u = rng(7), N = o.paths || 200, s1 = new Float64Array(h), s2 = new Float64Array(h); // spread from bootstrapped paths
  for (let k = 0; k < N; k++) { let x = last.slice(), c = 0; for (let i = 0; i < h; i++) { const v = pred(x) + res[Math.floor(u() * res.length)]; c += m + sd * v; x = [v, ...x.slice(0, L - 1)]; s1[i] += c; s2[i] += c * c; } }
  return { mean: mu, se: range(h).map(i => Math.sqrt(Math.max(0, s2[i] / N - (s1[i] / N) ** 2) * N / (N - 1))), params: { lags: L, hidden: H, networks: R }, resid: res }; }

/* Vector autoregression: today's return, volume surprise and high-low range together predict
   tomorrow's. o.x holds the extra series, one value per value of y (more is allowed and ignored). */
function varm(y, h, o = {}) {
  const n = y.length, cols = [diff(y), ...(o.x || []).map(c => c.slice(1, n))].filter((c, i) => !i || variance(c) > 1e-14), K = cols.length, T = n - 1;
  const mu = cols.map(c => mean(c)), sd = cols.map((c, i) => Math.sqrt(variance(c, mu[i])) || 1e-12), z = cols.map((c, i) => c.map(v => (v - mu[i]) / sd[i]));
  const fit = (p, from) => { const X = []; for (let t = from; t < T; t++) { const r = [1]; for (let l = 1; l <= p; l++) for (let k = 0; k < K; k++) r.push(z[k][t - l]); X.push(r); }
    const eq = z.map(c => ols(X, c.slice(from))), N = X.length, S = range(K).map(i => range(K).map(j => eq[i].resid.reduce((s, e, t) => s + e * eq[j].resid[t], 0) / Math.max(1, N - 1 - K * p)));
    return { p, eq, S, N }; };
  const det = A => { const M = A.map(r => r.slice()); let d = 1; for (let i = 0; i < M.length; i++) { d *= M[i][i]; for (let r = i + 1; r < M.length; r++) { const q = M[r][i] / (M[i][i] || 1e-300); for (let j = i; j < M.length; j++) M[r][j] -= q * M[i][j]; } } return Math.max(d, 1e-300); };
  let best = null; for (let p = 1; p <= 4; p++) { const f = fit(p, 4), g = (f.N - 1 - K * p) / f.N, bic = K * Math.log(g) + Math.log(det(f.S)) + Math.log(f.N) / f.N * K * K * p; if (!best || bic < best.bic) best = { p, bic }; }
  const { p, eq, S } = fit(best.p, best.p), B = range(p).map(l => range(K).map(i => range(K).map(j => eq[i].beta[1 + l * K + j]))), c = eq.map(e => e.beta[0]);
  const hist = z.map(q => q.slice(-p)), mean_ = []; let l = y[n - 1];
  for (let i = 0; i < h; i++) { const v = range(K).map(k => { let s = c[k]; for (let q = 0; q < p; q++) for (let j = 0; j < K; j++) s += B[q][k][j] * hist[j][hist[j].length - 1 - q]; return s; }); v.forEach((x, k) => hist[k].push(x)); mean_.push(l += mu[0] + sd[0] * v[0]); }
  const psi = [range(K).map(i => range(K).map(j => +(i === j)))], cum = psi[0][0].slice(), se = []; let V = 0; // response of the price to each shock, accumulated
  for (let i = 0; i < h; i++) { if (i) { const P = range(K).map(a => range(K).map(b => { let s = 0; for (let q = 0; q < Math.min(p, i); q++) for (let m = 0; m < K; m++) s += B[q][a][m] * psi[i - 1 - q][m][b]; return s; })); psi.push(P); P[0].forEach((x, j) => { cum[j] += x; }); }
    for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) V += cum[a] * S[a][b] * cum[b]; se.push(sd[0] * Math.sqrt(V)); }
  return { mean: mean_, se, params: { lags: p, series: K }, resid: eq[0].resid.map(e => e * sd[0]) }; }

const MODELS = { naive, drift, ses, holt, theta, arima, garch, harmonic, var: varm, nnar };

const isPeg = y => { const d = diff(y); return Math.sqrt(mean(d.map(x => x * x))) < 1e-7; };
function run(id, y, h, o) { // a price that does not move has nothing to estimate
  if (isPeg(y)) return { ...naive(y, h), params: { pegged: true }, order: o && o.order };
  const f = MODELS[id](y, h, o); if (!f.mean.every(Number.isFinite) || !f.se.every(Number.isFinite)) throw new Error('did not converge'); return f; }
function combine(fs, h) { const k = fs.length; return { mean: range(h).map(i => sum(fs.map(f => f.mean[i])) / k), se: range(h).map(i => sum(fs.map(f => f.se[i])) / k), params: { members: k } }; }

/* ---------- forecasts and rolling-origin evaluation ---------- */
function forecastAll(y, h, ids, opt = {}, tick = () => {}) {
  const out = {}, base = ids.filter(i => i !== 'ensemble');
  for (const id of base) { tick(id); try { out[id] = run(id, y, h, { period: opt.period, x: opt.x, order: id === 'arima' ? opt.order : undefined }); } catch (e) { out[id] = { error: e.message }; } }
  if (ids.includes('ensemble')) { const g = base.filter(i => !out[i].error).map(i => out[i]); if (g.length > 1) out.ensemble = combine(g, h); }
  return out; }

function backtest(y, h, ids, { folds = 6, level = 0.95, period, order, x, minTrain = 60 } = {}, tick = () => {}) {
  const K = Math.min(folds, Math.floor((y.length - minTrain) / h));
  if (K < 1) return { folds: 0 };
  const z = zFor(level), n = y.length, first = n - K * h, real = y.map(Math.exp);
  let ord = order; if (ids.includes('arima') && !ord && !isPeg(y.slice(0, first))) ord = arimaSelect(y.slice(0, first)); // chosen before the first test point
  const need = ids.includes('naive') ? ids : ['naive', ...ids], acc = {}; for (const id of need) acc[id] = { err: [], ape: [], sape: [], inside: 0, dir: 0, dirN: 0, scaled: [] };
  for (let k = 0; k < K; k++) { tick(k, K); const o = first + k * h, tr = y.slice(0, o), f = forecastAll(tr, h, need, { period, x, order: ord });
    let q = 0; for (let t = 1; t < o; t++) q += Math.abs(real[t] - real[t - 1]); q /= o - 1;
    for (const id of need) { const g = f[id]; if (!g || g.error) { acc[id].failed = true; continue; }
      for (let i = 0; i < h; i++) { const a = real[o + i], p = Math.exp(g.mean[i]), e = a - p; acc[id].err.push(e); acc[id].ape.push(Math.abs(e / a)); acc[id].sape.push(2 * Math.abs(e) / (a + p)); acc[id].scaled.push(q ? Math.abs(e) / q : 0);
        if (Math.abs(y[o + i] - g.mean[i]) <= z * g.se[i] + 1e-12) acc[id].inside++; }
      const mv = g.mean[h - 1] - y[o - 1], am = y[o + h - 1] - y[o - 1]; if (Math.abs(mv) > 1e-9 && am !== 0) { acc[id].dirN++; if (mv * am > 0) acc[id].dir++; } } }
  const res = {}; for (const id of need) { const a = acc[id]; if (a.failed || !a.err.length) { res[id] = { error: true }; continue; }
    const N = a.err.length; res[id] = { mae: mean(a.err.map(Math.abs)), rmse: Math.sqrt(mean(a.err.map(e => e * e))), me: mean(a.err), mape: 100 * mean(a.ape), smape: 100 * mean(a.sape), mase: mean(a.scaled), coverage: 100 * a.inside / N, dir: a.dir, dirN: a.dirN, n: N }; }
  for (const id of need) if (!res[id].error && !res.naive.error) res[id].u = res.naive.rmse ? res[id].rmse / res.naive.rmse : 1;
  return { folds: K, h, start: first, order: ord, scores: res }; }

const api = { MODELS, run, forecastAll, backtest, adf, acf, pacf, ljungBox, describe, zFor, chi2sf, arimaFit, arimaSelect, ols, diff, isPeg, nelderMead };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TSModels = api;
})(typeof self !== 'undefined' ? self : this);

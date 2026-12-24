"""Check the VAR model and the computed features against statsmodels and pandas.
Usage: python tests/compare_reference.py   (needs node, numpy, pandas, statsmodels)"""
import json, pathlib, subprocess, numpy as np, pandas as pd
from statsmodels.tsa.api import VAR
root = pathlib.Path(__file__).resolve().parents[1]; g = np.random.default_rng(5); n = 1500; A = np.array([[.12, .05, -.04], [.1, .5, .1], [.05, .2, .6]]); z = np.zeros((n, 3))
for t in range(1, n): z[t] = A @ z[t-1] + g.normal(size=3) @ np.array([[1, .3, .2], [0, 1, .4], [0, 0, 1]])
r = z[1:, 0] * .01 + .0003; y = np.concatenate([[4.], 4 + np.cumsum(r)]); x = [z[:, 1].tolist(), z[:, 2].tolist()]
rows = [dict(d=str(i), o=float(np.exp(v)), h=float(np.exp(v) * 1.01), l=float(np.exp(v) * .98), c=float(np.exp(v)), v=int(1e5 + 1000 * i)) for i, v in enumerate(y)]
js = "const M=require(process.argv[1]+'/src/models.js'),D=require(process.argv[1]+'/src/data.js'),I=JSON.parse(require('fs').readFileSync(0));console.log(JSON.stringify({v:M.run('var',I.y,20,{x:I.x}),f:D.features(I.rows)}))"
o = json.loads(subprocess.run(["node", "-e", js, str(root)], input=json.dumps(dict(y=y.tolist(), x=x, rows=rows)), capture_output=True, text=True, check=True).stdout)
d = np.column_stack([np.diff(y), z[1:, 1], z[1:, 2]]); p = o['v']['params']['lags']; m = VAR(d).fit(p); f = m.forecast(d[-p:], 20); mean = y[-1] + np.cumsum(f[:, 0])
psi = m.ma_rep(19); cum = np.cumsum(psi, axis=0)[:, 0, :]; se = np.sqrt(np.cumsum([c @ np.asarray(m.sigma_u) @ c for c in cum]))
def same(name, a, b, tol): a, b = np.asarray(a, float), np.asarray(b, float); e = np.nanmax(np.abs(a - b) / (np.abs(b) + 1e-9)); print('ok  ' if e < tol and (np.isnan(a) == np.isnan(b)).all() else 'FAIL', name, f'largest relative difference {e:.1e}')
print('VAR lags chosen', p, 'BIC in statsmodels', VAR(d).select_order(4).bic); same('VAR forecast', o['v']['mean'], mean, 1e-6); same('VAR standard error', o['v']['se'], se, 1e-6)
c = pd.Series([q['c'] for q in rows]); F = {k: np.array(v, float) for k, v in o['f'].items()}; lr = 100 * np.log(c / c.shift())
same('200-day average', F['200-day average'], c.rolling(200).mean(), 1e-9); same('30-day volatility', F['30-day volatility, % a year'], lr.rolling(30).std() * np.sqrt(252), 1e-7); same('Bollinger upper', F['Bollinger upper'], c.rolling(20).mean() + 2 * c.rolling(20).std(), 1e-9)
macd = c.ewm(span=12, adjust=False).mean() - c.ewm(span=26, adjust=False).mean(); same('MACD', F['MACD (12, 26)'], macd, 1e-5); same('MACD signal', F['MACD signal (9)'], macd.ewm(span=9, adjust=False).mean(), 1e-5)
dl = c.diff(); up, dn = dl.clip(lower=0), -dl.clip(upper=0); a, b = up[1:15].mean(), dn[1:15].mean(); R = [np.nan] * 14 + [100 * a / (a + b)]
for i in range(15, n): a, b = (a * 13 + up[i]) / 14, (b * 13 + dn[i]) / 14; R.append(100 * a / (a + b))
same('RSI', F['RSI (14)'], R, 1e-7); same('Fall from highest close', F['Fall from highest close, %'], 100 * (c / c.cummax() - 1), 1e-6)

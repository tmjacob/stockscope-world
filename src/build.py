"""Assemble index.html from template.html, style.css, models.js, app.js, data.json and Plotly.
Usage: python src/build.py DATA.json PLOTLY.js OUT.html"""
import base64, gzip, pathlib, sys
here = pathlib.Path(__file__).parent; data, plotly, out = map(pathlib.Path, sys.argv[1:4])
t = (here / 'template.html').read_text('utf-8')
for k, v in {'/*CSS*/': (here / 'style.css').read_text('utf-8'), '/*PLOTLY*/': plotly.read_text('utf-8').replace('</script', '<\\/script'), '/*DATA*/': base64.b64encode(gzip.compress(data.read_bytes(), 9, mtime=0)).decode(), '/*AUTHOR*/': (here / 'author.json').read_text('utf-8').replace('</', '<\\/'), '/*IO*/': (here / 'data.js').read_text('utf-8'), '/*MODELS*/': (here / 'models.js').read_text('utf-8'), '/*APP*/': (here / 'app.js').read_text('utf-8')}.items():
    assert t.count(k) == 1, k
    a, b = t.split(k); t = a + v + b
out.write_text(t, 'utf-8'); print(out, round(out.stat().st_size / 1e6, 2), 'MB')

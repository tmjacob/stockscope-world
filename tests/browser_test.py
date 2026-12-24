"""Drive index.html in Chromium with stand-in replies from the price services, and check every control and download.
Usage: python tests/browser_test.py CHROME   (needs playwright and openpyxl)"""
import datetime as dt, json, math, pathlib, re, sys, tempfile, openpyxl
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[1]; fails = []
def ok(c, m): print("ok  " if c else "FAIL", m); c or fails.append(m)
def reply(url, days=(0, 1, 2, 3, 4)):
    sym = re.search(r"chart/([^?]+)", url)[1]; a, b = (int(re.search(k + r"=(-?\d+)", url)[1]) for k in ("period1", "period2")); t0 = max(a, 1262304000); rows = [t for t in range(t0 - t0 % 86400 + 32400, b, 86400) if dt.datetime.fromtimestamp(t, dt.UTC).weekday() in days]
    c = [100 + 20 * math.sin(i / 90) + (i * 7919 % 13) / 5 for i in range(len(rows))]; n = len(rows)
    return dict(chart=dict(error=None, result=[dict(meta=dict(currency="JPY", gmtoffset=0, longName="Stand-in " + sym, firstTradeDate=0), timestamp=rows, indicators=dict(quote=[dict(open=[x - .4 for x in c], high=[x + 1 for x in c], low=[x - 1 for x in c], close=c, volume=[1000 + i % 70 for i in range(n)])], adjclose=[dict(adjclose=[x * .98 for x in c])]), events=dict(dividends={"1": dict(date=rows[-9], amount=1.5)}))]))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=sys.argv[1]); c = b.new_context(viewport=dict(width=1280, height=900), accept_downloads=True); g = c.new_page(); errs = []; g.on("pageerror", lambda e: errs.append(str(e))); st = dict(mode="off", days=(0, 1, 2, 3, 4), n=0)
    def yahoo(r):
        st["n"] += 1
        if st["mode"] == "off" or (st["mode"] == "second" and "cors.dev" in r.request.url): return r.abort()
        from urllib.parse import unquote
        j = reply(unquote(r.request.url), st["days"]) if st["mode"] != "none" else dict(chart=dict(result=None, error=dict(code="Not Found", description="No data found, symbol may be delisted")))
        r.fulfill(status=404 if st["mode"] == "none" else 200, headers={"access-control-allow-origin": "*"}, content_type="application/json", body=json.dumps(j))
    c.route("https://proxy.cors.dev/**", yahoo); c.route("https://api.allorigins.win/**", yahoo); c.route("https://raw.githubusercontent.com/**", lambda r: r.abort()); c.route("https://fonts.googleapis.com/**", lambda r: r.abort())
    g.goto((root / "index.html").as_uri()); g.wait_for_selector("body[data-ready]", timeout=90000)
    T = lambda i: g.inner_text("#" + i)
    idle = lambda: g.wait_for_function("!document.getElementById('status').textContent.startsWith('Collecting') && !/^(Fitting|Testing)/.test(document.getElementById('busy').textContent)", timeout=120000)
    def run(): g.click("#run"); g.wait_for_timeout(60); idle(); return T("busy"), T("verdict")
    ok("copy ends on" in T("srcline") and "Reliance" in T("stitle"), "offline: built-in NSE copy is used and named as the source"); ok("smallest error" in T("verdict"), "forecast runs on opening")
    ok("hydrocarbon" in T("desc"), "company description loads from the data folder"); ok(g.is_hidden("#keybox"), "key box hidden")
    st["mode"] = "on"; lands = g.evaluate("[...document.querySelectorAll('#land option')].map(o=>o.value)"); bad = []; ex = 0
    for l in lands:
        g.select_option("#land", l)
        for x in g.evaluate("[...document.querySelectorAll('#exch option')].map(o=>o.value)"):
            g.select_option("#exch", x); ex += 1; n = g.evaluate("document.querySelectorAll('#share option').length"); t = g.evaluate("document.querySelectorAll('#cats button').length")
            if (x[0] == "-") != (n == 1 and t == 0) or (x[0] == "-" and "CSV" not in T("mnote") and "Yahoo Finance covers" not in T("mnote")): bad.append(x)
    ok(not bad and ex > 140, f"{len(lands)} countries and {ex} exchanges open {bad}")
    g.select_option("#land", "JP"); g.select_option("#exch", "JPX"); g.select_option("#cat", "Consumer Discretionary"); v = g.evaluate("[...document.querySelectorAll('#share option')].find(o=>o.textContent.includes('(7203)'))?.value"); ok(bool(v), "Toyota is listed under its sector"); g.select_option("#share", v); idle()
    ok("7203.T" in T("srcline") and "Yahoo Finance" in T("srcline"), "Yahoo source shown: " + T("srcline")[:70]); ok("Dividends" in T("card").replace("DIVIDENDS", "Dividends") and "1.50" in T("card"), "details show dividends"); ok("JPY" in T("card"), "currency from the source")
    for k in ("industry", "size", "sector"): g.select_option("#group", k); ok(g.evaluate("document.querySelectorAll('#cats button').length") > 4, f"grouping by {k}")
    g.click("#cats button >> nth=0"); ok(g.input_value("#cat") != "", "category tile selects the category")
    g.fill("#from", "2021-03-06"); idle(); ok("8 Mar 2021" in T("status"), "start date used: " + T("status")[:60])
    for w in ("candle", "vol", "ret", "risk", "rsi", "price"): g.click(f"[data-v={w}]"); ok(g.evaluate("document.querySelector('#chart').data.length") > 0, "chart: " + w)
    g.check("#fill"); g.check("#logy"); g.uncheck("#logy"); g.select_option("#adj", "a"); ok(run()[1] != "" and "adjusted" in T("ftable"), "adjusted close can be forecast"); g.select_option("#adj", "c")
    for i in ("ses", "holt", "theta", "harmonic"): g.check("#m-" + i)
    for f, h in (("day", 30), ("bday", 45), ("week", 90), ("month", 365)): g.select_option("#freq", f); g.fill("#h", str(h)); r = run(); ok(not r[0] and len(g.query_selector_all("#ftable tbody tr")) == 11, f"{f}: all eleven forecasts, {r[1][:60]!r}")
    g.select_option("#freq", "day"); g.fill("#h", "30"); g.select_option("#auto", "0"); g.fill("#p", "2"); g.fill("#q", "1"); run(); ok("(2,1,1)" in T("ftable"), "ARIMA order by hand")
    tmp = pathlib.Path(tempfile.mkdtemp())
    with g.expect_download() as d: g.click("#fxl")
    f = tmp / d.value.suggested_filename; d.value.save_as(f); w = openpyxl.load_workbook(f); s = w["Continuous series"]; R = list(s.iter_rows(values_only=True)); ok(w.sheetnames == ["About", "Continuous series", "Trading days and features", "Forecasts", "Model accuracy"], f"Excel file {f.name}: {w.sheetnames}")
    D = [r[0] for r in R[1:]]; ok(all(isinstance(x, dt.datetime) for x in D) and all((q - p_).days == 1 for p_, q in zip(D, D[1:])), f"Excel dates are real dates with no gap ({len(D)} rows)"); ok(all(r[4] == q[4] and r[6] == 0 for q, r in zip(R[1:], R[2:]) if r[9] == "Filled"), "filled rows repeat the price above"); ok(len(list(w["Forecasts"].rows)) == 31, "30 forecast days in Excel")
    for i, e in (("csv", ".csv"), ("report", ".html")):
        with g.expect_download() as d: g.click("#" + i)
        ok(d.value.suggested_filename.endswith(e) and pathlib.Path(d.value.path()).stat().st_size > 5000, "download " + d.value.suggested_filename)
    g.fill("#find", "apple inc"); g.wait_for_selector("#hits button"); ok("AAPL" in g.inner_text("#hits li >> nth=0"), "search finds Apple first: " + g.inner_text("#hits li >> nth=0").replace("\n", " ")); g.press("#find", "Enter"); idle(); ok("AAPL" in T("stitle") and g.input_value("#exch") == "NMS" and "Apple" in g.evaluate("document.querySelector('#share').selectedOptions[0].textContent"), "search moves the menus")
    g.fill("#find", "VNM.VN"); g.wait_for_selector("#hits button[data-sym]"); g.click("#hits button[data-sym]"); idle(); ok("Stand-in VNM.VN" in T("stitle"), "any Yahoo symbol can be typed")
    g.fill("#find", "M&M"); g.wait_for_timeout(300); g.click("#hits button >> nth=0"); idle(); ok("M&M" in T("stitle"), "ticker with & works: " + T("stitle"))
    st["mode"] = "second"; n0 = st["n"]; g.click("#spans button >> nth=0"); idle(); ok(st["n"] - n0 == 4 and "trading days" in T("status"), "reserve relay used when the first fails")
    st["mode"] = "none"; g.select_option("#src", "yahoo"); idle(); ok("No prices could be collected" in T("status") and "delisted" in T("status") and g.is_disabled("#excel"), "unknown symbol explained")
    g.select_option("#src", "built"); idle(); ok("only these NSE shares" in T("status"), "built-in copy explains its limits"); g.select_option("#src", "auto"); st["mode"] = "on"
    csv = tmp / "Square_Pharma.csv"; csv.write_text("Date,Open,High,Low,Close,Volume\n" + "\n".join(f"{(dt.date(2024, 1, 1) + dt.timedelta(i)).strftime('%d/%m/%Y')},1,3,1,{2 + math.sin(i / 9):.3f},100" for i in range(400) if i % 7 < 5))
    g.select_option("#land", "BD"); g.set_input_files("#file", str(csv)); idle(); ok("Square_Pharma" in T("stitle") and "your file" in T("srcline") and "Dhaka" in T("card"), "price file for a market without a list"); ok("smallest error" in run()[1], "forecast from a file")
    st["days"] = (6, 0, 1, 2, 3); g.fill("#to", dt.date.today().isoformat()); g.fill("#find", "COMI.CA"); g.wait_for_timeout(300); g.click("#hits button >> nth=0"); idle(); g.select_option("#freq", "bday"); g.fill("#h", "14"); run(); F = g.evaluate("[...document.querySelector('#fchart').data.at(-1).x]"); wd = {dt.date.fromisoformat(x).weekday() for x in F[1:]}; ok(4 not in wd and 5 not in wd and 6 in wd, f"Sunday to Thursday market: forecast weekdays {sorted(wd)}")
    ok(g.evaluate("document.documentElement.scrollWidth") <= 1280, "no sideways scroll"); ok(not errs, f"no script errors {errs[:3]}")
print("ALL PASSED" if not fails else f"{len(fails)} FAILED")

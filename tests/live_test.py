"""Open the page as a visitor would and collect real prices from several countries.
Usage: python tests/live_test.py CHROME   (needs playwright and an internet connection)"""
import http.server, functools, os, pathlib, sys, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[1]
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
px = os.environ.get("HTTPS_PROXY"); bad = 0
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=sys.argv[1], proxy=dict(server=px, bypass="127.0.0.1") if px else None); g = b.new_page(viewport=dict(width=1280, height=900)); errs = []; g.on("pageerror", lambda e: errs.append(str(e)))
    g.goto(f"http://127.0.0.1:{srv.server_port}/index.html"); g.wait_for_selector("body[data-ready]", timeout=90000); print(g.inner_text("#status")[:90], "|", g.inner_text("#srcline")[:70])
    for s in sys.argv[2:] or "RELIANCE.NS RELIANCE.BO AAPL 7203.T 0700.HK HSBA.L SAP.DE MC.PA PETR4.SA BHP.AX SHOP.TO 005930.KS NPN.JO 2222.SR VNM.VN COMI.CA".split():
        g.fill("#find", s); g.wait_for_function("s=>{const b=document.querySelector('#hits button');return b&&!document.querySelector('#hits').hidden}", arg=s); g.wait_for_timeout(250); g.press("#find", "Enter"); g.wait_for_function("!document.getElementById('status').textContent.startsWith('Collecting')", timeout=70000)
        t = g.inner_text("#status"); ok = "trading days" in t and not g.is_disabled("#excel"); bad += not ok; print("ok  " if ok else "FAIL", s, "|", g.inner_text("#stitle"), "|", t[:130].replace("\n", " "), "|", g.inner_text("#stats b >> nth=0"))
    print("script errors", errs); g.evaluate("document.getElementById('hits').hidden=true"); g.screenshot(path=os.environ.get("SHOT", "/tmp/live.png"), full_page=True)
print("ALL PASSED" if not bad and not errs else "FAILED")

"""Build the share lists for the page from FinanceDatabase (github.com/JerBouma/FinanceDatabase, MIT).
Usage: python src/build_data.py FINANCEDATABASE_FOLDER NSE_MIRROR_FOLDER FX_PAGE OUT_JSON DATA_FOLDER
NSE_MIRROR_FOLDER is a clone of github.com/Chaudharyrohit2506/nse-daily-ohlcv (MIT), FX_PAGE a page with flags."""
import base64, csv, glob, gzip, io, json, pathlib, re, subprocess, sys
import pandas as pd
fd, nse, fx, out, folder = sys.argv[1:6]
# code: country, name, web site. The code is the one Yahoo Finance and FinanceDatabase use.
X = {l.split('|')[0]: l.split('|')[1:] for l in """NMS|US|Nasdaq|https://www.nasdaq.com
NYQ|US|New York Stock Exchange (NYSE)|https://www.nyse.com
ASE|US|NYSE American|https://www.nyse.com/markets/nyse-american
PCX|US|NYSE Arca|https://www.nyse.com/markets/nyse-arca
BTS|US|Cboe BZX|https://www.cboe.com
PNK|US|OTC Markets (over the counter)|https://www.otcmarkets.com
NSE|IN|National Stock Exchange of India (NSE)|https://www.nseindia.com
BSE|IN|BSE (Bombay Stock Exchange)|https://www.bseindia.com
JPX|JP|Tokyo Stock Exchange|https://www.jpx.co.jp/english/
FKA|JP|Fukuoka Stock Exchange|https://www.fse.or.jp
SAP|JP|Sapporo Securities Exchange|https://www.sse.or.jp
HKG|HK|Hong Kong Stock Exchange|https://www.hkex.com.hk
SHH|CN|Shanghai Stock Exchange|https://english.sse.com.cn
SHZ|CN|Shenzhen Stock Exchange|https://www.szse.cn/English/
LSE|GB|London Stock Exchange|https://www.londonstockexchange.com
IOB|GB|London Stock Exchange, international order book|https://www.londonstockexchange.com
AQS|GB|Aquis Exchange|https://www.aquis.eu
GER|DE|XETRA|https://www.xetra.com
FRA|DE|Frankfurt Stock Exchange|https://www.boerse-frankfurt.de/en
STU|DE|Stuttgart Stock Exchange|https://www.boerse-stuttgart.de/en/
BER|DE|Berlin Stock Exchange|https://www.boerse-berlin.com
MUN|DE|Munich Stock Exchange|https://www.boerse-muenchen.de
DUS|DE|Dusseldorf Stock Exchange|https://www.boerse-duesseldorf.de
HAM|DE|Hamburg Stock Exchange|https://www.boersenag.de
HAN|DE|Hanover Stock Exchange|https://www.boersenag.de
PAR|FR|Euronext Paris|https://live.euronext.com
AMS|NL|Euronext Amsterdam|https://live.euronext.com
BRU|BE|Euronext Brussels|https://live.euronext.com
LIS|PT|Euronext Lisbon|https://live.euronext.com
ISE|IE|Euronext Dublin|https://live.euronext.com
OSL|NO|Euronext Oslo Børs|https://live.euronext.com
MIL|IT|Borsa Italiana (Milan)|https://www.borsaitaliana.it
TLO|IT|EuroTLX|https://www.borsaitaliana.it
MCE|ES|Bolsa de Madrid|https://www.bolsasymercados.es
EBS|CH|SIX Swiss Exchange|https://www.six-group.com
VIE|AT|Vienna Stock Exchange|https://www.wienerborse.at/en/
STO|SE|Nasdaq Stockholm|https://www.nasdaq.com/european-market-activity
HEL|FI|Nasdaq Helsinki|https://www.nasdaq.com/european-market-activity
CPH|DK|Nasdaq Copenhagen|https://www.nasdaq.com/european-market-activity
ICE|IS|Nasdaq Iceland|https://www.nasdaq.com/european-market-activity
TAL|EE|Nasdaq Tallinn|https://nasdaqbaltic.com
RIS|LV|Nasdaq Riga|https://nasdaqbaltic.com
LIT|LT|Nasdaq Vilnius|https://nasdaqbaltic.com
WSE|PL|Warsaw Stock Exchange|https://www.gpw.pl/en-home
PRA|CZ|Prague Stock Exchange|https://www.pse.cz/en
BUD|HU|Budapest Stock Exchange|https://www.bse.hu
ATH|GR|Euronext Athens|https://www.athexgroup.gr
MCX|RU|Moscow Exchange|https://www.moex.com/en/
IST|TR|Borsa Istanbul|https://www.borsaistanbul.com/en
TLV|IL|Tel Aviv Stock Exchange|https://www.tase.co.il/en
SAU|SA|Saudi Exchange (Tadawul)|https://www.saudiexchange.sa
DOH|QA|Qatar Stock Exchange|https://www.qe.com.qa
DFM|AE|Dubai Financial Market|https://www.dfm.ae
KUW|KW|Boursa Kuwait|https://www.boursakuwait.com.kw/en/
CAI|EG|Egyptian Exchange|https://www.egx.com.eg/en/
JNB|ZA|Johannesburg Stock Exchange|https://www.jse.co.za
CSE|LK|Colombo Stock Exchange|https://www.cse.lk
SES|SG|Singapore Exchange|https://www.sgx.com
KLS|MY|Bursa Malaysia|https://www.bursamalaysia.com
SET|TH|Stock Exchange of Thailand|https://www.set.or.th/en/home
JKT|ID|Indonesia Stock Exchange|https://www.idx.co.id/en
KSC|KR|Korea Exchange, KOSPI|https://global.krx.co.kr
KOE|KR|Korea Exchange, KOSDAQ|https://global.krx.co.kr
TAI|TW|Taiwan Stock Exchange|https://www.twse.com.tw/en/
TWO|TW|Taipei Exchange|https://www.tpex.org.tw/en-us/
ASX|AU|Australian Securities Exchange (ASX)|https://www.asx.com.au
NZE|NZ|New Zealand Exchange|https://www.nzx.com
TOR|CA|Toronto Stock Exchange|https://www.tsx.com
VAN|CA|TSX Venture Exchange|https://www.tsx.com
CNQ|CA|Canadian Securities Exchange|https://thecse.com
NEO|CA|Cboe Canada|https://www.cboe.ca
MEX|MX|Mexican Stock Exchange|https://www.bmv.com.mx/en/
SAO|BR|B3 (Sao Paulo)|https://www.b3.com.br/en_us/
BUE|AR|Buenos Aires Stock Exchange|https://www.byma.com.ar
SGO|CL|Santiago Stock Exchange|https://www.bolsadesantiago.com
BVC|CO|Colombia Stock Exchange|https://www.bvc.com.co
CCS|VE|Caracas Stock Exchange|https://www.bolsadecaracas.com""".split('\n')}
# Markets with no open share list: the page explains how to load their prices. Last field: Yahoo suffix, if Yahoo covers them.
Y = [l.split('|') for l in """VN|Ho Chi Minh Stock Exchange|https://www.hsx.vn|.VN
VN|Hanoi Stock Exchange|https://www.hnx.vn|
PH|Philippine Stock Exchange|https://www.pse.com.ph|
RO|Bucharest Stock Exchange|https://www.bvb.ro|.RO
PK|Pakistan Stock Exchange|https://www.psx.com.pk|
BD|Dhaka Stock Exchange|https://www.dsebd.org|
BD|Chittagong Stock Exchange|https://www.cse.com.bd|
NP|Nepal Stock Exchange|https://www.nepalstock.com|
MV|Maldives Stock Exchange||
BT|Royal Securities Exchange of Bhutan|https://rsebl.org.bt|
MM|Yangon Stock Exchange|https://ysx-mm.com|
LA|Lao Securities Exchange||
KH|Cambodia Securities Exchange|http://csx.com.kh|
MN|Mongolian Stock Exchange|https://mse.mn|
KZ|Kazakhstan Stock Exchange|https://kase.kz|
UZ|Tashkent Stock Exchange|https://uzse.uz|
GE|Georgian Stock Exchange|https://gse.ge|
AM|Armenia Securities Exchange|https://amx.am|
AZ|Baku Stock Exchange|https://www.bfb.az|
AE|Abu Dhabi Securities Exchange|https://www.adx.ae|
BH|Bahrain Bourse|https://www.bahrainbourse.com|
OM|Muscat Stock Exchange|https://www.msx.om|
JO|Amman Stock Exchange|https://www.ase.com.jo|
LB|Beirut Stock Exchange|https://www.bse.com.lb|
IQ|Iraq Stock Exchange|http://www.isx-iq.net|
IR|Tehran Stock Exchange|https://www.tse.ir|
PS|Palestine Exchange|https://www.pex.ps|
SY|Damascus Securities Exchange||
NG|Nigerian Exchange|https://ngxgroup.com|
KE|Nairobi Securities Exchange|https://www.nse.co.ke|
GH|Ghana Stock Exchange|https://gse.com.gh|
MA|Casablanca Stock Exchange|https://www.casablanca-bourse.com|
TN|Tunis Stock Exchange|https://www.bvmt.com.tn|
DZ|Algiers Stock Exchange|https://www.sgbv.dz|
MU|Stock Exchange of Mauritius|https://www.stockexchangeofmauritius.com|
BW|Botswana Stock Exchange|https://www.bse.co.bw|
NA|Namibian Stock Exchange|https://nsx.com.na|
ZM|Lusaka Securities Exchange|https://www.luse.co.zm|
ZW|Zimbabwe Stock Exchange|https://www.zse.co.zw|
TZ|Dar es Salaam Stock Exchange|https://www.dse.co.tz|
UG|Uganda Securities Exchange|https://www.use.or.ug|
RW|Rwanda Stock Exchange|https://www.rse.rw|
MW|Malawi Stock Exchange|https://mse.co.mw|
ET|Ethiopian Securities Exchange|https://esx.et|
CI|BRVM (West African regional exchange)|https://www.brvm.org|
SC|MERJ Exchange (Seychelles)|https://merj.exchange|
CV|Cape Verde Stock Exchange|https://www.bvc.cv|
HR|Zagreb Stock Exchange|https://zse.hr|
SI|Ljubljana Stock Exchange|https://ljse.si|
SK|Bratislava Stock Exchange|https://www.bsse.sk|
BG|Bulgarian Stock Exchange|https://www.bse-sofia.bg|
RS|Belgrade Stock Exchange|https://www.belex.rs|
BA|Sarajevo Stock Exchange|https://www.sase.ba|
BA|Banja Luka Stock Exchange|https://www.blberza.com|
MK|Macedonian Stock Exchange|https://www.mse.mk|
ME|Montenegro Stock Exchange||
UA|PFTS Ukraine Stock Exchange|https://pfts.ua|
LU|Luxembourg Stock Exchange|https://www.luxse.com|
MT|Malta Stock Exchange|https://www.borzamalta.com.mt|
CY|Cyprus Stock Exchange|https://www.cse.com.cy|
PE|Lima Stock Exchange|https://www.bvl.com.pe|
EC|Quito Stock Exchange|https://www.bolsadequito.com|
EC|Guayaquil Stock Exchange|https://www.bolsadevaloresguayaquil.com|
BO|Bolivian Stock Exchange|https://www.bbv.com.bo|
PY|Asuncion Stock Exchange||
UY|Montevideo Stock Exchange||
PA|Panama Stock Exchange (Latinex)|https://www.latinexbolsa.com|
CR|Costa Rica Stock Exchange|https://www.bolsacr.com|
JM|Jamaica Stock Exchange|https://www.jamstockex.com|
TT|Trinidad and Tobago Stock Exchange|https://www.stockex.co.tt|
BB|Barbados Stock Exchange|https://bse.com.bb|
BS|Bahamas International Securities Exchange|https://www.bisxbahamas.com|
BM|Bermuda Stock Exchange|https://www.bsx.com|
FJ|South Pacific Stock Exchange|https://www.spx.com.fj|
PG|PNGX Markets|https://www.pngx.com.pg|""".split('\n')]
d = pd.concat([pd.read_csv(f, dtype=str, keep_default_na=False) for f in sorted(glob.glob(fd + '/database/equities/*.csv'))])
d = d[(d['delisted'] != 'True') & (d['symbol'] != '') & (d['name'] != '')]
d['x'] = d['exchange'].replace({'NCM': 'NMS', 'NGM': 'NMS', 'OID': 'PNK', 'OQB': 'PNK', 'OQX': 'PNK', 'OEM': 'PNK', 'NSI': 'NSE'})
gone = d[~d.x.isin(X)]; print('left out:', gone.x.value_counts().to_dict()); d = d[d.x.isin(X)].drop_duplicates(['x', 'symbol'])
word = lambda s: re.sub(r'\s+', ' ', s).strip()
def brief(s): # the first sentences, up to about 330 characters
    s = word(s); p = re.split(r'(?<=[a-z0-9)]\.)\s+(?=[A-Z])', s); o = p[0]
    for q in p[1:]:
        if len(o) + len(q) > 330: break
        o += ' ' + q
    return o if len(o) <= 420 else o[:o.rfind(' ', 0, 400)] + ' …'
class Table:
    def __init__(s): s.i, s.l = {}, []
    def __call__(s, v):
        if v not in s.i: s.i[v] = len(s.l); s.l.append(v)
        return s.i[v]
ind, cur, home, about = Table(), Table(), Table(), Table(); size = ['Mega Cap', 'Large Cap', 'Mid Cap', 'Small Cap', 'Micro Cap', 'Nano Cap', '']
lists = {}
for x, g in d.groupby('x'):
    suf = g.symbol.str.extract(r'(\.[A-Z]+)$')[0].fillna('').mode()[0] if x not in ('NMS', 'NYQ', 'ASE', 'PCX', 'BTS', 'PNK') else ''
    g = g.sort_values('symbol'); r = {'s': suf, 't': [], 'n': [], 'i': [], 'z': [], 'c': [], 'h': [], 'id': [], 'a': []}
    for v in g.to_dict('records'):
        t = v['symbol']; r['t'].append(t[:-len(suf)] if suf and t.endswith(suf) else '=' + t); r['n'].append(word(v['name'])); r['i'].append(ind((v['sector'], v['industry_group'], v['industry'])))
        r['z'].append(size.index(v['market_cap'])); r['c'].append(cur(v['currency'])); r['h'].append(home(v['country'])); r['id'].append(v['isin'])
        a = (brief(v['summary']), v['website'].strip(), word(v['city'])); r['a'].append(about(a) + 1 if any(a) else 0)
    lists[x] = r
# Descriptions go into small files, loaded only when a share is opened
N = 16; per = -(-len(about.l) // N); f = pathlib.Path(folder); f.mkdir(exist_ok=True)
for k in range(N): (f / f'about-{k:02d}.js').write_text(f'ABOUT({k},"{base64.b64encode(gzip.compress(json.dumps(about.l[k*per:(k+1)*per], ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0)).decode()}")\n', 'utf-8')
# Flags and country names from the exchange rate page
raw = re.search(r'<script type="text/plain" id="data">(.*?)</script>', pathlib.Path(fx).read_text('utf-8'), re.S)[1]; db = json.loads(gzip.decompress(base64.b64decode(raw)))
cc = sorted({v[0] for v in X.values()} | {y[0] for y in Y}); print('no country record:', [c for c in cc if c not in db['countries']], 'no flag:', [c for c in cc if c not in db['flags']])
# Real NSE prices kept in the page, so that it also works offline
pick = 'RELIANCE TCS HDFCBANK INFY ICICIBANK SBIN BHARTIARTL ITC HINDUNILVR LT MARUTI SUNPHARMA TITAN ASIANPAINT WIPRO FEDERALBNK MUTHOOTFIN KALYANKJIL COCHINSHIP TATASTEEL'.split(); built = {}
for p in pick:
    q = subprocess.run(['git', '-C', nse, 'show', f'HEAD:data/chatgpt/equity/{p}.csv'], capture_output=True, text=True)
    if q.returncode: print('no prices for', p); continue
    rows = sorted((r for r in csv.DictReader(io.StringIO(q.stdout)) if r['series'] == 'EQ'), key=lambda r: r['trade_date'])
    built[p] = '\n'.join(','.join([r['trade_date'], *(f"{float(r[k]):.2f}".rstrip('0').rstrip('.') for k in ('open', 'high', 'low', 'close')), str(int(float(r['volume'])))]) for r in rows)
asof = subprocess.run(['git', '-C', fd, 'log', '-1', '--format=%cs'], capture_output=True, text=True).stdout.strip()
o = {'asof': asof, 'x': X, 'y': Y, 'land': {c: db['countries'][c]['n'] for c in cc}, 'flags': {c: db['flags'][c] for c in cc}, 'ind': ind.l, 'cur': cur.l, 'home': home.l, 'per': per, 'lists': lists, 'built': built}
b = json.dumps(o, ensure_ascii=False, separators=(',', ':')).encode(); pathlib.Path(out).write_bytes(b)
print(len(d), 'shares', len(lists), 'exchanges', len(cc), 'countries', len(about.l), 'descriptions; page data', round(len(gzip.compress(b)) / 1e6, 2), 'MB; data folder', round(sum(p.stat().st_size for p in f.glob('*.js')) / 1e6, 2), 'MB')

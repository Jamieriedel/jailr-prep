"""Baut die App nach dist/index.html (oder an den angegebenen Ort) und die Umzugsseite der alten Adresse nach index.html.
Schritte: esbuild bündelt src/ui/app.js (+ src/core, Worker) zu build/app.js (node src/bundle.mjs),
dann setzt dieses Skript das Bündel in src/app.html ein, bettet die Schrift ein, setzt config.json und den CSP-Hash.
JAILR_NO_BUNDLE=1 überspringt esbuild und nimmt ein vorhandenes build/app.js."""
import base64,hashlib,json,re,sys,os,subprocess
def csp(s,connect,worker="'none'"):
    m=re.search(r'<script>(.*?)</script>',s,re.S); h=base64.b64encode(hashlib.sha256(m.group(1).encode()).digest()).decode()
    assert len(re.findall(r'<script',s))==1
    return s.replace('<!--CSP-->',f"<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'sha256-{h}' 'strict-dynamic'; style-src 'unsafe-inline'; font-src data:; img-src 'self' data: blob:; media-src blob:; connect-src {connect}; worker-src {worker}; object-src 'none'; manifest-src 'self'; base-uri 'none'; form-action 'none'\">")
if not os.environ.get('JAILR_NO_BUNDLE'):
    subprocess.run(['node','src/bundle.mjs'],check=True)
js=open('build/app.js',encoding='utf-8').read()
s=open('src/app.html',encoding='utf-8').read()
assert s.count('__APP_JS__')==1
s=s.replace('__APP_JS__',js.rstrip('\n'))
# Version: Datum des letzten Commits und Prüfsumme des Bündels, damit man alt und neu unterscheiden kann
try:day=subprocess.run(['git','log','-1','--format=%cd','--date=format:%d.%m.%Y'],capture_output=True,text=True,check=True).stdout.strip()
except Exception:day='lokal'
assert s.count('__BUILD__')==1
s=s.replace('__BUILD__',day+' · '+hashlib.sha256(s.encode()).hexdigest()[:6])
s=s.replace('__FONT__',base64.b64encode(open('src/space-grotesk-latin-wght-normal.woff2','rb').read()).decode())
cfg=json.load(open(os.environ.get('JAILR_CONFIG','src/config.json')))
s=csp(s.replace('__CONFIG__',json.dumps(cfg)),cfg['api'] or "'none'","blob: 'self'")
out=sys.argv[1] if len(sys.argv)>1 else 'dist/index.html'
os.makedirs(os.path.dirname(out) or '.',exist_ok=True)
open(out,'w',encoding='utf-8').write(s);print('built',out,len(s)//1024,'KB')
if len(sys.argv)<2:
    open('index.html','w').write(csp(open('src/umzug.html').read(),"'none'"));print('built index.html (Umzug)')
    import shutil
    for f in sorted(os.listdir('pwa')): shutil.copy('pwa/'+f,'dist/'+f)

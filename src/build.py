"""Baut die App nach dist/index.html (oder an den angegebenen Ort) und die Umzugsseite der alten Adresse nach index.html."""
import base64,hashlib,json,re,sys,os
def csp(s,connect,worker="'none'"):
    m=re.search(r'<script>(.*?)</script>',s,re.S); h=base64.b64encode(hashlib.sha256(m.group(1).encode()).digest()).decode()
    assert len(re.findall(r'<script',s))==1
    return s.replace('<!--CSP-->',f"<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'sha256-{h}'; style-src 'unsafe-inline'; font-src data:; img-src 'self' data: blob:; media-src blob:; connect-src {connect}; worker-src {worker}; object-src 'none'; manifest-src 'self'; base-uri 'none'; form-action 'none'\">")
s=open('src/src.html').read()
# build version: app version + hash over everything that ends up in dist → new deploy = new service worker = update notice
_app=re.search(r"APP_V='([^']+)'",s).group(1)
_h=hashlib.sha256(s.encode()+b''.join(open('src/i18n/'+f,'rb').read() for f in sorted(os.listdir('src/i18n')))+open(os.environ.get('JAILR_CONFIG','src/config.json'),'rb').read()+b''.join(open('pwa/'+f,'rb').read() for f in sorted(os.listdir('pwa')))).hexdigest()[:8]
BUILD=_app+'-'+_h
s=s.replace('__BUILD__',BUILD)
_en={}
for _f in sorted(os.listdir('src/i18n')):
    if _f.endswith('.json'):
        for k,v in json.load(open('src/i18n/'+_f,encoding='utf-8')).items():
            assert k not in _en or _en[k]==v,'i18n doppelt: '+k
            _en[k]=v
s=s.replace('__I18N_EN__',json.dumps(_en,ensure_ascii=False,separators=(',',':')).replace('</','<\\/'))
s=s.replace('__FONT__',base64.b64encode(open('src/space-grotesk-latin-wght-normal.woff2','rb').read()).decode())
cfg=json.load(open(os.environ.get('JAILR_CONFIG','src/config.json')))
s=csp(s.replace('__CONFIG__',json.dumps(cfg)),cfg['api'] or "'none'","blob: 'self'")
out=sys.argv[1] if len(sys.argv)>1 else 'dist/index.html'
os.makedirs(os.path.dirname(out) or '.',exist_ok=True)
open(out,'w').write(s);print('built',out,len(s)//1024,'KB')
if len(sys.argv)<2:
    open('index.html','w').write(csp(open('src/umzug.html').read(),"'none'"));print('built index.html (Umzug)')
    import shutil
    for f in sorted(os.listdir('pwa')):
        if f.endswith('.js'):open('dist/'+f,'w').write(open('pwa/'+f).read().replace('__BUILD__',BUILD))
        else:shutil.copy('pwa/'+f,'dist/'+f)
    print('version',BUILD)

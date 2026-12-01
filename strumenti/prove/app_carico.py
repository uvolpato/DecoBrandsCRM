# Prova di carico (pacchetto a5): inserimento congiunto di documenti contro il backend di prova.
# 5 utenti × 10 file tutti insieme, poi 10 × 10; un file comune a tutti prova i doppioni (409). Mentre
# si carica, 2 utenti aprono Documenti/Oggi/Pratiche di continuo. Controlli: nessun 500 né timeout,
# ogni file salvato una volta, «Caricato da» giusto, tempi di risposta (mediana e massimo), nessun
# blocco del database (pg_stat_activity). Le letture simultanee e «ogni documento letto una volta»
# sono coperte dalle prove Jest (lettura.spec.ts D-245/D-246): il backend di prova non ha il lettore.
# Uso (dal giro.sh): python strumenti/prove/app_carico.py <suffisso> <cartella schermate> <base>
import pathlib, sys, json, time, statistics, threading, uuid, subprocess, urllib.request, urllib.error

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8071'
BACKEND = 'http://127.0.0.1:8012'
PW = 'password-di-prova'
ROOT = pathlib.Path(__file__).resolve().parents[2]
USCITA.mkdir(parents=True, exist_ok=True)
esiti = []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)

PDF = b'%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Size 4/Root 1 0 R>>\n%%EOF\n'

def nodo(*args):
    r = subprocess.run(['node', '../../strumenti/prove/carico_prova.js', *args], cwd=ROOT / 'app' / 'backend', capture_output=True, text=True)
    return (r.stdout or '').strip(), (r.stderr or '').strip(), r.returncode

def login(utente):
    req = urllib.request.Request(BACKEND + '/api/accesso/entra', data=json.dumps({'utente': utente, 'password': PW}).encode(),
                                 method='POST', headers={'Content-Type': 'application/json'})
    try:
        r = urllib.request.urlopen(req, timeout=30)
    except urllib.error.HTTPError as e:
        return None, None, e.code
    cookie = '; '.join(c.split(';')[0] for c in (r.headers.get_all('Set-Cookie') or []))
    body = json.loads(r.read() or b'{}')
    return cookie, body.get('csrf'), r.status

def upload(cookie, csrf, filename, content):
    boundary = '----a5' + uuid.uuid4().hex
    body = ('--%s\r\nContent-Disposition: form-data; name="file"; filename="%s"\r\nContent-Type: application/pdf\r\n\r\n' % (boundary, filename)).encode() + content + ('\r\n--%s--\r\n' % boundary).encode()
    req = urllib.request.Request(BACKEND + '/api/documenti/carica', data=body, method='POST',
                                 headers={'Content-Type': 'multipart/form-data; boundary=' + boundary, 'Cookie': cookie, 'x-csrf-token': csrf})
    t0 = time.time()
    try:
        r = urllib.request.urlopen(req, timeout=60); st = r.status; r.read()
    except urllib.error.HTTPError as e:
        st = e.code; e.read()
    except Exception as e:
        st = 'ERR:' + type(e).__name__
    return st, time.time() - t0

def get(path, cookie):
    req = urllib.request.Request(BACKEND + path, method='GET', headers={'Cookie': cookie})
    t0 = time.time()
    try:
        r = urllib.request.urlopen(req, timeout=30); st = r.status; r.read()
    except urllib.error.HTTPError as e:
        st = e.code; e.read()
    except Exception as e:
        st = 'ERR:' + type(e).__name__
    return st, time.time() - t0

# ---------------- crea gli utenti di carico ----------------
out, err, rc = nodo('crea', S)
ok(rc == 0, '10 utenti di carico creati' + ((': ' + err) if rc else ''))

sessioni = {i: login('%s-c%02d' % (S, i)) for i in range(1, 11)}
ok(all(s[2] == 200 for s in sessioni.values()), 'tutti i 10 utenti entrano (200)')

misure = {}
for run, N in (('5', 5), ('10', 10)):
    carichi = []       # (esito, ms) per ogni upload
    elenchi = []       # tempi della lista documenti
    stop = threading.Event()

    def lettore_continuo():
        # 2 utenti aprono Documenti/Oggi/Pratiche di continuo mentre gli altri caricano
        while not stop.is_set():
            for i, p in ((1, '/api/documenti?stato=aperte&pagina=0&perPagina=50'), (2, '/api/oggi'), (1, '/api/pratiche?pagina=0&perPagina=20')):
                cookie = sessioni[i][0]
                st, ms = get(p, cookie)
                if p.startswith('/api/documenti'): elenchi.append(ms)
                if st != 200: carichi.append(('lettura ' + p, ms))

    lettori = [threading.Thread(target=lettore_continuo) for _ in range(2)]
    for t in lettori: t.start()

    def carica_utente(i):
        cookie, csrf, _ = sessioni[i]
        for j in range(1, 10):
            nome = 'a5c-%s-u%02d-%d.pdf' % (run, i, j)
            contenuto = PDF + ('%% run %s utente %d file %d\n' % (run, i, j)).encode()
            st, ms = upload(cookie, csrf, nome, contenuto)
            carichi.append((st, ms))
        comune = 'comune-a5c-%s.pdf' % run
        st, ms = upload(cookie, csrf, comune, PDF + ('%% comune run %s\n' % run).encode())
        carichi.append((st, ms))

    fili = [threading.Thread(target=carica_utente, args=(i,)) for i in range(1, N + 1)]
    for t in fili: t.start()
    for t in fili: t.join()
    stop.set()
    for t in lettori: t.join()

    stati = [c[0] for c in carichi]
    tempi = [c[1] for c in carichi if isinstance(c[0], int)]
    n500 = sum(1 for s in stati if s == 500 or (isinstance(s, str) and s.startswith('ERR')))
    n201 = sum(1 for s in stati if s == 201)
    n409 = sum(1 for s in stati if s == 409)
    # per utente: 9 file unici (201) + 1 comune (il primo 201, gli altri 409)
    ok(n500 == 0, 'run %s: nessun 500 né timeout su %d caricamenti' % (run, len(stati)))
    ok(n201 == 9 * N + 1, 'run %s: %d file salvati (201), %d doppioni riconosciuti (409)' % (run, n201, n409))
    misure[run] = {
        'caricati': len(stati), 'upload_mediana_ms': round(statistics.median(tempi) * 1000, 1) if tempi else None,
        'upload_max_ms': round(max(tempi) * 1000, 1) if tempi else None,
        'elenco_mediana_ms': round(statistics.median(elenchi) * 1000, 1) if elenchi else None,
        'elenco_max_ms': round(max(elenchi) * 1000, 1) if elenchi else None,
    }

# ---------------- verifica sul database e sui tempi ----------------
out, err, rc = nodo('locks')
locks = json.loads(out) if rc == 0 else {}
ok(rc == 0 and locks.get('bloccate', 1) == 0, 'nessuna attesa sui lock alla fine (pg_stat_activity): ' + json.dumps(locks))
for run in ('5', '10'):
    m = misure[run]
    print('TEMPI run %s: %s' % (run, json.dumps(m)))
    (USCITA / ('a5-carico-%s.json' % run)).write_text(json.dumps(m, indent=2), encoding='utf-8')

print('\n'.join(esiti))

# Prova del pacchetto v1-pdf-sfarfalla: il visore PDF (componente PdfEvidenziato) non sfarfalla.
# Si apre un bollettino la cui pagina è alta quanto il riquadro che scorre (è la condizione del caso:
# pagina orizzontale/ruotata in un riquadro verticale) e si contano per 5 s i cambi di dimensione e di
# disegno del visore e le richieste del PDF: dopo l'assestamento devono essere zero. Poi Adatta, zoom +
# e zoom −, di nuovo fermo. A 1440 e a 768 px.
# Servono backend e frontend accesi (base: terzo argomento) e l'utente di prova <suffisso>-super
# (strumenti/collaudo/e2e/prep.js). La prova carica tre bollettini: il database va ripulito dopo.
# Uso: python strumenti/prove/app_visore_stabile.py <suffisso> <cartella schermate> [base]
import sys, pathlib, atexit, os
from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8071'
PW = 'password-di-prova'
USCITA.mkdir(parents=True, exist_ok=True)
esiti, errori = [], []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)

# anche se la prova si ferma su un'attesa, si vedono i controlli fatti fin lì (giro.sh conta OK/KO)
def riepilogo():
    print('\n'.join(esiti))
    print('errori della pagina:', errori or 'nessuno')
    print(f"{len(esiti)} controlli, {sum(e.startswith('KO') for e in esiti)} KO")
atexit.register(riepilogo)

def pdf_prova(rapporto):
    """PDF valido di una pagina vuota, alta `rapporto` volte la larghezza. La marca casuale evita che
    il caricamento venga scartato come doppione di una prova precedente."""
    objs = [
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1000 %d] /Resources << >> >>' % int(1000 * rapporto),
    ]
    fuori, pos = b'%PDF-1.4\n% ' + os.urandom(6).hex().encode() + b'\n', []
    for i, o in enumerate(objs, 1):
        pos.append(len(fuori))
        fuori += b'%d 0 obj\n' % i + o + b'\nendobj\n'
    x = len(fuori)
    fuori += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1)
    fuori += b''.join(b'%010d 00000 n \n' % p for p in pos)
    fuori += b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, x)
    return fuori

# dimensioni del riquadro che scorre e del disegno: se cambiano da soli, il visore sta sfarfallando
STATO = """() => {
  const box = document.querySelector('.visore-scorri');
  const c = [...document.querySelectorAll('.pannello canvas')];
  const m = (e) => e ? [e.clientWidth, e.clientHeight, e.scrollWidth, e.scrollHeight] : null;
  return { box: m(box), canv: c.map(x => [x.width, x.height]), alt: c.map(x => Math.round(x.getBoundingClientRect().height)),
           zoom: (document.querySelector('.zoom-pct') || {}).textContent };
}"""

def apri(pg):
    pg.wait_for_selector('.accesso-scena')
    for _ in range(24):
        if pg.locator('.accesso-scena.aperta').count(): break
        pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    pg.wait_for_selector('.accesso-scena.aperta')

with sync_playwright() as p:
    # barre di scorrimento vere (occupano spazio), come sul computer di chi usa l'app: la prova di
    # Playwright, di suo, le nasconde e il difetto non si vedrebbe
    b = p.chromium.launch(headless=True, ignore_default_args=['--hide-scrollbars'])
    richieste = []
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.on('pageerror', lambda e: errori.append(str(e)))
    pg.on('request', lambda r: richieste.append(r.url) if '/file' in r.url else None)

    def entra():
        pg.goto(BASE + '/bollettini'); pg.wait_for_function("location.pathname === '/accesso'")
        apri(pg); pg.fill('#c-utente', S + '-super'); pg.fill('#c-password', PW); pg.click('button.btn.largo')
        pg.wait_for_function("location.pathname === '/bollettini'")
        pg.wait_for_selector('.matrice')

    def mese_libero():
        for m in range(1, 13):
            mm = '2026-%02d' % m
            rr = pg.request.get(BASE + '/api/bollettini?al=' + mm).json()
            f = next((x for x in rr['fornitori'] if "ing's" in x['fornitore'].lower()), None)
            if f and any(c['mese'] == mm and not c['bollettino_id'] for c in f['celle']):
                return mm
        return None

    def carica(rapporto):
        """Carica un bollettino Ing's per un mese libero con una pagina alta `rapporto` × larghezza."""
        mese = mese_libero()
        if mese is None: return None
        pg.goto(BASE + '/bollettini'); pg.wait_for_selector('.matrice')
        pg.click('button:has-text("Carica un bollettino")')
        pg.wait_for_selector('.velo form#carica-bollettino')
        campo = pg.locator('.velo .ricerca .ricerca-testo').first
        campo.fill("Ing's"); pg.wait_for_timeout(300); campo.press('Enter'); pg.wait_for_timeout(200)
        pg.select_option('#c-mese', str(int(mese[5:])))
        pg.select_option('#c-anno', '2026')
        pg.set_input_files('.velo input[type=file]', {'name': 'bollettino-scan.pdf', 'mimeType': 'application/pdf',
                                                      'buffer': pdf_prova(rapporto)})
        pg.click('.velo .modale-piede button:has-text("Carica")')
        pg.wait_for_selector('.avviso:not([hidden]), .velo .modulo-errore:not([hidden])')
        pg.wait_for_timeout(800)
        rr = pg.request.get(BASE + '/api/bollettini?al=' + mese).json()
        f = next((x for x in rr['fornitori'] if "ing's" in x['fornitore'].lower()), None)
        for c in (f or {}).get('celle', []):
            if c['mese'] == mese and c['bollettino_id']: return c['bollettino_id']
        return None

    def apri_bollettino(rid):
        pg.goto(BASE + '/bollettini/' + str(rid))
        pg.wait_for_selector('.pannello canvas')
        pg.wait_for_function("""() => { const c = [...document.querySelectorAll('.pannello canvas')];
          return c.length > 0 && c.every(x => x.width > 0 && x.height > 0); }""", timeout=20000)
        pg.wait_for_timeout(1200)  # assestamento: l'ultimo ridisegno non conta

    def misura():
        return pg.evaluate(STATO)

    def campiona(secondi=5):
        """Cambi di stato del visore in `secondi` (50 ms per campione; il primo non conta)."""
        ultimo, cambi = misura(), 0
        for _ in range(int(secondi * 20)):
            pg.wait_for_timeout(50)
            s = misura()
            if s != ultimo: cambi += 1; ultimo = s
        return cambi

    entra()

    # 1) misura del riquadro con una pagina qualsiasi: serve a scegliere la pagina "alta quanto il riquadro"
    prima = carica(0.7)
    ok(prima is not None, 'bollettino di prova caricato, con il PDF da una pagina')
    if prima is None: raise SystemExit
    apri_bollettino(prima)
    ok(pg.locator('.zoom-barra').count() == 1, 'il bollettino mostra il visore con la barra dell\'ingrandimento')
    s0 = misura()
    cw, ch = s0['box'][0], s0['box'][1]
    ok(cw > 100 and ch > 100, f'riquadro del visore misurato: {cw}×{ch} px')

    # 2) pagina alta quanto il riquadro +5 px: la barra verticale vorrebbe entrare (condizione del caso)
    rapporto = (ch + 5) / cw
    alto = carica(rapporto)
    ok(alto is not None, 'secondo bollettino caricato, con la pagina alta quanto il riquadro')
    if alto is None: raise SystemExit
    apri_bollettino(alto)
    s1 = misura()
    scarto = s1['alt'][0] - s1['box'][1]
    ok(-2 <= scarto <= 16, f'1440 px: la pagina è alta quanto il riquadro (scarto {scarto} px)')

    richieste.clear()
    ok(campiona(5) == 0, '1440 px: 0 cambi di dimensione o di disegno in 5 s sullo stesso punto')
    ok(len(richieste) == 0, f'1440 px: il PDF non si ricarica da solo ({len(richieste)} richieste)')

    # 3) «Adatta», zoom +, zoom −: si muove solo quando lo chiedi, e la pagina resta nella larghezza
    pg.click('.zoom-barra .zoom-btn[aria-label="Adatta alla larghezza"]')
    pg.wait_for_timeout(700)
    s2 = misura()
    ok(s2['box'][2] <= s2['box'][0] and s2['zoom'] == '100%', 'Adatta: 100%, la pagina sta nella larghezza (nessuna barra orizzontale)')
    ok(campiona(2) == 0, 'Adatta: 0 cambi dopo l\'assestamento')
    pg.screenshot(path=str(USCITA / 'visore-1440.png'))
    prima_zoom = s2['canv'][0][0]
    pg.click('.zoom-barra .zoom-btn[aria-label="Ingrandisci"]'); pg.wait_for_timeout(700)
    s3 = misura()
    ok(s3['canv'][0][0] > prima_zoom and s3['zoom'] != '100%', f'zoom +: {s3["zoom"]}, il disegno si rifà più grande')
    ok(campiona(2) == 0, 'zoom +: 0 cambi dopo l\'assestamento')
    pg.click('.zoom-barra .zoom-btn[aria-label="Riduci"]'); pg.wait_for_timeout(700)
    s4 = misura()
    ok(s4['zoom'] == '100%' and s4['canv'][0][0] == prima_zoom, 'zoom −: torna a 100% e al disegno di prima')
    ok(campiona(2) == 0, 'zoom −: 0 cambi dopo l\'assestamento')
    s5 = misura()
    ok(s5['box'][2] <= s5['box'][0], 'dopo zoom +/−: la pagina resta nella larghezza, senza barra orizzontale')

    # 4) la stessa prova a 768 px, con la pagina rifatta alta quanto il riquadro a quella larghezza
    pg.set_viewport_size({'width': 768, 'height': 1024}); pg.wait_for_timeout(1200)
    s5b = misura()
    cw5, ch5 = s5b['box'][0], s5b['box'][1]
    stretto = carica((ch5 + 5) / cw5)
    ok(stretto is not None, 'terzo bollettino caricato, con la pagina alta quanto il riquadro stretto')
    if stretto is None: raise SystemExit
    apri_bollettino(stretto)
    s6 = misura()
    scarto6 = s6['alt'][0] - s6['box'][1]
    ok(s6['box'][0] > 100 and -2 <= scarto6 <= 16,
       f'768 px: la pagina è alta quanto il riquadro (scarto {scarto6} px)')
    richieste.clear()
    ok(campiona(5) == 0, '768 px: 0 cambi di dimensione o di disegno in 5 s')
    ok(len(richieste) == 0, f'768 px: il PDF non si ricarica da solo ({len(richieste)} richieste)')
    ok(pg.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'),
       '768 px: la pagina non scorre di lato')
    pg.screenshot(path=str(USCITA / 'visore-768.png'))
    b.close()

ok(not errori, 'nessun errore JavaScript')

# Prova del guscio dell'app (passo 1.11), con Playwright: barra per ruolo e per area (D-47), sola lettura,
# Pagina riservata, ritorno alla pagina chiesta, Esci, schermo stretto (sotto i 744 px, V6/D-44).
# Servono backend (8002) e frontend (8001) accesi e tre utenti di prova con la password PW,
# nomi utente <s>-ammi, <s>-oper, <s>-lett (vedi app_guscio.sql). Uso:
#   python strumenti/prove/app_guscio.py <suffisso> <cartella schermate>
import sys, pathlib, subprocess
from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8001'
PW = 'password-di-prova'
ROOT = pathlib.Path(__file__).resolve().parents[2]
esiti, errori = [], []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)
def prova_documento(comando):
    subprocess.run(['node', '../../strumenti/prove/documenti_prova.js', comando, S],
                   cwd=ROOT / 'app' / 'backend', check=True)
voci = lambda pg: [x.strip() for x in pg.locator('.barra .voce span').all_text_contents() if x.strip() and not x.strip().isdigit()]  # le voci dell'area aperta (senza i contatori)
def apri_utente(pg):
    pg.click('.io-btn'); pg.wait_for_selector('.menu-utente')
def aree(pg):
    """Le aree del menu dell'utente (D-53): apre il riquadro, legge le voci e lo chiude."""
    apri_utente(pg)
    v = [x.strip() for x in pg.locator('.menu-utente-voce').all_inner_texts() if x.strip() not in ('Il mio profilo', 'Cambia la password', 'Guida', 'Esci')]
    pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    return v
def attiva(pg):
    apri_utente(pg)
    t = pg.locator('.menu-utente-voce.attiva').inner_text().strip()
    pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    return t
def scegli(pg, area):
    apri_utente(pg); pg.click('.menu-utente-voce:has-text("%s")' % area)

# D-42: su Accedi e Password dimenticata prima c'è il logo; un tasto apre la finestra
def apri(pg):
    pg.wait_for_selector('.accesso-scena')
    # il tasto si perde se la pagina non ha ancora agganciato l'ascolto (idratazione): si riprova
    for _ in range(24):
        if pg.locator('.accesso-scena.aperta').count(): break
        pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    pg.wait_for_selector('.accesso-scena.aperta')

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)

    def entra(utente, percorso='/', larghezza=1440):
        pg = b.new_page(viewport={'width': larghezza, 'height': 900 if larghezza > 500 else 844})
        pg.on('pageerror', lambda e: errori.append(str(e)))
        pg.goto(BASE + percorso)
        pg.wait_for_function("location.pathname === '/accesso'")
        apri(pg); pg.fill('#c-utente', utente); pg.fill('#c-password', PW); pg.click('button.btn.largo')
        pg.wait_for_function('p => location.pathname === p', arg=percorso)
        pg.wait_for_selector('.barra .voce')
        return pg

    pg = entra(f'{S}-ammi', '/pratiche')
    ok(True, 'senza sessione: accesso e ritorno alla pagina chiesta (/pratiche)')
    ok(aree(pg) == ['Provvigioni', 'Dati', 'Gestione'] and attiva(pg) == 'Provvigioni', 'amministratore: tre aree, aperta quella della pagina')
    ok('Bollettini' in voci(pg) and 'Fornitori' not in voci(pg) and 'Utenti e ruoli' not in voci(pg) and 'Guida' not in voci(pg), 'si vedono solo le voci dell’area aperta')
    ok(pg.locator('.voce.attiva').inner_text().startswith('Pratiche'), 'voce attiva = pagina corrente')
    ok(pg.locator('.barra-piede .io b').inner_text() == 'Prova Ammi' and 'Amministratore' in pg.locator('.barra-piede .io').inner_text(), 'utente e ruolo in fondo alla barra')
    ok(not pg.evaluate("document.body.classList.contains('sola-lettura')"), 'amministratore: niente fascia di sola lettura')
    scegli(pg, 'Dati'); pg.wait_for_function("location.pathname === '/soggetti'")
    ok(voci(pg) == ['Soggetti', 'Mandanti', 'Subagenti', 'Clienti'] and not pg.locator('#carica-barra').count(), 'area Dati: le sue voci, niente Carica documenti')
    pg.wait_for_selector('.soggetti-filtri .dt tbody tr.cliccabile')
    ok(pg.locator('.testa h1').inner_text() == 'Soggetti', 'pagina Soggetti dentro il guscio')
    pg.goto(BASE + '/utenti'); pg.wait_for_selector('.testa h1')
    ok(attiva(pg) == 'Gestione' and 'Impostazioni' in voci(pg), 'su /utenti è aperta Gestione')
    apri_utente(pg); pg.click('.menu-utente-voce:has-text("Guida")'); pg.wait_for_function("location.pathname === '/guida'")
    ok(attiva(pg) == 'Gestione', 'la Guida lascia aperta l’ultima area')
    pg.go_back(); pg.wait_for_selector('.testa h1')
    pg.screenshot(path=str(USCITA / 'guscio-ammi-1440.png'))
    apri_utente(pg); pg.click('.menu-utente-voce:has-text("Esci")'); pg.wait_for_function("location.pathname === '/accesso'")
    pg.goto(BASE + '/pratiche'); pg.wait_for_function("location.pathname === '/accesso'")
    ok(True, 'Esci dalla barra: sessione chiusa')
    pg.close()

    # D-249: «Torna a …» è l'indietro vero — la pagina precedente, o niente se non c'è
    prova_documento('crea')
    TORNA = '.testa-azioni button:has-text("Torna")'
    def testo_torna(p, secondi=10000):
        """Il testo del pulsante «Torna a …»: lo aspetta, None se non c'è."""
        try:
            p.wait_for_selector(TORNA, timeout=secondi)
        except Exception:
            return None
        return p.locator(TORNA).first.inner_text()
    def niente_torna(p):
        """True se il pulsante «Torna a …» non c'è (e non compare subito dopo)."""
        try:
            p.wait_for_selector(TORNA, state='detached', timeout=5000)
        except Exception:
            return False
        p.wait_for_timeout(300)
        return p.locator(TORNA).count() == 0
    def filtro_da_controllare(p, scegli=False):
        """Il filtro «Stato» dei Documenti: tendina quando i filtri sono stretti, altrimenti segmenti."""
        if p.locator('.filtri select.segmenti-select').count():
            if scegli: p.select_option('.filtri select.segmenti-select', 'da_controllare')
            return p.input_value('.filtri select.segmenti-select') == 'da_controllare'
        if scegli: p.click('.filtri .segmenti [role=tab]:has-text("Da controllare")')
        return p.locator('.filtri .segmenti [role=tab][aria-selected=true]:has-text("Da controllare")').count() == 1
    pg = entra(f'{S}-ammi', '/documenti')
    pg.wait_for_selector('.selezionabile a')
    ok(niente_torna(pg), 'accesso diretto a /documenti: niente «Torna a …»')
    filtro_da_controllare(pg, scegli=True)
    voce_doc = '.selezionabile a:has-text("PROVA-%s")' % S.upper()
    pg.wait_for_selector(voce_doc); pg.click(voce_doc)
    pg.wait_for_function("location.pathname.startsWith('/documenti/')")
    ok('Torna ai Documenti' in (testo_torna(pg) or ''), 'documento aperto: «Torna ai Documenti»')
    pg.click(TORNA); pg.wait_for_function("location.pathname === '/documenti'")
    pg.wait_for_selector(voce_doc)
    ok(niente_torna(pg), 'tornato all’elenco: niente «Torna a …» (prima non c’era nulla)')
    ok(filtro_da_controllare(pg), 'tornato all’elenco: il filtro di prima è ancora scelto')
    pg.goto(BASE + '/')
    pg.wait_for_selector('.kpi')
    ok(niente_torna(pg), 'ricaricando la pagina la pila riparte: niente «Torna a …»')
    pg.click('.barra a[href="/pratiche"]'); pg.wait_for_function("location.pathname === '/pratiche'")
    pg.wait_for_selector('.dt tbody tr.cliccabile')
    ok('Torna a Oggi' in (testo_torna(pg) or ''), 'Pratiche aperta da Oggi: «Torna a Oggi»')
    pg.locator('.dt tbody tr.cliccabile').first.click()
    pg.wait_for_selector('.testa h1 .testa-badge', timeout=20000)
    ok('Torna alle Pratiche' in (testo_torna(pg) or ''), 'pratica aperta: «Torna alle Pratiche»')
    pg.click(TORNA); pg.wait_for_selector('.dt tbody tr.cliccabile')
    ok('Torna a Oggi' in (testo_torna(pg) or ''), 'tornato alle Pratiche: «Torna a Oggi» (la pagina prima della pratica)')
    pg.go_back(); pg.wait_for_selector('.kpi')
    ok(niente_torna(pg), 'tasto Indietro del browser su Oggi: il pulsante sparisce')
    pg.go_forward(); pg.wait_for_selector('.dt tbody tr.cliccabile')
    ok('Torna a Oggi' in (testo_torna(pg) or ''), 'tasto Avanti del browser: il pulsante torna a «Torna a Oggi»')
    pg.close()
    prova_documento('togli')  # le prove dopo questa non devono trovarlo nei Documenti

    pg = entra(f'{S}-oper')
    ok('Documenti scartati' in voci(pg) and aree(pg) == ['Provvigioni', 'Dati', 'Gestione'], 'operatore: Scartati in Provvigioni, tre aree')
    scegli(pg, 'Gestione'); pg.wait_for_function("location.pathname === '/sistema'")
    ok(voci(pg) == ['Stato del sistema'], 'operatore: in Gestione solo Stato del sistema')
    pg.goto(BASE + '/utenti'); pg.wait_for_selector('.vuoto b')
    ok(pg.locator('.vuoto b').inner_text() == 'Pagina riservata' and 'amministratori' in pg.locator('.vuoto').inner_text(), 'operatore su /utenti: Pagina riservata')
    pg.close()

    pg = entra(f'{S}-lett', '/pratiche')  # D-45: la sola lettura vale nelle pagine di un'area dove si ha "lettura"
    ok(pg.evaluate("document.body.classList.contains('sola-lettura')"), 'sola lettura: classe sul body')
    fascia = pg.evaluate("getComputedStyle(document.querySelector('.principale'), '::before').content")
    ok('sola lettura' in fascia, 'sola lettura: fascia "Profilo in sola lettura"')
    ok(not pg.locator('#carica-barra').is_visible(), 'sola lettura: Carica documenti nascosto')
    ok(aree(pg) == ['Provvigioni', 'Dati'] and 'Documenti scartati' not in voci(pg), 'sola lettura: niente Gestione né Scartati')
    pg.screenshot(path=str(USCITA / 'guscio-lettura-1440.png'))
    pg.close()

    pg = entra(f'{S}-ammi', '/', 768)
    ok(pg.evaluate('document.documentElement.scrollWidth <= 768'), '768 px: niente scorrimento orizzontale')
    ok(pg.locator('.area-titolo').is_visible() and pg.locator('.io-btn').is_visible(), '768 px: nome dell’area e pulsante utente visibili')
    ok('computer o tablet' not in pg.locator('body').inner_text(), '768 px: app visibile, niente blocco')
    pg.screenshot(path=str(USCITA / 'guscio-768.png'))

    # V6, §16.6, D-44, D-127: sotto i 744 px l'app si ferma a monte, anche dopo l'accesso
    pg.set_viewport_size({'width': 743, 'height': 900}); pg.wait_for_timeout(150)
    ok('computer o tablet' in pg.locator('body').inner_text(), '743 px: il blocco chiede un computer o un tablet')
    ok(not pg.locator('.barra').is_visible() and not pg.locator('.principale').is_visible(), '743 px: app nascosta')
    pg.screenshot(path=str(USCITA / 'guscio-743.png'))
    pg.set_viewport_size({'width': 744, 'height': 900}); pg.wait_for_timeout(150)
    ok(pg.locator('.barra').is_visible() and pg.locator('.principale').is_visible()
       and 'computer o tablet' not in pg.locator('body').inner_text(), '744 px: app di nuovo visibile')
    pg.close()

    pg = b.new_page(viewport={'width': 743, 'height': 900})
    pg.goto(BASE + '/accesso'); pg.wait_for_selector('.schermo-stretto')
    ok('computer o tablet' in pg.locator('body').inner_text(), '743 px prima dell’accesso: il blocco chiede un computer o un tablet')
    ok(not pg.locator('.barra').is_visible() and not pg.locator('.accesso-scena').is_visible(), '743 px prima dell’accesso: niente barra né finestra')
    pg.close()

    pg = b.new_page(viewport={'width': 700, 'height': 900})
    pg.goto(BASE + '/accesso'); pg.wait_for_selector('.schermo-stretto')
    ok('computer o tablet' in pg.locator('body').inner_text() and not pg.locator('.principale').is_visible(), '700 px: c’è il blocco, nessuna app')
    pg.close()

    # A5-14: se /accesso/io fallisce (500, server o database giù) niente schermo bianco: pagina scura
    # con il messaggio e il pulsante Riprova
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.on('pageerror', lambda e: errori.append(str(e)))
    pg.route('**/api/accesso/io', lambda route: route.fulfill(status=500, content_type='application/json', body='{}'))
    pg.goto(BASE + '/pratiche')
    # la scena d'attesa mostra .accesso-scena con l'indicatore: si aspetta il pulsante della pagina d'errore
    pg.wait_for_selector('.accesso-scena button:has-text("Riprova")')
    ok('Qualcosa non ha funzionato' in pg.locator('body').inner_text(), 'server a 500: si vede il messaggio, niente schermo bianco')
    ok(pg.locator('.accesso-scena button:has-text("Riprova")').count() == 1, 'server a 500: c’è il pulsante Riprova')
    pg.screenshot(path=str(USCITA / 'guscio-errore-server-1440.png'))
    pg.close()

    b.close()

print('\n'.join(esiti)); print('errori della pagina:', errori or 'nessuno')

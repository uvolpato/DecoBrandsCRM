# Prova d4: un backend lento o con un errore temporaneo non deve svuotare il guscio né ricaricare la
# pagina (D-252 §19). Quattro scenari con Playwright, simulando il backend con route (ritardo o 500 solo
# nella prova, mai nel codice dell'app):
#   1. cambio pagina con /api/accesso/io che risponde 500: la pagina resta, niente «Il server non risponde»;
#   2. cambio pagina con /api/accesso/io lento (2 s): la pagina arriva subito, niente rotella del guscio;
#   3. aggiornamento dal vivo: 5 scatti rapidi con /api/oggi lento = 1 sola richiesta (le altre saltate);
#   4. link «Scaglioni in vigore» della finestra agenzia: naviga nel client, nessuna ricarica completa.
# Servono backend (8012) e frontend (8071) accesi e gli utenti di prova <s>-ammi (password-di-prova).
# Uso: python strumenti/prove/app_guscio_lento.py <suffisso> <cartella schermate> [base]
import sys, pathlib, time, re
from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8071'
PW = 'password-di-prova'
USCITA.mkdir(parents=True, exist_ok=True)
esiti, errori = [], []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)

    def apri(pg):
        pg.wait_for_selector('.accesso-scena')
        for _ in range(24):
            if pg.locator('.accesso-scena.aperta').count(): break
            pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
        pg.wait_for_selector('.accesso-scena.aperta')

    def entra(utente, percorso='/', routes=None):
        pg = b.new_page(viewport={'width': 1440, 'height': 900})
        pg.on('pageerror', lambda e: errori.append(str(e)))
        if routes: routes(pg)  # route da mettere prima del caricamento (es. SSE spento)
        pg.goto(BASE + percorso)
        pg.wait_for_function("location.pathname === '/accesso'")
        apri(pg); pg.fill('#c-utente', utente); pg.fill('#c-password', PW); pg.click('button.btn.largo')
        pg.wait_for_function('p => location.pathname === p', arg=percorso)
        pg.wait_for_selector('.kpi .kpi-valore')  # dati veri arrivati, non le sagome
        return pg

    # 1. /accesso/io a 500 al cambio pagina: la pagina resta (prima del fix compariva «Il server non risponde»)
    pg = entra(f'{S}-ammi')
    pg.route('**/api/accesso/io', lambda route: route.fulfill(status=500, content_type='application/json', body='{}'))
    pg.click('.barra a[href="/pratiche"]')
    pg.wait_for_selector('.dt tbody tr.cliccabile')
    ok(not pg.locator('.accesso-scena button:has-text("Riprova")').count(), 'accesso/io a 500 al cambio pagina: niente «Il server non risponde»')
    ok(not pg.locator('.avvio-gira').count(), 'accesso/io a 500 al cambio pagina: niente rotella del guscio')
    ok(pg.locator('.testa h1').inner_text() == 'Pratiche', 'accesso/io a 500 al cambio pagina: la pagina Pratiche resta')
    pg.close()

    # 2. /accesso/io lento (2 s) al cambio pagina: la pagina arriva subito, il guscio non si svuota
    pg = entra(f'{S}-ammi')
    def lento_io(route):
        time.sleep(2); route.continue_()
    pg.route('**/api/accesso/io', lento_io)
    pg.click('.barra a[href="/documenti"]')
    pg.wait_for_selector('.selezionabile', timeout=1500)  # arriva prima dei 2 s: io è già in memoria
    ok(not pg.locator('.avvio-gira').count(), 'accesso/io lento al cambio pagina: niente rotella del guscio')
    pg.wait_for_timeout(2500)  # la risposta lenta arriva: il guscio resta
    ok(not pg.locator('.accesso-scena button:has-text("Riprova")').count() and not pg.locator('.avvio-gira').count(),
       'accesso/io lento: al ritorno della risposta la pagina resta, guscio pieno')
    pg.close()

    # 3. aggiornamento dal vivo: 5 scatti rapidi con /api/oggi lento = 1 sola richiesta (D-252 §19)
    # l'SSE è spento prima del caricamento (niente eventi dal server) per isolare il solo giro di useAggiorna
    def no_sse(pg):
        pg.route('**/api/eventi/flusso', lambda route: route.fulfill(status=200, content_type='text/event-stream', body=':stop\n\n'))
    pg = entra(f'{S}-ammi', routes=no_sse)
    conteggio = {'n': 0}
    def lento_oggi(route):
        conteggio['n'] += 1
        time.sleep(2); route.continue_()
    pg.route(re.compile(r'.*/api/oggi\?'), lento_oggi)
    pg.evaluate("for (let i = 0; i < 5; i++) document.dispatchEvent(new Event('visibilitychange'))")
    pg.wait_for_timeout(3000)
    ok(conteggio['n'] == 1, f'aggiornamento dal vivo: 5 scatti rapidi = 1 richiesta (richieste viste: {conteggio["n"]})')
    pg.close()

    # 4. link «Scaglioni in vigore» della finestra agenzia: naviga nel client (router.push), non ricarica (D-252 §19)
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.on('pageerror', lambda e: errori.append(str(e)))
    pg.goto(BASE + '/clienti')
    pg.wait_for_function("location.pathname === '/accesso'")
    apri(pg); pg.fill('#c-utente', S + '-ammi'); pg.fill('#c-password', PW); pg.click('button.btn.largo')
    pg.wait_for_function("location.pathname.startsWith('/clienti')")
    pg.wait_for_selector('.dt tbody tr.cliccabile')
    pg.locator('.dt tbody tr.cliccabile').first.click()
    pg.wait_for_selector('.dt tbody tr.selezionata')
    pg.click('button:has-text("Aggiungi agenzia")'); pg.wait_for_selector('.velo .campo-ricerca')
    pg.fill('#c-mandante_id', 'Gri')
    pg.locator('.velo .ricerca-menu:not([hidden])').wait_for()
    pg.locator('.velo .ricerca-menu:not([hidden]) li[role=option]').first.click()
    pg.wait_for_function("document.querySelectorAll('.velo .ricerca-menu:not([hidden])').length === 0")
    link = pg.locator('.velo .campo:has(#c-sconto) .aiuto a').first
    link.wait_for()
    pg.evaluate("window.__marcatore = 1")
    link.click()
    pg.wait_for_selector('.velo .modale:has-text("Dati non salvati")')
    pg.click('.velo .modale:has-text("Dati non salvati") button:has-text("Esci")')
    pg.wait_for_function("location.pathname.startsWith('/mandanti/') && location.search.includes('scheda=percentuali')")
    ok(pg.evaluate("window.__marcatore === 1"), 'link scaglioni dalla finestra agenzia: navigazione nel client, nessuna ricarica (marcatore resta)')
    pg.close()

    b.close()

print('\n'.join(esiti)); print('errori della pagina:', errori or 'nessuno')

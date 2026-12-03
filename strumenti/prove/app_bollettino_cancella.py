# Prova della cancellazione del bollettino (D-261), con Playwright: il pulsante «Cancella il bollettino»
# c'è solo per amministratore/superutente, la conferma grave vuole il motivo, la cancellazione riporta
# all'elenco e la cella del mandante torna vuota. Serve backend e frontend accesi (base: terzo argomento)
# e gli utenti <s>-ammi, <s>-oper, <s>-lett (password-di-prova), creati da utenti_prova.js.
# Uso: python strumenti/prove/app_bollettino_cancella.py <suffisso> <cartella schermate> [base]
import sys, pathlib, atexit
from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8031'
PW = 'password-di-prova'
USCITA.mkdir(parents=True, exist_ok=True)
esiti, errori = [], []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)

def riepilogo():
    print('\n'.join(esiti))
    print('errori della pagina:', errori or 'nessuno')
    print(f"{len(esiti)} controlli, {sum(e.startswith('KO') for e in esiti)} KO")
atexit.register(riepilogo)

def testo(pg, s): return pg.locator(s).first.inner_text()

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)

    def entra(utente, larghezza=1440):
        pg = b.new_page(viewport={'width': larghezza, 'height': 900 if larghezza > 800 else 1024})
        pg.on('pageerror', lambda e: errori.append(str(e)))
        pg.goto(BASE + '/bollettini'); pg.wait_for_function("location.pathname === '/accesso'")
        for _ in range(24):
            if pg.locator('.accesso-scena.aperta').count(): break
            pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
        pg.wait_for_selector('.accesso-scena.aperta')
        pg.fill('#c-utente', utente); pg.fill('#c-password', PW); pg.click('button.btn.largo')
        pg.wait_for_function("location.pathname === '/bollettini'")
        pg.wait_for_selector('.matrice')
        return pg

    def id_bollettino(pg, fornitore, mese):
        r = pg.request.get(BASE + '/api/bollettini?al=' + mese)
        for f in r.json()['fornitori']:
            if fornitore.lower() in f['fornitore'].lower():
                c = next((x for x in f['celle'] if x['mese'] == mese), None)
                return c and c['bollettino_id']
        return None

    # --- amministratore: il pulsante c'è, la conferma vuole motivo e spunta, poi si cancella ---
    pg = entra(S + '-ammi')
    gries = id_bollettino(pg, 'Gries', '2026-05')  # verificato nel seed
    pg.goto(BASE + '/bollettini/' + str(gries)); pg.wait_for_selector('.cerniera')
    ok(pg.locator('.barra-decisione button:has-text("Cancella il bollettino")').count() == 1,
       'amministratore: il pulsante «Cancella il bollettino» c\'è')
    ok('Bollettino verificato' in testo(pg, '.barra-decisione'),
       'il bollettino è verificato: la cancellazione è ammessa anche qui')
    pg.screenshot(path=str(USCITA / 'app-bollettino-cancella-1440.png'))
    pg.set_viewport_size({'width': 768, 'height': 1024}); pg.wait_for_timeout(400)
    ok(pg.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'),
       '768 px: la pagina non scorre di lato')
    pg.screenshot(path=str(USCITA / 'app-bollettino-cancella-768.png'), full_page=True)
    pg.set_viewport_size({'width': 1440, 'height': 900}); pg.wait_for_timeout(300)

    pg.click('.barra-decisione button:has-text("Cancella il bollettino")')
    pg.wait_for_selector('.velo form')
    ok(pg.locator('.velo .modale-piede button:has-text("Cancella il bollettino")').is_disabled(),
       'conferma: il pulsante resta spento finché non si spunta la casella')
    ok('si perdono' in testo(pg, '.velo') or 'eliminati' in testo(pg, '.velo'),
       'la finestra spiega che righe e decisioni si perdono')
    pg.click('.velo .casella-grave input')
    # senza motivo: il server rifiuta e la finestra resta aperta con il messaggio
    pg.click('.velo .modale-piede button:has-text("Cancella il bollettino")')
    pg.wait_for_selector('.velo .modulo-errore:not([hidden])')
    ok('motivo' in testo(pg, '.velo .modulo-errore'), 'senza motivo la finestra resta aperta e chiede il motivo')
    pg.fill('.velo #c-motivo', 'Letto male, lo ricarico')
    pg.click('.velo .modale-piede button:has-text("Cancella il bollettino")')
    pg.wait_for_function("location.pathname === '/bollettini'", timeout=15000)
    pg.wait_for_selector('.matrice')
    ok(id_bollettino(pg, 'Gries', '2026-05') is None,
       'dopo la cancellazione si torna all\'elenco e la cella di Gries 5/2026 è di nuovo vuota')
    pg.close()

    # --- operatore e lettore: nessun pulsante di cancellazione ---
    for utente, chi in [(S + '-oper', 'operatore'), (S + '-lett', 'lettore')]:
        pg = entra(utente)
        gries = id_bollettino(pg, 'Gries', '2026-06')
        pg.goto(BASE + '/bollettini/' + str(gries)); pg.wait_for_selector('.cerniera')
        ok(pg.locator('.barra-decisione button:has-text("Cancella il bollettino")').count() == 0,
           '%s: nessun pulsante di cancellazione' % chi)
        pg.close()

    b.close()

ok(not errori, 'nessun errore JavaScript')

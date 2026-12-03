# Prova della selezione multipla (D-255 §19) con Playwright: in Documenti si scelgono più documenti
# e «Scarta selezionati» li manda negli Scartati; lì «Recupera selezionati» ne rimette uno e «Elimina
# selezionati» toglie gli altri. Schermate a 1440 e 768 con la selezione attiva su entrambe le pagine.
# Servono backend (8012) e frontend (8071) accesi e gli utenti di prova <s>-ammi/oper/lett; i tre
# documenti di prova li crea e li toglie selezione_prova.js.
# Uso: python strumenti/prove/app_selezione_multipla.py <suffisso> <cartella schermate> [base]
import pathlib
import subprocess
import sys

from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8001'
PW = 'password-di-prova'
RADICE = pathlib.Path(__file__).resolve().parents[2]
BACKEND = RADICE / 'app' / 'backend'
AIUTO = pathlib.Path(__file__).resolve().parent / 'selezione_prova.js'
USCITA.mkdir(parents=True, exist_ok=True)
esiti, errori = [], []
NUM = 'SEL-' + S.upper()  # numero dei tre documenti di prova


def ok(c, t):
    esiti.append(('OK ' if c else 'KO ') + t)


def aiuto(*args):
    subprocess.run(['node', str(AIUTO), *args], cwd=BACKEND, check=True, capture_output=True)


def apri(pg):
    pg.wait_for_selector('.accesso-scena')
    for _ in range(24):
        if pg.locator('.accesso-scena.aperta').count():
            break
        pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    pg.wait_for_selector('.accesso-scena.aperta')


def testo(pg, s):
    return pg.locator(s).first.inner_text()


def entra(pg, utente, percorso, larghezza=1440):
    pg.on('pageerror', lambda e: errori.append(str(e)))
    pg.goto(BASE + percorso)
    pg.wait_for_function("location.pathname === '/accesso'")
    apri(pg)
    pg.fill('#c-utente', utente)
    pg.fill('#c-password', PW)
    pg.click('button.btn.largo')
    pg.wait_for_function("location.pathname === '%s'" % percorso)
    pg.wait_for_load_state('networkidle')
    return pg


with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    try:
        aiuto('crea', S)

        def casella_doc(pg, k):
            return pg.locator('.selezionabile li', has_text='%s-%s' % (NUM, k)).locator('input.sel-casella')

        def riga_scartato(pg, k):
            return pg.locator('.dt tbody tr', has_text='%s-%s' % (NUM, k))

        def casella_scartato(pg, k):
            return riga_scartato(pg, k).locator('input[type=checkbox]')

        api = lambda pg, q='': pg.evaluate("async (q) => (await (await fetch('/api/scartati' + q)).json())", q)

        pg = b.new_page(viewport={'width': 1440, 'height': 900})
        entra(pg, S + '-ammi', '/documenti')
        pg.wait_for_selector('.selezionabile a')
        ok(not errori, 'nessun errore JavaScript all’apertura di Documenti' + ((': ' + '; '.join(errori[:3])) if errori else ''))
        ok(pg.locator('.selezionabile li input.sel-casella').count() >= 3, 'Documenti: una casella accanto a ogni documento')
        ok(pg.locator('.seleziona-tutti').count() == 1, 'Documenti: «Seleziona tutti» presente')

        # selezione di due documenti: la barra dice quanti e compare «Scarta»
        casella_doc(pg, 1).click()
        casella_doc(pg, 2).click()
        pg.wait_for_selector('.barra-selezionati')
        ok('2 selezionati' in testo(pg, '.barra-selezionati-n'), 'Documenti: la barra dice «2 selezionati»')
        ok(pg.locator('.barra-selezionati button:has-text("Scarta")').count() == 1, 'Documenti: pulsante «Scarta»')
        # il clic sulla casella non apre il documento a destra (l'indirizzo resta /documenti)
        ok(pg.url.rstrip('/').endswith('/documenti'), 'Documenti: la casella non apre il documento')
        barra = pg.locator('.barra-selezionati').bounding_box()
        ok(barra is not None and barra['height'] < 48, 'Documenti 1440: la barra resta su una riga')
        no_sovrapp = pg.evaluate("""() => {
          const l = document.querySelector('.seleziona-tutti');
          const u = document.querySelector('.selezionabile');
          return !!l && !!u && l.getBoundingClientRect().bottom <= u.getBoundingClientRect().top + 1;
        }""")
        ok(no_sovrapp is True, 'Documenti: «Seleziona tutti» non copre il primo documento')
        pg.screenshot(path=str(USCITA / 'app-selezione-documenti-1440.png'), full_page=True)

        # Scarta: stessa finestra del singolo scarto (motivo per tutti, casella)
        pg.click('.barra-selezionati button:has-text("Scarta")')
        pg.wait_for_selector('.velo .modale')
        ok('2 documenti' in testo(pg, '.velo .modale-testa'), 'scarta: il titolo dice quanti')
        pg.select_option('.velo select[name=motivo]', 'Doppione')
        ok(pg.locator('.velo .modale-piede button:has-text("Scarta")').is_disabled(), 'scarta: il pulsante è spento finché non si spunta (D-172)')
        pg.click('.velo .casella-grave input')
        pg.click('.velo .modale-piede button:has-text("Scarta")')
        pg.wait_for_timeout(700)
        ok(api(pg, '?q=' + NUM)['totale'] == 2, 'scarta: i due documenti sono fra gli scartati')

        # negli Scartati compaiono i due scartati; selezione, recupero di uno, eliminazione dell'altro
        pg.goto(BASE + '/scartati')
        pg.wait_for_load_state('networkidle')
        pg.fill('.filtri .cerca input', NUM)
        pg.wait_for_function("(n) => document.querySelectorAll('.dt tbody tr').length === n", arg=2)
        ok(riga_scartato(pg, 1).count() == 1 and riga_scartato(pg, 2).count() == 1, 'Scartati: i due documenti scartati ci sono')
        ok(pg.locator('.dt thead .dt-sel input').count() == 1, 'Scartati: «Seleziona tutti» in testa alla tabella')

        # recupero del primo
        casella_scartato(pg, 1).click()
        pg.wait_for_selector('.barra-selezionati')
        ok('1 selezionato' in testo(pg, '.barra-selezionati-n'), 'Scartati: la barra dice «1 selezionato»')
        ok(pg.locator('.barra-selezionati button:has-text("Elimina selezionati")').count() == 1, 'Scartati: l’amministratore vede «Elimina selezionati»')
        pg.screenshot(path=str(USCITA / 'app-selezione-scartati-1440.png'), full_page=True)
        pg.click('.barra-selezionati button:has-text("Recupera selezionati")')
        pg.wait_for_timeout(700)
        ok(riga_scartato(pg, 1).count() == 0, 'Recupera selezionati: il primo esce dagli scartati')
        ok(riga_scartato(pg, 2).count() == 1, 'Recupera selezionati: resta il secondo')

        # eliminazione dell'altro, con la conferma che dice quanti
        casella_scartato(pg, 2).click()
        pg.wait_for_selector('.barra-selezionati')
        pg.click('.barra-selezionati button:has-text("Elimina selezionati")')
        pg.wait_for_selector('.modale')
        ok('1 documento' in testo(pg, '.modale-testa'), 'elimina: la conferma dice quanti')
        ok(pg.locator('.modale-piede button:has-text("Elimina")').is_disabled(), 'elimina: il pulsante è spento finché non si spunta')
        pg.click('.modale .casella-grave input')
        pg.click('.modale-piede button:has-text("Elimina")')
        pg.wait_for_timeout(700)
        ok(api(pg, '?q=' + NUM)['totale'] == 0, 'elimina: non resta nessun documento di prova')

        # schermate a 768 px con la selezione attiva
        aiuto('crea', S)
        pg.goto(BASE + '/documenti')
        pg.wait_for_selector('.selezionabile a')
        casella_doc(pg, 1).click()
        casella_doc(pg, 2).click()
        pg.wait_for_selector('.barra-selezionati')
        pg.set_viewport_size({'width': 768, 'height': 1024})
        pg.wait_for_timeout(500)
        ok(not pg.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth'),
           'Documenti 768 px: nessuno scorrimento orizzontale')
        pg.screenshot(path=str(USCITA / 'app-selezione-documenti-768.png'), full_page=True)
        pg.set_viewport_size({'width': 1440, 'height': 900})

        pg.goto(BASE + '/scartati')
        pg.wait_for_load_state('networkidle')
        # scarta i due selezionati per mostrare la selezione attiva anche nella pagina Scartati
        pg.goto(BASE + '/documenti')
        pg.wait_for_selector('.selezionabile a')
        casella_doc(pg, 1).click(); casella_doc(pg, 2).click()
        pg.wait_for_selector('.barra-selezionati')
        pg.click('.barra-selezionati button:has-text("Scarta")')
        pg.wait_for_selector('.velo .modale')
        pg.select_option('.velo select[name=motivo]', 'Altro')
        pg.click('.velo .casella-grave input')
        pg.click('.velo .modale-piede button:has-text("Scarta")')
        pg.wait_for_timeout(700)
        pg.goto(BASE + '/scartati')
        pg.wait_for_load_state('networkidle')
        pg.fill('.filtri .cerca input', NUM)
        pg.wait_for_function("(n) => document.querySelectorAll('.dt tbody tr').length === n", arg=2)
        casella_scartato(pg, 1).click(); casella_scartato(pg, 2).click()
        pg.wait_for_selector('.barra-selezionati')
        pg.set_viewport_size({'width': 768, 'height': 1024})
        pg.wait_for_timeout(500)
        ok(not pg.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth'),
           'Scartati 768 px: nessuno scorrimento orizzontale')
        tab = pg.locator('.dt').bounding_box()
        ok(tab is not None and tab['height'] > 200, 'Scartati 768: la tabella riempie lo spazio (alta %d px)' % (tab['height'] if tab else 0))
        pg.screenshot(path=str(USCITA / 'app-selezione-scartati-768.png'), full_page=True)

        # la sola lettura non vede le caselle in Documenti
        pg2 = b.new_page(viewport={'width': 1440, 'height': 900})
        entra(pg2, S + '-lett', '/documenti')
        pg2.wait_for_selector('.selezionabile a')
        ok(pg2.locator('.selezionabile li input.sel-casella').count() == 0, 'sola lettura: nessuna casella di selezione')
        ok(pg2.locator('.seleziona-tutti').count() == 0, 'sola lettura: nessun «Seleziona tutti»')
        pg2.close()

        pg.close()
    finally:
        aiuto('togli', S)
        b.close()

ok(not errori, 'nessun errore JavaScript')
print('\n'.join(esiti))
print('errori della pagina:', errori or 'nessuno')
print(f"{len(esiti)} controlli, {sum(e.startswith('KO') for e in esiti)} KO")

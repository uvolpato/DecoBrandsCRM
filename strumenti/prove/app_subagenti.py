# Prova della pagina Subagenti dell'app (F1-A2, D-225), con Playwright: elenco in sola lettura (gli agenti
# vengono da Integra), ricerca e segmenti, scheda Dati con «Dati da Integra», Eccezioni personali (aggiunta,
# periodo sovrapposto, modifica, eliminazione), memoria della schermata, 768 px, permessi. Niente creazione,
# modifica, disattivazione o eliminazione a mano: i dati anagrafici si correggono in Integra.
# Servono backend e frontend accesi (base: terzo argomento) e gli utenti di prova <s>-ammi, <s>-oper,
# <s>-lett (password-di-prova, da utenti_prova.js crea <s>). Nel database di prova c'è SUB01 Bastasin con
# l'eccezione su Gries.
# Uso: python strumenti/prove/app_subagenti.py <suffisso> <cartella schermate> [base]
import sys, pathlib, time
from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8011'
PW = 'password-di-prova'
USCITA.mkdir(parents=True, exist_ok=True)
esiti, errori = [], []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)

def apri(pg):
    pg.wait_for_selector('.accesso-scena')
    # il tasto si perde se la pagina non ha ancora agganciato l'ascolto (idratazione): si riprova
    for _ in range(24):
        if pg.locator('.accesso-scena.aperta').count(): break
        pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    pg.wait_for_selector('.accesso-scena.aperta')

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    def entra(utente, larghezza=1440):
        pg = b.new_page(viewport={'width': larghezza, 'height': 900 if larghezza > 800 else 1024})
        pg.on('pageerror', lambda e: errori.append(str(e)))
        pg.goto(BASE + '/subagenti'); pg.wait_for_function("location.pathname === '/accesso'")
        apri(pg); pg.fill('#c-utente', utente); pg.fill('#c-password', PW); pg.click('button.btn.largo')
        pg.wait_for_function("location.pathname.startsWith('/subagenti')"); pg.wait_for_load_state('networkidle')
        pg.wait_for_selector('.dt tbody tr.cliccabile')
        return pg
    testo = lambda pg, s: pg.locator(s).first.inner_text()
    righe = lambda pg: pg.locator('.dt tbody tr.cliccabile').count()
    finestra = lambda pg: pg.locator('.velo .modale')
    seg = lambda pg, t: pg.locator('.segmenti [role=tab]:has-text("%s")' % t)
    sovr = lambda pg: pg.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
    cerca = lambda pg, t: (pg.fill('.filtri input[type=search]', t), pg.wait_for_timeout(300))
    def vai(pg, voce):  # voce del menu: navigazione dentro l'app, senza ricaricare
        pg.click('.barra a.voce:has-text("%s")' % voce); pg.wait_for_function("location.pathname.startsWith('/%s')" % voce.lower()); pg.wait_for_load_state('networkidle')

    pg = entra(S + '-ammi')
    ok('Subagenti' in testo(pg, '.testa h1'), 'titolo della pagina')
    n_tutti = int(seg(pg, 'Tutti').locator('.n').inner_text())
    ok(n_tutti >= 4, 'elenco: %d subagenti' % n_tutti)
    seg(pg, 'Tutti').click(); pg.wait_for_timeout(200)
    cerca(pg, 'Bastasin')
    ok(righe(pg) == 1, 'ricerca per cognome: una riga')
    cerca(pg, 'zzzz-nessuno'); ok(righe(pg) == 0, 'ricerca senza risultati: elenco vuoto')
    cerca(pg, '')
    pg.click('.dt tbody tr.cliccabile:has-text("Bastasin")'); pg.wait_for_function("/^\\/subagenti\\/\\d+/.test(location.pathname)"); pg.wait_for_timeout(400)
    ok('Bastasin' in testo(pg, '.pannello-testa h2') and 'SUB01' in testo(pg, '.dettagli') and pg.locator('.dt tbody tr.selezionata').count() == 1, 'scheda Dati del subagente: codice Integra, riga evidenziata')
    ok('Dati da Integra' in testo(pg, '.pannello'), 'D-225: la scheda Dati è in sola lettura, dati da Integra')
    ok(pg.locator('.pannello-testa button').count() == 0 and pg.locator('.testa-azioni button:has-text("Nuovo subagente")').count() == 0
       and pg.locator('.testa-azioni button:has-text("Elimina")').count() == 0,
       'D-225: nessun comando di creazione, modifica o eliminazione')
    pg.screenshot(path=str(USCITA / 'app-subagenti-1440.png'))

    # Eccezioni personali (D-51): elenco con periodo, aggiunta, periodo sovrapposto, modifica, eliminazione
    pg.click('.schede-barra [role=tab]:has-text("Eccezioni personali")'); pg.wait_for_timeout(400)
    ok(pg.locator('.elenco li:has-text("Gries")').count() >= 1 and 'invece di' in testo(pg, '.elenco') and 'dal 01/01/2025' in testo(pg, '.elenco'),
       'eccezioni: fornitore, sconto, percentuale standard e periodo')
    def nuova_eccezione(pct, dal):
        pg.click('button:has-text("Aggiungi eccezione")'); finestra(pg).wait_for()
        pg.fill('.velo .modale .campo-ricerca input.ricerca-testo', 'Gasper')
        pg.locator('.velo .modale .ricerca-menu li[role=option]:has-text("Gasper")').first.click()
        pg.wait_for_function("document.querySelectorAll('.velo .modale select[name=sconto] option').length > 1")
        pg.select_option('#c-sconto', index=1); pg.fill('#c-pct_personale', pct); pg.fill('#c-valido_dal', dal)
        pg.click('.modale-piede button[type=submit]')
    nuova_eccezione('8', '2050-01-01'); finestra(pg).wait_for(state='detached'); pg.wait_for_timeout(700)
    riga = pg.locator('.elenco li:has-text("Gasper")')
    ok(riga.count() == 1 and '2050' in riga.inner_text(), 'eccezione aggiunta: compare con il suo periodo')
    nuova_eccezione('7', '2051-01-01'); pg.wait_for_selector('.modulo-errore:not([hidden])', timeout=5000)
    ok('sovrapposto' in testo(pg, '.modulo-errore'), 'periodo sovrapposto: il 409 del server si vede nella finestra')
    pg.click('.velo .modale-piede button:has-text("Annulla")'); finestra(pg).wait_for(state='detached')
    pg.click('.elenco li:has-text("Gasper")'); pg.wait_for_selector('.velo .modale')
    pg.click('.velo .modale button:has-text("Modifica")'); pg.wait_for_selector('.velo .modale #c-pct_personale')
    pg.fill('#c-pct_personale', '6.5'); pg.click('.modale-piede button[type=submit]'); finestra(pg).wait_for(state='detached'); pg.wait_for_timeout(700)
    ok('6,5%' in pg.locator('.elenco li:has-text("Gasper")').inner_text(), 'eccezione modificata: nuova percentuale')
    pg.click('.elenco li:has-text("Gasper")'); pg.wait_for_selector('.velo .modale')
    pg.click('.velo .modale button.pericolo'); pg.wait_for_selector('.velo .modale h2:has-text("Eliminare l’eccezione")')
    pg.click('.velo .casella-grave input')
    pg.click('.velo .modale-piede button.pericolo'); pg.wait_for_function("() => ![...document.querySelectorAll('.elenco li')].some(l => l.textContent.includes('Gasper'))")
    ok(pg.locator('.elenco li:has-text("Gasper")').count() == 0, 'eccezione eliminata')
    pg.click('.schede-barra [role=tab]:has-text("Dati")'); pg.wait_for_timeout(300)

    # memoria della schermata: subagente e ricerca si ritrovano tornando indietro
    cerca(pg, 'Nista'); pg.wait_for_timeout(300)
    pg.click('.dt tbody tr.cliccabile'); pg.wait_for_timeout(300)
    url = pg.url
    vai(pg, 'Fornitori'); ok('/fornitori' in pg.url, 'vado a Fornitori')
    pg.go_back(); pg.wait_for_selector('.dt tbody tr.cliccabile'); pg.wait_for_timeout(500)
    ok(pg.url == url and pg.input_value('.filtri input[type=search]') == 'Nista', 'indietro: stesso subagente e ricerca ricordati')

    # 768 px: nessuno scorrimento orizzontale
    pg.set_viewport_size({'width': 768, 'height': 1024}); pg.wait_for_timeout(400)
    ok(not sovr(pg), '768 px: nessuno scorrimento orizzontale della pagina')
    pg.screenshot(path=str(USCITA / 'app-subagenti-768.png'), full_page=True)
    pg.close()

    # permessi: niente comandi di creazione/modifica; le eccezioni servono dati.condizioni
    for u in ('oper', 'lett'):
        pg = entra(S + '-' + u); pg.wait_for_timeout(600)
        ok(pg.locator('.pannello-testa button').count() == 0 and pg.locator('.testa-azioni button:has-text("Nuovo subagente")').count() == 0
           and pg.locator('.testa-azioni button:has-text("Elimina")').count() == 0,
           '%s: niente comandi di creazione o modifica (dati da Integra)' % u)
        pg.click('.schede-barra [role=tab]:has-text("Eccezioni personali")'); pg.wait_for_timeout(400)
        ok(pg.locator('button:has-text("Aggiungi eccezione")').count() == 0, '%s: Aggiungi eccezione assente (serve dati.condizioni)' % u)
        pg.close()
    b.close()

ok(not errori, 'nessun errore JavaScript')
print('\n'.join(esiti))
print('errori della pagina:', errori or 'nessuno')
print(f"{len(esiti)} controlli, {sum(e.startswith('KO') for e in esiti)} KO")

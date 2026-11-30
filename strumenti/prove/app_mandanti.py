# Prova della pagina Mandanti dell'app (F1-A1, D-243), con Playwright: elenco, ricerca, scheda, modifica
# delle regole (responsabile), Percentuali in sola lettura, Aggiungi mandante (cerca un cliente → POST
# /mandanti), Togli mandante con conferma, operatore e lettura senza modifica, memoria della schermata,
# 768 px. Servono backend e frontend accesi (base: terzo argomento) e gli utenti di prova <s>-ammi, <s>-oper,
# <s>-lett (password-di-prova, da utenti_prova.js crea <s>). Le regole modificate vengono rimesse come prima.
# Uso: python strumenti/prove/app_mandanti.py <suffisso> <cartella schermate> [base]
import sys, pathlib, time
from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8011'
PW, RUN = 'password-di-prova', str(int(time.time()))[-6:]
USCITA.mkdir(parents=True, exist_ok=True)
esiti, errori = [], []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)

def apri(pg):
    pg.wait_for_selector('.accesso-scena')
    for _ in range(24):
        if pg.locator('.accesso-scena.aperta').count(): break
        pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    pg.wait_for_selector('.accesso-scena.aperta')

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    def entra(utente, larghezza=1440):
        pg = b.new_page(viewport={'width': larghezza, 'height': 900 if larghezza > 800 else 1024})
        pg.on('pageerror', lambda e: errori.append(str(e)))
        pg.goto(BASE + '/mandanti'); pg.wait_for_function("location.pathname === '/accesso'")
        apri(pg); pg.fill('#c-utente', utente); pg.fill('#c-password', PW); pg.click('button.btn.largo')
        pg.wait_for_function("location.pathname.startsWith('/mandanti')"); pg.wait_for_load_state('networkidle')
        pg.wait_for_selector('.dt tbody tr.cliccabile')
        # il primo mandante si apre da solo (router.replace nell'effetto di VistaMandanti): si attende
        # che l'indirizzo sia /mandanti/<id> prima di tornare, così i clic successivi non corrono il giro
        pg.wait_for_function("/^\\/mandanti\\/\\d+/.test(location.pathname)")
        return pg
    testo = lambda pg, s: pg.locator(s).first.inner_text()
    righe = lambda pg: pg.locator('.dt tbody tr.cliccabile').count()
    finestra = lambda pg: pg.locator('.velo .modale')
    scheda = lambda pg, t: pg.click('.schede-barra [role=tab]:has-text("%s")' % t)
    sovr = lambda pg: pg.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
    def vai(pg, voce):
        pg.click('.barra a.voce:has-text("%s")' % voce); pg.wait_for_function("location.pathname.startsWith('/%s')" % voce.lower()); pg.wait_for_load_state('networkidle')
    def seg_mand(pg, t):  # segmento Attivi/Non attivi (D-243): bottone [role=tab] o tendina
        tab = pg.locator('.filtri .segmenti [role=tab]:has-text("%s")' % t)
        if tab.count():
            tab.first.click(); return  # «Attivi» è sotto-stringa di «Non attivi»: .first
        sel = pg.locator('.filtri .segmenti-select')
        for i, txt in enumerate(sel.locator('option').all_inner_texts()):
            if txt.split(' (')[0] == t: sel.select_option(index=i); return

    pg = entra(S + '-ammi')
    ok('Mandanti' in testo(pg, '.testa h1'), 'titolo della pagina')
    n0 = righe(pg)
    ok(n0 >= 3, 'elenco: %d mandanti' % n0)
    pg.fill('.filtri input[type=search]', 'zzzz-nessuno'); pg.wait_for_timeout(250)
    ok(righe(pg) == 0, 'ricerca senza risultati: elenco vuoto')
    pg.fill('.filtri input[type=search]', 'Gries'); pg.wait_for_timeout(250)
    ok(righe(pg) == 1 and 'Gries' in testo(pg, '.dt tbody'), 'ricerca per nome: Gries')
    pg.click('.dt tbody tr.cliccabile'); pg.wait_for_function("/^\\/mandanti\\/\\d+/.test(location.pathname)"); pg.wait_for_timeout(500)
    ok('Gries' in testo(pg, '.pannello-testa h2') and pg.locator('.dt tbody tr.selezionata').count() == 1, 'scheda del mandante aperta, riga evidenziata')
    ok(pg.locator('.schede-barra [role=tab]').count() == 3, 'tre schede: Percentuali, Clienti seguiti e Storico')
    # Percentuali datate (F1-A5): versioni, scaglioni in tabella, Aggiungi scaglione, modifica ed eliminazione
    scheda(pg, 'Percentuali'); pg.wait_for_timeout(300)
    corpo = pg.locator('.schede-corpo')
    ok(corpo.locator('[data-versione]').count() >= 1 and 'In vigore dal' in corpo.inner_text(), 'Percentuali: versioni, quella in vigore in evidenza')
    ok(corpo.locator('.dt tbody tr').count() >= 1, 'Percentuali: scaglioni in tabella')
    ok(corpo.locator('button:has-text("Aggiungi scaglione")').count() == 1 and corpo.locator('.btn-riga').count() == 0,
       'responsabile: Aggiungi scaglione sì, nessuna icona di riga nel periodo chiuso')
    pg.screenshot(path=str(USCITA / 'app-mandanti-1440.png'))
    # D-168: una sola finestra piccola per lo scaglione; data nel periodo chiuso → il server rifiuta
    pg.click('button:has-text("Aggiungi scaglione")'); finestra(pg).wait_for()
    pg.wait_for_selector('#c-valido_dal')
    ok(finestra(pg).locator('h2').inner_text().startswith('Nuovo scaglione di'), 'D-168: la finestra è «Nuovo scaglione di …»')
    wovr = lambda: pg.evaluate("() => { const m=document.querySelector('.velo .modale'); return m ? m.scrollWidth > m.clientWidth : false }")
    ok(not wovr(), 'D-168: finestra dello scaglione senza scorrimento orizzontale a 1440')
    pg.screenshot(path=str(USCITA / 'percentuali-1440.png'))
    pg.set_viewport_size({'width': 768, 'height': 1024}); pg.wait_for_timeout(300)
    ok(not wovr(), 'D-168: finestra dello scaglione senza scorrimento orizzontale a 768')
    pg.screenshot(path=str(USCITA / 'percentuali-768.png'))
    pg.set_viewport_size({'width': 1440, 'height': 900}); pg.wait_for_timeout(300)
    pg.fill('#c-valido_dal', '2020-01-01'); pg.fill('#c-sconto', '25'); pg.fill('#c-agente', '3'); pg.fill('#c-sub', '1')
    pg.click('.modale-piede button[type=submit]')
    pg.wait_for_selector('.modulo-errore:not([hidden])', timeout=5000)
    ok('chiuso' in testo(pg, '.modulo-errore'), 'data nel periodo chiuso: il server rifiuta, messaggio nella finestra')
    pg.fill('#c-valido_dal', '2050-01-01'); pg.click('.modale-piede button[type=submit]'); finestra(pg).wait_for(state='detached'); pg.wait_for_timeout(500)
    nuovo = pg.locator('[data-versione="2050-01-01"]')
    ok(nuovo.count() == 1 and 'futura' in nuovo.inner_text(), 'nuova versione salvata e mostrata come futura')
    ok('25%' in nuovo.inner_text(), 'D-168: scaglione 25 % aggiunto alla versione nuova')
    nuovo.locator('.btn-riga[aria-label^="Modifica lo scaglione da 0"]').click(); finestra(pg).wait_for()
    ok(finestra(pg).locator('h2').inner_text().startswith('Modifica lo scaglione di'), 'D-168: la finestra è «Modifica lo scaglione di …»')
    ok(pg.input_value('#c-sconto') == '0' and pg.locator('#c-sconto').get_attribute('disabled') is not None, 'D-168: sconto fisso in modifica')
    pg.fill('#c-agente', '21'); pg.click('.modale-piede button[type=submit]'); finestra(pg).wait_for(state='detached'); pg.wait_for_timeout(500)
    ok('21%' in pg.locator('[data-versione="2050-01-01"]').inner_text(), 'modifica salvata: la percentuale cambia')
    pg.click('button:has-text("Aggiungi scaglione")'); finestra(pg).wait_for()
    pg.fill('#c-valido_dal', '2050-01-01'); pg.fill('#c-sconto', '0'); pg.fill('#c-agente', '18'); pg.fill('#c-sub', '10')
    pg.click('.modale-piede button[type=submit]')
    pg.wait_for_selector('.modulo-errore:not([hidden])', timeout=5000)
    ok('ripetuto' in testo(pg, '.modulo-errore'), 'D-168: sconto doppio → messaggio «Uno sconto è ripetuto»')
    pg.click('.velo .modale-piede button:has-text("Annulla")')
    pg.locator('[data-versione="2050-01-01"] button:has-text("Elimina")').click(); pg.wait_for_selector('.velo .modale')
    pg.click('.velo .casella-grave input')
    pg.click('.velo .modale button.pericolo')
    pg.wait_for_function("!document.querySelector('[data-versione=\"2050-01-01\"]')", timeout=8000)
    ok(pg.locator('[data-versione="2050-01-01"]').count() == 0, 'eliminazione della versione di prova')
    scheda(pg, 'Percentuali'); pg.wait_for_timeout(200)
    scheda(pg, 'Clienti seguiti'); pg.wait_for_timeout(200)
    ok(pg.locator('.schede-corpo .dt').count() == 1, 'scheda Clienti seguiti: tabella')
    # filtro multiplo per subagente (D-22): restringe i clienti seguiti
    n_seg0 = pg.locator('.schede-corpo .dt tbody tr.cliccabile, .schede-corpo .dt tbody tr').count()
    fs = pg.locator('.schede-corpo .filtri').first; cs = fs.locator('.ricerca.multipla .ricerca-testo').first
    cs.click(); fs.locator('.ricerca-menu li[role=option]').first.click(); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    n_seg1 = pg.locator('.schede-corpo .dt tbody tr').count()
    ok(cs.get_attribute('placeholder') not in ('', 'Tutti i subagenti') and 0 <= n_seg1 <= n_seg0, 'Clienti seguiti: filtro per subagente (%d su %d righe)' % (n_seg1, n_seg0))
    pg.screenshot(path=str(USCITA / 'app-mandanti-filtro-1440.png'))
    cs.click(); fs.locator('.ricerca-menu .link-azzera').first.click(); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # modifica delle regole
    gi = str(40 + int(RUN) % 50)
    pg.click('button:has-text("Modifica le regole")'); finestra(pg).wait_for()
    vecchio = pg.input_value('#c-giorni_incasso')
    pg.fill('#c-giorni_incasso', gi); pg.click('.modale-piede button[type=submit]')
    finestra(pg).wait_for(state='detached'); pg.wait_for_timeout(500)
    ok(gi in testo(pg, '.dettagli'), 'regole salvate: giorni d’incasso aggiornati nella scheda')
    pg.reload(); pg.wait_for_selector('.dettagli'); pg.wait_for_timeout(400)
    ok(gi in testo(pg, '.dettagli'), 'dopo il ricaricamento il valore resta (%s)' % gi)
    pg.click('button:has-text("Modifica le regole")'); finestra(pg).wait_for()
    pg.fill('#c-giorni_incasso', 'abc'); pg.click('.modale-piede button[type=submit]'); pg.wait_for_selector('.modulo-errore:not([hidden])', timeout=5000)
    ok(finestra(pg).count() == 1, 'valore non numerico: rifiutato dal server, finestra aperta')
    pg.fill('#c-giorni_incasso', vecchio); pg.click('.modale-piede button[type=submit]'); finestra(pg).wait_for(state='detached')  # ripristino
    # D-243: Aggiungi mandante — apre la finestra con la ricerca sui clienti; si chiude senza aggiungere
    pg.fill('.filtri input[type=search]', ''); pg.wait_for_timeout(300)
    ok(pg.locator('button:has-text("Aggiungi mandante")').count() == 1, 'responsabile: pulsante Aggiungi mandante presente')
    pg.click('button:has-text("Aggiungi mandante")'); finestra(pg).wait_for()
    ok('Aggiungi mandante' in finestra(pg).locator('h2').inner_text(), 'Aggiungi mandante: finestra aperta')
    ok(pg.locator('.velo input[name=cliente_id]').count() == 1, 'Aggiungi mandante: campo di ricerca sul cliente')
    pg.screenshot(path=str(USCITA / 'app-mandanti-aggiungi-1440.png'))
    pg.click('.velo .modale-piede button:has-text("Annulla")'); finestra(pg).wait_for(state='detached')
    # D-243: Togli mandante — conferma con casella, si annulla (il mandante resta)
    pg.click('button:has-text("Togli mandante")'); finestra(pg).wait_for()
    ok('Togliere' in finestra(pg).inner_text(), 'Togli mandante: finestra di conferma')
    pg.click('.velo .modale-piede button:has-text("Annulla")'); finestra(pg).wait_for(state='detached')
    # memoria della schermata: mandante, ricerca e scheda si ritrovano tornando indietro
    pg.fill('.filtri input[type=search]', 'Gries'); scheda(pg, 'Clienti seguiti'); pg.wait_for_timeout(300)
    url = pg.url
    vai(pg, "Subagenti"); ok('/subagenti' in pg.url, 'vado a Subagenti')
    pg.go_back(); pg.wait_for_selector('.dt tbody tr.cliccabile')
    try:
        pg.wait_for_function("(document.querySelector('.schede-barra [role=tab][aria-selected=true]')?.textContent ?? '').startsWith('Clienti seguiti')", timeout=8000)
    except Exception:
        pass
    ok(pg.url == url and pg.input_value('.filtri input[type=search]') == 'Gries', 'indietro: stesso mandante e ricerca ricordata')
    ok(pg.locator('.schede-barra [role=tab][aria-selected=true]:has-text("Clienti seguiti")').count() == 1, 'indietro: stessa scheda')
    # 1200 px (pagine a due colonne): niente scorrimento di lato né nella pagina né nelle tabelle
    pg.set_viewport_size({'width': 1200, 'height': 900}); pg.wait_for_timeout(400)
    ok(not sovr(pg) and not pg.evaluate("() => [...document.querySelectorAll('.dt-scorri')].some((e) => e.scrollWidth > e.clientWidth + 1)"),
       '1200 px: due colonne, nessuno scorrimento orizzontale')
    pg.screenshot(path=str(USCITA / 'app-mandanti-1200.png'))
    # 768 px
    pg.set_viewport_size({'width': 768, 'height': 1024}); pg.wait_for_timeout(400)
    ok(not sovr(pg), '768 px: nessuno scorrimento orizzontale della pagina')
    pg.click('button:has-text("Aggiungi mandante")'); finestra(pg).wait_for()
    ok(not sovr(pg), '768 px: la finestra di Aggiungi mandante non allarga la pagina')
    pg.screenshot(path=str(USCITA / 'app-mandanti-aggiungi-768.png'))
    pg.click('.velo .modale-piede button:has-text("Annulla")')
    pg.screenshot(path=str(USCITA / 'app-mandanti-768.png'), full_page=True)
    pg.close()
    # operatore e lettura: niente modifica
    for u in ('oper', 'lett'):
        pg = entra(S + '-' + u); pg.wait_for_timeout(600)
        scheda(pg, 'Percentuali'); pg.wait_for_timeout(300)
        ok(pg.locator('button:has-text("Modifica le regole")').count() == 0 and pg.locator('button:has-text("Aggiungi scaglione")').count() == 0 and pg.locator('button[aria-label^="Modifica lo scaglione"], button[aria-label^="Elimina lo scaglione"]').count() == 0,
           '%s: comandi delle percentuali assenti' % u)
        ok(pg.locator('button:has-text("Aggiungi mandante")').count() == 0 and pg.locator('button:has-text("Togli mandante")').count() == 0,
           '%s: Aggiungi/Togli mandante assenti' % u)
        pg.close()
    b.close()

print('\n'.join(esiti))
print('errori della pagina:', errori or 'nessuno')
ok(not errori, 'nessun errore JavaScript')
print(f"{len(esiti)} controlli, {sum(e.startswith('KO') for e in esiti)} KO")

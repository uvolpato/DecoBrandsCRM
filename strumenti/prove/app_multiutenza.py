# Prova di multiutenza (pacchetto a5): più persone collegate insieme, ognuna col suo accesso
# (browser.new_context() = un utente; l'app tiene una sola sessione per utente, D-216, quindi ogni
# contesto è una persona diversa). Controlli: sessione isolata (nome, permessi, uscita, tentativi),
# coda dei documenti condivisa («Caricato da», «Solo i miei», aggiornamento dal vivo D-248), lo stesso
# documento tolto dalla coda da due utenti (uno riesce, l'altro riceve un messaggio chiaro, V13) e
# due note insieme sulla stessa pratica (D-247). Le percentuali, la chiusura delle liquidazioni e le
# letture simultanee sono coperte dalle prove Jest (concorrenza.spec.ts e le suite esistenti).
# Uso (dal giro.sh): python strumenti/prove/app_multiutenza.py <suffisso> <cartella schermate> <base>
import pathlib, sys, time
from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8071'
PW = 'password-di-prova'
USCITA.mkdir(parents=True, exist_ok=True)
esiti, errori = [], []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)

PDF = b'%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Size 4/Root 1 0 R>>\n%%EOF\n'

def apri(pg):
    pg.wait_for_selector('.accesso-scena')
    for _ in range(24):
        if pg.locator('.accesso-scena.aperta').count(): break
        pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    pg.wait_for_selector('.accesso-scena.aperta')

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)

    def nuovo(utente, poi='/documenti'):
        """Un contesto per persona: sessione e cookie isolati (D-216)."""
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errori.append(str(e)))
        pg.goto(BASE + poi); pg.wait_for_function("location.pathname === '/accesso'")
        apri(pg); pg.fill('#c-utente', utente); pg.fill('#c-password', PW); pg.click('button.btn.largo')
        pg.wait_for_function("location.pathname === '" + poi + "'")
        return pg

    def esci(pg):
        pg.click('.io-btn'); pg.wait_for_selector('.menu-utente')
        pg.click('.menu-utente-voce:has-text("Esci")'); pg.wait_for_function("location.pathname === '/accesso'")

    def doc_dal_elenco(pg, nome):
        """Aspetta che il file compaia nell'elenco (aggiornamento dal vivo) e ne ritorna id e riga."""
        pg.wait_for_function("""n => [...document.querySelectorAll('.selezionabile a')].some(a => a.textContent.includes(n))""", arg=nome)
        return pg.locator('.selezionabile a', has_text=nome).first

    def nome_in_piede(pg):
        return pg.locator('.barra-piede .io b').inner_text()

    # ---------------- 1. Tre persone collegate insieme, ognuna vede il proprio nome ----------------
    ammi = nuovo(S + '-ammi')
    oper = nuovo(S + '-oper')
    lett = nuovo(S + '-lett')
    ok(nome_in_piede(ammi) == 'Prova Ammi', 'ammi vede il proprio nome')
    ok(nome_in_piede(oper) == 'Prova Oper', 'oper vede il proprio nome')
    ok(nome_in_piede(lett) == 'Prova Lett', 'lett vede il proprio nome')
    ok(ammi.evaluate("async () => (await fetch('/api/accesso/io')).json().then(x => x.nome)") == 'Prova Ammi',
       'la sessione di ammi risponde il nome giusto (cookie isolati)')
    # permessi diversi: lett (lettura) non vede l'area di caricamento, ammi e oper sì
    ok(lett.locator('.caricamento').count() == 0, 'lett: niente area di caricamento (sola lettura)')
    ok(ammi.locator('.caricamento').count() == 1 and oper.locator('.caricamento').count() == 1, 'ammi e oper: caricamento presente')
    ammi.screenshot(path=str(USCITA / 'a5-ammi.png'))
    lett.screenshot(path=str(USCITA / 'a5-lett.png'))

    # ---------------- 2. Uscita: chi esce non fa uscire gli altri ----------------
    esci(oper)
    ok(True, 'oper esce: pagina di accesso')
    ok(ammi.evaluate("async () => (await fetch('/api/accesso/io')).status") == 200, 'dopo l\'uscita di oper, ammi resta dentro')
    ok(lett.evaluate("async () => (await fetch('/api/accesso/io')).status") == 200, 'dopo l\'uscita di oper, lett resta dentro')

    # ---------------- 3. Password sbagliata: solo chi sbaglia, non gli altri ----------------
    sbagliata = b.new_context(viewport={'width': 1440, 'height': 900}).new_page()
    sbagliata.goto(BASE + '/documenti'); sbagliata.wait_for_function("location.pathname === '/accesso'")
    apri(sbagliata); sbagliata.fill('#c-utente', S + '-nuovo'); sbagliata.fill('#c-password', 'sbagliata'); sbagliata.click('button.btn.largo')
    sbagliata.wait_for_selector('.modulo-errore:not([hidden])')
    ok(sbagliata.locator('.modulo-errore').inner_text() == 'Credenziali non valide.', 'password sbagliata: messaggio unico, niente sessione')
    ok(ammi.evaluate("async () => (await fetch('/api/accesso/io')).status") == 200, 'il tentativo fallito non tocca chi è dentro')

    # ---------------- 4. Coda condivisa: due utenti caricano insieme, «Caricato da» e «Solo i miei» ----------------
    for nome in ['a5-ammi.pdf', 'a5-oper.pdf']:
        (USCITA / nome).write_bytes(PDF + ('%% %s\n' % nome).encode())
    # rientra oper (era uscito) e ricarica la pagina Documenti
    oper2 = nuovo(S + '-oper')
    ammi.locator('.caricamento input[type=file]').set_input_files(str(USCITA / 'a5-ammi.pdf'))
    oper2.locator('.caricamento input[type=file]').set_input_files(str(USCITA / 'a5-oper.pdf'))
    # il caricamento porta in coda: l'elenco si aggiorna da solo (SSE, D-248), anche sull'altro utente
    doc_dal_elenco(ammi, 'a5-ammi.pdf')
    doc_dal_elenco(oper2, 'a5-oper.pdf')
    ok(True, 'ammi e oper caricano insieme: ognuno vede il proprio file comparire dal vivo')
    # la coda è condivisa: ognuno vede anche il file dell'altro, appena l'aggiornamento dal vivo arriva
    ammi.wait_for_function("""() => [...document.querySelectorAll('.selezionabile a')].some(a => a.textContent.includes('a5-oper.pdf'))""", timeout=20000)
    ok(True, 'ammi vede anche il file di oper (coda condivisa)')
    oper2.wait_for_function("""() => [...document.querySelectorAll('.selezionabile a')].some(a => a.textContent.includes('a5-ammi.pdf'))""", timeout=20000)
    ok(True, 'oper vede anche il file di ammi (coda condivisa)')
    # «Caricato da» giusto per ciascuno (D-248)
    ok('caricato da Prova Ammi' in ammi.locator('.selezionabile a', has_text='a5-ammi.pdf').inner_text(), '«Caricato da» ammi sul file di ammi')
    ok('caricato da Prova Oper' in oper2.locator('.selezionabile a', has_text='a5-oper.pdf').inner_text(), '«Caricato da» oper sul file di oper')
    # «Solo i miei»: per ciascuno restano solo i suoi
    ammi.check('.filtri input[type=checkbox]')
    ammi.wait_for_function("""() => ![...document.querySelectorAll('.selezionabile a')].some(a => a.textContent.includes('a5-oper.pdf'))""")
    ok(ammi.locator('.selezionabile a', has_text='a5-ammi.pdf').count() == 1 and ammi.locator('.selezionabile a', has_text='a5-oper.pdf').count() == 0,
       'ammi con «Solo i miei»: solo il suo file')
    oper2.check('.filtri input[type=checkbox]')
    oper2.wait_for_function("""() => ![...document.querySelectorAll('.selezionabile a')].some(a => a.textContent.includes('a5-ammi.pdf'))""")
    ok(oper2.locator('.selezionabile a', has_text='a5-oper.pdf').count() == 1 and oper2.locator('.selezionabile a', has_text='a5-ammi.pdf').count() == 0,
       'oper con «Solo i miei»: solo il suo file')
    ammi.uncheck('.filtri input[type=checkbox]'); oper2.uncheck('.filtri input[type=checkbox]')

    # ---------------- 5. Stesso documento tolto dalla coda da due utenti insieme (V13) ----------------
    id_oper = ammi.evaluate("""async () => {
        const r = await fetch('/api/documenti?stato=aperte&pagina=1&per_pagina=200');
        const d = await r.json();
        return d.documenti.find(x => x.file_nome === 'a5-oper.pdf')?.id ?? null;
    }""")
    ok(bool(id_oper), 'il documento di oper ha un id nel database')
    # entrambi aprono lo stesso documento e preparano «Togli dalla coda»
    for pg in (ammi, oper2):
        pg.goto(BASE + '/documenti/' + id_oper)
        pg.wait_for_selector('.testa h1')
        pg.click('button:has-text("Togli dalla coda")')
        pg.wait_for_selector('.modale')
        pg.check('.casella-grave input[type=checkbox]')
    # oper conferma per primo: riesce (204) e torna alla pagina Documenti
    oper2.click('.modale-piede .btn.pericolo')
    oper2.wait_for_function("location.pathname === '/documenti'")
    ok(True, 'oper toglie il documento dalla coda (204)')
    # ammi conferma dopo: il server risponde 409 con un messaggio chiaro (niente 500, niente doppio)
    ammi.click('.modale-piede .btn.pericolo')
    ammi.wait_for_selector('.avviso:not([hidden])')
    ok('già' in ammi.locator('.avviso').inner_text(), 'ammi riceve il messaggio chiaro del conflitto (409): ' + ammi.locator('.avviso').inner_text())
    # il database non ha doppioni: stato scartato una sola volta
    stato = ammi.evaluate("""async () => {
        const r = await fetch('/api/documenti?stato=aperte&pagina=1&per_pagina=200');
        const d = await r.json();
        return d.documenti.find(x => x.file_nome === 'a5-oper.pdf')?.stato ?? 'sparito';
    }""")
    ok(stato == 'sparito', 'dopo lo scarto il documento non è più fra le aperte (nessun doppio)')

    # ---------------- 6. Due note insieme sulla stessa pratica (D-247) ----------------
    pratica = ammi.evaluate("""async () => {
        const r = await fetch('/api/pratiche?pagina=0&perPagina=5');
        const d = await r.json();
        return d.righe?.[0]?.id ?? null;
    }""")
    ok(bool(pratica), 'c\'è una pratica di prova per le note')
    if pratica:
        for pg, testo in ((ammi, 'nota di ammi a5'), (oper2, 'nota di oper a5')):
            pg.goto(BASE + '/pratiche/' + pratica)
            pg.wait_for_selector('.schede-barra [role=tab]')
            pg.click('.schede-barra [role=tab]:has-text("Note")')
            pg.click('button:has-text("Aggiungi nota")')
            pg.wait_for_selector('#nota-testo')
            pg.fill('#nota-testo', testo)
            pg.click('.modale-piede button[type=submit]')
            pg.wait_for_selector('.avviso:not([hidden])')
        ammi.reload(); ammi.wait_for_selector('.schede-barra [role=tab]')
        ammi.click('.schede-barra [role=tab]:has-text("Note")')
        corpo = ammi.locator('.schede').inner_text()
        ok('nota di ammi a5' in corpo and 'nota di oper a5' in corpo, 'entrambe le note salvate')
        ok('Prova Ammi' in corpo and 'Prova Oper' in corpo, 'ogni nota porta il suo autore')

    b.close()

print('\n'.join(esiti))
print('errori della pagina:', errori or 'nessuno')

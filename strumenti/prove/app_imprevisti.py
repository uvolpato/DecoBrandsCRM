# Prova del registro imprevisti (D-254 §19) con Playwright: accensione, TRE correzioni vere dal
# browser (Correggi i dati letti, scarto con X-Registro-Id, modifica agenzia), il pannello «Perché
# questa modifica?» dopo ognuna (categoria, e una volta «Non ora»), la riga nella scheda Imprevisti,
# il NON ripresentarsi del pannello per una seconda correzione sullo stesso oggetto entro 10 minuti,
# e con la raccolta spenta nessun pannello. 1440 e 768 px. Ripetibile (accende e rispegne).
# Servono backend e frontend accesi (base: terzo argomento) e gli utenti di prova <s>-ammi e <s>-oper
# (password-di-prova, da utenti_prova.js crea <s>).
# Uso: python strumenti/prove/app_imprevisti.py <suffisso> <cartella schermate> [base]
import sys, pathlib, subprocess, time
from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8001'
PW = 'password-di-prova'
RUN = str(int(time.time()))[-6:]
ROOT = pathlib.Path(__file__).resolve().parents[2]
USCITA.mkdir(parents=True, exist_ok=True)
esiti, errori = [], []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)

def prova_documento(comando):
    subprocess.run(['node', '../../strumenti/prove/documenti_prova.js', comando, S],
                   cwd=ROOT / 'app' / 'backend', check=True)

def apri(pg):
    pg.wait_for_selector('.accesso-scena')
    for _ in range(24):
        if pg.locator('.accesso-scena.aperta').count(): break
        pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    pg.wait_for_selector('.accesso-scena.aperta')

def js_retry(pg, js, tentativi=30):
    # in sviluppo (next dev) React rimescola il DOM durante l'interazione: si riprova finché l'azione passa
    for _ in range(tentativi):
        try:
            if pg.evaluate(js):
                return True
        except Exception:
            pass
        pg.wait_for_timeout(300)
    return False

def salva_correggi(pg):
    js_retry(pg, "() => { const b = document.querySelector('.affiancata .aff-piede button:last-child'); if (!b || b.disabled) return false; b.click(); return true; }")

prova_documento('crea')
prova_documento('crea2')
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        def entra(utente, percorso='/', larghezza=1440):
            pg = b.new_page(viewport={'width': larghezza, 'height': 900 if larghezza > 800 else 1024})
            pg.on('pageerror', lambda e: errori.append(str(e)))
            pg.goto(BASE + percorso)
            pg.wait_for_function("location.pathname === '/accesso'")
            apri(pg); pg.fill('#c-utente', utente); pg.fill('#c-password', PW); pg.click('button.btn.largo')
            pg.wait_for_function("location.pathname === '%s'" % percorso)
            pg.wait_for_load_state('networkidle')
            return pg
        testo = lambda pg, s: pg.locator(s).first.inner_text()
        sovr = lambda pg: pg.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
        panel = lambda pg: pg.locator('.modale:has-text("Perché questa modifica?")')
        def rispondi(pg, testo_cat=None, non_ora=False):
            p = panel(pg); p.wait_for(timeout=15000)
            if non_ora:
                p.locator('.modale-piede button:has-text("Non ora")').click()
            else:
                p.locator('.imprevisto-categoria', has_text=testo_cat).click()
                p.locator('.modale-piede button:has-text("Salva")').click()
            p.wait_for(state='detached', timeout=10000)
        def niente_panel(pg, attesa=2500):
            pg.wait_for_timeout(attesa)
            return panel(pg).count() == 0

        # 1. accensione dalla sezione Impostazioni
        pg = entra(S + '-ammi', '/impostazioni/imprevisti')
        pg.wait_for_selector('#c-attivo')
        ok(testo(pg, '.testa h1') == 'Impostazioni', 'titolo della pagina: Impostazioni')
        pg.locator('#c-attivo').check()
        pg.locator('.modulo button[type=submit]').click(); pg.wait_for_timeout(800)
        ok(pg.locator('#c-attivo').is_checked(), 'l’interruttore resta spuntato dopo il salvataggio')
        pg.close()

        # 2. Correggi i dati letti di un documento: pannello, categoria, e la seconda volta NON riappare
        pg = entra(S + '-oper', '/documenti')
        pg.wait_for_selector('.selezionabile a:has-text("PROVA-%s")' % S.upper())
        pg.locator('.selezionabile a:has-text("PROVA-%s")' % S.upper()).click()
        pg.wait_for_selector('.dettagli', timeout=15000)
        pg.locator('.pannello-testa button:has-text("Correggi i dati letti")').wait_for(timeout=15000)
        pg.locator('.pannello-testa button:has-text("Correggi i dati letti")').click(); pg.wait_for_selector('.affiancata')
        salva_correggi(pg)
        panel(pg).wait_for(timeout=15000)
        ok(panel(pg).count() == 1, 'Correggi: dopo il salvataggio compare il pannello «Perché questa modifica?»')
        ok(pg.locator('.imprevisto-categoria').count() == 8, 'il pannello ha otto categorie')
        pg.screenshot(path=str(USCITA / 'app-imprevisti-pannello-1440.png'))
        pg.set_viewport_size({'width': 768, 'height': 1024}); pg.wait_for_timeout(500)
        ok(not sovr(pg), '768 px: il pannello non scorre di lato')
        pg.screenshot(path=str(USCITA / 'app-imprevisti-pannello-768.png'))
        pg.set_viewport_size({'width': 1440, 'height': 900}); pg.wait_for_timeout(300)
        rispondi(pg, 'Dato letto male')
        # seconda correzione sullo stesso documento entro 10 min: niente pannello
        pg.locator('.pannello-testa button:has-text("Correggi i dati letti")').click(); pg.wait_for_selector('.affiancata')
        salva_correggi(pg)
        ok(niente_panel(pg), 'seconda correzione sullo stesso documento: il pannello NON riappare (10 min)')
        pg.close()

        # 3. Scarto di un documento (rotta 204, X-Registro-Id): pannello e «Non ora»
        pg = entra(S + '-oper', '/documenti')
        pg.wait_for_selector('.selezionabile a:has-text("PROVA2-%s")' % S.upper())
        pg.locator('.selezionabile a:has-text("PROVA2-%s")' % S.upper()).click()
        pg.wait_for_selector('.dettagli', timeout=15000)
        pg.locator('.pannello-testa button:has-text("Scarta il documento")').click(); pg.wait_for_selector('.velo .modale')
        # il modulo si stacca in sviluppo: un solo evaluate con tentativi finché scelta e casella passano
        js_retry(pg, """() => {
          const sel = document.querySelector('.velo select[name=motivo]'); if (!sel) return false;
          sel.value = 'Doppione'; sel.dispatchEvent(new Event('change', { bubbles: true }));
          const cb = document.querySelector('.velo .casella-grave input'); if (cb && !cb.checked) cb.click();
          const b = [...document.querySelectorAll('.velo .modale-piede button')].find((x) => x.textContent.trim() === 'Scarta'); if (!b) return false;
          b.click(); return true;
        }""")
        panel(pg).wait_for(timeout=15000)
        ok(panel(pg).count() == 1, 'Scarto: dopo il salvataggio compare il pannello (X-Registro-Id)')
        rispondi(pg, non_ora=True)
        pg.close()

        # 4. Modifica di un’agenzia: pannello e categoria
        pg = entra(S + '-oper', '/clienti')
        pg.wait_for_selector('.clienti-filtri .filtri .segmenti [role=tab], .clienti-filtri .filtri .segmenti-select')
        def clic_seg(t):
            tab = pg.locator('.clienti-filtri .filtri .segmenti [role=tab]:has-text("%s")' % t)
            if tab.count(): tab.click(); return
            sel = pg.locator('.clienti-filtri .filtri .segmenti-select')
            for i, txt in enumerate(sel.locator('option').all_inner_texts()):
                if txt.split(' (')[0] == t: sel.select_option(index=i); return
        clic_seg('Con agenzie'); pg.wait_for_timeout(400)
        pg.locator('.dt tbody tr.cliccabile').first.click()
        pg.wait_for_selector('.schede-corpo .dt tbody tr', timeout=15000)
        pg.locator('.schede-corpo .dt tbody tr button[aria-label^="Modifica"]').first.click()
        pg.wait_for_selector('.velo .modale')
        # modifica del periodo (non dello sconto: quello può toccare gli scaglioni e le chiusure)
        pg.fill('#c-valido_al', '2035-12-31')
        pg.locator('.velo .modale-piede button[type=submit]').click()
        panel(pg).wait_for(timeout=15000)
        ok(panel(pg).count() == 1, 'Agenzia: dopo la modifica compare il pannello')
        rispondi(pg, 'Regola del mandante (percentuale/scaglione)')
        pg.close()

        # 5. Consultazione: le tre righe con categoria e saltato giusti
        pg = entra(S + '-ammi', '/registro')
        pg.wait_for_selector('.schede-barra [role=tab]')
        ok(pg.locator('.schede-barra [role=tab]:has-text("Imprevisti")').count() == 1, 'la scheda Imprevisti c’è nel Registro')
        pg.locator('.schede-barra [role=tab]:has-text("Imprevisti")').click()
        pg.wait_for_selector('.schede-corpo .dt tbody tr', timeout=20000)
        pg.wait_for_selector('.imprevisti-conteggi', timeout=20000)
        corpo = testo(pg, '.schede-corpo')
        ok('Dato letto male' in corpo, 'la correzione del documento è in elenco con la sua categoria')
        ok('Saltato' in corpo, 'lo scarto è in elenco come saltato')
        ok('Regola mandante' in corpo, 'la modifica dell’agenzia è in elenco con la sua categoria')
        # l'Oggetto dei documenti è il numero (non il fallback «documento N»)
        ok('PROVA-R1' in corpo and 'PROVA2-R1' in corpo, 'l’Oggetto dei due documenti mostra il numero (PROVA-R1, PROVA2-R1)')
        ok('documento 18' not in corpo and 'documento 19' not in corpo, 'l’Oggetto non è il fallback «documento N»')
        # la tabella riempie lo spazio con intestazione fissa, righe visibili e tutte le colonne in vista
        ok(pg.locator('.schede-corpo .dt thead th').count() == 6, 'sei intestazioni: data e ora, utente, categoria, oggetto, nota, durata')
        ok(pg.locator('.schede-corpo .dt tbody tr').count() >= 3, 'almeno tre righe nella scheda Imprevisti')
        riga = pg.locator('.schede-corpo .dt tbody tr').first
        ok(riga.bounding_box() is not None and riga.bounding_box()['height'] > 0, 'le righe sono visibili (altezza > 0)')
        ok(pg.locator('.schede-corpo .dt-scorri').bounding_box()['height'] > 100, 'la tabella riempie lo spazio (non è vuota)')
        ok(pg.locator('.schede-corpo .dt-scorri').evaluate('e => e.scrollWidth <= e.clientWidth + 1'), 'tutte le colonne in vista (niente scorrimento orizzontale, Durata compresa)')
        # conteggi compatti, con il numero accanto a ogni voce e la settimana «dal gg/mm/aaaa»
        numeri = pg.locator('.imprevisti-conteggi .conteggio-voce b').all_inner_texts()
        ok(len(numeri) >= 2 and all(n.strip().isdigit() for n in numeri), 'i conteggi mostrano il numero accanto a ogni voce (%s)' % numeri)
        # il testo dei conteggi non deve essere bianco (prima era invisibile: classe .voce del menu)
        colore = pg.locator('.imprevisti-conteggi .conteggio-voce').first.evaluate('e => getComputedStyle(e).color')
        ok(colore != 'rgb(255, 255, 255)' and 'rgba(255, 255, 255' not in colore, 'il testo dei conteggi non è bianco (non invisibile): %s' % colore)
        conto = testo(pg, '.imprevisti-conteggi')
        ok('Per categoria' in conto and 'Per settimana' in conto, 'i conteggi hanno le etichette Per categoria e Per settimana')
        ok('dal ' in conto, 'la settimana è scritta «dal gg/mm/aaaa», non ISO')
        with pg.expect_download() as d:
            pg.locator('.schede-corpo .pannello-testa button:has-text("Esporta")').click()
        ok(d.value.suggested_filename.startswith('Imprevisti_'), 'Esporta scarica %s' % d.value.suggested_filename)
        pg.screenshot(path=str(USCITA / 'app-imprevisti-scheda-1440.png'), full_page=True)
        pg.set_viewport_size({'width': 768, 'height': 1024}); pg.wait_for_timeout(500)
        ok(not sovr(pg), '768 px: la scheda Imprevisti non scorre di lato')
        pg.screenshot(path=str(USCITA / 'app-imprevisti-scheda-768.png'), full_page=True)
        pg.close()

        # 6. Spenta: la stessa correzione non mostra il pannello
        pg = entra(S + '-ammi', '/impostazioni/imprevisti')
        pg.wait_for_selector('#c-attivo')
        pg.locator('#c-attivo').uncheck()
        pg.locator('.modulo button[type=submit]').click(); pg.wait_for_timeout(800)
        ok(not pg.locator('#c-attivo').is_checked(), 'la raccolta si rispegne')
        pg.close()
        prova_documento('crea')  # un documento fresco per la prova a raccolta spenta (la consultazione è già passata)
        pg = entra(S + '-oper', '/documenti')
        pg.wait_for_selector('.selezionabile a:has-text("PROVA-%s")' % S.upper())
        pg.locator('.selezionabile a:has-text("PROVA-%s")' % S.upper()).click()
        pg.wait_for_selector('.dettagli', timeout=15000)
        pg.locator('.pannello-testa button:has-text("Correggi i dati letti")').wait_for(timeout=15000)
        pg.locator('.pannello-testa button:has-text("Correggi i dati letti")').click(); pg.wait_for_selector('.affiancata')
        salva_correggi(pg)
        ok(niente_panel(pg), 'raccolta spenta: dopo la correzione il pannello NON compare')
        pg.close()

        b.close()
finally:
    prova_documento('togli')

ok(not errori, 'nessun errore JavaScript')
print('\n'.join(esiti))
print('errori della pagina:', errori or 'nessuno')
print(f"{len(esiti)} controlli, {sum(e.startswith('KO') for e in esiti)} KO")

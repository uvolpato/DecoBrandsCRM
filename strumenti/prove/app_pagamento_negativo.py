# Prova E2E dell'importo letto in valore assoluto (D-257 §19, corr. 1): un pagamento del cliente letto
# −1.061,87 € (il meno viene dall'estratto conto, non da un pagamento negativo) si normalizza in valore
# assoluto e si abbina a 1.061,87 €. Qui si carica il documento di prova, lo si apre in Documenti, lo si
# abbina alla pratica proposta e si controlla che stato e importi siano giusti (positivi).
# Uso: python strumenti/prove/app_pagamento_negativo.py <suffisso> <cartella schermate> [base]
import pathlib, subprocess, sys
from playwright.sync_api import sync_playwright

S, USCITA = sys.argv[1], pathlib.Path(sys.argv[2])
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:8001'
PW = 'password-di-prova'
ROOT = pathlib.Path(__file__).resolve().parents[2]
USCITA.mkdir(parents=True, exist_ok=True)
esiti, errori = [], []
def ok(c, t): esiti.append(('OK ' if c else 'KO ') + t)

def prova_documento(comando):
    subprocess.run(['node', '../../strumenti/prove/pagamento_negativo_prova.js', comando, S],
                   cwd=ROOT / 'app' / 'backend', check=True)

def apri(pg):
    pg.wait_for_selector('.accesso-scena')
    for _ in range(24):
        if pg.locator('.accesso-scena.aperta').count(): break
        pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    pg.wait_for_selector('.accesso-scena.aperta')

prova_documento('crea')
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        def entra(utente, larghezza=1440):
            pg = b.new_page(viewport={'width': larghezza, 'height': 900 if larghezza > 500 else 844})
            pg.on('pageerror', lambda e: errori.append(str(e)))
            pg.goto(BASE + '/documenti'); pg.wait_for_function("location.pathname === '/accesso'")
            apri(pg); pg.fill('#c-utente', utente); pg.fill('#c-password', PW); pg.click('button.btn.largo')
            pg.wait_for_function("location.pathname === '/documenti'"); pg.wait_for_load_state('networkidle')
            return pg
        testo = lambda pg, s: pg.locator(s).first.inner_text()
        # il titolo in elenco è «Pagamento del 04/09/2026 · 1.061,87 €»: l'importo letto è positivo (il
        # meno della lettura è stato tolto in valore assoluto dal server)
        voce = '.selezionabile a:has-text("1.061,87")'

        pg = entra(S + '-ammi')
        ok(not errori, 'nessun errore di pagina all’apertura' + ((': ' + '; '.join(errori[:3])) if errori else ''))
        pg.wait_for_selector(voce, timeout=15000)
        ok(pg.locator(voce).count() == 1, 'elenco: il pagamento letto negativo compare con importo positivo')
        ok('1.061,87' in pg.locator(voce).inner_text(), 'elenco: importo mostrato positivo (valore assoluto)')
        pg.click(voce); pg.locator(voce + '[aria-current=true]').wait_for(timeout=10000)
        pg.wait_for_selector('.dettagli', timeout=10000)
        pg.screenshot(path=str(USCITA / 'app-pagamento-negativo-1440.png'), full_page=True)

        # scheda «Pratica proposta» con la candidata e il pulsante «Abbina a <pratica>»
        pg.wait_for_selector('button:has-text("Abbina a OF/")', timeout=10000)
        ok(pg.locator('button:has-text("Abbina a OF/")').count() >= 1, 'il pagamento ha una pratica proposta da abbinare')
        pratica_nome = pg.locator('button:has-text("Abbina a OF/")').first.inner_text().replace('Abbina a ', '')
        pg.click('button:has-text("Abbina a OF/")')
        # ConfermaGrave (il pagamento non si toglie dalla pratica): casella + Abbina
        pg.wait_for_selector('.velo .modale', timeout=10000)
        ok(pg.locator('.velo .modale-piede button:has-text("Abbina")').is_disabled(), 'conferma: il pulsante Abbina è spento finché non si spunta (D-172)')
        pg.click('.velo .casella-grave input')
        pg.click('.velo .modale-piede button:has-text("Abbina")')
        pg.wait_for_function("location.pathname.startsWith('/pratiche/')", timeout=15000)
        pg.wait_for_load_state('networkidle')
        ok(True, 'il pagamento si abbina: si arriva alla pratica ' + pratica_nome)
        # la pratica risulta «pagato» con il riquadro «Pagamento del cliente» (arriva con i dati del server)
        pg.wait_for_selector('text="Pagamento del cliente"', timeout=15000)
        corpo = pg.locator('body').inner_text()
        ok('Pagato' in corpo, 'pratica: risulta pagato (c’è un documento di pagamento)')
        ok('Pagamento del cliente' in corpo, 'pratica: riquadro «Pagamento del cliente» col pagamento')
        ok('1.061,87' in corpo, 'pratica: importo del pagamento positivo (1.061,87 €)')
        pg.screenshot(path=str(USCITA / 'app-pagamento-negativo-pratica-1440.png'), full_page=True)

        pg.set_viewport_size({'width': 768, 'height': 900}); pg.wait_for_timeout(400)
        ok(not pg.evaluate('document.documentElement.scrollWidth > innerWidth'), '768 px: pagina senza scorrimento orizzontale')
        pg.screenshot(path=str(USCITA / 'app-pagamento-negativo-768.png'), full_page=True)
        pg.close()
finally:
    prova_documento('togli')

for e in esiti: print(e)
print('OK=%d KO=%d' % (sum(1 for e in esiti if e.startswith('OK')), sum(1 for e in esiti if e.startswith('KO'))))

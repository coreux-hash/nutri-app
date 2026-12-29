"""Contrôles locaux, Python + Playwright Chromium. Aucune connexion au profil utilisateur."""
import http.server, threading, functools, os, json
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
fixture = json.loads((root/'qa/p2-fixture.json').read_text(encoding='utf8'))

class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def run(browser, w, h):
    ctx = browser.new_context(viewport=dict(width=w,height=h), has_touch=w<=768)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    js, click, wait = page.evaluate, page.click, page.wait_for_function
    def text(label):
        page.get_by_text(label,exact=True).filter(visible=True).first.click()
    def depth(n):
        wait('n=>NutriOverlayManager.getState().depth===n && (history.state?.nutriDepth||0)===n',arg=n)
    def esc(n):
        page.keyboard.press('Escape')
        depth(n)
    def go(name):
        js('name=>location.hash=name',name)
        wait('name=>document.querySelector(".page.active").id.toLowerCase()==="page"+name',arg=name)
    page.goto('http://127.0.0.1:%d/' % server.server_port)
    wait('window.NutriImageStore?.ready')
    assert js('d=>NutriAppData.importAll(d).ok',fixture)
    click('.brand .logo')
    wait('document.querySelector("aside.drawer").classList.contains("open")')
    drawer=page.inner_text('aside.drawer')
    assert '13 jours' not in drawer and '85%' not in drawer
    assert 'Réglages' in drawer and 'Aide' in drawer
    esc(0)
    go('menus')
    cards=page.locator('#menusLibraryGrid .menuLibraryCard')
    for name,status in [('Matin QA','Complet'),('Brouillon QA','Brouillon'),('Orphelin QA','Source absente')]:
        card=cards.filter(has_text=name).first
        assert card.locator('.menuLibraryTag').inner_text().lower()==status.lower()
        assert 'brouillon enregistré' not in card.inner_text().lower()
    def capture(label):
        if os.getenv('QA_CAPTURE') and w in (360,1440):
            page.wait_for_timeout(300)
            page.screenshot(path=str(root/'qa'/f'{label}-{w}.jpg'),quality=85)
    cards.filter(has_text='Matin QA').first.evaluate('el=>el.scrollIntoView({block:"center"})')
    capture('menus')
    for title in ('Matin QA','Orphelin QA'):
        cards.filter(has_text=title).first.locator('[data-menu-open-detail]').click()
        click('[data-exchange-share=menu]')
        depth(2)
        page.fill('#exchangeShareTitle',title+' test')
        assert not page.locator('#exchangeSharePreview .exchangeMiniStats').count()
        assert page.locator('#exchangeSharePreview .exchangeCardRail').count()==1
        if title=='Matin QA':
            assert page.locator('#exchangeSharePreview .exchangeCardChip').count()==3
            capture('partage')
            with page.expect_download() as download:
                click('#btnExchangeShareDownload')
            pack=json.loads(download.value.path().read_text(encoding="utf-8-sig"))
            assert pack['meta']['counts']==dict(ingredients=1,recipes=1,menus=1)
            assert pack['meta']['schema']=='exchange.v1'
        else:
            assert page.locator('#exchangeSharePreview .exchangeNotice').is_visible()
        esc(1)
        esc(0)
    assert not errors,errors
    ctx.close()
    print(w,'OK')

with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Static,directory=str(root))) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    for viewport in [(360,740),(390,844),(768,1024),(1024,800),(1440,900)]:
        run(browser,*viewport)
    browser.close()
    server.shutdown()

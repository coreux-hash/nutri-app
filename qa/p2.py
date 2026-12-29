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
    page.on('dialog',lambda dialog:dialog.dismiss())
    click('.thumbRemove:visible')
    page.reload()
    wait('document.querySelector(".thumbPreview:not(.hidden)")?.src.startsWith("data:")')
    assert js('NutriAppData.exportAll().ingredients[0].thumb')==fixture['ingredients'][0]['thumb']
    for name,q,field,count,value in [
        ('ingredients','Avoine','fltQuery','ingCount','1 / 5'),
        ('menus','Orphelin','menuFilterSearch','menuCount','1 / 4'),
        ('recipes','Bol QA','recipeSearch','recipeCount','1 / 2')]:
        go(name)
        click('#topFilterButton')
        page.fill('#'+field,q)
        click('#btnFilterApply')
        depth(0)
        wait('!filterModal.offsetWidth && document.activeElement===topFilterButton')
        assert page.inner_text('#'+count)==value
        click('#topFilterButton')
        click('#btnFilterReset')
        esc(0)
        if name=='menus':
            click('#btnMenuStart')
            page.fill('#mealName','En cours QA')
            text('Bol QA')
            click('#btnMealReset')
            assert js('mealName.value==="En cours QA" && mealBody.innerText.includes("Bol QA")')
            esc(0)
    if w<=390:
        for selector,size in [('.kebabBtn',30),('.portionsPill',28)]:
            assert js('s=>document.querySelector("#recipeList "+s).offsetHeight',selector)>=size
    text('Bol QA')
    text('Partager la carte')
    depth(2)
    for n in (1,0):
        page.go_back()
        depth(n)
        assert js('location.hash')=='#recipes'
    page.go_back()
    wait('location.hash==="#menus"')
    go('recipes')
    text('Bol QA')
    text('Imprimer / PDF')
    depth(2)
    wait('printOverlayFrame.contentDocument?.body?.innerText.includes("Bol QA")')
    esc(1)
    esc(0)
    click('#recipeList .kebabBtn')
    click('[data-act=convert-ingredient]')
    wait('document.activeElement===recipeConvertIngredientName')
    esc(0)
    wait('document.activeElement.matches(".kebabBtn")')
    click('.portionsPill')
    click('#btnRecipePdf')
    wait('document.activeElement===btnPrintOverlayPrint')
    for key in ('Tab','Tab','Shift+Tab'):
        page.keyboard.press(key)
        assert js('printOverlay.contains(document.activeElement)')
    esc(1)
    wait('document.activeElement===btnRecipePdf')
    esc(0)
    assert js("""d=>{ d.recipes[0].categoryId='user_test';
        return NutriBackupUI.receiveText(JSON.stringify(d)).report.warnings.some(w=>w.includes('Catégories personnalisées')) }""",fixture)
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

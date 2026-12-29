"""Passe v18.1.7 (constat B) : refus d'écriture des ingrédients et des recettes, dans Chromium.
Profils jetables, données fictives. Variables facultatives : CHROMIUM, QA_CAPTURE=1."""
import base64, functools, http.server, json, os, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
ING, REC, CATS = 'nutriapp.ingredients.v2', 'nutriapp.recipes.v2', 'nutriapp_recipeCatsCustom_v1'
REFUS = 'Enregistrement impossible'
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
seed = {
    ING: json.dumps([dict(id='i1', name='Avoine', categoryId='cereales_feculents', kcal=389, p=17, carbs=66, fat=7, allowedUnits=['g'], defaultUnit='g', note='CIQUAL', sourceId='src-i', createdAt='2026-01-01')]),
    REC: json.dumps([dict(id='r1', name='Bol', categoryId='user_test', tags='matin', parts=2, cookedWeight=310, prepTime='5 min', prep='Mélanger', sourceId='src-r', createdAt='2026-01-01',
        rows=[dict(ingredientId='i1', ingredientName='Avoine', categoryId='cereales_feculents', qty=100, unit='g')])]),
    CATS: json.dumps([dict(id='user_test', label='Test', color='#D7A27E')]),
}

class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

HOOK = '''()=>{window.__ev={ing:0,rec:0};NutriStore.subscribe('ingredients:changed',()=>__ev.ing++);NutriStore.subscribe('recipes:changed',()=>__ev.rec++);
 window.__deny='';const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===window.__deny)throw new DOMException('quota','QuotaExceededError');return set.call(this,k,v)}}'''

def run(browser, w, h):
    ctx = browser.new_context(viewport=dict(width=w, height=h), service_workers='block')
    page = ctx.new_page()
    page.set_default_timeout(8000)
    errors, dialogs = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda d: (dialogs.append(d.message), d.accept()))
    js = page.evaluate
    base = 'http://127.0.0.1:%d/' % server.server_port

    def ready():
        page.wait_for_function('window.NutriImageStore?.ready && window.NutriMenus && window.RecipeEditor')
        page.wait_for_timeout(200)
        js(HOOK)
        dialogs.clear()
    def reset(name):
        page.goto(base + 'manifest.webmanifest')
        js('o=>{localStorage.clear();for(const k in o)localStorage.setItem(k,o[k])}', seed)
        page.goto(base + 'index.html#' + name)
        ready()
    def reload():
        page.reload()
        ready()
    def raw(key):
        return js('k=>localStorage.getItem(k)', key)
    def data(key):
        return json.loads(raw(key))
    def deny(key):
        js('k=>{window.__deny=k}', key)
    def visible_alert(scope):
        """Présent ET réellement affiché dans la fenêtre du navigateur, sans défilement."""
        box = page.locator(scope + ' [role=alert]').bounding_box()
        assert box and box['y'] >= 0 and box['y'] + box['height'] <= h, (scope, box)
        assert REFUS in page.inner_text(scope + ' [role=alert]')
        top = js('([x,y])=>!!document.elementFromPoint(x,y)?.closest("[role=alert]")', [box['x'] + box['width'] / 2, box['y'] + box['height'] / 2])
        assert top, 'message masqué'
    def shot(label):
        if os.getenv('QA_CAPTURE') and w in (360, 1440):
            page.wait_for_timeout(250)
            page.screenshot(path=str(root / 'qa' / f'refus-{label}-{w}.jpg'), type='jpeg', quality=85)
    def refused(key, action, check):
        before, memory = raw(key), js('()=>[JSON.stringify(NutriStore.getIngredients()),JSON.stringify(NutriStore.getRecipes())]')
        js('()=>{__ev.ing=__ev.rec=0}')
        dialogs.clear()
        deny(key)
        action()
        check()
        assert raw(key) == before
        assert js('()=>[__ev.ing,__ev.rec]') == [0, 0], js('__ev')
        assert js('()=>[JSON.stringify(window.ingredients),JSON.stringify(window.recipes)]') == memory
        deny('')
    def alerted():
        assert any(REFUS in d or 'Suppression refusée' in d for d in dialogs), dialogs

    # Ingrédient : création, refus depuis chacune des trois étapes, puis réussite.
    reset('ingredients')
    js('()=>NutriAppOpenCreate({name:"Skyr",kcal:63,p:11,carbs:3.6,fat:0.2,note:"étiquette"})')
    for step in ('identity', 'units', 'macros'):
        page.click(f'#panelManual [data-manual-step={step}]')
        refused(ING, lambda: page.click(f'#panelManual [data-manual-step-panel={step}] [data-manual-proxy-save]'), lambda: visible_alert('#createModal'))
        assert page.input_value('#ingName') == 'Skyr' and page.input_value('#ingKcal') == '63'
        assert page.locator('#ingGrid .card').count() == 1
    shot('ingredient')
    page.click('#panelManual [data-manual-step-panel=macros] [data-manual-proxy-save]')
    page.wait_for_selector('#createOverlay', state='hidden')
    assert not page.locator('#createModal [role=alert]').count()
    reload()
    skyr = [x for x in data(ING) if x['name'] == 'Skyr']
    assert len(skyr) == 1 and [skyr[0][k] for k in ('kcal', 'p', 'carbs', 'fat', 'note')] == [63, 11, 3.6, 0.2, 'étiquette']

    # Ingrédient : renommage.
    js('()=>NutriAppOpenCreate(NutriAppData.findIngredientById("i1"))')
    page.fill('#ingName', 'Avoine fine')
    save = '#panelManual [data-manual-step-panel=identity] [data-manual-proxy-save]'
    refused(ING, lambda: page.click(save), lambda: visible_alert('#createModal'))
    assert page.input_value('#ingName') == 'Avoine fine'
    page.click(save)
    reload()
    one = [x for x in data(ING) if x['id'] == 'i1'][0]
    assert (one['name'], one['kcal'], one['note'], one['sourceId'], one['createdAt']) == ('Avoine fine', 389, 'CIQUAL', 'src-i', '2026-01-01')

    # Ingrédient : duplication, photo, suppression.
    card = '#ingGrid .card[data-id=i1]'
    def menu(action):
        page.click(card + ' .kebabBtn')
        page.click(card + f' .kebabMenu button[data-action={action}]')
    refused(ING, lambda: menu('duplicate'), alerted)
    photo = dict(name='p.png', mimeType='image/png', buffer=PNG)
    def add_photo():
        page.set_input_files(card + ' .thumbInput', photo)
        page.wait_for_timeout(200)
    refused(ING, add_photo, alerted)
    assert not js('()=>NutriAppData.findIngredientById("i1").thumb')
    add_photo()
    assert js('()=>NutriAppData.findIngredientById("i1").thumb').startswith('data:image/png')
    refused(ING, lambda: js('s=>document.querySelector(s).click()', card + ' .thumbRemove'), alerted)
    assert js('()=>NutriAppData.findIngredientById("i1").thumb').startswith('data:image/png')
    refused(ING, lambda: js('()=>document.querySelector("#ingGrid .card:not([data-id=i1]) .kebabMenu [data-action=delete]").click()'), alerted)
    assert page.locator('#ingGrid .card').count() == 2

    # Recette : renommage depuis les trois étapes, puis réussite et relecture des champs.
    reset('recipes')
    js('()=>RecipeEditor.openById("r1")')
    page.fill('#recipeName', 'Bol 2')
    for step in ('identity', 'prep', 'lines'):
        page.click(f'#recipePanelManual [data-manual-step={step}]')
        refused(REC, lambda: page.click(f'#recipePanelManual [data-manual-step-panel={step}] [data-manual-proxy-save]'), lambda: visible_alert('#recipeCreateModal'))
        assert 'enregistrée' not in page.text_content('#cmRecipeStatus')
        assert page.input_value('#recipeName') == 'Bol 2' and js('()=>RecipeEditor.editId') == 'r1'
    shot('recette')
    page.click('#cmRecipeManualSave')
    page.wait_for_selector('#recipeCreateOverlay', state='hidden')
    reload()
    r = data(REC)
    assert len(r) == 1
    assert [r[0][k] for k in ('id', 'name', 'tags', 'cookedWeight', 'prepTime', 'prep', 'sourceId', 'createdAt')] == ['r1', 'Bol 2', 'matin', 310, '5 min', 'Mélanger', 'src-r', '2026-01-01']
    assert r[0]['rows'][0]['qty'] == 100

    # Recette : création, refus puis une seule copie.
    page.click('#btnOpenCreateRecipe')
    page.fill('#recipeName', 'Soupe')
    first = '#recipePanelManual [data-manual-step-panel=identity] [data-manual-proxy-save]'
    refused(REC, lambda: page.click(first), lambda: visible_alert('#recipeCreateModal'))
    assert js('()=>RecipeEditor.editId') == ''
    page.click(first)
    reload()
    assert [x['name'] for x in data(REC)].count('Soupe') == 1

    # Recette : duplication, suppression, photo.
    refused(REC, lambda: js('()=>RecipeEditor.duplicateById("r1")'), alerted)
    refused(REC, lambda: js('()=>RecipeEditor.deleteById("r1")'), alerted)
    def recipe_photo():
        js('()=>{HTMLInputElement.prototype.click=function(){};NutriApp.ui.openThumbImportForRecipe("r1")}')
        page.set_input_files('#thumbFileInput', photo)
        page.wait_for_timeout(200)
    refused(REC, recipe_photo, alerted)
    recipe_photo()
    assert js('()=>NutriStore.getRecipeById("r1").thumbDataUrl').startswith('data:image/png')

    # Conversion recette -> ingrédient.
    reset('recipes')
    js('()=>{NutriApp.ui.openKebabPopoverForRecipe("r1",document.body);document.querySelector("#kebabPopover [data-act=convert-ingredient]").click()}')
    page.fill('#recipeConvertIngredientName', 'Bol converti')
    refused(ING, lambda: page.click('#btnRecipeConvertConfirm'), lambda: visible_alert('#recipeConvertOverlay'))
    assert page.input_value('#recipeConvertIngredientName') == 'Bol converti'
    shot('conversion')
    page.click('#btnRecipeConvertConfirm')
    page.wait_for_selector('#recipeConvertOverlay', state='hidden')
    reload()
    assert [x['name'] for x in data(ING)].count('Bol converti') == 1

    # Suppression de catégorie : elle reste tant que les recettes n'ont pas pu être déplacées.
    js('()=>RecipeEditor.openById("r1")')
    drop = lambda: js('()=>document.getElementById("btnDeleteRecipeCategory").click()')
    refused(REC, drop, lambda: visible_alert('#recipeCreateModal'))
    assert len(data(CATS)) == 1 and data(REC)[0]['categoryId'] == 'user_test'
    drop()
    assert len(data(CATS)) == 0 and data(REC)[0]['categoryId'] == 'autre'

    # Quota réel du navigateur, sans simulation.
    reset('ingredients')
    js('''()=>{let n=1<<20,i=0;while(n>0){try{localStorage.setItem('qa_fill_'+i,'x'.repeat(n));i++}catch(_){n=n>>1}}}''')
    before = raw(ING)
    js('()=>NutriAppOpenCreate({name:"Hors quota",kcal:10})')
    page.click(save)
    visible_alert('#createModal')
    assert raw(ING) == before
    js('()=>Object.keys(localStorage).filter(k=>k.startsWith("qa_fill_")).forEach(k=>localStorage.removeItem(k))')
    page.click(save)
    reload()
    assert 'Hors quota' in [x['name'] for x in data(ING)]
    assert not errors, errors
    ctx.close()
    print(w, 'OK')

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Static, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    print('Chromium', browser.version)
    for size in ((360, 740), (390, 844), (768, 1024), (1024, 800), (1440, 900)):
        run(browser, *size)
    browser.close()
server.shutdown()

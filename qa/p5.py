"""Passe v18.1.8 (constat Y) : bibliothèque d'ingrédients ou de recettes illisible, dans Chromium.
Profils jetables (un contexte neuf par cas), données fictives. Variables facultatives : CHROMIUM, QA_CAPTURE=1."""
import base64, functools, http.server, json, os, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
ING, REC, MEALS = 'nutriapp.ingredients.v2', 'nutriapp.recipes.v2', 'nutriapp.meals.v2'
V1 = {ING: 'nutriapp.ingredients.v1', REC: 'nutriapp.recipes.v1'}
LABEL = {ING: 'Ingrédients', REC: 'Recettes'}
SLUG = {ING: 'ingredients', REC: 'recettes'}
PAGE = {ING: ('ingredients', '#pageIngredients'), REC: ('recipes', '#pageRecipes')}
REFUS = 'Enregistrement refusé'

def png(n):
    """Quatre images distinctes (contenu différent, donc identifiants IndexedDB différents)."""
    return 'data:image/png;base64,' + base64.b64encode(b'\x89PNG fictif ' + bytes([n]) * 40).decode()

def ing(i, name, thumb=''):
    return dict(id=i, name=name, categoryId='cereales_feculents', kcal=389, p=17, carbs=66, fat=7, allowedUnits=['g'], defaultUnit='g', note='fictif', thumb=thumb)
def rec(i, name, thumb=''):
    return dict(id=i, name=name, categoryId='autre', tags='qa', parts=2, cookedWeight=300, prepTime='5 min', prep='Mélanger', thumbDataUrl=thumb,
                rows=[dict(ingredientId='i1', ingredientName='Avoine', categoryId='cereales_feculents', qty=100, unit='g')])

SEED = {ING: json.dumps([ing('i1', 'Avoine', png(1)), ing('i2', 'Riz', png(2))]),
        REC: json.dumps([rec('r1', 'Bol', png(3)), rec('r2', 'Soupe', png(4))])}
BACKUP = dict(meta=dict(app='NutriApp', schema='backup.v3'), ingredients=[ing('b1', 'Lentilles', png(5))], recipes=[rec('b2', 'Dahl')], menus=[])
PACK = dict(meta=dict(schema='exchange.v1'), payload=dict(ingredients=[ing('p1', 'Carte reçue')], recipes=[], menus=[]))

class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

HOOK = '''()=>{window.__ev={ing:0,rec:0};NutriStore.subscribe('ingredients:changed',()=>__ev.ing++);NutriStore.subscribe('recipes:changed',()=>__ev.rec++)}'''
IDB = '''()=>new Promise((res,rej)=>{const r=indexedDB.open('nutriapp-images',1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('images')};
 r.onsuccess=()=>{const q=r.result.transaction('images').objectStore('images').count();q.onsuccess=()=>{r.result.close();res(q.result)};q.onerror=()=>rej(q.error)};
 r.onerror=()=>rej(r.error)})'''

def bad_value(kind, stored):
    if kind == 'tronque':
        cut = stored.index('nutriimg:', stored.index('nutriimg:') + 1) - 12
        assert stored[:cut].count('nutriimg:') == 1          # une référence sur deux est perdue du texte
        return stored[:cut]
    return {'objet': '{"a":1}', 'null': 'null'}[kind]

class Case:
    def __init__(self, browser, w, h):
        self.w, self.h = w, h
        self.ctx = browser.new_context(viewport=dict(width=w, height=h), service_workers='block', accept_downloads=True)
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(8000)
        self.errors, self.dialogs = [], []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('dialog', lambda d: (self.dialogs.append(d.message), d.accept()))
        self.js = self.page.evaluate
        self.base = 'http://127.0.0.1:%d/' % server.server_port
    def blank(self):
        self.page.goto(self.base + 'manifest.webmanifest')       # même origine, sans le module d'images
    def put(self, values, clear=False):
        self.blank()
        self.js('([o,c])=>{if(c)localStorage.clear();for(const k in o)localStorage.setItem(k,o[k])}', [values, clear])
    def open(self, name='ingredients'):
        self.page.goto(self.base + 'index.html#' + name)
        self.ready()
    def ready(self):
        self.page.wait_for_function('window.NutriImageStore?.ready && window.NutriMenus && window.RecipeEditor && window.NutriAppExchange')
        self.page.wait_for_timeout(250)
        self.js(HOOK)
        self.dialogs.clear()
    def reload(self):
        self.page.reload()
        self.ready()
    def raw(self, key):
        return self.js('k=>localStorage.getItem(k)', key)
    def images(self):
        return self.js(IDB)
    def wait_images(self, n):
        """Sondage côté Python : wait_for_function ne sait pas attendre un prédicat asynchrone (corrigé en v18.1.9)."""
        for _ in range(60):
            if self.images() == n:
                return
            self.page.wait_for_timeout(200)
        raise AssertionError(('images', n, self.images()))
    def banner(self, key):
        return self.page.locator(PAGE[key][1] + ' [role=alert]')
    def visible(self, scope, text):
        loc = self.page.locator(scope + ' [role=alert]')
        box = loc.bounding_box()
        assert box and box['y'] >= 0 and box['y'] + box['height'] <= self.h, (scope, box)
        assert text in loc.inner_text(), loc.inner_text()
        top = self.js('([x,y])=>!!document.elementFromPoint(x,y)?.closest("[role=alert]")', [box['x'] + box['width'] / 2, box['y'] + box['height'] / 2])
        assert top, 'message masqué'
    def shot(self, label):
        if os.getenv('QA_CAPTURE') and self.w in (360, 1440):
            self.page.wait_for_timeout(250)
            self.page.screenshot(path=str(root / 'qa' / f'illisible-{label}-{self.w}.jpg'), type='jpeg', quality=85)
    def create_ingredient(self, name):
        self.js('n=>NutriAppOpenCreate({name:n,kcal:63,p:11,carbs:3.6,fat:0.2,note:"étiquette"})', name)
        self.page.click('#panelManual [data-manual-step=identity]')
        self.page.click('#panelManual [data-manual-step-panel=identity] [data-manual-proxy-save]')
    def create_recipe(self, name):
        self.page.click('#btnOpenCreateRecipe')
        self.page.fill('#recipeName', name)
        self.page.click('#recipePanelManual [data-manual-step-panel=identity] [data-manual-proxy-save]')
    def close(self):
        assert not self.errors, self.errors
        self.ctx.close()

def unreadable(browser, w, h, key, kind):
    c = Case(browser, w, h)
    js, page = c.js, c.page
    other = REC if key == ING else ING
    # Bibliothèque normale avec 4 photos, puis valeur illisible posée hors de l'application.
    c.put(SEED, clear=True)
    c.open()
    c.wait_images(4)
    c.blank()
    bad = bad_value(kind, c.raw(key))
    v1 = json.dumps([ing('v1', 'Ancien v1')] if key == ING else [rec('v1', 'Ancienne v1')])
    c.put({key: bad, V1[key]: v1})

    # Démarrage, attente de 4 s : valeur brute et images inchangées, avertissement visible.
    c.open(PAGE[key][0])
    page.wait_for_timeout(4000)
    other_before = c.raw(other)                 # lu dans l'application : photos réinsérées
    assert c.raw(key) == bad and c.raw(V1[key]) == v1
    assert c.images() == 4, c.images()
    assert js('k=>NutriStorage.libraryState(k)', key) == 'unreadable' and js('k=>NutriStorage.libraryState(k)', other) == 'ok'
    c.visible(PAGE[key][1], 'Bibliothèque ' + LABEL[key] + ' illisible')
    assert c.banner(other).count() == 0
    c.shot(f'demarrage-{SLUG[key]}')

    # Tentative d'enregistrement : refus visible, saisie intacte, aucun événement.
    if key == ING:
        c.create_ingredient('Skyr')
        c.visible('#createModal', REFUS)
        assert 'ingrédients' in page.inner_text('#createModal [role=alert]')
        assert page.input_value('#ingName') == 'Skyr' and page.input_value('#ingKcal') == '63'
        assert page.is_visible('#createOverlay') and page.locator('#ingGrid .card').count() == 0
    else:
        c.create_recipe('Tarte')
        c.visible('#recipeCreateModal', REFUS)
        assert 'recettes' in page.inner_text('#recipeCreateModal [role=alert]')
        assert page.input_value('#recipeName') == 'Tarte' and js('()=>RecipeEditor.editId') == ''
        assert page.is_visible('#recipeCreateOverlay')
    c.shot(f'refus-{SLUG[key]}')
    assert js('()=>NutriStore.%s([])' % ('setIngredients' if key == ING else 'setRecipes')) is False
    assert js('()=>[__ev.ing,__ev.rec]')[0 if key == ING else 1] == 0
    assert c.raw(key) == bad

    # Export, fusion, restauration sans option, réception de cartes, transaction directe : tout est refusé.
    assert 'Export refusé' in js('()=>{try{NutriAppData.exportAll();return "exporté"}catch(e){return e.message}}')
    for call in ('d=>NutriAppData.importAll(d,{mode:"merge"})', 'd=>NutriAppData.importAll(d)', 'd=>NutriAppData.commitStorageSnapshot(d)'):
        out = js(call, BACKUP)
        assert out['ok'] is False and 'illisible' in out['error'], out
    out = js('p=>NutriAppExchange.importPack(p,{mode:"add_copy"})', PACK)
    assert out['ok'] is False and 'illisible' in out['error'], out
    assert c.raw(key) == bad and c.raw(other) == other_before and c.raw(MEALS) is None

    # L'autre bibliothèque reste utilisable ; son enregistrement ne déclenche aucune suppression d'image.
    c.reload()
    if key == ING:
        js('()=>{location.hash="recipes"}')
        page.wait_for_timeout(200)
        c.create_recipe('Autre recette')
        page.wait_for_selector('#recipeCreateOverlay', state='hidden')
    else:
        js('()=>{location.hash="ingredients"}')
        page.wait_for_timeout(200)
        c.create_ingredient('Autre ingrédient')
        page.wait_for_selector('#createOverlay', state='hidden')
    assert len(json.loads(c.raw(other))) == 3
    assert js('()=>[__ev.ing,__ev.rec]')[1 if key == ING else 0] >= 1
    page.wait_for_timeout(3000)
    assert c.images() == 4, c.images()
    assert c.raw(key) == bad

    # Fenêtre de sauvegarde : export refusé à l'écran.
    js('()=>document.getElementById("btnOpenBackup").click()')
    page.click('#btnIngJsonExport')
    assert 'Export refusé' in page.inner_text('#ingJsonModalStatus') and LABEL[key] in page.inner_text('#ingJsonModalStatus')
    assert page.input_value('#ingJsonBox') == ''
    c.shot(f'export-{SLUG[key]}')

    # Rechargement, puis second démarrage avec la v1 présente : la v2 n'est pas remplacée.
    c.reload()
    c.reload()
    page.wait_for_timeout(2500)
    assert c.raw(key) == bad and c.raw(V1[key]) == v1 and c.images() == 4
    assert c.banner(key).count() == 1

    # Restauration complète : 1er clic, copie brute téléchargée et rien d'écrit ; 2e clic, confirmation puis remplacement.
    js('()=>document.getElementById("btnOpenBackup").click()')
    page.fill('#ingJsonBox', json.dumps(BACKUP))
    page.click('#btnIngJsonValidate')
    with page.expect_download() as got:
        page.click('#btnIngJsonApply')
    assert Path(got.value.path()).read_text(encoding='utf-8') == bad
    assert 'illisible' in got.value.suggested_filename
    assert c.raw(key) == bad and not c.dialogs
    assert 'Rien n’a été écrit' in page.inner_text('#ingJsonModalStatus')
    c.shot(f'copie-{SLUG[key]}')
    page.click('#btnIngJsonApply')
    # v18.1.9 : l'import attend d'abord la confirmation des photos, il n'est plus terminé au retour du clic.
    page.wait_for_function('()=>document.getElementById("ingJsonModalStatus").textContent.startsWith("Import appliqué")')
    assert len(c.dialogs) == 1 and 'illisible' in c.dialogs[0]
    assert [x['name'] for x in json.loads(c.raw(ING))] == ['Lentilles'] and [x['name'] for x in json.loads(c.raw(REC))] == ['Dahl']
    assert c.banner(key).count() == 0
    c.wait_images(1)      # le nettoyage a repris
    c.reload()
    assert js('()=>NutriAppData.exportAll().ingredients[0].thumb') == png(5)
    c.close()
    print(w, LABEL[key], kind, 'OK')

def regression(browser, w, h):
    # Première ouverture sans données.
    c = Case(browser, w, h)
    c.put({}, clear=True)
    c.open()
    assert c.raw(ING) == '[]' and c.raw(REC) is None
    assert c.page.locator('[id^=libraryUnreadable_]').count() == 0
    c.create_ingredient('Premier')
    c.page.wait_for_selector('#createOverlay', state='hidden')
    assert [x['name'] for x in json.loads(c.raw(ING))] == ['Premier']
    c.close()
    # Chaîne vide, puis tableau vide : traités comme une bibliothèque vide, enregistrement possible.
    for empty in ('', '[]'):
        c = Case(browser, w, h)
        c.put({ING: empty, REC: empty}, clear=True)
        c.open('recipes')
        # Au démarrage, la clé ingrédients vide ou absente est réécrite en [] (comportement v18.1.7 conservé).
        assert c.js('()=>[NutriStorage.libraryState("%s"),NutriStorage.libraryState("%s")]' % (ING, REC)) == ['ok', 'absent' if empty == '' else 'ok']
        assert c.page.locator('[id^=libraryUnreadable_]').count() == 0
        c.create_recipe('Première')
        c.page.wait_for_selector('#recipeCreateOverlay', state='hidden')
        assert [x['name'] for x in json.loads(c.raw(REC))] == ['Première']
        assert c.js('()=>NutriStore.setIngredients([{id:"x",name:"X"}])') is True
        c.close()
    # Bibliothèque normale : affichage, export, nettoyage des images toujours actif.
    c = Case(browser, w, h)
    c.put(SEED, clear=True)
    c.open()
    c.wait_images(4)
    assert c.page.locator('#ingGrid .card').count() == 2 and c.page.locator('[id^=libraryUnreadable_]').count() == 0
    out = c.js('()=>NutriAppData.exportAll()')
    assert [len(out[k]) for k in ('ingredients', 'recipes')] == [2, 2] and out['ingredients'][0]['thumb'] == png(1)
    c.js('()=>document.getElementById("btnOpenBackup").click()')
    c.page.click('#btnIngJsonExport')
    assert 'Export généré' in c.page.inner_text('#ingJsonModalStatus')
    assert c.js('()=>NutriStore.setIngredients(NutriStore.getIngredients().map(x=>Object.assign({},x,{thumb:""})))') is True
    c.wait_images(2)      # 2 photos d'ingrédients retirées, 2 de recettes gardées
    c.close()
    # Migration v1 vers v2, ingrédients et recettes.
    c = Case(browser, w, h)
    old_rec = json.dumps([rec('o2', 'Vieille recette')])
    c.put({V1[ING]: json.dumps([ing('o1', 'Vieil ingrédient')]), V1[REC]: old_rec}, clear=True)
    c.open()
    assert [x['name'] for x in json.loads(c.raw(ING))] == ['Vieil ingrédient']
    assert c.raw(REC) == old_rec and c.raw(V1[REC]) == old_rec
    assert c.page.locator('#ingGrid .card').count() == 1
    c.close()
    print(w, 'non-régression OK')

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Static, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    print('Chromium', browser.version)
    only = os.getenv('QA_SIZES')
    for size in ((360, 740), (390, 844), (768, 1024), (1024, 800), (1440, 900)):
        if only and str(size[0]) not in only.split(','):
            continue
        for key in (ING, REC):
            for kind in ('tronque', 'objet', 'null'):
                unreadable(browser, *size, key, kind)
        regression(browser, *size)
    browser.close()
server.shutdown()

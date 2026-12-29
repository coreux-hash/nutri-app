"""Passe v18.1.9 (constat D) : persistance des images, dans Chromium avec le vrai IndexedDB.
L'échec est provoqué en annulant la transaction juste après put (clé témoin qa.abort).
Profils jetables (un contexte neuf par scénario), données fictives. Variables facultatives : CHROMIUM, QA_CAPTURE=1, QA_SIZES."""
import base64, functools, http.server, json, os, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
ING, REC, MEALS = 'nutriapp.ingredients.v2', 'nutriapp.recipes.v2', 'nutriapp.meals.v2'

def png_bytes(n):
    return b'\x89PNG fictif ' + bytes([n]) * 60
def png(n):
    return 'data:image/png;base64,' + base64.b64encode(png_bytes(n)).decode()
def photo(n):
    return dict(name=f'p{n}.png', mimeType='image/png', buffer=png_bytes(n))
def ing(i, name, thumb=''):
    return dict(id=i, name=name, categoryId='cereales_feculents', kcal=389, p=17, carbs=66, fat=7, allowedUnits=['g'], defaultUnit='g', note='fictif', thumb=thumb)
def rec(i, name, thumb=''):
    return dict(id=i, name=name, categoryId='autre', tags='qa', parts=2, cookedWeight=300, prepTime='5 min', prep='Mélanger', thumbDataUrl=thumb,
                rows=[dict(ingredientId='i1', ingredientName='Avoine', categoryId='cereales_feculents', qty=100, unit='g')])
def backup(a, b):
    return dict(meta=dict(app='NutriApp', schema='backup.v3'), ingredients=[ing('b1', 'Lentilles', png(a)), ing('b3', 'Pois', png(a))],
                recipes=[rec('b2', 'Dahl', png(b))], menus=[])

SEED = {ING: json.dumps([ing('i1', 'Avoine'), ing('i2', 'Riz')]), REC: json.dumps([rec('r1', 'Bol')])}

class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

# Avant les scripts de la page : lecture brute conservée, transaction annulée sur demande.
INIT = '''(()=>{window.__rawGet=Storage.prototype.getItem;
 const put=IDBObjectStore.prototype.put;
 IDBObjectStore.prototype.put=function(v,k){const r=put.call(this,v,k);
  if(window.__rawGet.call(localStorage,'qa.abort')==='1'){try{this.transaction.abort()}catch(_){}}return r}})()'''
NO_IDB = '''(()=>{window.__rawGet=Storage.prototype.getItem;Object.defineProperty(window,'indexedDB',{value:undefined,configurable:true})})()'''
IDB_KEYS = '''()=>new Promise((res,rej)=>{const r=indexedDB.open('nutriapp-images',1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('images')};
 r.onsuccess=()=>{const q=r.result.transaction('images').objectStore('images').getAllKeys();q.onsuccess=()=>{r.result.close();res(q.result.map(String))};q.onerror=()=>rej(q.error)};
 r.onerror=()=>rej(r.error)})'''
STATE = '''async()=>{const keys=(%s);const have=new Set(await keys());const out={images:have.size,orphans:0,inline:{},refs:{}};
 for(const k of ['nutriapp.ingredients.v2','nutriapp.recipes.v2']){const raw=window.__rawGet.call(localStorage,k)||'';
  const refs=[...raw.matchAll(/"nutriimg:([A-Za-z0-9_]+)"/g)].map(m=>m[1]);
  out.refs[k]=refs.length;out.inline[k]=(raw.match(/"data:image\\//g)||[]).length;out.orphans+=refs.filter(id=>!have.has(id)).length}
 return out}''' % IDB_KEYS
RAW3 = '''()=>['nutriapp.ingredients.v2','nutriapp.recipes.v2','nutriapp.meals.v2'].map(k=>window.__rawGet.call(localStorage,k))'''

class Case:
    def __init__(self, browser, w, h, init=INIT):
        self.w, self.h = w, h
        self.ctx = browser.new_context(viewport=dict(width=w, height=h), service_workers='block')
        self.ctx.add_init_script(init)
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(8000)
        self.errors, self.dialogs = [], []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('dialog', lambda d: (self.dialogs.append(d.message), d.accept()))
        self.js = self.page.evaluate
        self.base = 'http://127.0.0.1:%d/' % server.server_port
        self.page.goto(self.base + 'manifest.webmanifest')
        self.js('o=>{localStorage.clear();for(const k in o)localStorage.setItem(k,o[k])}', SEED)
        self.open()
    def open(self, name='ingredients'):
        self.page.goto(self.base + 'index.html#' + name)
        self.ready()
    def ready(self):
        self.page.wait_for_function('window.NutriImageStore?.ready && window.NutriMenus && window.RecipeEditor && window.NutriAppExchange')
        self.page.wait_for_timeout(250)
        self.dialogs.clear()
    def reload(self):
        self.page.reload()
        self.ready()
    def abort(self, on):
        self.js('v=>localStorage.setItem("qa.abort",v)', '1' if on else '0')
    def state(self):
        return self.js(STATE)
    def settled(self, images, inline=0):
        """Attend la fin des écritures : nombre d'images en base et d'images restées en clair.
        Sondage côté Python : wait_for_function ne sait pas attendre un prédicat asynchrone."""
        st = None
        for _ in range(60):
            st = self.state()
            if st['images'] == images and st['inline'][ING] + st['inline'][REC] == inline and st['orphans'] == 0:
                return st
            self.page.wait_for_timeout(200)
        raise AssertionError(('état non atteint', images, inline, st))
    def thumb(self, i):
        return self.js('i=>NutriAppData.findIngredientById(i).thumb', i)
    def rthumb(self, i):
        return self.js('i=>NutriStore.getRecipeById(i).thumbDataUrl', i)
    def ing_photo(self, i, n):
        self.page.set_input_files(f'#ingGrid .card[data-id={i}] .thumbInput', photo(n))
        self.page.wait_for_timeout(250)
    def rec_photo(self, i, n):
        self.js('i=>{HTMLInputElement.prototype.click=function(){};NutriApp.ui.openThumbImportForRecipe(i)}', i)
        self.page.set_input_files('#thumbFileInput', photo(n))
        self.page.wait_for_timeout(250)
    def notice(self, page_sel):
        return self.page.locator(page_sel + ' [id^=imageStoreNotice_]')
    def shot(self, label):
        if os.getenv('QA_CAPTURE') and self.w in (360, 1440):
            self.page.wait_for_timeout(250)
            self.page.screenshot(path=str(root / 'qa' / f'images-{label}-{self.w}.jpg'), type='jpeg', quality=85)
    def restore(self, data, merge=False):
        self.js('()=>document.getElementById("btnOpenBackup").click()')
        self.page.click('#btnModeMerge' if merge else '#btnModeReplace')
        self.page.fill('#ingJsonBox', json.dumps(data))
        self.page.click('#btnIngJsonValidate')
        self.page.click('#btnIngJsonApply')
        self.page.wait_for_function('()=>/^Import (appliqué|non appliqué)/.test(document.getElementById("ingJsonModalStatus").textContent)')
        return self.page.inner_text('#ingJsonModalStatus')
    def receive(self, pack):
        self.js('()=>NutriExchangeUI.open({paste:true})')
        self.page.fill('#exchangeJsonBox', json.dumps(pack))
        self.page.click('#btnExchangeValidate')
        self.page.click('#btnExchangeImport')
        self.page.wait_for_function('()=>/^(Cartes ajoutées|Import non appliqué)/.test(document.getElementById("exchangeStatus").textContent)')
        return self.page.inner_text('#exchangeStatus')
    def close(self):
        assert not self.errors, self.errors
        self.ctx.close()

def photos(browser, w, h):
    """Ajout de photo : cas normal, transaction annulée sur deux images différentes, rechargement immédiat, reprise."""
    c = Case(browser, w, h)
    js, page = c.js, c.page
    c.ing_photo('i1', 1)
    c.settled(1)
    assert c.state()['refs'][ING] == 1 and c.thumb('i1') == png(1)
    assert c.notice('#pageIngredients').count() == 0

    c.abort(True)
    c.ing_photo('i2', 2)
    c.rec_photo('r1', 3)
    page.wait_for_function('()=>NutriImageStore.status().failed')
    st = c.state()
    assert st['orphans'] == 0 and st['images'] == 1, st                    # aucune référence orpheline, ancienne bibliothèque intacte
    assert st['inline'] == {ING: 1, REC: 1} and st['refs'] == {ING: 1, REC: 0}, st
    assert not c.dialogs                                                   # la photo est enregistrée (en clair) : pas de refus
    assert c.thumb('i1') == png(1) and c.thumb('i2') == png(2) and c.rthumb('r1') == png(3)
    box = c.notice('#pageIngredients').bounding_box()
    assert box and 0 <= box['y'] and box['y'] + box['height'] <= h, box
    assert 'échoué' in c.notice('#pageIngredients').inner_text() and '1 photo(s)' in c.notice('#pageIngredients').inner_text()
    c.shot('echec-ingredients')

    # Rechargement immédiat, panne toujours présente : ce qui s'affiche correspond au stockage.
    c.reload()
    st = c.state()
    assert st['orphans'] == 0 and st['images'] == 1 and st['inline'] == {ING: 1, REC: 1}, st
    assert js('()=>NutriImageStore.isActive()') is True
    assert c.thumb('i1') == png(1) and c.thumb('i2') == png(2) and c.rthumb('r1') == png(3)
    assert page.get_attribute('#ingGrid .card[data-id=i2] .thumbPreview', 'src') == png(2)
    assert c.notice('#pageIngredients').count() == 1
    js('()=>{location.hash="recipes"}')
    page.wait_for_timeout(300)
    assert c.notice('#pageRecipes').count() == 1
    c.shot('echec-recettes')
    # Un enregistrement ordinaire pendant la panne ne perd rien.
    assert js('()=>NutriStore.setIngredients(NutriStore.getIngredients().map(x=>x.id==="i1"?Object.assign({},x,{note:"modifié"}):x))') is True
    page.wait_for_timeout(600)
    st = c.state()
    assert st['orphans'] == 0 and st['images'] == 1 and c.thumb('i2') == png(2), st

    # Panne levée : reprise au démarrage suivant, références partout, avertissement retiré.
    c.abort(False)
    c.reload()
    c.settled(3)
    assert c.state()['refs'] == {ING: 2, REC: 1}
    assert c.thumb('i2') == png(2) and c.rthumb('r1') == png(3)
    assert page.locator('[id^=imageStoreNotice_]').count() == 0

    # Rechargement lancé dans la même tâche que l'écriture (onglet fermé en cours de transaction).
    try:
        js('d=>{NutriStore.setIngredients(NutriStore.getIngredients().map(x=>x.id==="i1"?Object.assign({},x,{thumb:d}):x));location.reload()}', png(4))
    except Exception:
        pass
    c.ready()
    assert c.state()['orphans'] == 0 and c.thumb('i1') == png(4)
    c.settled(3)                                                           # png(1) n'est plus référencée : nettoyée, png(4) rangée
    c.close()

def bulk(browser, w, h):
    """Restauration backup.v3, fusion, réception exchange.v1, appel direct : avec images, puis transaction annulée."""
    c = Case(browser, w, h)
    js, page = c.js, c.page
    assert c.restore(backup(5, 6)).startswith('Import appliqué')
    st = c.state()
    assert st['inline'] == {ING: 0, REC: 0} and st['refs'] == {ING: 2, REC: 1} and st['images'] == 2 and st['orphans'] == 0, st
    out = js('()=>NutriAppData.exportAll()')
    assert [x['thumb'] for x in out['ingredients']] == [png(5), png(5)] and out['recipes'][0]['thumbDataUrl'] == png(6)
    page.wait_for_timeout(2600)                                            # passage du nettoyage différé
    assert c.state()['images'] == 2

    # Transaction annulée : restauration puis fusion refusées avant toute écriture.
    c.abort(True)
    before = js(RAW3)
    for merge in (False, True):
        c.dialogs.clear()
        text = c.restore(backup(7, 8), merge=merge)
        assert text.startswith('Import non appliqué') and 'Rien n’a été écrit' in text, text
        st = c.state()
        assert js(RAW3) == before and st['images'] == 2 and st['orphans'] == 0, st
    c.shot('restauration-refusee')
    js('()=>document.getElementById("btnIngJsonClose").click()')

    # Réception d'un paquet de cartes avec photo : refusée pendant la panne, acceptée ensuite.
    pack = js('()=>NutriAppExchange.exportCardPack({type:"recipe",id:"b2"},{title:"Paquet QA"})')
    pack['payload']['recipes'][0]['thumbDataUrl'] = png(9)
    text = c.receive(pack)
    assert text.startswith('Import non appliqué'), text
    assert js(RAW3) == before and c.state()['images'] == 2
    c.abort(False)
    c.reload()
    assert c.restore(backup(7, 8), merge=True).startswith('Import appliqué')
    js('()=>document.getElementById("btnIngJsonClose").click()')
    st = c.state()
    assert st['inline'] == {ING: 0, REC: 0} and st['orphans'] == 0 and st['refs'] == {ING: 2, REC: 1}, st
    c.settled(2)                                                           # b1, b3 et b2 mis à jour : 7 et 8 ; 5 et 6 nettoyées
    assert c.receive(pack).startswith('Cartes ajoutées')
    st = c.state()
    assert st['inline'] == {ING: 0, REC: 0} and st['orphans'] == 0 and st['images'] == 3, st
    assert png(9) in [r['thumbDataUrl'] for r in js('()=>NutriStore.getRecipes()')]

    # Appel direct à importAll, sans enregistrement préalable : images en clair, puis références.
    assert js('d=>NutriAppData.importAll(d).ok', backup(10, 11)) is True
    assert c.state()['orphans'] == 0
    c.settled(2)
    assert c.state()['refs'] == {ING: 2, REC: 1}
    # Image enregistrée d'avance mais pas encore référencée : le nettoyage différé l'épargne.
    js('d=>NutriImageStore.prepare([d])', png(12))
    assert js('()=>NutriStore.setIngredients(NutriStore.getIngredients())') is True
    page.wait_for_timeout(2600)
    assert c.state()['images'] == 3
    c.reload()
    assert c.thumb('b1') == png(10)
    c.close()

def no_idb(browser, w, h):
    """Repli sans IndexedDB : tout reste dans le stockage local, comme avant la v18."""
    c = Case(browser, w, h, init=NO_IDB)
    js, page = c.js, c.page
    assert js('()=>NutriImageStore.isActive()') is False
    c.ing_photo('i1', 1)
    assert c.thumb('i1') == png(1) and png(1) in js('()=>window.__rawGet.call(localStorage,"%s")' % ING)
    assert c.restore(backup(5, 6)).startswith('Import appliqué')
    c.reload()
    out = js('()=>NutriAppData.exportAll()')
    assert out['ingredients'][0]['thumb'] == png(5) and out['recipes'][0]['thumbDataUrl'] == png(6)
    assert 'nutriimg:' not in ''.join(x or '' for x in js(RAW3))
    assert page.locator('[id^=imageStoreNotice_]').count() == 0
    c.close()

def orphan(browser, w, h):
    """Référence héritée sans image (cas produit par les versions précédentes) : signalée, jamais réécrite."""
    c = Case(browser, w, h)
    c.ing_photo('i1', 1)
    c.settled(1)
    c.page.goto(c.base + 'manifest.webmanifest')
    raw = json.dumps([ing('i1', 'Avoine', 'nutriimg:' + c.js(IDB_KEYS)[0]), ing('i2', 'Riz', 'nutriimg:iabsente_000')])
    c.js('([k,v])=>localStorage.setItem(k,v)', [ING, raw])
    c.open()
    c.page.wait_for_timeout(2600)
    text = c.notice('#pageIngredients').inner_text()
    assert '1 photo(s) référencée(s) sont introuvables' in text, text
    box = c.notice('#pageIngredients').bounding_box()
    assert box and 0 <= box['y'] and box['y'] + box['height'] <= h, box
    st = c.state()
    assert st['orphans'] == 1 and st['images'] == 1 and c.thumb('i1') == png(1) and c.thumb('i2') == 'nutriimg:iabsente_000', st
    c.shot('reference-introuvable')
    # Remettre une photo sur la fiche fait disparaître l'avertissement.
    c.ing_photo('i2', 2)
    c.settled(2)
    c.page.wait_for_timeout(2600)
    assert c.notice('#pageIngredients').count() == 0
    c.close()

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Static, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    print('Chromium', browser.version)
    only = os.getenv('QA_SIZES')
    for size in ((360, 740), (390, 844), (768, 1024), (1024, 800), (1440, 900)):
        if only and str(size[0]) not in only.split(','):
            continue
        photos(browser, *size)
        bulk(browser, *size)
        no_idb(browser, *size)
        orphan(browser, *size)
        print(size[0], 'OK')
    browser.close()
server.shutdown()

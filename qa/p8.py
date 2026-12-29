"""Passe v18.1.11 (constat X) : une valeur illisible de nutriapp.meals.v2 n'est plus écrasée par la réception
de cartes, la fusion, l'export, le démarrage ni la migration ; la restauration complète passe par la copie brute.
Chromium, un contexte neuf par profil (stockage local séparé), boutons réels des fenêtres. Données fictives.
Variables facultatives : CHROMIUM, QA_CAPTURE=1, QA_SIZES. Aucune fonction async n'est passée à wait_for_function."""
import functools, http.server, json, os, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
ING, REC, MEALS, CATS, MENUS_V1 = 'nutriapp.ingredients.v2', 'nutriapp.recipes.v2', 'nutriapp.meals.v2', 'nutriapp_recipeCatsCustom_v1', 'nutriapp.menus.v1'
STAMP = '2026-12-01T00:00:00.000Z'

def ing(i, name):
    return dict(id=i, name=name, categoryId='cereales_feculents', kcal=389, p=17, carbs=66, fat=7, allowedUnits=['g'], defaultUnit='g', note='fictif')
def rec(i, name, ing_id='i1', ing_name='Avoine', cat='autre'):
    return dict(id=i, name=name, categoryId=cat, tags='qa', parts=2, cookedWeight=300, prepTime='5 min', prep='Mélanger', thumbDataUrl='',
                rows=[dict(ingredientId=ing_id, ingredientName=ing_name, categoryId='cereales_feculents', qty=100, unit='g')])
def menu(i, title, lines):
    return dict(id=i, title=title, name=title, category='', tags='', objective='', prep='', origin='saved', createdAt=STAMP, updatedAt=STAMP, lines=lines)
def line(i, kind, source, name):
    return dict(id=i, lane='breakfast', kind=kind, sourceId=source, name=name, meta='')

LOCAL_MENU = menu('m9', 'Midi local', [line('l9', 'recipe', 'r9', 'Plat local')])
BAD = {
    'tronque': json.dumps([LOCAL_MENU, menu('m8', 'Soir local', [])])[:-40],
    'objet': json.dumps(LOCAL_MENU),
    'null': 'null',
}
def local(meals=None, **extra):
    out = {ING: json.dumps([ing('i9', 'Riz local')]), REC: json.dumps([rec('r9', 'Plat local', 'i9', 'Riz local')])}
    if meals is not None:
        out[MEALS] = meals
    out.update(extra)
    return out
# Profil A : source du paquet et de la sauvegarde (une catégorie personnalisée pour vérifier qu'elle n'est pas écrite).
A = {ING: json.dumps([ing('i1', 'Avoine')]), REC: json.dumps([rec('ra1', 'Bol A', cat='user_brunch')]),
     MEALS: json.dumps([menu('ma1', 'Matin A', [line('a', 'recipe', 'ra1', 'Bol A'), line('b', 'ingredient', 'i1', 'Avoine')])]),
     CATS: json.dumps([dict(id='user_brunch', label='Brunch', color='#D36F45')])}
WARNING = 'Bibliothèque Menus illisible'
REFUSAL = ('Menus', 'illisible', 'Rien n’a été écrit')

class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

class Profile:
    """Un profil = un contexte Chromium neuf, donc un stockage local séparé."""
    def __init__(self, browser, w, h, data, accept=True):
        self.w, self.h, self.accept = w, h, accept
        self.ctx = browser.new_context(viewport=dict(width=w, height=h), service_workers='block', accept_downloads=True)
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(8000)
        self.errors, self.dialogs, self.downloads = [], [], []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('dialog', lambda d: (self.dialogs.append(d.message), d.accept() if self.accept else d.dismiss()))
        self.page.on('download', self._download)
        self.js = self.page.evaluate
        self.base = 'http://127.0.0.1:%d/' % server.server_port
        self.page.goto(self.base + 'manifest.webmanifest')
        self.js('o=>{localStorage.clear();for(const k in o)localStorage.setItem(k,o[k])}', data)
        self.open('system')
    def _download(self, d):
        self.downloads.append((d.suggested_filename, Path(d.path()).read_text(encoding='utf-8')))
    def open(self, name):
        target = self.base + 'index.html#' + name
        # v18.1.12 : goto vers le même document (seul le hash change, ou adresse identique) ne recharge rien :
        # depuis une page de l'application, un vrai rechargement suit toujours la navigation.
        same_document = self.page.url.split('#')[0] == target.split('#')[0]
        self.page.goto(target)
        if same_document:
            self.page.reload()
        self.page.wait_for_function('window.NutriImageStore?.ready && window.NutriMenus && window.RecipeEditor && window.NutriAppExchange && window.CategoryDomain')
        self.page.wait_for_timeout(250)
    def raw(self, key=MEALS):
        return self.js('k=>localStorage.getItem(k)', key)
    def keys(self):
        return {k: self.raw(k) for k in (ING, REC, MEALS, CATS)}
    def get(self, key):
        raw = self.raw(key)
        return [] if raw is None else json.loads(raw)
    def receive(self, pack):
        """Réception par la fenêtre « Recevoir des cartes » : coller, valider, ajouter."""
        self.js('()=>NutriExchangeUI.open({paste:true})')
        self.page.fill('#exchangeJsonBox', json.dumps(pack))
        self.page.click('#btnExchangeValidate')
        self.page.wait_for_function('()=>!document.getElementById("btnExchangeImport").disabled')
        self.page.click('#btnExchangeImport')
        self.page.wait_for_function('()=>{const t=document.getElementById("exchangeStatus").textContent;return !!t && !/Enregistrement des photos/.test(t)}')
        return self.page.inner_text('#exchangeStatus')
    def open_backup(self, data, merge):
        self.js('()=>document.getElementById("btnOpenBackup").click()')
        self.page.click('#btnModeMerge' if merge else '#btnModeReplace')
        self.page.fill('#ingJsonBox', json.dumps(data))
        self.page.click('#btnIngJsonValidate')
        self.page.wait_for_function('()=>!document.getElementById("btnIngJsonApply").disabled')
    def apply(self):
        self.page.click('#btnIngJsonApply')
        self.page.wait_for_function('()=>{const t=document.getElementById("ingJsonModalStatus").textContent;return !!t && !/^Validation OK|Enregistrement des photos/.test(t)}')
        self.page.wait_for_timeout(150)
        return self.page.inner_text('#ingJsonModalStatus')
    def export(self):
        self.js('()=>document.getElementById("btnOpenBackup").click()')
        self.page.fill('#ingJsonBox', '')
        self.page.click('#btnIngJsonExport')
        self.page.wait_for_function('()=>/^(Export|Erreur)/.test(document.getElementById("ingJsonModalStatus").textContent)')
        return self.page.inner_text('#ingJsonModalStatus'), self.page.input_value('#ingJsonBox'), self.page.inner_text('#backupReport')
    def in_view(self, sel):
        """L'élément est visible, dans la largeur de la fenêtre, sans débordement horizontal."""
        loc = self.page.locator(sel)
        loc.scroll_into_view_if_needed()
        box = loc.bounding_box()
        assert box and box['width'] > 0 and box['x'] >= 0 and box['x'] + box['width'] <= self.w + 1, (sel, box, self.w)
        assert box['y'] >= 0 and box['y'] < self.h, (sel, box, self.h)
    def unobscured(self, sel):
        """Sans défilement de ma part : le bas de l'élément est dans la fenêtre et rien ne le recouvre (pied fixe)."""
        hit = self.js("""s=>{const n=document.querySelector(s),r=n.getBoundingClientRect();
            const top=document.elementFromPoint(r.left+4,r.bottom-3),head=document.elementFromPoint(r.left+4,r.top+3);
            return {ok:n.contains(top)&&n.contains(head),left:r.left,right:r.right,w:innerWidth}}""", sel)
        assert hit['ok'] and hit['left'] >= 0 and hit['right'] <= hit['w'] + 1, (sel, hit)
    def shot(self, label):
        if os.getenv('QA_CAPTURE') and self.w in (360, 1440):
            self.page.screenshot(path=str(root / 'qa' / ('menus-illisibles-%s-%d.jpg' % (label, self.w))), type='jpeg', quality=70)
    def close(self):
        assert not self.errors, self.errors
        self.ctx.close()

def refused(text, opening):
    assert text.startswith(opening), text
    for word in REFUSAL:
        assert word in text, (word, text)
    assert 'Cartes ajoutées' not in text and 'Import appliqué' not in text, text

def run(browser, w, h):
    # ----- Profil A : paquets et sauvegarde produits par l'application -----
    a = Profile(browser, w, h, A)
    pack_menu = a.js('()=>NutriAppExchange.exportCardPack([{type:"menu",id:"ma1"}],{title:"Matin"})')
    pack_recipe = a.js('()=>NutriAppExchange.exportCardPack([{type:"recipe",id:"ra1"}],{title:"Bol"})')
    assert pack_menu['meta']['counts'] == dict(ingredients=1, recipes=1, menus=1) and pack_recipe['meta']['counts']['menus'] == 0
    status, box, _ = a.export()
    assert status.startswith('Export généré'), status
    backup = json.loads(box)
    assert backup['meta']['counts'] == dict(ingredients=1, recipes=1, menus=1) and len(backup['recipeCategories']) == 1
    a.close()

    for label, bad in BAD.items():
        # ----- Démarrage, page Menus, rechargement -----
        b = Profile(browser, w, h, local(bad, **{MENUS_V1: json.dumps([menu('mv1', 'Menu v1', [])])}))
        b.page.wait_for_timeout(2500)   # au-delà du nettoyage différé des images (2 s)
        assert b.raw() == bad, 'démarrage'
        b.open('menus')
        note = b.page.locator('#libraryUnreadable_menus')
        assert note.count() == 1 and note.get_attribute('role') == 'alert'
        text = note.inner_text()
        assert text.startswith(WARNING) and 'Ce n’est pas une bibliothèque vide' in text and 'mode Remplacer' in text, text
        b.in_view('#libraryUnreadable_menus')
        assert b.js('()=>{const n=document.getElementById("libraryUnreadable_menus"),g=document.getElementById("menusLibraryGrid");return n.nextElementSibling===g}')
        assert b.js('()=>document.documentElement.scrollWidth<=window.innerWidth+1'), 'débordement horizontal page Menus'
        b.shot('demarrage-' + label)
        # Les pages Ingrédients et Recettes n'affichent pas d'avertissement : leurs bibliothèques sont lisibles.
        assert b.js('()=>!document.getElementById("libraryUnreadable_ingredients") && !document.getElementById("libraryUnreadable_recettes")')
        # Studio (v18.1.6) inchangé : son propre refus, son propre message, aucune écriture.
        assert b.js('()=>NutriMenus.createMenuShell({title:"Essai QA"})') is None
        assert b.js('()=>NutriMenus.writeErrorMessage()').startswith('Enregistrement refusé : les menus stockés dans ce navigateur sont illisibles.')
        # Archivage et suppression d'ingrédient : toujours bloqués, liens invérifiables.
        assert b.js('()=>NutriArchive.computeUsage().get("i9").unavailable') is True
        assert b.js('()=>NutriAppData.deleteIngredientById("i9")') is False
        b.open('menus')
        assert b.raw() == bad and b.page.locator('#libraryUnreadable_menus').count() == 1, 'rechargement'
        assert json.loads(b.raw(MENUS_V1))[0]['id'] == 'mv1', 'la v1 est conservée'
        b.close()

        # ----- Réception d'un paquet, avec puis sans menu -----
        for name, pack in (('avec', pack_menu), ('sans', pack_recipe)):
            b = Profile(browser, w, h, local(bad))
            before = b.keys()
            status = b.receive(pack)
            refused(status, 'Import non appliqué')
            assert b.keys() == before, 'réception %s menu : une clé a été écrite' % name
            b.unobscured('#exchangeStatus')
            assert not b.page.locator('#exchangePreview .exchangeNotice--ok').count(), 'aucun succès annoncé'
            if name == 'avec':
                b.shot('reception-' + label)
            b.open('menus')
            assert b.raw() == bad and b.keys() == before, 'rechargement après réception'
            b.close()

        # ----- Fusion -----
        b = Profile(browser, w, h, local(bad))
        before = b.keys()
        b.open_backup(backup, merge=True)
        status = b.apply()
        refused(status, 'Fusion refusée')
        assert b.keys() == before and before[CATS] is None, 'fusion : une clé a été écrite'
        assert 'Import refusé' in b.page.inner_text('#backupReport')
        b.in_view('#ingJsonModalStatus')
        b.shot('fusion-' + label)
        assert not b.downloads and not b.dialogs
        b.close()

        # ----- Export -----
        b = Profile(browser, w, h, local(bad))
        before = b.keys()
        status, box, report = b.export()
        assert status.startswith('Export refusé : la bibliothèque Menus stockée dans ce navigateur est illisible.'), status
        assert box.strip() == '' and 'Export refusé' in report, 'aucune sauvegarde produite'
        assert b.keys() == before
        b.in_view('#ingJsonModalStatus')
        b.shot('export-' + label)
        b.close()

        # ----- Restauration complète annulée : copie brute au 1er clic, refus au 2e -----
        b = Profile(browser, w, h, local(bad), accept=False)
        before = b.keys()
        b.open_backup(backup, merge=False)
        status = b.apply()
        assert status.startswith('Rien n’a été écrit. Bibliothèque Menus illisible'), status
        b.page.wait_for_timeout(300)
        assert len(b.downloads) == 1 and b.downloads[0][0].startswith('nutriapp-menus-illisible-') and b.downloads[0][0].endswith('.txt'), b.downloads
        assert b.downloads[0][1] == bad, 'la copie téléchargée est la valeur brute'
        assert b.keys() == before and not b.dialogs
        b.in_view('#ingJsonModalStatus')
        b.shot('copie-' + label)
        status = b.apply()
        assert status == 'Import annulé. Rien n’a été écrit.', status
        assert len(b.dialogs) == 1 and b.dialogs[0].startswith('Bibliothèque Menus illisible.') and 'menus' in b.dialogs[0], b.dialogs
        assert b.keys() == before and len(b.downloads) == 1
        b.open('menus')
        assert b.raw() == bad and b.page.locator('#libraryUnreadable_menus').count() == 1
        b.close()

        # ----- Restauration complète acceptée -----
        b = Profile(browser, w, h, local(bad))
        b.open_backup(backup, merge=False)
        assert b.apply().startswith('Rien n’a été écrit.')
        b.page.wait_for_timeout(300)
        status = b.apply()
        assert status.startswith('Import appliqué. Ingrédients: 1 · Recettes: 1 · Menus: 1'), status
        assert len(b.dialogs) == 1 and len(b.downloads) == 1
        assert [m['id'] for m in b.get(MEALS)] == ['ma1'] and [i['id'] for i in b.get(ING)] == ['i1'] and [r['id'] for r in b.get(REC)] == ['ra1']
        b.page.click('#btnBackupClose')
        b.open('menus')
        assert b.page.locator('#libraryUnreadable_menus').count() == 0, 'avertissement retiré après la restauration'
        assert b.page.inner_text('#menuCount').strip().startswith('1')
        status, box, _ = b.export()
        assert status.startswith('Export généré') and json.loads(box)['meta']['counts']['menus'] == 1
        b.close()

    # ----- Non-régression -----
    for label, value in (('absente', None), ('vide', ''), ('tableau', '[]')):
        b = Profile(browser, w, h, local(value))
        b.open('menus')
        assert b.page.locator('#libraryUnreadable_menus').count() == 0, label
        b.open('system')
        assert b.receive(pack_menu) == 'Cartes ajoutées : 1 ingrédient(s), 1 recette(s), 1 menu(s).'
        assert len(b.get(MEALS)) == 1 and len(b.get(ING)) == 2 and len(b.get(REC)) == 2
        b.close()
    # Menus normaux : copie ajoutée, export complet, paquet sans menu sans effet sur les menus.
    b = Profile(browser, w, h, local(json.dumps([LOCAL_MENU])))
    assert b.receive(pack_menu).startswith('Cartes ajoutées')
    assert sorted(m['title'] for m in b.get(MEALS)) == ['Matin A', 'Midi local']
    b.page.click('#btnExchangeClose')
    assert b.receive(pack_recipe).startswith('Cartes ajoutées : 1 ingrédient(s), 1 recette(s), 0 menu(s).')
    assert len(b.get(MEALS)) == 2
    b.page.click('#btnExchangeClose')
    status, box, _ = b.export()
    assert status.startswith('Export généré') and json.loads(box)['meta']['counts']['menus'] == 2
    b.close()
    # Paquet menu reçu dans un profil vide.
    b = Profile(browser, w, h, {})
    assert b.receive(pack_menu).startswith('Cartes ajoutées : 1 ingrédient(s), 1 recette(s), 1 menu(s).')
    received = b.get(MEALS)[0]
    assert received['lines'][0]['sourceId'] == b.get(REC)[0]['id'] and received['lines'][1]['sourceId'] == b.get(ING)[0]['id']
    b.open('menus')
    assert b.page.inner_text('#menuCount').strip().startswith('1')
    b.close()
    # Migration v1 vers v2 : clé absente.
    v1 = json.dumps([menu('mv1', 'Menu v1', [])])
    b = Profile(browser, w, h, local(None, **{MENUS_V1: v1}))
    assert b.raw() == v1 and b.raw(MENUS_V1) == v1
    b.close()
    # Fusion avec réaffectation des liens directs d'ingrédients (constat G), restauration ordinaire ensuite.
    b = Profile(browser, w, h, {ING: json.dumps([ing('local', 'Avoine')]), REC: '[]',
                                MEALS: json.dumps([menu('m9', 'Midi local', [line('l9', 'ingredient', 'local', 'Avoine')])])})
    b.open_backup(backup, merge=True)
    assert b.apply().startswith('Import appliqué'), 'fusion'
    menus = {m['id']: m for m in b.get(MEALS)}
    assert set(menus) == {'ma1', 'm9'} and menus['ma1']['lines'][1]['sourceId'] == 'local' and len(b.get(ING)) == 1
    b.page.click('#btnBackupClose')
    b.open_backup(backup, merge=False)
    assert b.apply().startswith('Import appliqué') and [m['id'] for m in b.get(MEALS)] == ['ma1'] and not b.downloads
    b.close()

sizes = [(360, 740), (390, 844), (768, 1024), (1024, 800), (1440, 900)]
if os.getenv('QA_SIZES'):
    keep = set(int(x) for x in os.environ['QA_SIZES'].split(','))
    sizes = [s for s in sizes if s[0] in keep]
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Static, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    opts = dict(headless=True)
    if os.getenv('CHROMIUM'):
        opts['executable_path'] = os.environ['CHROMIUM']
    browser = pw.chromium.launch(**opts)
    for w, h in sizes:
        run(browser, w, h)
        print('p8 OK %dx%d' % (w, h))
    browser.close()
server.shutdown()
print('p8 : menus illisibles jamais réécrits, refus affichés, restauration par copie brute — OK')

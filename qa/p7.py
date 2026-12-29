"""Passe v18.1.10 (constat O) : portabilité des catégories personnalisées de recettes, dans Chromium.
Deux profils distincts (un contexte neuf par profil) : export depuis A par la fenêtre de sauvegarde,
restauration puis fusion dans B, avec et sans conflit, ancien fichier sans bloc, paquet de cartes.
Données fictives. Variables facultatives : CHROMIUM, QA_CAPTURE=1, QA_SIZES."""
import functools, http.server, json, os, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
ING, REC, MEALS, CATS = 'nutriapp.ingredients.v2', 'nutriapp.recipes.v2', 'nutriapp.meals.v2', 'nutriapp_recipeCatsCustom_v1'

def ing(i, name):
    return dict(id=i, name=name, categoryId='cereales_feculents', kcal=389, p=17, carbs=66, fat=7, allowedUnits=['g'], defaultUnit='g', note='fictif')
def rec(i, name, cat):
    return dict(id=i, name=name, categoryId=cat, tags='qa', parts=2, cookedWeight=300, prepTime='5 min', prep='Mélanger', thumbDataUrl='',
                rows=[dict(ingredientId='i1', ingredientName='Avoine', categoryId='cereales_feculents', qty=100, unit='g')])
def cat(i, label, color):
    return dict(id=i, label=label, color=color)
def seed(recipes, cats=None):
    out = {ING: json.dumps([ing('i1', 'Avoine')]), REC: json.dumps(recipes), MEALS: '[]'}
    if cats is not None:
        out[CATS] = json.dumps(cats)
    return out

A_CATS = [cat('user_brunch', 'Brunch', '#D36F45'), cat('user_repas_du_soir', 'Repas du soir', '#3EA2C7')]
A = seed([rec('ra1', 'Bol A', 'user_brunch'), rec('ra2', 'Dahl A', 'user_repas_du_soir')], A_CATS)

class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

class Profile:
    """Un profil = un contexte Chromium neuf, donc un stockage local séparé."""
    def __init__(self, browser, w, h, data):
        self.w = w
        self.ctx = browser.new_context(viewport=dict(width=w, height=h), service_workers='block')
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(8000)
        self.errors, self.dialogs = [], []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('dialog', lambda d: (self.dialogs.append(d.message), d.accept()))
        self.js = self.page.evaluate
        self.base = 'http://127.0.0.1:%d/' % server.server_port
        self.page.goto(self.base + 'manifest.webmanifest')
        self.js('o=>{localStorage.clear();for(const k in o)localStorage.setItem(k,o[k])}', data)
        self.open('system')
    def open(self, name):
        self.page.goto(self.base + 'index.html#' + name)
        self.page.wait_for_function('window.NutriImageStore?.ready && window.NutriMenus && window.RecipeEditor && window.NutriAppExchange && window.CategoryDomain')
        self.page.wait_for_timeout(250)
    def get(self, key):
        raw = self.js('k=>localStorage.getItem(k)', key)
        return None if raw is None else json.loads(raw)
    def export(self):
        """Export par la fenêtre de sauvegarde : le fichier est le contenu de #ingJsonBox."""
        self.js('()=>document.getElementById("btnOpenBackup").click()')
        self.page.click('#btnIngJsonExport')
        self.page.wait_for_function('()=>document.getElementById("ingJsonBox").value.includes("backup.v3")')
        data = json.loads(self.page.input_value('#ingJsonBox'))
        self.page.click('#btnBackupClose')
        return data
    def validate(self, data, merge=False):
        self.js('()=>document.getElementById("btnOpenBackup").click()')
        self.page.click('#btnModeMerge' if merge else '#btnModeReplace')
        self.page.fill('#ingJsonBox', json.dumps(data))
        self.page.click('#btnIngJsonValidate')
        self.page.wait_for_function('()=>!document.getElementById("backupReport").classList.contains("hidden")')
        return self.page.inner_text('#backupReport')
    def apply(self):
        self.page.click('#btnIngJsonApply')
        self.page.wait_for_function('()=>/^(Import appliqué|Import non appliqué|Fusion refusée|Restauration non appliquée)/.test(document.getElementById("ingJsonModalStatus").textContent)')
        report = self.page.inner_text('#backupReport')
        assert self.page.inner_text('#ingJsonModalStatus').startswith('Import appliqué'), self.page.inner_text('#ingJsonModalStatus')
        return report
    def visible(self, sel):
        """L'élément est dans la fenêtre visible, sans débordement horizontal."""
        box = self.page.locator(sel).bounding_box()
        assert box and box['x'] >= 0 and box['x'] + box['width'] <= self.w + 1, (sel, box, self.w)
    def shot(self, label):
        if os.getenv('QA_CAPTURE') and self.w in (360, 1440):
            self.page.locator('#backupReport').scroll_into_view_if_needed()
            self.page.wait_for_timeout(250)
            self.page.screenshot(path=str(root / 'qa' / f'categories-{label}-{self.w}.jpg'), type='jpeg', quality=85)
    def close_backup(self):
        self.page.click('#btnBackupClose')
    def recipe_cards(self):
        """Texte et couleur de catégorie de chaque carte de la page Recettes."""
        self.open('recipes')
        self.page.wait_for_function('()=>document.querySelectorAll("#recipeList [data-id], #recipeList article").length>0')
        return self.page.inner_text('#recipeList').lower()  # les libellés sont en capitales par CSS
    def close(self):
        assert not self.errors, self.errors
        self.ctx.close()

def scenario(browser, w, h):
    # Profil A : export.
    a = Profile(browser, w, h, A)
    lead = a.js('()=>{document.getElementById("btnOpenBackup").click();return document.querySelector("#backupOverlay .backupLead").innerText}')
    assert 'sont exportées avec leur nom et leur couleur' in lead, lead
    a.close_backup()
    file = a.export()
    assert file['meta']['schema'] == 'backup.v3' and file['recipeCategories'] == A_CATS, file.get('recipeCategories')
    pack = a.js('()=>NutriAppExchange.exportCardPack([{type:"recipe",id:"ra1"}],{title:"Bol"})')
    a.close()
    old_file = {k: v for k, v in file.items() if k != 'recipeCategories'}

    # B vide, restauration sans conflit.
    b = Profile(browser, w, h, {})
    text = b.validate(file)
    assert 'Catégories personnalisées : 2 dans ce fichier, avec nom et couleur.' in text, text
    b.visible('#backupReport')
    text = b.apply()
    assert '2 ajoutée(s) (« Brunch », « Repas du soir »)' in text, text
    assert b.get(CATS) == A_CATS
    b.close_backup()
    cards = b.recipe_cards()
    assert 'brunch' in cards and 'repas du soir' in cards and 'user_brunch' not in cards, cards
    assert b.js('()=>CategoryDomain.getRecipeCategoryColor("user_brunch")') == '#D36F45'
    b.close()

    # B avec conflit, restauration : le fichier l'emporte, la catégorie propre à B reste.
    local = [cat('user_brunch', 'Brunch du dimanche', '#4E8B43'), cat('user_gouter', 'Goûter', '#9D8DB7')]
    b = Profile(browser, w, h, seed([rec('rb1', 'Tarte B', 'user_gouter')], local))
    text = b.validate(file)
    assert 'autre nom ou une autre couleur (« Brunch du dimanche »)' in text and 'Remplacer applique' in text and 'Fusionner conserve' in text, text
    b.visible('#backupReport')
    b.shot('conflit-validation')
    text = b.apply()
    assert 'mises au nom et à la couleur du fichier : 1 (« Brunch du dimanche » → « Brunch »)' in text, text
    b.shot('conflit-restauration')
    assert b.get(CATS) == [A_CATS[0], local[1], A_CATS[1]], b.get(CATS)
    assert any('Remplacer toute la bibliothèque locale' in d for d in b.dialogs), b.dialogs
    b.close_backup()
    cards = b.recipe_cards()
    assert 'brunch' in cards and 'brunch du dimanche' not in cards, cards
    b.close()

    # B avec conflit, fusion : la catégorie locale est conservée, rien n'est remplacé.
    b = Profile(browser, w, h, seed([rec('rb1', 'Oeufs B', 'user_brunch')], [local[0]]))
    b.validate(file, merge=True)
    text = b.apply()
    assert 'conservée(s) telle(s) que sur cet appareil' in text and '« Brunch du dimanche »' in text, text
    b.shot('conflit-fusion')
    assert b.get(CATS) == [local[0], A_CATS[1]], b.get(CATS)
    assert sorted(r['id'] for r in b.get(REC)) == ['ra1', 'ra2', 'rb1']
    b.close_backup()
    cards = b.recipe_cards()
    assert 'brunch du dimanche' in cards and 'repas du soir' in cards, cards
    b.close()

    # B, même nom sous un autre identifiant, fusion : recettes entrantes rattachées à l'identifiant local.
    b = Profile(browser, w, h, seed([rec('rb1', 'Oeufs B', 'user_matin')], [cat('user_matin', 'brunch', '#4E8B43')]))
    text = b.validate(file, merge=True)
    assert 'dont le nom existe déjà ici sous un autre identifiant (« brunch »)' in text, text
    text = b.apply()
    assert 'rattachées à la catégorie locale de même nom (« brunch »)' in text, text
    assert b.get(CATS) == [cat('user_matin', 'brunch', '#4E8B43'), A_CATS[1]], b.get(CATS)
    assert {r['id']: r['categoryId'] for r in b.get(REC)} == {'rb1': 'user_matin', 'ra1': 'user_matin', 'ra2': 'user_repas_du_soir'}
    b.close_backup()
    b.close()

    # Restauration puis fusion dans le même profil B.
    b = Profile(browser, w, h, seed([rec('rb1', 'Oeufs B', 'user_brunch')], [local[0]]))
    b.validate(file)
    b.apply()
    b.close_backup()
    assert b.get(CATS) == A_CATS
    b.js('()=>CategoryDomain.renameRecipeCategory("user_brunch","Brunch de B")')
    b.validate(file, merge=True)
    text = b.apply()
    assert 'conservée(s) telle(s) que sur cet appareil' in text, text
    assert b.get(CATS)[0] == cat('user_brunch', 'Brunch de B', '#D36F45'), b.get(CATS)
    b.close_backup()
    b.close()

    # Ancien fichier sans bloc : catégories locales jamais écrites, identifiant affiché comme en v18.1.9.
    b = Profile(browser, w, h, seed([rec('rb1', 'Tarte B', 'user_gouter')], [local[1]]))
    before = b.js('k=>localStorage.getItem(k)', CATS)
    text = b.validate(old_file)
    assert 'ce fichier ne contient pas leur nom ni leur couleur (sauvegarde antérieure à la v18.1.10)' in text, text
    b.shot('ancien-fichier')
    b.apply()
    assert b.js('k=>localStorage.getItem(k)', CATS) == before
    b.close_backup()
    cards = b.recipe_cards()
    assert 'user_brunch' in cards, cards
    b.close()

    # Paquet de cartes : contrat inchangé, catégorie inconnue signalée à la réception.
    b = Profile(browser, w, h, {})
    b.js('()=>NutriExchangeUI.open({paste:true})')
    b.page.fill('#exchangeJsonBox', json.dumps(pack))
    b.page.click('#btnExchangeValidate')
    b.page.wait_for_function('()=>/catégorie personnalisée inconnue/.test(document.getElementById("exchangePreview").innerText)')
    text = b.page.inner_text('#exchangePreview')
    assert '1 recette(s) utilisent une catégorie personnalisée inconnue sur cet appareil (user_brunch)' in text, text
    if os.getenv('QA_CAPTURE') and w in (360, 1440):
        b.page.locator('#exchangePreview .exchangeNotice--warn').scroll_into_view_if_needed()
        b.page.wait_for_timeout(250)
        b.page.screenshot(path=str(root / 'qa' / f'categories-paquet-{w}.jpg'), type='jpeg', quality=85)
    b.close()

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Static, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    print('Chromium', browser.version)
    only = os.getenv('QA_SIZES')
    for size in ((360, 740), (390, 844), (768, 1024), (1024, 800), (1440, 900)):
        if only and str(size[0]) not in only.split(','):
            continue
        scenario(browser, *size)
        print(size[0], 'OK')
    browser.close()
server.shutdown()

"""Passe v18.1.12 (constat W) : une entrée non reconnue (non-objet ou tableau) dans une liste lisible des
ingrédients, des recettes ou des menus n'est plus retirée en silence. Règle décidée : option A, seuil S2.
La bibliothèque reste consultable, toute écriture est refusée avec un message, l'export reste permis sans
l'entrée, et la restauration complète (mode Remplacer) la retire après copie brute et confirmation.
Chromium, un contexte neuf par profil (stockage local séparé), boutons réels des fenêtres. Données fictives.
Variables facultatives : CHROMIUM, QA_CAPTURE=1, QA_SIZES, QA_FORMS (ex. null,tableau).
Aucune fonction async n'est passée à wait_for_function."""
import functools, http.server, json, os, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(os.getenv('QA_ROOT') or Path(__file__).resolve().parents[1])
ING, REC, MEALS, CATS = 'nutriapp.ingredients.v2', 'nutriapp.recipes.v2', 'nutriapp.meals.v2', 'nutriapp_recipeCatsCustom_v1'
STAMP = '2026-12-01T00:00:00.000Z'

def ing(i, name):
    return dict(id=i, name=name, categoryId='cereales_feculents', kcal=389, p=17, carbs=66, fat=7, allowedUnits=['g'], defaultUnit='g', note='fictif')
def rec(i, name, ing_id='i9', ing_name='Riz local', cat='autre'):
    return dict(id=i, name=name, categoryId=cat, tags='qa', parts=2, cookedWeight=300, prepTime='5 min', prep='Mélanger', thumbDataUrl='',
                rows=[dict(ingredientId=ing_id, ingredientName=ing_name, categoryId='cereales_feculents', qty=100, unit='g')])
def menu(i, title, lines):
    return dict(id=i, title=title, name=title, category='', tags='', objective='', prep='', origin='saved', createdAt=STAMP, updatedAt=STAMP, lines=lines)
def line(i, kind, source, name):
    return dict(id=i, lane='breakfast', kind=kind, sourceId=source, name=name, meta='')

VALID = {ING: [ing('i9', 'Riz local'), ing('i8', 'Orge locale')],
         REC: [rec('r9', 'Plat local'), rec('r8', 'Soupe locale')],
         MEALS: [menu('m9', 'Midi local', [line('l9', 'recipe', 'r9', 'Plat local')]), menu('m8', 'Soir local', [line('l8', 'ingredient', 'i9', 'Riz local')])]}
# Bibliothèque : libellé, identifiant de l'avertissement, page, ancrage, compteur du hero.
LIBS = {ING: ('Ingrédients', 'ingredients', 'ingredients', 'ingGrid', 'ingCount'),
        REC: ('Recettes', 'recettes', 'recipes', 'recipeList', 'recipeCount'),
        MEALS: ('Menus', 'menus', 'menus', 'menusLibraryGrid', 'menuCount')}
ALL_FORMS = {'null': None, 'texte': 'ancienne fiche', 'nombre': 42, 'tableau': ['x']}   # seuil S2 ; le booléen est couvert par pass20
EXIT = 'Pour en sortir : Échanges, sauvegarde complète, Export, puis mode Remplacer avec ce fichier.'

def rejected(entry):
    return entry is None or not isinstance(entry, dict)
def local(key=None, entry=None):
    """Trois bibliothèques valides ; celle de `key` porte en plus l'entrée testée, entre deux fiches valides."""
    out = {}
    for k, items in VALID.items():
        out[k] = json.dumps([items[0], entry, items[1]] if k == key else items)
    return out

class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

class Profile:
    """Un profil = un contexte Chromium neuf, donc un stockage local séparé."""
    def __init__(self, browser, w, h, data, accept=True, page='system'):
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
        self.open(page)
    def _download(self, d):
        self.downloads.append((d.suggested_filename, Path(d.path()).read_text(encoding='utf-8')))
    def open(self, name):
        target = self.base + 'index.html#' + name
        # goto vers le même document (seul le hash change, ou adresse identique) ne recharge rien :
        # depuis une page de l'application, un vrai rechargement suit toujours la navigation.
        same_document = self.page.url.split('#')[0] == target.split('#')[0]
        self.page.goto(target)
        if same_document:
            self.page.reload()
        self.page.wait_for_function('window.NutriImageStore?.ready && window.NutriMenus && window.RecipeEditor && window.NutriAppExchange && window.CategoryDomain')
        self.page.wait_for_timeout(250)
    def raw(self, key):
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
        loc = self.page.locator(sel).first
        loc.scroll_into_view_if_needed()
        box = loc.bounding_box()
        assert box and box['width'] > 0 and box['x'] >= 0 and box['x'] + box['width'] <= self.w + 1, (sel, box, self.w)
        assert box['y'] >= 0 and box['y'] < self.h, (sel, box, self.h)
    def shown(self, sel):
        """Sans défilement de ma part : l'élément est dans la fenêtre et rien ne le recouvre en son centre."""
        hit = self.js("""s=>{const n=document.querySelector(s),r=n.getBoundingClientRect();
            const top=document.elementFromPoint(r.left+r.width/2,r.top+Math.min(r.height/2,12));
            return {ok:!!top&&(n.contains(top)||top.contains(n)),left:r.left,right:r.right,top:r.top,w:innerWidth,h:innerHeight}}""", sel)
        assert hit['ok'] and hit['left'] >= 0 and hit['right'] <= hit['w'] + 1 and 0 <= hit['top'] < hit['h'], (sel, hit)
    def shot(self, label):
        if os.getenv('QA_CAPTURE') and self.w in (360, 1440):
            self.page.wait_for_timeout(200)
            self.page.screenshot(path=str(root / 'qa' / ('entrees-non-reconnues-%s-%d.jpg' % (label, self.w))), type='jpeg', quality=70)
    def close(self):
        assert not self.errors, self.errors
        self.ctx.close()

def refusal(text, opening, label):
    assert text.startswith(opening), text
    for word in (label, '1 entrée non reconnue', 'Rien n’a été écrit', EXIT):
        assert word in text, (word, text)
    assert 'Cartes ajoutées' not in text and 'Import appliqué' not in text and 'illisible' not in text, text

def save_attempts(b, key, label, tag):
    """Création, enregistrement et suppression d'une AUTRE fiche par l'interface : refus affiché, rien d'écrit."""
    before = b.keys()
    save_text = 'Enregistrement refusé : la bibliothèque %s contient 1 entrée non reconnue.' % label
    def same(step):
        assert b.keys() == before, '%s : une clé a été écrite' % step
    if key == MEALS:
        b.open('menus')
        # Création depuis la fenêtre « Nouveau menu », par ses deux boutons.
        b.page.click('#btnOpenCreateMenu')
        b.page.fill('#menuCreateName', 'Autre menu')
        b.page.click('#btnMenuCreateSaveDraft')
        text = b.page.inner_text('#menuCreateStatus')
        assert text.startswith(save_text) and EXIT in text and 'Ta saisie est conservée' in text, text
        b.in_view('#menuCreateStatus')
        b.page.wait_for_timeout(350)
        assert b.js('()=>!document.getElementById("menuCreateOverlay").classList.contains("hidden")') and b.page.input_value('#menuCreateName') == 'Autre menu'
        b.shot('creation-menu-' + tag)
        b.page.click('#btnMenuCreateJumpStudio')
        assert b.page.inner_text('#menuCreateStatus').startswith(save_text)
        same('création de menu')
        b.page.click('#btnMenuCreateClose')
        # Enregistrement d'un menu existant depuis l'éditeur.
        b.page.click('#menusLibraryGrid .menuLibraryCard[data-menu-id=m8] [data-menu-open-editor]')
        b.page.fill('#mealName', 'Soir modifié')
        b.page.click('#btnSaveMeal')
        text = b.page.inner_text('#menuEditorStatus')
        assert text.startswith(save_text) and 'Ta saisie est conservée dans le studio' in text, text
        assert b.page.input_value('#mealName') == 'Soir modifié'
        b.in_view('#menuEditorStatus')
        same('enregistrement de menu')
        # Suppression depuis la fiche.
        b.open('menus')
        b.page.click('#menusLibraryGrid .menuLibraryCard[data-menu-id=m8] [data-menu-open-detail]')
        b.page.click('#menuDetailBody [data-menu-detail-action=delete]')
        note = b.page.locator('#menuDetailBody .menuDetailStorageError')
        assert note.count() == 1 and note.get_attribute('role') == 'alert' and note.inner_text().startswith(save_text), note.inner_text()
        assert any('Supprimer ce menu' in d for d in b.dialogs)
        b.in_view('#menuDetailBody .menuDetailStorageError')
        b.shot('suppression-menu-' + tag)
        same('suppression de menu')
    elif key == ING:
        b.open('ingredients')
        b.js('()=>NutriAppOpenCreate({name:"Skyr",kcal:63,p:11,carbs:3.6,fat:0.2,note:"étiquette"})')
        b.page.click('#panelManual [data-manual-step=macros]')
        b.page.click('#panelManual [data-manual-step-panel=macros] [data-manual-proxy-save]')
        text = b.page.inner_text('#createModal [role=alert]')
        assert text.startswith(save_text) and EXIT in text, text
        b.shown('#createModal [role=alert]')
        assert b.page.input_value('#ingName') == 'Skyr'
        b.shot('creation-ingredient-' + tag)
        same('création d’ingrédient')
        b.open('ingredients')
        card = '#ingGrid .card[data-id=i8]'
        b.dialogs.clear()
        b.page.click(card + ' .kebabBtn')
        b.page.click(card + ' .kebabMenu button[data-action=duplicate]')
        assert any(save_text in d for d in b.dialogs), b.dialogs
        same('duplication d’ingrédient')
        assert b.js('()=>NutriAppData.deleteIngredientById("i8")') is False
        assert b.js('()=>NutriAppData.deleteIngredientsByIds(["i8"]).ok') is False
        same('suppression d’ingrédient')
    else:
        b.open('recipes')
        b.page.click('#btnOpenCreateRecipe')
        b.page.fill('#recipeName', 'Tarte')
        b.page.click('#recipePanelManual [data-manual-step-panel=identity] [data-manual-proxy-save]')
        text = b.page.inner_text('#recipeCreateModal [role=alert]')
        assert text.startswith(save_text) and EXIT in text, text
        b.shown('#recipeCreateModal [role=alert]')
        assert b.page.input_value('#recipeName') == 'Tarte' and b.js('()=>RecipeEditor.editId') == ''
        b.shot('creation-recette-' + tag)
        same('création de recette')
        b.open('recipes')
        b.dialogs.clear()
        assert b.js('()=>RecipeEditor.duplicateById("r8")') is False
        assert b.js('()=>RecipeEditor.deleteById("r8")') is False
        assert any(save_text in d for d in b.dialogs), b.dialogs
        same('duplication et suppression de recette')

def healthy(browser, w, h):
    """Non-régression sur des bibliothèques saines : statuts, duplication, paquet menu (V), fusion (G), enregistrement."""
    data = local()
    menus = json.loads(data[MEALS]) + [menu('m7', 'Orphelin local', [line('l7', 'recipe', 'r-absente', 'Recette absente')]), menu('m6', 'Vide local', [])]
    data[MEALS] = json.dumps(menus)
    b = Profile(browser, w, h, data, page='menus')
    assert not b.page.locator('[id^=libraryRejected_], [id^=libraryUnreadable_]').count()
    status = b.js('()=>Object.fromEntries([...document.querySelectorAll("#menusLibraryGrid .menuLibraryCard[data-menu-kind=saved]")].map(n=>[n.dataset.menuId,n.dataset.menuStatus]))')
    assert status == dict(m9='complete', m8='complete', m7='missing', m6='draft'), status
    # Duplication depuis la fiche, puis enregistrement de la copie : une fiche de plus, l'original intact.
    b.page.click('#menusLibraryGrid .menuLibraryCard[data-menu-id=m9] [data-menu-open-detail]')
    b.page.click('#menuDetailBody [data-menu-detail-action=duplicate]')
    b.page.click('#btnSaveMeal')
    stored = b.get(MEALS)
    assert len(stored) == 5 and [m for m in stored if m['id'] == 'm9'][0] == [m for m in menus if m['id'] == 'm9'][0] | {'lines': [m for m in stored if m['id'] == 'm9'][0]['lines']}, stored
    assert sum(1 for m in stored if m['lines'] and m['lines'][0]['sourceId'] == 'r9') == 2, 'copie liée à la même recette'
    # Brouillon créé puis supprimé par les boutons.
    b.open('menus')
    b.page.click('#btnOpenCreateMenu'); b.page.fill('#menuCreateName', 'Brouillon QA'); b.page.click('#btnMenuCreateSaveDraft')
    b.page.wait_for_function('()=>document.getElementById("menuCreateOverlay").classList.contains("hidden")')
    draft = [m for m in b.get(MEALS) if m['title'] == 'Brouillon QA']
    assert len(draft) == 1 and len(b.get(MEALS)) == 6
    b.page.click('#menusLibraryGrid .menuLibraryCard[data-menu-id="%s"] [data-menu-open-detail]' % draft[0]['id'])
    b.page.click('#menuDetailBody [data-menu-detail-action=delete]')
    assert len(b.get(MEALS)) == 5
    # Paquet menu (constat V) et sauvegarde complète produits par ce profil.
    pack = b.js('()=>NutriAppExchange.exportCardPack([{type:"menu",id:"m9"}],{title:"Midi"})')
    assert pack['meta']['counts'] == dict(ingredients=1, recipes=1, menus=1)
    status, box, _ = b.export()
    assert status == 'Export généré. Tu peux maintenant le télécharger ou le copier.', status
    backup = json.loads(box)
    assert backup['meta']['counts'] == dict(ingredients=2, recipes=2, menus=5)
    b.close()
    # Réception du paquet menu dans un profil vide.
    c = Profile(browser, w, h, {})
    assert c.receive(pack).startswith('Cartes ajoutées : 1 ingrédient(s), 1 recette(s), 1 menu(s).')
    assert [m['title'] for m in c.get(MEALS)] == ['Midi local'] and c.get(MEALS)[0]['lines'][0]['sourceId'] == c.get(REC)[0]['id']
    c.close()
    # Fusion (constat G) : mêmes noms, autres identifiants ; les références suivent les identifiants locaux.
    other = {ING: json.dumps([ing('ix', 'Riz local')]), REC: json.dumps([rec('rx', 'Plat local', 'ix')]), MEALS: json.dumps([menu('mx', 'Autre midi', [line('lx', 'recipe', 'rx', 'Plat local')])])}
    c = Profile(browser, w, h, other)
    c.open_backup(backup, merge=True)
    assert c.apply().startswith('Import appliqué.')
    # Ingrédient de même nom : un seul reste, et les recettes entrantes pointent vers l'identifiant local.
    assert len(c.get(MEALS)) == 6 and [x['id'] for x in c.get(ING) if x['name'] == 'Riz local'] == ['ix'] and len(c.get(ING)) == 2, c.get(ING)
    rows = {r['id']: r['rows'][0]['ingredientId'] for r in c.get(REC)}
    assert rows == dict(rx='ix', r9='ix', r8='ix'), rows
    c.close()

def run(browser, w, h, forms):
    healthy(browser, w, h)
    # Paquet et sauvegarde venus d'un autre profil.
    a = Profile(browser, w, h, {ING: json.dumps([ing('i1', 'Avoine')]), REC: json.dumps([rec('ra1', 'Bol A', 'i1', 'Avoine', cat='user_brunch')]),
                               MEALS: json.dumps([menu('ma1', 'Matin A', [line('a', 'recipe', 'ra1', 'Bol A')])]),
                               CATS: json.dumps([dict(id='user_brunch', label='Brunch', color='#D36F45')])})
    pack_menu = a.js('()=>NutriAppExchange.exportCardPack([{type:"menu",id:"ma1"}],{title:"Matin"})')
    pack_recipe = a.js('()=>NutriAppExchange.exportCardPack([{type:"recipe",id:"ra1"}],{title:"Bol"})')
    foreign = json.loads(a.export()[1])
    a.close()

    for key, (label, slug, page, anchor, counter) in LIBS.items():
        for form, entry in forms.items():
            tag = '%s-%s' % (slug, form)
            data = local(key, entry)
            ids = [x['id'] for x in VALID[key]]

            # ----- Démarrage, page de la bibliothèque, enregistrements par l'interface -----
            b = Profile(browser, w, h, data, page=page)
            b.page.wait_for_timeout(2500)   # au-delà du nettoyage différé des images (2 s) et de la réécriture au démarrage
            assert b.raw(key) == data[key], '%s : démarrage' % tag
            note = b.page.locator('#libraryRejected_' + slug)
            assert note.count() == 1 and note.get_attribute('role') == 'alert'
            text = note.inner_text()
            assert text.startswith('Bibliothèque %s : 1 entrée non reconnue dans la valeur stockée' % label) and 'Les autres fiches restent consultables' in text and EXIT in text, text
            b.in_view('#libraryRejected_' + slug)
            assert b.js('([n,g])=>document.getElementById(n).nextElementSibling===document.getElementById(g)', ['libraryRejected_' + slug, anchor])
            assert not b.page.locator('[id^=libraryUnreadable_]').count() and b.page.locator('[id^=libraryRejected_]').count() == 1
            assert b.js('()=>document.documentElement.scrollWidth<=window.innerWidth+1'), 'débordement horizontal'
            # Les fiches valides restent consultables, sans fiche fantôme.
            assert b.page.inner_text('#' + counter).split('/')[0].strip() == '2', b.page.inner_text('#' + counter)
            shown = b.js("""k=>k==='nutriapp.meals.v2'?[...document.querySelectorAll('#menusLibraryGrid .menuLibraryCard[data-menu-kind=saved]')].map(n=>n.dataset.menuId)
                :k==='nutriapp.ingredients.v2'?NutriStore.getIngredients().map(x=>x.id):NutriStore.getRecipes().map(x=>x.id)""", key)
            assert sorted(shown) == sorted(ids), shown
            b.shot('demarrage-' + tag)
            # Liens d'archivage : calculés sans erreur malgré l'entrée.
            assert b.js('()=>NutriArchive.computeUsage().get("i9").unavailable') is not True
            save_attempts(b, key, label, tag)
            b.open(page)
            assert b.raw(key) == data[key] and b.page.locator('#libraryRejected_' + slug).count() == 1, 'rechargement'
            b.close()

            # ----- Réception d'un paquet, avec puis sans menu -----
            for name, pack in (('avec', pack_menu), ('sans', pack_recipe)):
                b = Profile(browser, w, h, data)
                before = b.keys()
                status = b.receive(pack)
                refusal(status, 'Import non appliqué', label)
                assert b.keys() == before, 'réception %s menu : une clé a été écrite' % name
                b.shown('#exchangeStatus')
                assert not b.page.locator('#exchangePreview .exchangeNotice--ok').count(), 'aucun succès annoncé'
                if name == 'avec':
                    b.shot('reception-' + tag)
                b.close()

            # ----- Fusion -----
            b = Profile(browser, w, h, data)
            before = b.keys()
            b.open_backup(foreign, merge=True)
            refusal(b.apply(), 'Fusion refusée', label)
            assert b.keys() == before and before[CATS] is None, 'fusion : une clé a été écrite'
            assert 'Import refusé' in b.page.inner_text('#backupReport')
            b.in_view('#ingJsonModalStatus')
            b.shot('fusion-' + tag)
            assert not b.downloads and not b.dialogs
            b.close()

            # ----- Export : permis, sans l'entrée, annoncé -----
            b = Profile(browser, w, h, data)
            before = b.keys()
            status, box, report = b.export()
            notice = 'Attention : 1 entrée non reconnue dans la bibliothèque %s. Ce fichier ne contient que les fiches reconnues' % label
            assert status.startswith('Export généré.') and notice in status and notice in report, (status, report)
            own = json.loads(box)
            assert own['meta']['schema'] == 'backup.v3' and own['meta']['counts'] == dict(ingredients=2, recipes=2, menus=2), own['meta']
            for part in ('ingredients', 'recipes', 'menus'):
                assert not any(rejected(x) for x in own[part]), 'entrée non reconnue dans le fichier'
            assert sorted(x['id'] for x in own[{ING: 'ingredients', REC: 'recipes', MEALS: 'menus'}[key]]) == sorted(ids)
            b.in_view('#ingJsonModalStatus')
            b.shot('export-' + tag)
            b.page.click('#btnIngJsonDownload')
            b.page.wait_for_timeout(300)
            assert len(b.downloads) == 1 and b.downloads[0][0].startswith('nutriapp-backup-')
            sent = json.loads(b.downloads[0][1])
            assert sent == own and 'ancienne fiche' not in b.downloads[0][1]
            # Exports partiels : paquet de cartes et menu.v1.
            cards = b.js('()=>NutriAppExchange.exportCardPack([{type:"menu",id:"m9"},{type:"recipe",id:"r8"},{type:"ingredient",id:"i8"}],{title:"Tout"})')
            assert all(not rejected(x) for part in ('ingredients', 'recipes', 'menus') for x in cards['payload'][part]), cards['payload']
            assert cards['meta']['counts'] == dict(ingredients=2, recipes=2, menus=1), cards['meta']['counts']
            assert b.keys() == before, 'export : une clé a été écrite'
            b.close()

            # ----- Restauration (Remplacer) annulée : copie brute, rien d'écrit -----
            b = Profile(browser, w, h, data, accept=False)
            before = b.keys()
            b.open_backup(own, merge=False)
            status = b.apply()
            title = 'Bibliothèque %s : 1 entrée non reconnue' % label
            assert status.startswith('Rien n’a été écrit. ' + title) and 'clique de nouveau sur Appliquer' in status, status
            assert len(b.downloads) == 1 and not b.dialogs
            name, content = b.downloads[0]
            assert name.startswith('nutriapp-%s-entrees-non-reconnues-' % slug) and name.endswith('.txt') and content == data[key], name
            assert b.keys() == before
            b.in_view('#ingJsonModalStatus')
            b.shot('copie-' + tag)
            status = b.apply()
            assert status == 'Import annulé. Rien n’a été écrit.', status
            assert len(b.dialogs) == 1 and b.dialogs[0].startswith(title) and 'Les entrées non reconnues seront retirées' in b.dialogs[0], b.dialogs
            assert b.keys() == before and len(b.downloads) == 1
            b.close()

            # ----- Restauration acceptée : l'entrée est retirée, vue et confirmée ; l'enregistrement redevient possible -----
            b = Profile(browser, w, h, data)
            b.open_backup(own, merge=False)
            assert b.apply().startswith('Rien n’a été écrit.') and b.raw(key) == data[key]
            status = b.apply()
            assert status.startswith('Import appliqué. Ingrédients: 2 · Recettes: 2 · Menus: 2'), status
            assert len(b.dialogs) == 1 and len(b.downloads) == 1 and b.downloads[0][1] == data[key]
            for k in (ING, REC, MEALS):
                stored = b.get(k)
                assert not any(rejected(x) for x in stored) and sorted(x['id'] for x in stored) == sorted(x['id'] for x in VALID[k]), (k, stored)
            b.open(page)
            assert not b.page.locator('[id^=libraryRejected_], [id^=libraryUnreadable_]').count()
            assert b.js('()=>NutriAppData.lockedLibraries().length') == 0
            b.open('menus')
            b.page.click('#btnOpenCreateMenu'); b.page.fill('#menuCreateName', 'Après sortie'); b.page.click('#btnMenuCreateSaveDraft')
            b.page.wait_for_function('()=>document.getElementById("menuCreateOverlay").classList.contains("hidden")')
            assert 'Après sortie' in [m['title'] for m in b.get(MEALS)]
            assert b.js('k=>NutriStorage.writeJSON(k,JSON.parse(localStorage.getItem(k)))', key) is True
            b.close()

if __name__ == '__main__':
    sizes = [(360, 740), (390, 844), (768, 1024), (1024, 800), (1440, 900)]
    if os.getenv('QA_SIZES'):
        keep = {int(x) for x in os.getenv('QA_SIZES').split(',')}
        sizes = [s for s in sizes if s[0] in keep]
    forms = ALL_FORMS
    if os.getenv('QA_FORMS'):
        forms = {k: v for k, v in ALL_FORMS.items() if k in os.getenv('QA_FORMS').split(',')}
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Static, directory=str(root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        options = dict(headless=True)
        if os.getenv('CHROMIUM'):
            options['executable_path'] = os.getenv('CHROMIUM')
        browser = pw.chromium.launch(**options)
        for w, h in sizes:
            run(browser, w, h, forms)
            print('p9 %dx%d OK (%s)' % (w, h, ', '.join(forms)))
        browser.close()
    server.shutdown()
    print('P9 OK')

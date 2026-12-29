"""Validation séparée du cache : mise à jour depuis la version précédente, puis ouverture hors ligne.
Usage : PREVIOUS=<dossier de la version précédente> python qa/cache-update.py
Les deux versions sont servies tour à tour à la même adresse. Profil jetable, données fictives. Variable facultative : CHROMIUM."""
import functools, http.server, json, os, shutil, tempfile, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright

new = Path(__file__).resolve().parents[1]
old = Path(os.environ['PREVIOUS']).resolve()
def revision(folder):
    return (folder / 'sw.js').read_text(encoding='utf-8').split("const CACHE_NAME = PREFIX + '")[1].split("'")[0]
OLD, NEW = revision(old), revision(new)
assert OLD != NEW, (OLD, NEW)
served = Path(tempfile.mkdtemp()) / 'app'

class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass
def serve(port=0):
    s = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Static, directory=str(served)))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s
def deploy(folder):
    if served.exists():
        shutil.rmtree(served)
    shutil.copytree(folder, served)

CACHES = '''async()=>{const out={};for(const k of await caches.keys())out[k]=(await (await caches.open(k)).keys()).length;return out}'''
SCRIPTS = '''()=>[...document.querySelectorAll('script[src]')].map(s=>s.getAttribute('src')).filter(s=>s.startsWith('assets/'))'''
def declared(folder):
    """URL de scripts annoncées par index.html, dans l'ordre : c'est ce qui distingue deux révisions."""
    import re
    return re.findall(r'<script[^>]*\ssrc="(assets/[^"]+)"', (folder / 'index.html').read_text(encoding='utf-8'))
assert set(declared(old)) != set(declared(new))
READY = 'window.NutriImageStore?.ready && window.NutriMenus && window.RecipeEditor'
PHOTO = 'data:image/png;base64,' + 'QUJD' * 30      # photo fictive, rangée dans IndexedDB par la version précédente
ING = json.dumps([dict(id='i1', name='Avoine', categoryId='cereales_feculents', kcal=389, p=17, carbs=66, fat=7, allowedUnits=['g'], defaultUnit='g', thumb=PHOTO)])
REC = json.dumps([dict(id='r1', name='Bol', categoryId='autre', parts=2, rows=[dict(ingredientId='i1', ingredientName='Avoine', qty=100, unit='g')])])

deploy(old)
server = serve()
port = server.server_port
base = 'http://127.0.0.1:%d/' % port
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(15000)
    js = page.evaluate
    cache_of = lambda rev: [k for k in js(CACHES) if k.startswith('nutriapp-shell:') and k.endswith(':' + rev)]
    def wait_cache(rev):
        for _ in range(60):
            if cache_of(rev):
                return
            page.wait_for_timeout(250)
        raise AssertionError(('cache absent', rev, js(CACHES)))

    # Version précédente installée, avec des données, un cache tiers et un témoin local.
    page.goto(base + 'manifest.webmanifest')
    js('([i,r])=>{localStorage.setItem("nutriapp.ingredients.v2",i);localStorage.setItem("nutriapp.recipes.v2",r);localStorage.setItem("temoin.local","conservé")}', [ING, REC])
    js('async()=>{await (await caches.open("cache-tiers")).put("/temoin",new Response("ok"))}')
    page.goto(base + 'index.html')
    page.wait_for_function(READY)
    js('()=>navigator.serviceWorker.ready.then(()=>1)')
    wait_cache(OLD)
    page.reload()
    page.wait_for_function(READY)
    assert js('()=>!!navigator.serviceWorker.controller')
    THUMB = '()=>NutriAppData.findIngredientById("i1").thumb'
    assert js(THUMB) == PHOTO
    print('précédente :', OLD, js(CACHES))

    # Nouvelle version déposée à la même adresse : la page ouverte reste sur sa révision pendant l'attente.
    deploy(new)
    page.reload()
    page.wait_for_function(READY)
    assert set(js(SCRIPTS)) == set(declared(old)), sorted(set(js(SCRIPTS)) ^ set(declared(old)))
    # v19.0.1 : la version précédente dessine l'ancienne grille (v18) ou celle de la maquette (v19).
    assert page.locator('#ingGrid .card').count() + page.locator('nutri-studio #grid .flipcard').count() == 1
    wait_cache(NEW)
    assert cache_of(OLD), 'l’ancien cache reste tant qu’un onglet est ouvert'
    print('attente    : la page ouverte charge encore les scripts de la', OLD, js(CACHES))

    # Tous les onglets fermés, puis réouverture : nouvelle révision active, ancien cache supprimé.
    page.close()
    time.sleep(3)          # aucun client pendant un instant : le worker en attente peut s'activer
    page = ctx.new_page()
    page.set_default_timeout(15000)
    js = page.evaluate
    page.goto(base + 'index.html')
    page.wait_for_function(READY)
    for _ in range(60):
        if not cache_of(OLD):
            break
        page.wait_for_timeout(250)
    caches = js(CACHES)
    assert not cache_of(OLD) and cache_of(NEW), caches
    assert caches.get('cache-tiers') == 1 and js('()=>localStorage.getItem("temoin.local")') == 'conservé'
    page.reload()
    page.wait_for_function(READY)
    assert set(js(SCRIPTS)) == set(declared(new)), sorted(set(js(SCRIPTS)) ^ set(declared(new)))
    assert js('()=>typeof NutriStorage.libraryState') == 'function'
    assert js(THUMB) == PHOTO, 'photo de la version précédente relue par la nouvelle'
    entries = caches[cache_of(NEW)[0]]
    print('nouvelle   :', NEW, caches)

    # Serveur coupé : rechargement, puis page Recettes.
    server.shutdown()
    server.server_close()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.reload()
    page.wait_for_function(READY)
    # v19.0.0 : la page Ingrédients est celle de la maquette (arbre d'ombre). Hors ligne, sa feuille et sa police
    # doivent venir du cache : une carte dessinée, mise en forme, dans la police Manrope.
    page.wait_for_function('window.NutriStudio')
    js('()=>NutriStudio.ready')
    js("()=>Promise.all([document.fonts.load('700 15px M'),document.fonts.load('400 15px M')])")
    assert page.locator('nutri-studio #grid .flipcard').count() == 1 and js(THUMB) == PHOTO
    assert page.locator('#ingGrid .card').count() == 0, 'l’ancienne grille ne doit plus être dessinée'
    look = js('''()=>{const r=NutriStudio.root,c=r.querySelector('#grid .flipcard').getBoundingClientRect();
      return {carte:Math.round(c.width),barre:getComputedStyle(r.querySelector('header')).backgroundColor,police:document.fonts.check('700 15px M')&&document.fonts.check('400 15px M')}}''')
    assert look['carte'] > 100 and look['barre'] == 'rgb(16, 62, 52)' and look['police'], look
    print('hors ligne : page Ingrédients de la maquette', look)
    js('()=>{location.hash="recipes"}')
    page.wait_for_timeout(400)
    # v19.1.0 : la page Recettes est celle de la maquette ; l'ancienne liste n'est plus dessinée.
    tiles = js("()=>[...NutriStudio.root.querySelectorAll('.book .flipcard .front .content>strong')].map(e=>e.textContent)")
    assert tiles == ['Bol'], tiles
    assert page.locator('#recipeList > *').count() == 0, 'l’ancienne liste ne doit plus être dessinée'
    assert js("()=>getComputedStyle(document.querySelector('.app--nutri>.top')).display") == 'none'
    print('hors ligne : page Recettes de la maquette', tiles)
    # v19.3.0 : la page Menus et l'Atelier sont ceux de la maquette ; l'ancienne page n'est plus à l'écran.
    js('()=>{location.hash="menus"}')
    page.wait_for_timeout(400)
    assert js("()=>!!NutriStudio.root.querySelector('.book.menus')&&!NutriStudio.main.hidden&&!!NutriStudio.root.querySelector('details.ideas')"), 'page Menus de la maquette absente'
    assert js("()=>getComputedStyle(document.querySelector('.app--nutri>.top')).display") == 'none'
    page.locator('nutri-studio [data-a="xnew:m"]').click(); page.wait_for_timeout(300)
    bench = js("()=>({atelier:!!NutriStudio.root.querySelector('#bench'),moments:NutriStudio.root.querySelectorAll('#lanes .slot').length})")
    assert bench == {'atelier': True, 'moments': 4}, bench
    print('hors ligne : page Menus et Atelier de la maquette', bench)
    # v19.4.0 : la page Échanges est celle du Studio ; la liste vient de la bibliothèque, le paquet se compose hors ligne.
    js('()=>{location.hash="system"}')
    page.wait_for_timeout(400)
    # v19.4.1 : la carte se choisit sur sa page (colis), puis « Retour Échanges » ; elle revient en vignette.
    page.locator('nutri-studio #picklib [data-a="wpick:r"]').click(); page.wait_for_timeout(350)
    page.locator('nutri-studio .book .flipcard .front .tools .icon >> nth=0').click(); page.wait_for_timeout(250)
    page.locator('nutri-studio main [data-a="packback"]').click(); page.wait_for_timeout(350)
    ech = js("()=>({page:document.body.dataset.activePage,liste:NutriStudio.root.querySelectorAll('#sendpanel .shelf .vig.on').length,paquet:NutriStudio.pack.size,bouton:!!NutriStudio.root.querySelector('#sendpanel [data-a=\"wseal\"]'),ancien:getComputedStyle(document.querySelector('.app--nutri>.top')).display})")
    assert ech == {'page': 'system', 'liste': 1, 'paquet': 1, 'bouton': True, 'ancien': 'none'}, ech
    print('hors ligne : page Échanges du Studio', ech)
    assert not errors, errors
    print('hors ligne : OK,', entries, 'entrées en cache')
    browser.close()
shutil.rmtree(served.parent)

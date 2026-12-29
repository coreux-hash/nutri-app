"""Parcours des catégories de menu en couleur (v19.6.1), navigateur sans affichage, à 1460 et 390 px.
Usage : python qa/studio-categories-menus.py <dossier de sortie>. Profil jetable, données fictives.
v19.6.2 : la couleur se règle avec les curseurs de NutriApp (Teinte, Saturation, Valeur) ou son code."""
import functools, http.server, json, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(APP)))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_address[1]}/index.html'
line = lambda i, name: dict(id=f'l{i}', lane='lunch', kind='note', sourceId='', name=name, meta='')
MENUS = [dict(id='m1', title='Semaine type', category='Quotidien', tags='', objective='Tenir', prep='', lines=[line(1, 'Tartines')], origin='saved', updatedAt='2026-12-27T08:00:00.000Z'),
         dict(id='m2', title='Jour long', category='Sport', tags='', objective='', prep='', lines=[line(2, 'Riz')], origin='saved', updatedAt='2026-12-26T08:00:00.000Z')]
KEY = 'nutriapp_menuCatsCustom_v1'
results, errors = [], []
def rec(tag, label, ok, value=''):
    results.append(ok); print(f"| {tag} | {label} | {'OK' if ok else 'ECHEC'} | {value} |")

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--no-sandbox', '--hide-scrollbars'])
    for vp in ((1460, 950), (390, 844)):
        tag = f'{vp[0]} px'
        ctx = browser.new_context(viewport=dict(width=vp[0], height=vp[1])); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        asked = []
        pg.on('dialog', lambda d: (asked.append(d.message), d.accept()))
        def load():
            pg.goto(URL); pg.wait_for_function('window.NutriStudio && NutriStudio.editor'); pg.evaluate('()=>NutriStudio.ready'); pg.wait_for_timeout(300)
        load()
        pg.evaluate("(m)=>{localStorage.clear();localStorage.setItem('nutriapp.ingredients.v2','[]');localStorage.setItem('nutriapp.recipes.v2','[]');localStorage.setItem('nutriapp.meals.v2',JSON.stringify(m))}", MENUS)
        load()
        S = lambda sel: pg.locator('nutri-studio ' + sel)
        Q = lambda js: pg.evaluate('()=>{const root=NutriStudio.root;' + js + '}')
        stored = lambda: pg.evaluate("(k)=>JSON.parse(localStorage.getItem(k)||'null')", KEY)
        live = lambda: Q("const f=root.querySelector('#livecard .flipcard');return [f.style.getPropertyValue('--cat'),f.querySelector('.catcell').textContent.trim()]")
        box = lambda sel: Q(f"const e=root.querySelector('{sel}');if(!e)return null;const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]")
        S('[data-a="xzone:menus"]').click(); pg.wait_for_timeout(400)
        S('.book .flipcard >> nth=0').locator('.front .catcell').click(); pg.wait_for_timeout(700)
        S('.book .flipcard >> nth=0').locator('[data-a^="wedit"]').click(); pg.wait_for_timeout(500)
        S('#bench details summary').click(); pg.wait_for_timeout(200)
        sel, plus = box('#bench [data-f="category"]'), box('#bench .catplus')
        rec(tag, 'C01 « + » à droite de la liste des catégories, même ligne, sans superposition', bool(plus) and plus[0] >= sel[0] + sel[2] and abs((plus[1] + plus[3]) - (sel[1] + sel[3])) <= 2 and plus[2] >= 44, f'liste={sel} plus={plus}')
        rec(tag, 'C02 ligne de création fermée au départ ; aucun lien de suppression pour une catégorie d’origine', S('.catline').count() == 0 and S('#bench .catdel').count() == 0)
        high0 = box('#bench details')[3]
        S('#bench .catplus').click(); pg.wait_for_timeout(200)
        parts = Q("return [...root.querySelectorAll('.catline>label, .catline .colorwell, .catline [data-a=wcatadd], .catline [data-a=wcatclose]')].map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round)})")
        apart = all(i == j or a[2] <= b[0] + 1 or b[2] <= a[0] + 1 or a[3] <= b[1] + 1 or b[3] <= a[1] + 1 for i, a in enumerate(parts) for j, b in enumerate(parts))
        inside = box('.catline'); wide = box('#bench details .fields')
        rec(tag, 'C03 ligne Nom · couleur · Ajouter · × sur une rangée, dans le bloc, le nom a le curseur', len(parts) == 4 and apart and len({q[3] for q in parts}) == 1 and inside[0] >= wide[0] and inside[0] + inside[2] <= wide[0] + wide[2] + 1 and Q("return root.activeElement&&root.activeElement.id") == 'mcatname', f'{parts} bloc ouvert +{box("#bench details")[3] - high0} px')
        rec(tag, 'C04 carré de couleur : curseurs fermés au départ', Q("return [root.querySelector('#mcatcolor').value,root.querySelector('.tuner').hidden]") == ['#9D8DB7', True])
        S('[data-a="wcatadd"]').click(); pg.wait_for_timeout(150)
        rec(tag, 'C05 nom vide refusé avec un message, rien d’écrit', Q("return root.querySelector('#bench .warn').textContent") == 'Indique le nom de la nouvelle catégorie.' and stored() is None)
        S('#mcatname').fill('Semaine chargée')
        S('.catline .colorwell').click(); pg.wait_for_timeout(150)
        hsv = [S(f'[data-tune="{k}"]').input_value() for k in 'hsv']
        rec(tag, 'C05b un seul appui sur le carré : trois curseurs, à la couleur en cours', S('.tuner').is_visible() and hsv == ['263', '23', '72'], hsv)
        S('[data-tune="h"]').fill('120'); S('[data-tune="s"]').fill('100'); S('[data-tune="v"]').fill('100')
        rec(tag, 'C05c curseurs : la couleur, son code et le carré suivent', S('#mcatcolor').input_value() == '#00FF00' and S('[data-tune="hex"]').input_value() == '#00FF00' and Q("return getComputedStyle(root.querySelector('.catline .colorwell span')).backgroundColor") == 'rgb(0, 255, 0)')
        S('[data-tune="hex"]').fill('#7a3fb'); partial = S('#mcatcolor').input_value(); S('[data-tune="hex"]').fill('#7a3fb0')
        rec(tag, 'C05d code incomplet ignoré, code complet appliqué', partial == '#00FF00' and S('#mcatcolor').input_value() == '#7A3FB0')
        pg.screenshot(path=str(OUT / f'categories-{vp[0]}-ligne.png'))
        S('[data-a="wcatadd"]').click(); pg.wait_for_timeout(250)
        rec(tag, 'C06 catégorie enregistrée avec la couleur choisie, sélectionnée ; la ligne se referme', stored() == [dict(label='Semaine chargée', color='#7A3FB0')] and S('#bench [data-f="category"]').input_value() == 'Semaine chargée' and S('.catline').count() == 0, stored())
        rec(tag, 'C07 carte vivante à la teinte de la nouvelle catégorie', live() == ['#7A3FB0', 'Semaine chargée'], live())
        rec(tag, 'C08 lien de suppression montré pour la catégorie créée', S('#bench .catdel').count() == 1 and 'Semaine chargée' in S('#bench .catdel').inner_text())
        pg.evaluate("()=>{const a=NutriStudio.root.activeElement;a&&a.blur();scrollTo(0,0)}"); pg.screenshot(path=str(OUT / f'categories-{vp[0]}-creee.png'))
        S('#bench .catplus').click(); S('#mcatname').fill('semaine chargee'); S('#mcatname').press('Enter'); pg.wait_for_timeout(200)
        rec(tag, 'C09 même nom (sans accent, touche Entrée) : pas de doublon, message', len(stored()) == 1 and 'existe déjà' in Q("return root.querySelector('#bench .warn').textContent"))
        S('#bench .catplus').click(); S('#mcatname').fill('LEGER'); S('[data-a="wcatadd"]').click(); pg.wait_for_timeout(200)
        rec(tag, 'C10 nom d’une catégorie d’origine : elle est sélectionnée, rien n’est créé', len(stored()) == 1 and S('#bench [data-f="category"]').input_value() == 'Léger' and live()[0] == '#9D8DB7', live())
        S('#bench [data-f="category"]').select_option('Semaine chargée'); pg.wait_for_timeout(200)
        S('[data-a="wsave"]').click(); pg.wait_for_timeout(500)
        cards = Q("return [...root.querySelectorAll('.book .flipcard')].map(f=>[f.querySelector('.front .catcell').textContent.trim(),f.style.getPropertyValue('--cat'),f.style.getPropertyValue('--deep')])")
        saved = pg.evaluate("()=>JSON.parse(localStorage.getItem('nutriapp.meals.v2')).find(m=>m.id==='m1')")
        rec(tag, 'C11 menu enregistré : la catégorie reste un texte, aucun champ ajouté', saved['category'] == 'Semaine chargée' and not any(k in saved for k in ('categoryColor', 'color')), sorted(saved.keys()))
        rec(tag, 'C12 page Menus : carte à la teinte créée, les autres inchangées', ['Semaine chargée', '#7A3FB0', '#552C7B'] in cards and ['Sport', '#D36F45', '#9A4728'] in cards, cards)
        flt = Q("return [...root.querySelectorAll('#group option')].map(o=>o.textContent)")
        rec(tag, 'C13 filtre de la page : la catégorie créée y figure', 'Semaine chargée' in flt, flt)
        pg.mouse.move(1, 1); pg.screenshot(path=str(OUT / f'categories-{vp[0]}-page.png'))
        load(); S('[data-a="xzone:menus"]').click(); pg.wait_for_timeout(400)
        again = Q("return [...root.querySelectorAll('.book .flipcard')].map(f=>f.style.getPropertyValue('--cat'))")
        rec(tag, 'C14 après rechargement : teinte conservée', '#7A3FB0' in again, again)
        backup = pg.evaluate("()=>NutriAppData.exportAll()")
        rec(tag, 'C15 sauvegarde : bloc menuCategories avec nom et couleur', backup.get('menuCategories') == [dict(label='Semaine chargée', color='#7A3FB0')] and backup['meta']['schema'] == 'backup.v3', backup.get('menuCategories'))
        pg.evaluate("(k)=>localStorage.removeItem(k)", KEY)
        back = pg.evaluate("(f)=>{const r=NutriAppData.importAll(f,{mode:'replace'});return [r.ok,JSON.parse(localStorage.getItem('nutriapp_menuCatsCustom_v1')||'null')]}", backup)
        rec(tag, 'C16 restauration sur un appareil sans la catégorie : elle revient avec sa couleur', back == [True, [dict(label='Semaine chargée', color='#7A3FB0')]], back)
        load(); S('[data-a="xzone:menus"]').click(); pg.wait_for_timeout(400)
        first = S('.book .flipcard >> nth=0'); first.locator('.front .catcell').click(); pg.wait_for_timeout(700); first.locator('[data-a^="wedit"]').click(); pg.wait_for_timeout(500)
        S('#bench details summary').click(); asked.clear(); S('[data-a="wmcatdel"]').click(); pg.wait_for_timeout(300)
        rec(tag, 'C17 suppression : question posée, liste vidée, le menu garde le nom, carte vivante en teinte neutre', len(asked) == 1 and 'gardent ce nom' in asked[0] and stored() == [] and S('#bench [data-f="category"]').input_value() == 'Semaine chargée' and live() == ['#B3A276', 'Semaine chargée'] and S('#bench .catdel').count() == 0, f'{asked} {live()}')
        S('[data-a="wexit"]').click(); pg.wait_for_timeout(500)
        cards = Q("return [...root.querySelectorAll('.book .flipcard')].map(f=>[f.querySelector('.front .catcell').textContent.trim(),f.style.getPropertyValue('--cat')])")
        rec(tag, 'C18 page Menus après suppression : nom gardé, teinte neutre, sans question de sortie', ['Semaine chargée', '#B3A276'] in cards and len(asked) == 1, cards)
        # couleur très sombre : la case de catégorie reste lisible
        pg.evaluate("()=>MenuCategoryDomain.create('Nuit','#000000')"); load(); S('[data-a="xzone:menus"]').click(); pg.wait_for_timeout(300)
        pg.evaluate("()=>{const m=JSON.parse(localStorage.getItem('nutriapp.meals.v2'));m[1].category='Nuit';localStorage.setItem('nutriapp.meals.v2',JSON.stringify(m))}"); load(); S('[data-a="xzone:menus"]').click(); pg.wait_for_timeout(400)
        dark = Q("const f=[...root.querySelectorAll('.book .flipcard')].find(f=>f.querySelector('.front .catcell').textContent.trim()==='Nuit');const c=f.querySelector('.front .catcell');return [f.style.getPropertyValue('--cat'),getComputedStyle(c).backgroundColor,getComputedStyle(c).color]")
        rec(tag, 'C19 couleur noire choisie : carte éclaircie, couleur enregistrée inchangée', dark[0] != '#000000' and pg.evaluate("()=>MenuCategoryDomain.colorOf('Nuit')") == '#000000', dark)
        pg.mouse.move(1, 1); pg.screenshot(path=str(OUT / f'categories-{vp[0]}-sombre.png'))
        ctx.close()
    browser.close()
rec('tous', 'C20 aucune erreur JavaScript', not errors, errors[:3])
print(f'{sum(results)} OK / {len(results)}')

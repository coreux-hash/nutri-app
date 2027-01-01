"""Parcours v19.9.0 : bandeau fixe, recherche par la loupe, « + » flottant, inspiration sous les menus. Chrome sans affichage, écran tactile simulé, données d'essai.
Usage : python3 qa/studio-parcours-smartphone.py <dossier de sortie>"""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent; OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
CATS = ['legumes', 'fruits', 'cereales_feculents', 'viandes_volailles']
INGS = [dict(id=f'i{k}', name=f'Aliment {k:02d}' + (', cru' if k % 4 == 0 else ''), categoryId=CATS[k % 4], categoryLabel='', profile='solid', allowedUnits=['g'], defaultUnit='g', conversions={}, kcal=100 + k, p=k, carbs=5, fat=1, note='', thumb='') for k in range(40)]
RECS = [dict(id=f'r{k}', name=f'Plat {k:02d}', categoryId='autre', parts=1, rows=[dict(ingredientId='i1', ingredientName='Aliment 01', qty=100, unit='g')]) for k in range(12)]
MENUS = [dict(id=f'm{k}', title=f'Jour {k:02d}', updatedAt='2027-01-01T00:00:00.000Z', lines=[dict(id='l', lane='lunch', kind='recipe', sourceId='r1', name='Plat 01')]) for k in range(8)]
SEED = "([a,b,c])=>{localStorage.clear();localStorage.setItem('nutriapp.ingredients.v2',JSON.stringify(a));localStorage.setItem('nutriapp.recipes.v2',JSON.stringify(b));localStorage.setItem('nutriapp.meals.v2',JSON.stringify(c))}"
res = []
def rec(tag, n, ok, d=''): res.append(bool(ok)); print(f"{tag} | {n} | {'OK' if ok else 'ECHEC'} | {d if not ok else ''}")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for w, h in ((390, 780), (360, 640)):
        tag = str(w); g = b.new_context(viewport=dict(width=w, height=h), has_touch=True, is_mobile=True, device_scale_factor=2).new_page(); g.set_default_timeout(6000); errs = []
        g.on('pageerror', lambda e: errs.append(str(e)[:200])); g.on('dialog', lambda d: d.accept())
        g.goto(f'file://{ROOT}/index.html'); g.evaluate(SEED, [INGS, RECS, MENUS]); g.reload(); g.wait_for_timeout(1000)
        S = lambda q: g.locator('nutri-studio ' + q); wait = lambda n=250: g.wait_for_timeout(n)
        box = lambda q: g.evaluate("q=>{const r=NutriStudio.root.querySelector(q).getBoundingClientRect();return [Math.round(r.top),Math.round(r.bottom),Math.round(r.left),Math.round(r.right)]}", q)
        y = lambda: g.evaluate('scrollY'); op = lambda: S('.libbar.cherche').count() == 1; n = lambda: S('.flipcard').count()
        zone = lambda z: (S(f'[data-a="xzone:{z}"]').click(), wait(300)); shot = lambda k: g.screenshot(path=str(OUT / f'{tag}-{k}.png'))
        for z, cell, word, total in (('ingredients', '#query', 'aliment 0', 40), ('recipes', '#find', 'plat 0', 12), ('menus', '#find', 'jour 0', 8)):
            zone(z); rec(tag, f'T01 {z} : première carte à moins de 215 px, rien ne déborde', box('.flipcard')[0] < 215 and g.evaluate('document.documentElement.scrollWidth<=innerWidth'), box('.flipcard'))
            g.evaluate('scrollTo(0,900)'); wait(); hb, lb, plus = box('header'), box('.libbar'), box('.inghead .primary')
            rec(tag, f'T02 {z} : en défilant, bandeau collé sous les onglets et « + » à l’écran', lb[0] == hb[1] and plus[1] <= h and plus[3] <= w and plus[1] - plus[0] == 58, [hb, lb, plus]); shot(z + '-defile')
            at = y(); S('[data-a="libsearch"]').click(); wait(); rec(tag, f'T03 {z} : loupe en milieu de liste, panneau à l’écran, curseur dans la recherche', op() and box('.libbar .common')[0] >= lb[1] and box('.libbar .common')[1] < h and g.evaluate("NutriStudio.root.activeElement.type") == 'search')
            rows = g.evaluate("()=>{const t={};[...NutriStudio.root.querySelectorAll('.libbar .common .search,.libbar .common select,.libbar .barfoot button')].forEach(x=>{const k=Math.round(x.getBoundingClientRect().top);(t[k]=t[k]||[]).push(x.id||x.dataset.a||'recherche')});return Object.entries(t).sort((a,b)=>a[0]-b[0]).map(x=>x[1])}")
            rec(tag, f'T04 {z} : rangées de deux', len(rows) == 3 and len(rows[0]) == 2 and len(rows[1]) == (2 if z == 'ingredients' else 1) and len(rows[2]) == 2, rows); shot(z + '-recherche')
            S(cell).fill(word); wait(); k = n(); rec(tag, f'T05 {z} : filtre appliqué, liste ramenée au début, « Voir {k} »', 0 < k <= total and y() <= 62 and str(k) in S('[data-a="libclose"]').inner_text(), [k, y(), S('[data-a="libclose"]').inner_text()])
            S('[data-a="libclose"]').click(); wait(); rec(tag, f'T06 {z} : fermé, loupe marquée, pastille visible', not op() and 'actif' in S('.loupe').get_attribute('class') and word in S('.puces').inner_text()); shot(z + '-filtre')
            S('.puces button').click(); wait(); rec(tag, f'T07 {z} : pastille touchée, tout revient', n() == total and S('.puces button').count() == 0 and 'actif' not in S('.loupe').get_attribute('class'), n())
            S('[data-a="libsearch"]').click(); wait(); g.keyboard.press('Escape'); wait(400); rec(tag, f'T08 {z} : Échap ferme, curseur rendu à la loupe', not op() and g.evaluate("NutriStudio.root.activeElement?.dataset.a") == 'libsearch' and g.evaluate("NutriAppNav.getActivePage()") == z)
            S('[data-a="libsearch"]').click(); wait(); g.go_back(); wait(500); rec(tag, f'T09 {z} : Retour du téléphone ferme le panneau sans quitter la page', not op() and g.evaluate("NutriAppNav.getActivePage()") == z, g.evaluate("NutriAppNav.getActivePage()"))
            S('[data-a="libsearch"]').click(); wait(); g.mouse.click(w // 2, h - 120); wait(400); rec(tag, f'T10 {z} : toucher ailleurs ferme', not op())
            if g.evaluate('NutriStudio.dlg.open'): g.keyboard.press('Escape'); wait()
            g.evaluate('scrollTo(0,document.documentElement.scrollHeight)'); wait(); last = box('.flipcard:last-child'); rec(tag, f'T11 {z} : en bas, la dernière carte se dégage du « + »', last[1] <= box('.inghead .primary')[0] or z == 'menus', [last, box('.inghead .primary')])
        rec(tag, 'T12 menus : inspiration sous la liste, fermée', box('.ideas')[0] > box('.flipcard:last-child')[0] and not S('.ideas').evaluate('x=>x.open'))
        zone('ingredients'); S('[data-a="libsearch"]').click(); wait(); S('#cat').select_option(label='Fruits'); S('#useChoice').select_option(index=1); S('#sort').select_option(index=2); wait(); rec(tag, 'T13 deux filtres : deux pastilles', S('.puces button').count() == 2, S('.puces').inner_text())
        S('[data-a="libclear"]').click(); wait(); rec(tag, 'T14 « Effacer » : tout revient, panneau ouvert', op() and n() == 40)
        S('[data-a="xzone:recipes"]').click(); wait(600); rec(tag, 'T15 changer d’onglet panneau ouvert : bonne page, panneau fermé', g.evaluate("NutriAppNav.getActivePage()") == 'recipes' and not op() and 'Mes recettes' in S('h1').inner_text(), g.evaluate("NutriAppNav.getActivePage()"))
        S('.inghead .switch button').nth(1).click(); wait(); rec(tag, 'T16 vue compacte', S('.book.dense').count() == 1); S('.inghead .switch button').nth(0).click(); wait()
        g.evaluate('scrollTo(0,1200)'); wait(); S('.inghead .primary').click(); wait(400); rec(tag, 'T17 « + » en milieu de liste : fenêtre de création', g.evaluate('NutriStudio.dlg.open') and 'Créer une recette' in S('#dlg').inner_text()); g.keyboard.press('Escape'); wait(400)
        rec(tag, 'T18 fenêtre fermée : même endroit de la liste', abs(y() - 1200) < 5, y())
        S('.inghead .primary').click(); wait(300); S('[data-f="name"]').fill('Essai'); S('[data-a="xnextstep"]').click(); wait(); S('[data-a="wlibrary"]').click(); wait(500); g.evaluate('scrollTo(0,900)'); wait()
        r = box('[data-a="composeback"]'); rec(tag, 'T19 choix pour une recette : « Retour recette » reste à l’écran en défilant', 0 <= r[0] and r[1] < 260, r); shot('choix'); S('[data-a="composeback"]').click(); wait(500); rec(tag, 'T20 retour à la recette en cours', g.evaluate('NutriStudio.dlg.open')); S('[data-a="close"], [data-a="xcancel"]').first.click(); wait(400)
        g.evaluate(SEED, [INGS, [], []]); g.reload(); g.wait_for_timeout(900); zone('menus'); rec(tag, 'T21 aucun menu : inspiration ouverte, au-dessus du message', S('.ideas').evaluate('x=>x.open') and box('.libbar')[1] <= box('.ideas')[0] and box('.ideas')[1] <= box('.empty')[0], [box('.libbar'), box('.ideas'), box('.empty')])
        shot('menus-vide'); S('.ideas button').first.click(); wait(500); rec(tag, 'T21b un modèle ouvre l’Atelier, sans bandeau ni « + »', S('#bench').count() == 1 and S('.libbar').count() == 0)
        rec(tag, 'T22 aucune erreur de script', not errs, errs); g.close()
print(f'{sum(res)} OK / {len(res)}')

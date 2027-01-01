"""Parcours v19.8.0 : cru ou cuit, de la fenêtre au verso, à la recette et aux échanges. Chrome sans affichage, données d'essai.
Usage : python3 qa/studio-parcours-cru-cuit.py <dossier de sortie>"""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent; OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
ing = lambda i, n, cat, **m: dict(dict(id=i, name=n, categoryId=cat, categoryLabel='', profile='solid', allowedUnits=['g'], defaultUnit='g', conversions=dict(pieceWeightG=0, mlWeightG=0, tbspWeightG=0, tspWeightG=0), kcal=350, p=12, carbs=72, fat=1.5, note='Étiquette', thumb=''), **m)
INGS = [ing('s', 'Spaghetti 500 g', 'cereales_feculents'), ing('k', 'Carotte, crue', 'legumes', kcal=40), ing('l', 'Lait', 'liquides_boissons', profile='liquid')]
RECS = [dict(id='r', name='Pâtes', categoryId='autre', parts=1, cookedWeight=0, rows=[dict(ingredientId=i, ingredientName=n, qty=100, unit='g') for i, n in (('s', 'Spaghetti'), ('k', 'Carotte'), ('l', 'Lait'))])]
# Ajoutés à tout enregistrement d'ingrédient, déjà en v19.6.6.
SKIP = ('createdAt', 'updatedAt', 'categoryLabel', 'kcal100', 'p100', 'g100', 'l100')
SEED = "([a,b])=>{localStorage.clear();localStorage.setItem('nutriapp.ingredients.v2',JSON.stringify(a));localStorage.setItem('nutriapp.recipes.v2',JSON.stringify(b))}"
res = []
def rec(tag, n, ok, d=''): res.append(ok); print(f"{tag} | {n} | {'OK' if ok else 'ECHEC'} | {d if not ok else ''}")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for tag, w in (('PC', 1460), ('GSM', 390), ('GSM360', 360)):
        g = b.new_context(viewport=dict(width=w, height=800)).new_page(); g.set_default_timeout(6000); errs = []
        g.on('pageerror', lambda e: errs.append(str(e)[:200])); g.on('dialog', lambda d: d.accept())
        g.goto(f'file://{ROOT}/index.html'); g.evaluate(SEED, [INGS, RECS]); g.reload(); g.wait_for_timeout(1000)
        S = lambda q: g.locator('nutri-studio ' + q)
        st = lambda k: json.loads(g.evaluate(f"localStorage.getItem('nutriapp.{k}.v2')")); one = lambda i: next(x for x in st('ingredients') if x['id'] == i)
        zone = lambda z: (S(f'[data-a="xzone:{z}"]').click(), g.wait_for_timeout(300))
        card = lambda n: S('.flipcard').filter(has_text=n).first
        def flip(n):
            if 'flipped' not in card(n).get_attribute('class'): card(n).locator('.front strong, .front .name').first.click(); g.wait_for_timeout(650)
        prof = lambda n: card(n).locator('.vlines').first.text_content()
        def edit(n): flip(n); card(n).locator('.back button', has_text='Modifier').click(); g.wait_for_timeout(300); S('[data-a="xstep:2"]').click(); g.wait_for_timeout(200)
        def save(): S('[data-a="xsave"]').click(); g.wait_for_timeout(500)
        shot = lambda n: g.screenshot(path=str(OUT / f'{tag}-{n}.png'))
        zone('ingredients'); before = one('s')
        flip('Carotte'); rec(tag, 'C01 nom « crue » : verso « Solide cru », sans rien toucher', 'Solide cru' in prof('Carotte') and 'cookState' not in one('k'), prof('Carotte')); shot('1-verso')
        flip('Lait'); rec(tag, 'C02 liquide : pas de mention', 'Liquide' in prof('Lait') and 'cru' not in prof('Lait'))
        edit('Spaghetti'); rec(tag, 'C03 deux cases sur une ligne, vides par défaut, note visible', g.evaluate("(()=>{const l=[...NutriStudio.dlg.querySelectorAll('.cookline label')].map(x=>x.getBoundingClientRect());return l.length===2&&l[0].top===l[1].top&&!NutriStudio.dlg.querySelector('[data-ck]:checked')})()") and S('.hint').is_visible())
        save(); a = one('s'); rec(tag, 'C04 enregistré sans choisir : fiche identique', {k: v for k, v in a.items() if k not in SKIP} == {k: v for k, v in before.items() if k not in SKIP}, [(k, before.get(k), a.get(k)) for k in {**a, **before} if before.get(k) != a.get(k)])
        flip('Spaghetti'); rec(tag, 'C05 verso : « Solide » seul', 'Solide' in prof('Spaghetti') and 'Solide c' not in prof('Spaghetti'), prof('Spaghetti'))
        edit('Spaghetti'); S('[data-ck="cooked"]').check(); S('[data-ck="raw"]').check(); rec(tag, 'C05b cocher « Cru » décoche « Cuit »', S('[data-ck="raw"]').is_checked() and not S('[data-ck="cooked"]').is_checked()); shot('2-fenetre'); save(); flip('Spaghetti')
        rec(tag, 'C06 « Cru » choisi : enregistré, verso « Solide cru »', one('s').get('cookState') == 'raw' and 'Solide cru' in prof('Spaghetti'), prof('Spaghetti')); shot('3-verso-cru')
        g.reload(); g.wait_for_timeout(1000); zone('recipes'); flip('Pâtes'); card('Pâtes').locator('.back button', has_text='Modifier').click(); g.wait_for_timeout(300); S('[data-a="xstep:1"]').click(); g.wait_for_timeout(200)
        lines = S('.rline small').all_text_contents(); rec(tag, 'C07 recette, après rechargement : « cru » sur les pâtes ; pas sur « Carotte, crue », qui le dit déjà, ni sur le lait', lines[0].endswith('· cru') and 'cru' not in lines[1] and 'cru' not in lines[2], lines)
        rec(tag, 'C08 lignes : rien ne déborde', g.evaluate("[...NutriStudio.dlg.querySelectorAll('.rline')].every(l=>l.scrollWidth<=l.clientWidth)")); shot('4-recette')
        S('[data-a="xstep:2"]').click(); g.wait_for_timeout(200); rec(tag, 'C09 note sous le poids total cuit', 'Utile si le plat réduit' in S('.hint').inner_text()); S('.hint').scroll_into_view_if_needed(); shot('5-poids'); save()
        pack = g.evaluate("()=>{const p=NutriAppExchange.exportCardPack({type:'recipe',id:'r'});return p.pack||p}"); ok = g.evaluate("p=>(NutriAppExchange.importPack(p)||{}).ok", pack)
        rec(tag, 'C10 paquet exporté puis importé en copie : « cru » gardé', ok and sum(x.get('cookState') == 'raw' for x in st('ingredients')) == 2)
        full = g.evaluate("()=>{const x=window.NutriAppData.exportAll();return x&&x.payload?x.payload:x}")
        for mode in ('replace', 'merge'):
            g.evaluate(SEED, [[], []]); g.reload(); g.wait_for_timeout(900); g.evaluate("([d,m])=>window.NutriAppData.importAll(d,{mode:m})", [full, mode]); rec(tag, 'C11 sauvegarde restaurée, mode ' + mode, sum(x.get('cookState') == 'raw' for x in st('ingredients')) == 2)
        g.evaluate(SEED, [[dict(INGS[0], cookState='raw')] + INGS[1:], RECS]); g.reload(); g.wait_for_timeout(1000); zone('ingredients')
        flip('Spaghetti'); card('Spaghetti').locator('.back button', has_text='Copier').click(); g.wait_for_timeout(500); rec(tag, 'C12 copie de la fiche : « cru » gardé', sum(x.get('cookState') == 'raw' for x in st('ingredients')) == 2)
        if g.evaluate('NutriStudio.dlg.open'): g.keyboard.press('Escape'); g.wait_for_timeout(300)
        card('Spaghetti').scroll_into_view_if_needed(); edit('Spaghetti'); i = next(x['id'] for x in st('ingredients') if x['id'] != 's' and 'Spaghetti' in x['name'])
        S('[data-ck="raw"]').uncheck(); save(); rec(tag, 'C13 choix effacé : champ retiré', sum(x.get('cookState') == 'raw' for x in st('ingredients')) == 1, [x.get('cookState') for x in st('ingredients')])
        rec(tag, 'C14 aucune erreur de script', not errs, errs); g.close()
print(f'{sum(res)} OK / {len(res)}')

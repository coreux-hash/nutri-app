"""Parcours v19.9.2 : enregistrer garde la recherche et revient à la carte. Chrome sans affichage, données d'essai.
Usage : python3 qa/studio-parcours-filtres.py <dossier de sortie>"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent; OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
CATS = ['legumes', 'fruits', 'cereales_feculents', 'viandes_volailles']
INGS = [dict(id=f'i{k}', name=f'Aliment {k:02d}', categoryId=CATS[k % 4], categoryLabel='', profile='solid', allowedUnits=['g'], defaultUnit='g', conversions={}, kcal=100 + k, p=5, carbs=5, fat=1, note='', thumb='') for k in range(40)]
RECS = [dict(id=f'r{k}', name=f'Plat {k:02d}', categoryId='soupes' if k % 2 else 'autre', parts=1, rows=[dict(ingredientId='i1', ingredientName='Aliment 01', qty=100, unit='g')]) for k in range(12)]
MENUS = [dict(id=f'm{k}', title=f'Jour {k:02d}', category='Sport' if k % 2 else 'Famille', updatedAt='2027-01-01T00:00:00.000Z', lines=[dict(id='l', lane='lunch', kind='recipe', sourceId='r1', name='Plat 01')]) for k in range(8)]
SEED = "([a,b,c])=>{localStorage.clear();localStorage.setItem('nutriapp.ingredients.v2',JSON.stringify(a));localStorage.setItem('nutriapp.recipes.v2',JSON.stringify(b));localStorage.setItem('nutriapp.meals.v2',JSON.stringify(c))}"
res = []
def rec(tag, n, ok, d=''): res.append(bool(ok)); print(f"{tag} | {n} | {'OK' if ok else 'ECHEC'} | {d if not ok else ''}")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for w, h in ((1460, 900), (390, 780)):
        tag = str(w); g = b.new_page(viewport=dict(width=w, height=h)); g.set_default_timeout(6000); errs = []
        g.on('pageerror', lambda e: errs.append(str(e)[:200])); g.on('dialog', lambda d: d.accept())
        g.goto(f'file://{ROOT}/index.html'); g.evaluate(SEED, [INGS, RECS, MENUS]); g.reload(); g.wait_for_timeout(1000)
        S = lambda q: g.locator('nutri-studio ' + q); wait = lambda n=350: g.wait_for_timeout(n)
        def cell(q, **kw):
            if w <= 760: S('[data-a="libsearch"]').click(); wait(150)
            S(q).fill(kw['text']) if 'text' in kw else S(q).select_option(**kw); wait(150)
            if w <= 760: S('[data-a="libclose"]').click(); wait()
        st = lambda: g.evaluate("()=>{const r=NutriStudio.root,v=q=>{const e=r.querySelector(q);return e?(e.tagName==='SELECT'?e.selectedOptions[0].textContent:e.value):null};return {n:r.querySelectorAll('.flipcard').length,q:v('#query')??v('#find'),cat:v('#cat')??v('#group'),tri:v('#sort')??v('#booksort'),focus:r.activeElement?.dataset.a||r.activeElement?.dataset.mpick||'',toast:r.querySelector('#toast').textContent}}")
        def card(name): return S('.flipcard').filter(has_text=name).first
        def seen(name): x = card(name).bounding_box(); return bool(x) and x['y'] + x['height'] > 130 and x['y'] < h
        recto = lambda name: 'flipped' not in card(name).get_attribute('class')
        def edit(name): card(name).locator('[data-a^="wflip"]').first.click(); wait(700); card(name).locator('[data-a^="wedit"]').click(); wait(450)
        def save(): S('[data-a="xsave"]').click(); wait(600)
        last = lambda: (S('[data-a="xstep:2"]').click(), wait(200))
        zone = lambda z: (S(f'[data-a="xzone:{z}"]').click(), wait())
        # ingrédients
        zone('ingredients'); cell('#cat', label='Fruits'); cell('#sort', index=1); cell('#query', text='aliment'); a = st()
        edit('Aliment 33'); S('[data-f="name"]').fill('Aliment 33 bis'); last(); save(); s = st()
        rec(tag, 'F01 ingrédient modifié : recherche, catégorie et tri gardés', [s[k] for k in ('n', 'q', 'cat', 'tri')] == [a[k] for k in ('n', 'q', 'cat', 'tri')] and a['n'] == 10, [a, s])
        rec(tag, 'F02 retour sur la carte, au recto, à l’écran', seen('Aliment 33 bis') and recto('Aliment 33 bis') and s['focus'] == 'wflip:i:i33', s['focus']); g.screenshot(path=str(OUT / f'{tag}-modifie.png'))
        card('Aliment 33 bis').locator('.front .tools .icon').first.click(); wait(); rec(tag, 'F03 on peut l’ajouter au paquet aussitôt', g.evaluate("NutriStudio.pack.has('i:i33')"))
        edit('Aliment 05'); S('[data-f="name"]').fill('Banane'); last(); save(); s = st()
        rec(tag, 'F04 carte sortie de la recherche : filtres gardés, message', s['n'] == 9 and s['q'] == 'aliment' and s['cat'] == 'Fruits' and 'ne répond plus' in s['toast'], s); g.screenshot(path=str(OUT / f'{tag}-sortie.png'))
        cell('#query', text=''); n = st()['n']; card('Banane').locator('[data-a^="wflip"]').first.click(); wait(700); card('Banane').locator('[data-a^="wcopy"]').click(); wait(600); s = st()
        rec(tag, 'F05 copie : filtres gardés, copie à l’écran au verso', s['n'] == n + 1 and s['cat'] == 'Fruits' and S('.flipcard.flipped').count() >= 1, s)
        cell('#query', text='aliment'); S('.primary[data-a="new:i"], .primary[data-a="xnew:i"]').first.click(); wait(); S('[data-f="name"]').fill('Nouveau'); last()
        for f, v in (('kcal', '50'), ('p', '1'), ('g', '1'), ('l', '1'), ('carbs', '1'), ('fat', '1')):
            if S(f'[data-f="{f}"]').count(): S(f'[data-f="{f}"]').fill(v)
        save(); s = st(); s['boite'] = card('Nouveau').bounding_box(); s['y'] = g.evaluate('scrollY'); rec(tag, 'F06 carte neuve hors recherche : filtres vidés, carte à l’écran', s['q'] == '' and s['cat'] == 'Toutes catégories' and seen('Nouveau'), s)
        edit('Aliment 24'); S('[data-f="name"]').fill('Zeste'); last(); save(); s = st(); rec(tag, 'F06b sans filtre, longue liste, nom changé : la page suit la carte', seen('Zeste') and recto('Zeste'), card('Zeste').bounding_box())
        # recettes
        zone('recipes'); cell('#group', index=1); cell('#find', text='plat'); a = st(); name = S('.flipcard').last.inner_text().split('\n')[0]; name = g.evaluate("()=>{const c=[...NutriStudio.root.querySelectorAll('.flipcard')].pop().dataset.key.slice(2);return JSON.parse(localStorage['nutriapp.recipes.v2']).find(r=>r.id===c).name}")
        edit(name); S('[data-f="name"]').fill(name + ' ter'); last(); save(); s = st()
        rec(tag, 'F07 recette modifiée : filtres gardés, carte au recto à l’écran', [s['n'], s['q'], s['cat']] == [a['n'], a['q'], a['cat']] and a['n'] < 12 and seen(name + ' ter') and recto(name + ' ter'), [a, s])
        # menus, puis choix de cartes pour un moment
        zone('menus'); cell('#group', label='Sport'); a = st(); edit('Jour 05'); S('#bench [data-f="title"]').fill('Jour 05 bis'); S('[data-a="wsave"]').click(); wait(600); s = st()
        rec(tag, 'F08 menu modifié : filtre gardé, carte au recto à l’écran', [s['n'], s['cat']] == [a['n'], 'Sport'] and a['n'] == 4 and seen('Jour 05 bis') and recto('Jour 05 bis'), [a, s])
        edit('Jour 05 bis'); S('#lanes [data-a="wchoose:2"] >> nth=0').click(); wait(); g.locator('nutri-studio [data-a="wlib:i"] >> visible=true').first.click(); wait(500)
        S('[data-mpick="i:i1"]').check(); cell('#cat', label='Fruits'); cell('#query', text='aliment'); a = st(); edit('Aliment 29'); S('[data-f="name"]').fill('Aliment 29 corrigé'); last(); save(); s = st()
        rec(tag, 'F09 correction pendant le choix pour un menu : filtres et case déjà cochée gardés', [s['n'], s['q'], s['cat']] == [a['n'], a['q'], a['cat']] and S('[data-mpick="i:i1"]').is_checked(), [a, s])
        rec(tag, 'F10 carte corrigée à l’écran, au recto, curseur sur sa case', seen('Aliment 29 corrigé') and recto('Aliment 29 corrigé') and s['focus'] == 'i:i29', s['focus']); g.screenshot(path=str(OUT / f'{tag}-choix.png'))
        S('[data-mpick="i:i29"]').check(); wait(200); S('[data-a="menuback"]').click(); wait(500); t = S('#lanes').inner_text(); rec(tag, 'F11 cochée, elle arrive dans le menu', 'Aliment 29 corrigé' in t and 'Aliment 01' in t, t[:200])
        rec(tag, 'F12 aucune erreur de script', not errs, errs); g.close()
print(f'{sum(res)} OK / {len(res)}')

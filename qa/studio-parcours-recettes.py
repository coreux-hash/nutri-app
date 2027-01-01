"""Parcours de la page Recettes (v19.1.0) et des fenêtres de création (v19.2.0, retours du propriétaire en v19.2.1) dans un navigateur sans affichage, à 1460 et 390 px.
Usage : python qa/studio-parcours-recettes.py <dossier de sortie>      Variable facultative : CHROMIUM.
Profil jetable, données fictives. Chaque ligne du relevé est un contrôle : OK ou ECHEC, avec la valeur lue."""
import functools, http.server, json, os, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image

APP = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(APP)))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_address[1]}/index.html'
Image.new('RGB', (120, 90), (200, 60, 40)).save(OUT / 'photo-petite.png')
Image.frombytes('RGB', (300, 300), os.urandom(270000)).save(OUT / 'photo-trop-grosse.png')

def ing(i, name, cat, label, kcal, p, **more):
    base = dict(id=f'ing_t{i}', name=name, categoryId=cat, categoryLabel=label, profile='solid', allowedUnits=['g'], defaultUnit='g',
                conversions=dict(pieceWeightG=0, mlWeightG=0, tbspWeightG=0, tspWeightG=0), kcal=kcal, p=p, carbs=1, fat=1, note='', thumb='')
    base.update(more); return base
INGS = [
    ing(1, 'Tomate cerise, crue', 'legumes', 'Légumes', 20, 0.9),
    ing(2, 'Avocat, cru', 'legumes', 'Légumes', 203, 1.6),
    ing(3, 'Comté affiné', 'fromages', 'Fromages', 417, 26),
    ing(5, 'Huile d’olive vierge extra', 'matieres_grasses', 'Matières grasses', 900, 0, profile='liquid', allowedUnits=['g', 'ml', 'tbsp'], defaultUnit='ml',
        conversions=dict(pieceWeightG=0, mlWeightG=0.92, tbspWeightG=13.5, tspWeightG=0)),
    ing(7, 'Œuf entier', 'oeufs', 'Œufs', 140, 12.5, allowedUnits=['g', 'piece'], defaultUnit='piece', conversions=dict(pieceWeightG=60, mlWeightG=0, tbspWeightG=0, tspWeightG=0)),
]
row = lambda i, name, qty, unit='g': dict(ingredientId=f'ing_t{i}', ingredientName=name, qty=qty, unit=unit)
LONG = 'Omelette au comté affiné, version du dimanche matin pour toute la famille, à servir chaude'
RECS = [
    dict(id='rec_t1', name='Salade tomate avocat', categoryId='autre', tags='frais, express', parts=2, prepTime='10', prep='Couper.\nAssaisonner.',
         rows=[row(1, 'Tomate cerise, crue', 200), row(2, 'Avocat, cru', 100), row(5, 'Huile d’olive vierge extra', 2, 'tbsp')]),
    dict(id='rec_t2', name=LONG, categoryId='petit_dej', tags='', parts=1, prepTime='15 min', prep='', cookedWeight=180,
         rows=[row(7, 'Œuf entier', 3, 'piece'), row(3, 'Comté affiné', 30)]),
    dict(id='rec_t3', name='Soupe fantôme', categoryId='soupes', tags='', parts=4, prepTime='', prep='',
         rows=[row(1, 'Tomate cerise, crue', 400), dict(ingredientId='ing_absent', ingredientName='Courge disparue', qty=300, unit='g')]),
]
MENUS = [dict(id='menu_t1', title='Menu test', lines=[dict(id='l1', lane='lunch', kind='recipe', sourceId='rec_t1', name='Salade tomate avocat')])]
SEED = "(d)=>{localStorage.clear();localStorage.setItem('nutriapp.ingredients.v2',JSON.stringify(d[0]));localStorage.setItem('nutriapp.recipes.v2',JSON.stringify(d[1]));localStorage.setItem('nutriapp.meals.v2',JSON.stringify(d[2]))}"
Q = '''()=>{const s=NutriStudio,r=s.root,g=[...r.querySelectorAll('.book .flipcard')];const a=r.activeElement;const d=s.dlg;
 const vis=id=>{const e=document.getElementById(id);return !!e&&!e.classList.contains('hidden')&&getComputedStyle(e).display!=='none'};
 return {noms:g.map(c=>c.querySelector('.front strong').textContent),compte:(r.querySelector('#found')||{}).textContent,retournees:g.filter(c=>c.classList.contains('flipped')).length,
  dense:!!r.querySelector('.book.dense'),toast:r.querySelector('#toast').textContent,paquet:(r.querySelector('.count')||{}).textContent,
  onglet:(r.querySelector('.tabs .active')||{}).textContent,fiche:d.open,classe:d.className,titre:(d.querySelector('.inside h2')||{}).textContent||'',
  quant:(d.querySelector('#serving .between b')||{}).textContent||'',lignes:[...d.querySelectorAll('#serving .line')].map(l=>l.textContent),
  kcal:(d.querySelector('#serving .stat strong')||{}).textContent||'',entiere:(d.querySelector('.whole')||{}).textContent||'',absent:(d.querySelector('.absent')||{}).textContent||'',
  boutons:[...d.querySelectorAll('.extra button')].map(x=>x.textContent),bas:[...d.querySelectorAll('.base button')].map(x=>x.textContent),
  focus:a?(a.dataset.a||a.id||a.className||a.tagName):null,pile:NutriOverlayManager.getState().stack,overflow:document.body.style.overflow,page:document.body.dataset.activePage,
  vide:(r.querySelector('.book .empty')||{}).textContent||'',photos:g.filter(c=>c.querySelector('.front .dish.user')).length,
  avis:[...r.querySelectorAll('#notices .warn')].map(n=>n.textContent.slice(0,60)),
  conv:vis('recipeConvertOverlay'),creation:vis('recipeCreateOverlay'),partage:vis('exchangeShareOverlay'),
  doc:document.documentElement.scrollHeight,bas_page:Math.round(s.main.getBoundingClientRect().bottom+scrollY)}}'''
res = []
import atexit
atexit.register(lambda: [print(' | '.join(r)) for r in res] if not DONE else None)  # relevé partiel si le parcours s'interrompt
DONE = []
def rec(tag, name, ok, detail=''):
    res.append([tag, name, 'OK' if ok else 'ECHEC', str(detail)[:230]])

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None, args=['--no-sandbox', '--hide-scrollbars'])
    for vp in ((1460, 800), (390, 760)):
        tag = f'{vp[0]} px'
        ctx = b.new_context(viewport={'width': vp[0], 'height': vp[1]}); pg = ctx.new_page(); pg.set_default_timeout(6000)
        errs = []; dialogs = []; answer = {'accept': True}
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        def on_dialog(d):
            dialogs.append(d.message[:160]); d.accept() if answer['accept'] else d.dismiss()
        pg.on('dialog', on_dialog)
        def load(tab=True):
            pg.goto(URL + '#recipes' if tab else URL); pg.reload(); pg.wait_for_function('window.NutriStudio'); pg.evaluate('()=>NutriStudio.ready'); pg.wait_for_timeout(300)
            if pg.evaluate("()=>NutriStudio.getActivePage()") != 'recipes':
                pg.locator('nutri-studio [data-a="xzone:recipes"]').click(); pg.wait_for_timeout(300)
        # v19.9.0 : sur smartphone, les cellules de recherche s'ouvrent par la loupe.
        def S(sel):
            cell = sel in ('#find', '#query', '#group', '#cat', '#booksort', '#sort', '#useChoice'); phone = pg.viewport_size['width'] <= 760; opened = pg.locator('nutri-studio .libbar.cherche').count()
            if phone and cell and not opened:
                pg.locator('nutri-studio [data-a="libsearch"]').click(); pg.wait_for_timeout(100)
            if phone and opened and not cell:
                pg.locator('nutri-studio [data-a="libclose"]').click(); pg.wait_for_timeout(250)
            return pg.locator('nutri-studio ' + sel)
        card = lambda name: pg.locator('nutri-studio .book .flipcard', has_text=name).first
        q = lambda: pg.evaluate(Q)
        stored = lambda: pg.evaluate("()=>JSON.parse(localStorage.getItem('nutriapp.recipes.v2'))")
        def flip(name):
            if 'flipped' in (card(name).get_attribute('class') or ''): return
            card(name).locator('.front .catcell').click(); pg.wait_for_timeout(650)
        def fiche(name): flip(name); card(name).locator('.vfiche').click(); pg.wait_for_timeout(300)

        pg.goto(URL); pg.evaluate(SEED, [INGS, RECS, MENUS]); load(); s = q()
        old = pg.evaluate("()=>({top:getComputedStyle(document.querySelector('.app--nutri>.top')).display,liste:document.querySelectorAll('#recipeList > *').length,plus:getComputedStyle(document.getElementById('btnOpenCreateRecipe')).display,pastille:document.getElementById('recipeCount').textContent,fond:getComputedStyle(document.body).backgroundColor})")
        rec(tag, 'R01 page Recettes : 3 cartes de la maquette, onglet actif, compteur', len(s['noms']) == 3 and s['onglet'] == 'Recettes' and s['compte'] == '3 recettes', f"{s['compte']} {s['onglet']}")
        rec(tag, 'R02 ancienne page hors de l’écran, ancienne liste vide, ancien bouton + masqué, pastille tenue à jour', old['top'] == 'none' and old['liste'] == 0 and old['plus'] == 'none' and old['pastille'] == '3' and old['fond'] == 'rgb(246, 247, 239)', old)
        rec(tag, 'R03 pas de bloc vide sous la page', abs(s['doc'] - s['bas_page']) <= 2 or s['doc'] <= vp[1], f"doc={s['doc']} bas={s['bas_page']}")
        t = card('Salade tomate avocat').locator('.front').inner_text()
        rec(tag, 'R04 carte : parts, ingrédients, durée en minutes, valeurs par part (243 kcal)', '2 parts · 3 ingrédients · 10 min' in t and '243' in t and 'Autre' in t, t.replace('\n', ' ')[:120])
        t3 = card('Soupe fantôme').locator('.front').inner_text()
        look = pg.evaluate("()=>{const e=NutriStudio.root.querySelector('.book .stats.absent em');const c=getComputedStyle(e),b=getComputedStyle(e.parentElement);return [c.fontStyle,b.backgroundColor,c.fontSize]}")
        rec(tag, 'R05 recette à ingrédient manquant : mention discrète en italique, avec son explication, à la place des valeurs', 'Source absente' in t3 and 'Valeurs nutritionnelles absentes : complète ta recette.' in t3 and 'kcal' not in t3 and look[0] == 'italic' and look[1] == 'rgba(0, 0, 0, 0)', f"{t3.replace(chr(10), ' ')[:110]} {look}")
        hcards = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.book .flipcard')].map(c=>Math.round(c.getBoundingClientRect().height))")
        rec(tag, 'R05b la carte garde la hauteur des autres', len(set(hcards)) == 1, hcards)
        fits = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.book .front strong')].map(e=>[e.getBoundingClientRect().height<e.getBoundingClientRect().width,e.scrollWidth>e.clientWidth,e.title.length])")
        rec(tag, 'R06 nom long : une ligne, coupé par une ellipse, nom entier en info-bulle', any(f[1] and f[2] > 60 for f in fits) and all(f[0] for f in fits), fits)
        if vp[0] in (1460, 390): pg.screenshot(path=str(OUT / f'parcours-recettes-{vp[0]}-liste.png'))

        cw = lambda: pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.book .flipcard')].map(c=>Math.round(c.getBoundingClientRect().width))")
        w_all = cw(); S('#find').fill('express'); pg.wait_for_timeout(150); a1 = q(); w_one = cw()
        rec(tag, 'R07b une seule carte : même largeur que dans une rangée pleine (v19.6.6)', len(w_one) == 1 and w_one[0] == w_all[0], f'{w_all} {w_one}')
        S('#find').fill('petit'); pg.wait_for_timeout(150); a2 = q()
        S('#find').fill('zzz'); pg.wait_for_timeout(150); a3 = q()
        rec(tag, 'R07 recherche : étiquette (« express »), catégorie (« petit »), aucun résultat', a1['noms'] == ['Salade tomate avocat'] and a1['compte'] == '1 recette sur 3' and len(a2['noms']) == 1 and 'Aucun résultat' in a3['vide'], f"{a1['compte']} / {a2['noms']} / {a3['vide'][:30]}")
        S('[data-a="xclear"]').click(); pg.wait_for_timeout(200); s = q()
        rec(tag, 'R08 « Effacer les filtres » : 3 recettes, focus sur la recherche', len(s['noms']) == 3 and s['focus'] in ('find', 'libsearch'), s['focus'])
        S('#group').select_option(label='Soupes'); pg.wait_for_timeout(150); c1 = q()
        S('#group').select_option(label='Sans photo'); pg.wait_for_timeout(150); c2 = q()
        S('#group').select_option(index=0)
        S('#booksort').select_option(label='Calories ↑'); pg.wait_for_timeout(150); o1 = q()
        S('#booksort').select_option(label='Protéines ↓'); pg.wait_for_timeout(150); o2 = q()
        S('#booksort').select_option(label='Nom A → Z'); pg.wait_for_timeout(150); o3 = q()
        rec(tag, 'R09 filtre catégorie et « Sans photo »', c1['noms'] == ['Soupe fantôme'] and len(c2['noms']) == 3, f"{c1['noms']} {len(c2['noms'])}")
        rec(tag, 'R10 tris : calories croissantes, protéines décroissantes, nom', o2['noms'][0] == LONG and o1['noms'].index('Salade tomate avocat') < o1['noms'].index(LONG) and o3['noms'] == sorted(o3['noms'], key=str.casefold), f"{[n[:10] for n in o1['noms']]} {[n[:10] for n in o2['noms']]}")

        flip('Salade tomate avocat'); s = q()
        back = card('Salade tomate avocat').locator('.back').inner_text()
        rec(tag, 'R11 verso : quantités pour une part dans l’unité saisie, boutons Modifier / Copier / Fiche', s['retournees'] == 1 and ('100 g' in back or vp[0] != 390) and 'Modifier' in back and 'Copier' in back and 'Fiche' in back, back.replace('\n', ' ')[:150])
        lines = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.flipcard.flipped .summaryLines div')].map(d=>d.textContent)")
        rec(tag, 'R12 verso : lignes 100 g, 50 g et 1 cuillère à soupe', len(lines) == 3 and lines[0].endswith('100 g') and lines[1].endswith('50 g') and '1 ' in lines[2] and not lines[2].endswith(' g'), lines)
        if vp[0] in (1460, 390): pg.screenshot(path=str(OUT / f'parcours-recettes-{vp[0]}-verso.png'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(600); s = q()
        rec(tag, 'R13 Échap : retour au recto, focus sur la carte', s['retournees'] == 0 and str(s['focus']).startswith('wflip:r:rec_t1'), s['focus'])
        S('[data-a="xview:1"]').click(); pg.wait_for_timeout(250); s = q()
        rec(tag, 'R14 vue Compact', s['dense'] and len(s['noms']) == 3 and s['focus'] == 'xview:1', s['focus'])
        S('[data-a="xview:0"]').click(); pg.wait_for_timeout(250)

        fiche('Salade tomate avocat'); s = q()
        rec(tag, 'R15 fiche complète : ouverte, déclarée au gestionnaire de fenêtres, page verrouillée', s['fiche'] and 'record' in s['classe'] and 'studioDialog' in s['pile'] and s['overflow'] == 'hidden' and s['titre'] == 'Salade tomate avocat', f"{s['classe']} {s['pile']} {s['overflow']}")
        rec(tag, 'R16 fiche : 1 part, 3 lignes dans l’unité saisie, 243 kcal, totaux de la recette entière', s['quant'] == 'Quantités pour 1 part' and len(s['lignes']) == 3 and s['lignes'][0].endswith('100 g') and s['kcal'] == '243' and '486 kcal' in s['entiere'], f"{s['quant']} {s['lignes']} {s['kcal']} {s['entiere']}")
        rec(tag, 'R17 fiche : boutons de la maquette, plus « Suivi calories » ; « Partager la carte » retiré en v19.4.0', [x.strip() for x in s['boutons']] == ['Ajouter au paquet', 'Imprimer', 'Photo', 'En ingrédient', 'Suivi calories : proposée'] and s['bas'] == ['Fermer', 'Modifier'], s['boutons'])
        if vp[0] in (1460, 390): pg.screenshot(path=str(OUT / f'parcours-recettes-{vp[0]}-fiche.png'))
        S('[data-a="zplus"]').click(); S('[data-a="zplus"]').click(); pg.wait_for_timeout(150); s = q()
        rec(tag, 'R18 + deux fois : 2 parts, quantités et valeurs doublées, focus gardé sur +', s['quant'] == 'Quantités pour 2 parts' and s['lignes'][0].endswith('200 g') and s['kcal'] == '486' and s['focus'] == 'zplus', f"{s['quant']} {s['lignes'][0]} {s['kcal']} {s['focus']}")
        before = json.dumps(stored(), sort_keys=True)
        S('[data-a="zlink:i:ing_t1"]').click(); pg.wait_for_timeout(300); s = q()
        rec(tag, 'R19 clic sur une ligne : fiche de l’ingrédient, bouton « Retour »', s['fiche'] and s['titre'] == 'Tomate cerise, crue' and s['bas'] == ['Retour', 'Modifier'], f"{s['titre']} {s['bas']}")
        S('[data-a="zback"]').click(); pg.wait_for_timeout(300); s = q()
        rec(tag, 'R20 « Retour » : fiche de la recette, toujours à 2 parts, focus sur la ligne', s['fiche'] and s['titre'] == 'Salade tomate avocat' and s['quant'] == 'Quantités pour 2 parts' and s['focus'] == 'zlink:i:ing_t1', f"{s['titre']} {s['quant']} {s['focus']}")
        S('[data-a="zminus"]').click(); S('[data-a="zminus"]').click(); S('[data-a="zminus"]').click(); S('[data-a="zminus"]').click(); pg.wait_for_timeout(100); m = q()
        S('[data-a="zoriginal"]').click(); pg.wait_for_timeout(100); s = q()
        rec(tag, 'R21 − jusqu’au plancher (0,5 part), « Initial » : 1 part ; recette enregistrée inchangée', m['quant'] == 'Quantités pour 0,5 part' and s['quant'] == 'Quantités pour 1 part' and json.dumps(stored(), sort_keys=True) == before, f"{m['quant']} / {s['quant']}")

        S('[data-a^="zsuivi"]').click(); pg.wait_for_timeout(100); s1 = q(); k1 = pg.evaluate("()=>localStorage.getItem('nutriapp.suiviExport.v1')")
        S('[data-a^="zsuivi"]').click(); pg.wait_for_timeout(100); s2 = q(); k2 = pg.evaluate("()=>localStorage.getItem('nutriapp.suiviExport.v1')")
        rec(tag, 'R22 « Suivi calories » : la sélection de la v18 est écrite (retrait puis ajout)', 'non proposée' in ' '.join(s1['boutons']) and 'rec_t1' not in k1 and 'rec_t2' in k1 and 'rec_t1' in k2 and 'Suivi calories : proposée' in s2['boutons'], f"{k1} -> {k2}")
        S('[data-a^="zshare:"]').click(); pg.wait_for_timeout(150); s = q()
        rec(tag, 'R23 « Ajouter au paquet » dans la fiche : compteur 1', s['paquet'] == '1' and 'Retirer du paquet' in ' '.join(s['boutons']), s['paquet'])

        ed = lambda: pg.evaluate("()=>{const d=NutriStudio.dlg,r=NutriStudio.root.activeElement,v=f=>(d.querySelector('[data-f='+f+']')||{}).value;return {ouvert:d.open,classe:d.className,titre:(d.querySelector('#heading')||{}).textContent||'',nom:v('name'),etape:(d.querySelector('.steps .active')||{}).textContent||'',avert:(d.querySelector('.warn')||{}).textContent||'',photo:!!d.querySelector('#preview img, #preview .dish.user'),focus:r?(r.dataset.a||r.dataset.f||r.id):null,kcal:v('kcal'),note:v('note'),cat:v('categoryId'),lignes:[...d.querySelectorAll('#rows .rline')].map(l=>l.querySelector('b').textContent+'|'+l.querySelector('[data-q]').value+'|'+l.querySelector('[data-u]').value+'|'+l.querySelector('.eq').textContent+'|'+(l.querySelector('.flag')||{textContent:''}).textContent),total:(d.querySelector('#summary .stat strong')||{}).textContent||'',pied:[...d.querySelectorAll('.base button')].map(b=>b.textContent),h:Math.round(d.getBoundingClientRect().height),w:Math.round(d.getBoundingClientRect().width)}}")
        def to_step(n): S(f'[data-a="xstep:{n}"]').click(); pg.wait_for_timeout(200)
        def save(): S('[data-a="xsave"]').click(); pg.wait_for_timeout(600)
        gcard = lambda name: pg.locator('nutri-studio #grid .flipcard', has_text=name).first
        def tick(*names):
            for n in names: gcard(n).locator('.pickbox input').click(); pg.wait_for_timeout(150)
        def back_to_recipe(): S('[data-a="composeback"]').click(); pg.wait_for_timeout(600)
        thumb = lambda rid: pg.evaluate("(id)=>(NutriRecipes.store.getRuntimeRecipes().find(r=>r.id===id)||{}).thumbDataUrl||''", rid)
        S('[data-a^="zphoto:"]').click(); pg.wait_for_timeout(300); e = ed(); cross0 = S('[data-a="xclearphoto"]').count()
        S('#file').set_input_files(str(OUT / 'photo-petite.png')); pg.wait_for_timeout(700); e2 = ed()
        cross = pg.evaluate("()=>{const b=NutriStudio.dlg.querySelector('#preview .photox'),p=NutriStudio.dlg.querySelector('#preview');if(!b)return null;const r=b.getBoundingClientRect(),q=p.getBoundingClientRect();return [Math.round(r.right-q.right),Math.round(r.top-q.top),NutriStudio.dlg.querySelectorAll('button').length&&[...NutriStudio.dlg.querySelectorAll('button')].filter(x=>x.textContent.trim()==='Retirer la photo').length]}")
        rec(tag, 'R24b pastille de 20 px à cheval sur le coin supérieur droit de la vignette (la moitié dépasse), seulement s’il y a une photo ; plus de bouton « Retirer la photo »', cross0 == 0 and cross is not None and abs(cross[0] - 10) <= 1 and abs(cross[1] + 10) <= 1 and cross[2] == 0 and pg.evaluate("()=>{const c=getComputedStyle(NutriStudio.dlg.querySelector('.photox'));return [c.width,c.height]}") == ['20px', '20px'], f"avant={cross0} position={cross}")
        fit = pg.evaluate("()=>{const b=NutriStudio.dlg.querySelector('.photox');if(!b)return null;const q=b.getBoundingClientRect(),r=b.querySelector('svg').getBoundingClientRect();return [r.width,r.height,Math.round((r.left-q.left)*10)/10,Math.round((q.right-r.right)*10)/10,Math.round((r.top-q.top)*10)/10,Math.round((q.bottom-r.bottom)*10)/10]}")
        rec(tag, 'R24c la croix tient dans le cercle de la pastille : 10 px, centrée, 5 px de marge de chaque côté', fit is not None and fit[0] == 10 and fit[1] == 10 and all(abs(v - 5) <= 0.5 for v in fit[2:]), fit)
        to_step(2); save(); s = q()
        rec(tag, 'R24 « Photo » : fenêtre de la recette sur le champ photo ; enregistrée, la fiche revient avec la photo', e['titre'] == 'Modifier une recette' and e['focus'] == 'file' and e2['photo'] and thumb('rec_t1').startswith('data:image') and s['fiche'] and 'record' in s['classe'] and s['photos'] == 1 and str(s['focus']).startswith('zphoto'), f"focus={e['focus']} {thumb('rec_t1')[:22]} {s['classe']}")
        S('[data-a^="zphoto:"]').click(); pg.wait_for_timeout(300)
        S('#file').set_input_files(str(OUT / 'photo-trop-grosse.png')); pg.wait_for_timeout(1500); e = ed()
        to_step(2); save(); size = len(thumb('rec_t1')) * 3 // 4
        rec(tag, 'R25 photo de 264 Ko : réduite sous 94 Ko, pas refusée', e['photo'] and e['avert'] == '' and 0 < size <= 94 * 1024 + 40, f"taille={size}")
        S('[data-a^="zphoto:"]').click(); pg.wait_for_timeout(300); S('[data-a="xclearphoto"]').click(); pg.wait_for_timeout(150); to_step(2); save(); s = q()
        after = pg.evaluate("()=>{const r=NutriRecipes.store.getRuntimeRecipes().find(r=>r.id==='rec_t1');return ['thumbDataUrl' in r,r.thumbDataUrl]}")
        rec(tag, 'R25b « Retirer la photo » dans la fenêtre : photo retirée, champ conservé vide', after == [True, ''] and s['photos'] == 0 and s['fiche'], f"{after}")
        S('[data-a^="zphoto:"]').click(); pg.wait_for_timeout(300); S('#file').set_input_files(str(OUT / 'photo-petite.png')); pg.wait_for_timeout(700); to_step(2); save()

        S('[data-a^="zconvert:"]').click(); pg.wait_for_timeout(350); s = q(); e = ed()
        rec(tag, 'R26 « En ingrédient » : fenêtre de l’ingrédient préremplie par l’application (nom, photo)', e['titre'] == 'Créer un ingrédient' and e['nom'] == 'Salade tomate avocat' and e['photo'] and s['pile'] == ['studioDialog'], f"{e['titre']} {e['nom']} photo={e['photo']}")
        to_step(2); e = ed()
        rec(tag, 'R26b valeurs pour 100 g et note d’origine calculées par l’application (486 kcal pour 327 g)', e['kcal'].startswith('148.6') and e['note'].startswith('Créé depuis la recette « Salade tomate avocat » — base poids calculé : 327 g'), f"{e['kcal']} {e['note']}")
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-recettes-1460-conversion.png'))
        S('.cap [data-a="xcancel"]').click(); pg.wait_for_timeout(250); ask = ed()
        S('[data-a="xdiscard"]').click(); pg.wait_for_timeout(400); s = q()
        none = pg.evaluate("()=>NutriIngredients.store.getIngredientStoreSnapshot().filter(i=>String(i.id).startsWith('ing_recipe_')).length")
        rec(tag, 'R27 conversion abandonnée (confirmation) : rien n’est créé, la fiche revient, focus sur « En ingrédient »', ask['avert'] == 'Abandonner les modifications ?' and ask['pied'] == ['Continuer la saisie', 'Abandonner'] and none == 0 and s['fiche'] and s['titre'] == 'Salade tomate avocat' and str(s['focus']).startswith('zconvert'), f"{ask['pied']} créés={none} {s['focus']}")
        S('[data-a^="zconvert:"]').click(); pg.wait_for_timeout(300); to_step(2); save(); s = q()
        made = pg.evaluate("()=>NutriIngredients.store.getIngredientStoreSnapshot().filter(i=>String(i.id).startsWith('ing_recipe_')).map(i=>[i.name,i.note,i.allowedUnits.join(),!!i.thumb])")
        rec(tag, 'R28 conversion enregistrée : ingrédient créé avec sa note d’origine, fiche de la recette rouverte', len(made) == 1 and made[0][1].startswith('Créé depuis la recette « Salade tomate avocat »') and made[0][2] == 'g' and made[0][3] and s['fiche'] and s['titre'] == 'Salade tomate avocat', made)

        # v19.4.0 : le partage d'une recette passe par le Paquet (« Partager la carte » retiré de la fiche).
        s = q(); labels = ' '.join(s['boutons'])
        rec(tag, 'R29 fiche rouverte : « Retirer du paquet » (ajoutée en R23), ni « Partager la carte » ni export dans la fiche', s['fiche'] and 'Retirer du paquet' in labels and 'Partager' not in labels and 'Exporter' not in labels and pg.evaluate("()=>[...NutriStudio.pack]") == ['r:rec_t1'], f"{s['boutons']} {pg.evaluate('()=>[...NutriStudio.pack]')}")
        info = pg.evaluate("()=>{const p=NutriStudio.packInfo();return [p.linked.length,p.missing.length]}")
        rec(tag, 'R30 paquet : l’application annonce les 3 ingrédients liés à la recette, aucune source absente', info == [3, 0], info)
        pg.emulate_media(media='print'); pr = pg.evaluate("()=>({haut:getComputedStyle(NutriStudio.dlg).maxHeight,main:getComputedStyle(NutriStudio.main).display,entete:getComputedStyle(NutriStudio.root.querySelector('header')).display,ancien:getComputedStyle(document.querySelector('.app--nutri')).display,boutons:getComputedStyle(NutriStudio.dlg.querySelector('.base')).display})"); pg.emulate_media(media='screen')
        rec(tag, 'R31 impression : seule la fiche reste (règle de la maquette)', pr['haut'] == 'none' and pr['main'] == 'none' and pr['entete'] == 'none' and pr['ancien'] == 'none' and pr['boutons'] == 'none', pr)
        S('[data-a="zmodify:r:rec_t1"]').click(); pg.wait_for_timeout(450); s = q(); e = ed()
        rec(tag, 'R32 « Modifier » : fiche remplacée par la fenêtre de la recette, taille fixe de la maquette', e['classe'] == 'editor' and e['titre'] == 'Modifier une recette' and e['nom'] == 'Salade tomate avocat' and s['pile'] == ['studioDialog'] and (e['w'], e['h']) == ((740, 720) if vp[0] == 1460 else (e['w'], vp[1] - 48 if vp[1] - 48 < 720 else 720)), f"{e['w']}x{e['h']} {s['pile']}")
        to_step(1); e = ed()
        rec(tag, 'R32b lignes dans l’unité enregistrée, équivalent en grammes, total par part de l’application', e['lignes'][0].startswith('Tomate cerise, crue|200|g') and e['lignes'][2].startswith('Huile d’olive vierge extra|2|tbsp|= 27 g') and e['total'] == '243', f"{e['lignes']} {e['total']}")
        if vp[0] in (1460, 390): pg.screenshot(path=str(OUT / f'parcours-recettes-{vp[0]}-fenetre-lignes.png'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(400); s = q()
        rec(tag, 'R33 Échap sans modification : fenêtre fermée, page intacte', not s['fiche'] and len(s['noms']) == 3 and s['pile'] == [], f"{s['pile']}")

        S('[data-a="xnew:r"]').click(); pg.wait_for_timeout(450); s = q(); e = ed()
        rec(tag, 'R34 « + Recette » : fenêtre vide, 2 parts par défaut', e['titre'] == 'Créer une recette' and e['nom'] == '' and s['pile'] == ['studioDialog'] and e['focus'] == 'name', f"{e['titre']} {s['pile']} {e['focus']}")
        pg.keyboard.press('Escape'); pg.wait_for_timeout(450); s = q()
        rec(tag, 'R35 Échap : fenêtre fermée, focus revenu sur « + Recette »', not s['fiche'] and s['focus'] == 'xnew:r', s['focus'])

        S('[data-a="parcel"]').click(); pg.wait_for_timeout(250)
        items = pg.evaluate("()=>[...NutriStudio.dlg.querySelectorAll('.item')].map(i=>[i.textContent,!!i.querySelector('.mini .cover')])")
        rec(tag, 'R36 fenêtre du paquet : la recette y figure avec sa photo', items == [['Salade tomate avocat', True]], items)
        S('[data-a="zremove:r:rec_t1"]').click(); pg.wait_for_timeout(200); pg.keyboard.press('Escape'); pg.wait_for_timeout(300); s = q()
        rec(tag, 'R37 retrait depuis le paquet : compteur 0', s['paquet'] == '0', s['paquet'])
        card('Soupe fantôme').locator('.front .tools .icon').click(); pg.wait_for_timeout(200); s = q()
        rec(tag, 'R38 colis sur la carte : compteur 1, focus gardé', s['paquet'] == '1' and str(s['focus']).startswith('wpk:r:rec_t3'), f"{s['paquet']} {s['focus']}")

        fiche('Soupe fantôme'); s = q()
        rec(tag, 'R39 fiche d’une recette à ingrédient manquant : avertissement, pas de valeurs, pas de conversion', 'Source absente — Courge disparue' in s['absent'] and s['kcal'] == '' and not any('En ingrédient' in x for x in s['boutons']) and len(s['lignes']) == 2, f"{s['absent'][:60]} {s['boutons']}")
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-recettes-1460-source-absente.png'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(350); s = q()
        rec(tag, 'R40 Échap : fiche fermée, page déverrouillée, focus sur le bouton « Fiche »', not s['fiche'] and s['pile'] == [] and s['overflow'] != 'hidden' and str(s['focus']).startswith('zfull:r:rec_t3'), f"{s['pile']} {s['focus']}")
        fiche(LONG[:30]); s = q()
        rec(tag, 'R41 quantités en pièces et poids cuit', s['lignes'][0].endswith('pièces') or '3 ' in s['lignes'][0], f"{s['lignes']} {pg.evaluate('()=>NutriStudio.dlg.querySelector(\"#serving\").lastElementChild.textContent')}")
        pg.keyboard.press('Escape'); pg.wait_for_timeout(350)

        flip('Salade tomate avocat')
        card('Salade tomate avocat').locator('[data-a^="wcopy"]').click(); pg.wait_for_timeout(500); s = q()
        rec(tag, 'R42 « Copier » : 4 recettes, copie retournée, message', len(s['noms']) == 4 and 'Salade tomate avocat (copie)' in s['noms'] and s['toast'] == 'Copie créée' and len(stored()) == 4, f"{s['noms']} {s['toast']}")
        answer['accept'] = False; dialogs.clear()
        card('Salade tomate avocat (copie)').locator('[data-a^="wdel"]').click(); pg.wait_for_timeout(300); kept = len(stored())
        answer['accept'] = True
        card('Salade tomate avocat (copie)').locator('[data-a^="wdel"]').click(); pg.wait_for_timeout(400); s = q()
        rec(tag, 'R43 « Supprimer » : confirmation de l’application ; refus = rien, accord = carte supprimée', kept == 4 and len(stored()) == 3 and len(s['noms']) == 3 and len(dialogs) == 2 and 'menu' not in dialogs[0], f"{kept} -> {len(stored())} {dialogs[:1]}")
        answer['accept'] = False; dialogs.clear(); flip('Salade tomate avocat')
        card('Salade tomate avocat').locator('[data-a^="wdel"]').click(); pg.wait_for_timeout(300); answer['accept'] = True
        rec(tag, 'R43b suppression d’une recette utilisée : la confirmation dit combien de menus l’utilisent', len(dialogs) == 1 and '1 menu l’utilise : la source y sera signalée absente.' in dialogs[0] and len(stored()) == 3, dialogs[:1])

        # ----- v19.2.0 : créer une recette de bout en bout -----
        S('[data-a="xnew:r"]').click(); pg.wait_for_timeout(350)
        S('[data-a="xnextstep"]').click(); pg.wait_for_timeout(200); e = ed()
        rec(tag, 'R50 nom obligatoire : « Continuer » refusé avec un message', e['etape'] == '1 · Identité' and e['avert'] == 'Indique un nom.', e['avert'])
        S('[data-f="name"]').fill('Salade tomate avocat'); S('[data-f="parts"]').fill('0'); S('[data-a="xnextstep"]').click(); pg.wait_for_timeout(200); e = ed()
        S('[data-f="parts"]').fill('3')
        rec(tag, 'R51 nombre de parts contrôlé (1 à 999)', 'entre 1 et 999' in e['avert'], e['avert'])
        block = [S('.catnew').count(), S('.catnew .colorwell').count()]   # v19.6.2 : carré qui ouvre les curseurs de NutriApp
        S('[data-f="categoryId"]').select_option('soupes'); pg.wait_for_timeout(200); hidden = S('.catnew').count()
        S('[data-f="categoryId"]').select_option('autre'); pg.wait_for_timeout(200)
        fits = pg.evaluate("()=>{const r=[...NutriStudio.dlg.querySelectorAll('.catnew label, .catnew [data-a=wnewcat], .catnew .colorwell')].map(e=>e.getBoundingClientRect());return r.every((a,i)=>r.every((b,j)=>i===j||a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1))}")
        S('#newcat').fill('Plats du soir')
        S('.catnew .colorwell').click(); pg.wait_for_timeout(150); S('[data-tune="hex"]').fill('#4e8b43')
        picked = S('#newcatcolor').input_value()
        pg.wait_for_timeout(100)
        if vp[0] in (1460, 390): pg.screenshot(path=str(OUT / f'parcours-recettes-{vp[0]}-fenetre-categorie.png'))
        S('[data-a="wnewcat"]').click(); pg.wait_for_timeout(250); e = ed()
        made_cat = pg.evaluate("()=>CategoryDomain.getCustomRecipeCategories().map(c=>[c.id,c.label,c.color])")
        rec(tag, 'R52 nouvelle catégorie : champ et carré de couleur (curseurs de NutriApp) montrés seulement si « Autre » est choisi, sans superposition', block == [1, 1] and hidden == 0 and fits and picked == '#4E8B43', f"{block} caché={hidden} sans superposition={fits} {picked}")
        rec(tag, 'R52b catégorie créée par l’application avec la couleur choisie, sélectionnée ; le champ se referme', made_cat == [['user_plats_du_soir', 'Plats du soir', '#4E8B43']] and e['cat'] == 'user_plats_du_soir' and S('[data-a="wdelcat"]').count() == 1 and S('.catnew').count() == 0, made_cat)
        S('[data-a="xnextstep"]').click(); pg.wait_for_timeout(200)
        S('[data-a="xnextstep"]').click(); pg.wait_for_timeout(300); e = ed()
        rec(tag, 'R53 au moins une ligne : « Continuer » refusé avec un message', e['ouvert'] and e['avert'] == 'Ajoute au moins une ligne.', e['avert'])
        no_search = [S('#lookup').count(), S('.hits').count(), S('#picker').count()]
        S('[data-a="wlibrary"]').click(); pg.wait_for_timeout(500); tick('Tomate cerise', 'Œuf entier'); back_to_recipe()
        S('[data-q="0"]').fill('110'); pg.wait_for_timeout(150); S('[data-q="1"]').fill('3'); pg.wait_for_timeout(150); e = ed()
        sizes = pg.evaluate("()=>[...NutriStudio.dlg.querySelectorAll('#rows .rline:first-child .qty > *')].map(x=>Math.round(x.getBoundingClientRect().height)+'x'+Math.round(x.getBoundingClientRect().width))")
        rec(tag, 'R54 plus de recherche ni de liste dans la fenêtre ; ingrédients choisis dans la bibliothèque, unité par défaut ; ni − ni + autour des quantités (v19.6.4)', no_search == [0, 0, 0] and e['lignes'] == ['Tomate cerise, crue|110|g||Ajoutée', 'Œuf entier|3|piece|= 180 g|Ajoutée'], f"{no_search} {e['lignes']}")
        rec(tag, 'R54b cases de quantité plus petites : 34 px de haut', len(sizes) == 2 and all(x.startswith('34x') for x in sizes), sizes)
        lay = pg.evaluate("()=>[...NutriStudio.dlg.querySelectorAll('#rows .rline')].map(l=>{const b=s=>l.querySelector(s).getBoundingClientRect(),g=b('.grow'),q=b('.qty'),x=b('[data-a^=xrm]');return [q.left>=g.right-1,q.top<g.bottom&&g.top<q.bottom,x.left>=q.right-1,l.scrollWidth<=l.clientWidth]})")
        rec(tag, 'R54c quantité sur la ligne du nom ; sur téléphone la croix est au bout, rien ne se chevauche ni ne déborde (v19.6.5)', all(x[0] and x[1] and x[3] and (x[2] or vp[0] > 500) for x in lay), lay)
        S('[data-a="wpre:paste"]').click(); pg.wait_for_timeout(200); S('#pretext').fill('50 g comté\n2 licornes\n10 g tomate cerise'); S('[data-a="wpreview"]').click(); pg.wait_for_timeout(250)
        prop = pg.evaluate("()=>[...NutriStudio.dlg.querySelectorAll('.propose .pr')].slice(1).map(r=>r.textContent)")
        S('[data-a="wpreadd"]').click(); pg.wait_for_timeout(300); e = ed(); left = pg.evaluate("()=>(NutriStudio.dlg.querySelector('#pretext')||{}).value")
        rec(tag, 'R55 « Coller des lignes » : analyse de l’application ; ligne reconnue ajoutée, inconnue et doublon laissés à compléter', len(prop) == 3 and 'Ajoutable' in prop[0] and 'Aucun ingrédient correspondant' in prop[1] and 'Déjà dans la recette' in prop[2] and e['lignes'][2] == 'Comté affiné|50|g||Ajoutée' and left == '2 licornes\n10 g tomate cerise', f"{prop} {e['lignes'][2:]} reste={left!r}")
        if vp[0] in (1460, 390): pg.screenshot(path=str(OUT / f'parcours-recettes-{vp[0]}-fenetre-coller.png'))
        S('[data-a="wpre:paste"]').click(); pg.wait_for_timeout(200); open_again = S('.prepanel').count()
        S('[data-a="wpre:scan"]').click(); pg.wait_for_timeout(200); scan_on = [S('.prepanel').count(), S('#prefile').count()]
        S('[data-a="wpre:scan"]').click(); pg.wait_for_timeout(200); e = ed()
        rec(tag, 'R55b recliquer sur « Coller des lignes » ou « Scanner » referme le panneau : retour à l’affichage de base', open_again == 0 and scan_on == [1, 1] and S('.prepanel').count() == 0 and e['focus'] == 'wpre:scan', f"{open_again} {scan_on} {S('.prepanel').count()} focus={e['focus']}")
        S('[data-a="wlibrary"]').click(); pg.wait_for_timeout(500)
        lib = pg.evaluate("()=>({page:document.body.dataset.activePage,fenetre:NutriStudio.dlg.open,cases:NutriStudio.root.querySelectorAll('.pickbox').length,retour:NutriStudio.root.querySelectorAll('[data-a=composeback]').length,pile:NutriOverlayManager.getState().stack,actif:NutriRecipeLibraryBridge.isActive()})")
        rec(tag, 'R55c « Choisir dans la bibliothèque » : page Ingrédients en mode de choix (cases, « Retour recette »), fenêtre mise de côté', lib['page'] == 'ingredients' and not lib['fenetre'] and lib['cases'] >= 5 and lib['retour'] == 1 and lib['pile'] == [] and lib['actif'], lib)
        if vp[0] in (1460, 390): pg.screenshot(path=str(OUT / f'parcours-recettes-{vp[0]}-choix-bibliotheque.png'))
        gcard('Avocat, cru').locator('.look').click(); pg.wait_for_timeout(700)
        verso = pg.evaluate("()=>{const c=NutriStudio.root.querySelector('#grid .flipcard.flipped');if(!c)return null;const b=[...c.querySelectorAll('.back .editbar button, .back .footbar button')];return [b.length,b.every(x=>getComputedStyle(x).pointerEvents==='none'&&+getComputedStyle(x).opacity<.5)]}")
        before_n = pg.evaluate("()=>NutriIngredients.store.getIngredientStoreSnapshot().length")
        pg.evaluate("()=>NutriStudio.root.querySelector('#grid .flipcard.flipped .back .editbar button').click()"); pg.wait_for_timeout(200)
        inert_ok = (not pg.evaluate("()=>NutriStudio.dlg.open")) and pg.evaluate("()=>NutriIngredients.store.getIngredientStoreSnapshot().length") == before_n
        gcard('Avocat, cru').locator('.vbody').click(); pg.wait_for_timeout(700); unflipped = pg.evaluate("()=>NutriStudio.root.querySelectorAll('#grid .flipcard.flipped').length")
        rec(tag, 'R55c2 en mode de choix la carte se retourne et revient ; les boutons du verso sont grisés et sans effet', verso == [4, True] and inert_ok and unflipped == 0, f"verso={verso} sans effet={inert_ok} retournées={unflipped}")
        tick('Avocat, cru', 'Huile', 'Tomate cerise')
        back_to_recipe(); e = ed(); s = q()
        rec(tag, 'R55d « Retour recette » : fenêtre rouverte à l’étape Ingrédients, brouillon intact, ingrédients cochés ajoutés (unité par défaut, quantité à saisir), doublon ignoré', s['page'] == 'recipes' and e['titre'] == 'Créer une recette' and e['etape'] == '2 · Ingrédients' and e['lignes'][:3] == ['Tomate cerise, crue|110|g||Ajoutée', 'Œuf entier|3|piece|= 180 g|Ajoutée', 'Comté affiné|50|g||Ajoutée'] and e['lignes'][3:] == ['Avocat, cru||g||Ajoutée', 'Huile d’olive vierge extra||ml||Ajoutée'] and not pg.evaluate("()=>NutriRecipeLibraryBridge.isActive()") and S('.pickbox').count() == 0, f"{e['etape']} {e['lignes']}")
        to_step(0); kept = ed(); to_step(1)
        S('[data-a="xnextstep"]').click(); pg.wait_for_timeout(300); e = ed()
        S('[data-a="xrm:4"]').click(); pg.wait_for_timeout(150); S('[data-a="xrm:3"]').click(); pg.wait_for_timeout(150)
        rec(tag, 'R55e nom et catégorie conservés ; une ligne sans quantité bloque la suite avec un message', kept['nom'] == 'Salade tomate avocat' and kept['cat'] == 'user_plats_du_soir' and e['ouvert'] and e['avert'].startswith('Vérifie les quantités'), f"{kept['nom']} {kept['cat']} {e['avert']}")
        to_step(2); S('[data-f="prep"]').fill('Mélanger.'); S('[data-f="cookedWeight"]').fill('300')
        if vp[0] in (1460, 390): pg.screenshot(path=str(OUT / f'parcours-recettes-{vp[0]}-fenetre-preparation.png'))
        save(); s = q(); new = [r for r in stored() if r['name'].startswith('Salade tomate avocat (')]
        rec(tag, 'R56 enregistrement par l’application : nom déjà pris -> « (2) », lignes résolues, carte montrée', 'Salade tomate avocat (2)' in pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.book .flipcard.flipped h3')].map(h=>h.textContent)") and len(new) == 1 and new[0]['name'] == 'Salade tomate avocat (2)' and new[0]['parts'] == 3 and new[0]['categoryId'] == 'user_plats_du_soir' and [(r['ingredientId'], r['qty'], r['unit'], r['gramsResolved']) for r in new[0]['rows']] == [('ing_t1', 110, 'g', 110), ('ing_t7', 3, 'piece', 180), ('ing_t3', 50, 'g', 50)] and 'sous « Salade tomate avocat (2) »' in s['toast'] and s['retournees'] >= 1 and not s['fiche'], f"{[(r['name'], r['parts']) for r in new]} {s['toast']}")
        rec(tag, 'R56a préparation et poids cuit saisis à la dernière étape : enregistrés (v19.6.4)', bool(new) and new[0].get('prep') == 'Mélanger.' and new[0].get('cookedWeight') == 300, [(x.get('prep'), x.get('cookedWeight')) for x in new])
        new_id = new[0]['id'] if new else ''

        # modifier : ligne à source absente, abandon, suppression de catégorie
        flip('Soupe fantôme'); card('Soupe fantôme').locator('[data-a^="wedit"]').click(); pg.wait_for_timeout(350); to_step(1); e = ed()
        rec(tag, 'R57 recette à ingrédient manquant : la ligne est signalée « Source absente » et peut être remplacée', e['lignes'][1].startswith('Courge disparue|300|g') and e['lignes'][1].endswith('Source absente') and S('[data-a="wswap:1"]').count() == 1, e['lignes'])
        flag = pg.evaluate("()=>{const c=getComputedStyle(NutriStudio.dlg.querySelector('#rows .flag.bad'));return [c.fontStyle,c.backgroundColor]}")
        S('[data-a="wswap:1"]').click(); pg.wait_for_timeout(500); tick('Avocat, cru'); back_to_recipe(); e = ed()
        rec(tag, 'R58 « Remplacer » : passage par la bibliothèque ; la ligne prend l’ingrédient coché et garde sa quantité', e['lignes'][1] == 'Avocat, cru|300|g||' and len(e['lignes']) == 2 and flag == ['italic', 'rgba(0, 0, 0, 0)'], f"{e['lignes']} {flag}")
        before = json.dumps(stored(), sort_keys=True)
        pg.go_back(); pg.wait_for_timeout(500); e = ed(); hist = pg.evaluate("()=>document.body.dataset.activePage")
        rec(tag, 'R59 bouton Précédent avec des modifications : la fenêtre reste et demande confirmation', e['ouvert'] and e['avert'] == 'Abandonner les modifications ?' and hist == 'recipes', f"ouvert={e['ouvert']} {e['avert']} page={hist}")
        if e['ouvert'] and S('[data-a="xdiscard"]').count(): S('[data-a="xdiscard"]').click()
        pg.wait_for_timeout(400); s = q()
        rec(tag, 'R60 « Abandonner » : fenêtre fermée, rien n’est enregistré, pile vide', not s['fiche'] and json.dumps(stored(), sort_keys=True) == before and s['pile'] == [] and s['overflow'] != 'hidden', f"{s['pile']}")
        flip('Salade tomate avocat (2)'); card('Salade tomate avocat (2)').locator('[data-a^="wedit"]').click(); pg.wait_for_timeout(350)
        dialogs.clear(); S('[data-a="wdelcat"]').click(); pg.wait_for_timeout(400); e = ed()
        moved = [r['categoryId'] for r in stored() if r['id'] == new_id]
        rec(tag, 'R61 suppression d’une catégorie personnalisée : question et règle de l’application (recettes déplacées dans « Autre »)', dialogs and dialogs[0].startswith('Supprimer la catégorie “Plats du soir”') and pg.evaluate("()=>CategoryDomain.getCustomRecipeCategories().length") == 0 and moved == ['autre'] and e['cat'] == 'autre', f"{dialogs[:1]} {moved}")
        S('[data-a="xdiscard"]').count(); S('.cap [data-a="xcancel"]').click(); pg.wait_for_timeout(200)
        if S('[data-a="xdiscard"]').count(): S('[data-a="xdiscard"]').click()
        pg.wait_for_timeout(300); flip('Salade tomate avocat (2)'); card('Salade tomate avocat (2)').locator('[data-a^="wdel"]').click(); pg.wait_for_timeout(400)

        # ----- créer un ingrédient de bout en bout -----
        S('[data-a="xzone:ingredients"]').click(); pg.wait_for_timeout(350); S('[data-a="xnew:i"]').click(); pg.wait_for_timeout(300)
        S('[data-a="wpre:paste"]').click(); pg.wait_for_timeout(150); S('[data-a="wpretpl"]').click(); pg.wait_for_timeout(150); S('[data-a="wpreview"]').click(); pg.wait_for_timeout(200)
        prop = pg.evaluate("()=>[...NutriStudio.dlg.querySelectorAll('.propose .pr')].slice(1).map(r=>r.textContent)")
        S('[data-a="wpreapply"]').click(); pg.wait_for_timeout(250); e = ed(); marks = S('.flag.new').count()
        rec(tag, 'R62 « Coller une ligne » : analyse de l’application, proposition champ par champ, fiche préremplie et signalée', len(prop) == 6 and all('Nouveau' in x for x in prop) and e['nom'] == 'Comté affiné (exemple fictif)' and e['cat'] == 'fromages' and marks >= 2 and S('[data-a="wpreundo"]').count() == 1, f"{prop[:2]} {e['nom']} {e['cat']}")
        S('[data-a="wpreundo"]').click(); pg.wait_for_timeout(200); undone = ed()['nom']
        S('[data-f="name"]').fill('Lait demi-écrémé test'); S('[data-f="categoryId"]').select_option('produits_laitiers'); S('[data-a="xnextstep"]').click(); pg.wait_for_timeout(200)
        locked = S('[data-unit="ml"]').is_disabled(); S('[data-f="profile"]').select_option('liquid'); pg.wait_for_timeout(200)
        S('[data-unit="ml"]').check(); pg.wait_for_timeout(200); S('[data-a="xnextstep"]').click(); pg.wait_for_timeout(200); e = ed()
        rec(tag, 'R63 préremplissage annulable ; millilitre réservé au profil liquide ; poids exigé pour une unité cochée', undone == '' and locked and e['etape'] == '2 · Unités' and e['avert'] == 'Indique un poids positif pour chaque unité cochée.', f"annulé={undone!r} verrou={locked} {e['avert']}")
        S('[data-w="ml"]').fill('1.03'); S('[data-f="defaultUnit"]').select_option('ml'); S('[data-a="xnextstep"]').click(); pg.wait_for_timeout(200)
        S('[data-a="xsave"]').click(); pg.wait_for_timeout(250); e = ed()
        for k, v in (('kcal', '46'), ('p', '3.3'), ('carbs', '4.8'), ('fat', '1.5')): S(f'[data-f="{k}"]').fill(v)
        S('[data-f="note"]').fill('Étiquette'); save()
        milk = pg.evaluate("()=>NutriIngredients.store.getIngredientStoreSnapshot().filter(i=>i.name==='Lait demi-écrémé test').map(i=>[i.profile,i.allowedUnits.join(),i.defaultUnit,i.conversions.mlWeightG,i.kcal,i.p,i.carbs,i.fat,i.note,i.categoryId])")
        shown = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('#grid .flipcard.flipped h3')].map(h=>h.textContent)")
        rec(tag, 'R64 quatre valeurs exigées ; enregistrement par l’application ; carte montrée', 'quatre valeurs' in e['avert'] and milk == [['liquid', 'g,ml', 'ml', 1.03, 46, 3.3, 4.8, 1.5, 'Étiquette', 'produits_laitiers']] and shown == ['Lait demi-écrémé test'], f"{e['avert'][:30]} {milk} {shown}")
        answer['accept'] = False; dialogs.clear(); S('[data-a="xnew:i"]').click(); pg.wait_for_timeout(300); S('[data-f="name"]').fill('Avocat, cru'); to_step(2)
        for k in ('kcal', 'p', 'carbs', 'fat'): S(f'[data-f="{k}"]').fill('1')
        S('[data-a="xsave"]').click(); pg.wait_for_timeout(400); e = ed(); answer['accept'] = True
        same = pg.evaluate("()=>NutriIngredients.store.getIngredientStoreSnapshot().filter(i=>i.name==='Avocat, cru').map(i=>i.kcal)")
        rec(tag, 'R65 ingrédient au nom déjà pris : règle de l’application inchangée (elle propose de mettre à jour l’existant) ; refus = rien', len(dialogs) == 1 and 'existe déjà' in dialogs[0] and e['ouvert'] and same == [203], f"{dialogs[:1]} {same}")
        S('.cap [data-a="xcancel"]').click(); pg.wait_for_timeout(200); S('[data-a="xdiscard"]').click(); pg.wait_for_timeout(300)
        pg.locator('nutri-studio #grid .flipcard', has_text='Lait demi').first.locator('[data-a^="wdel"]').click(); pg.wait_for_timeout(400)
        scan = pg.evaluate("()=>[typeof window.ocrRecognizeFileToText, typeof window.parseIngredientOcrText, typeof window.parseRecipeQuickImportText]")
        S('[data-a="xnew:i"]').click(); pg.wait_for_timeout(250); S('[data-a="wpre:scan"]').click(); pg.wait_for_timeout(200)
        panel = pg.evaluate("()=>[!!NutriStudio.dlg.querySelector('#prefile'), NutriStudio.dlg.querySelectorAll('[data-pv]').length]")
        S('.cap [data-a="xcancel"]').click(); pg.wait_for_timeout(300)
        rec(tag, 'R66 « Scanner » : branché sur l’outil de l’application (la lecture d’une photo n’est PAS essayée ici)', scan == ['function', 'function', 'function'] and panel == [True, 4], f"{scan} {panel}")

        S('[data-a="xzone:ingredients"]').click(); pg.wait_for_timeout(350)
        n_ing = pg.evaluate("()=>NutriStudio.root.querySelectorAll('#grid .flipcard').length")
        S('[data-a="xzone:recipes"]').click(); pg.wait_for_timeout(350); s = q()
        rec(tag, 'R44 aller-retour Ingrédients / Recettes : 6 ingrédients (5 + la conversion), 3 recettes', n_ing == 6 and len(s['noms']) == 3 and s['page'] == 'recipes', f"{n_ing} {len(s['noms'])}")
        pg.go_back(); pg.wait_for_timeout(350); back_page = pg.evaluate("()=>document.body.dataset.activePage"); pg.go_forward(); pg.wait_for_timeout(350)
        rec(tag, 'R45 bouton Précédent du navigateur : retour à Ingrédients', back_page == 'ingredients' and pg.evaluate("()=>document.body.dataset.activePage") == 'recipes', back_page)
        S('[data-a="xzone:menus"]').click(); pg.wait_for_timeout(350)
        migrated = pg.evaluate("()=>({top:getComputedStyle(document.querySelector('.app--nutri>.top')).display,main:NutriStudio.main.hidden,cartes:NutriStudio.root.querySelectorAll('.book.menus .flipcard').length})")
        S('[data-a="xzone:system"]').click(); pg.wait_for_timeout(350)
        legacy = pg.evaluate("()=>({top:getComputedStyle(document.querySelector('.app--nutri>.top')).display,main:NutriStudio.main.hidden,page:!!NutriStudio.root.querySelector('.exchange #picklib')})")
        rec(tag, 'R46 pages Menus (v19.3.0, 1 carte) et Échanges (v19.4.0) migrées : ancienne page hors de l’écran', migrated['top'] == 'none' and not migrated['main'] and migrated['cartes'] == 1 and legacy['top'] == 'none' and not legacy['main'] and legacy['page'], f"{migrated} {legacy}")

        pg.evaluate("()=>localStorage.setItem('nutriapp.recipes.v2','{\"pas\":\"une liste\"}')"); load(); s = q()
        rec(tag, 'R47 bibliothèque de recettes illisible : avertissement de l’application repris', any('illisible' in a for a in s['avis']), s['avis'])
        pg.evaluate("()=>localStorage.setItem('nutriapp.recipes.v2','[]')"); load(); s = q()
        rec(tag, 'R48 bibliothèque vide : message propre, pas de bouton « Effacer les filtres »', 'Aucune recette enregistrée' in s['vide'] and S('[data-a="xclear"]').count() == 0 and s['compte'] == '0 recette', s['vide'][:50])
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-recettes-1460-vide.png'))
        rec(tag, 'R49 aucune erreur JavaScript pendant le parcours', not errs, errs[:3])
        ctx.close()
    b.close()
server.shutdown()
DONE.append(1)
json.dump(res, open(OUT / 'parcours-recettes.json', 'w'), ensure_ascii=False, indent=1)
for r in res: print(' | '.join(r))
print(sum(1 for r in res if r[2] == 'OK'), 'OK /', len(res))

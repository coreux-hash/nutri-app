"""Parcours de la page Ingrédients (v19.0.0, revu v19.1.0) dans un navigateur sans affichage, à 1460 et 390 px.
Usage : python qa/studio-parcours.py <dossier de sortie>      Variable facultative : CHROMIUM.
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
    ing(2, 'Avocat, cru', 'legumes', 'Légumes', 203, 1.6, note='Ciqual 2025'),
    ing(3, 'Comté affiné douze mois, lait cru, appellation d’origine protégée, portion', 'fromages', 'Fromages', 417, 26),
    ing(4, 'Fraise, crue', 'fruits', 'Fruits', 35, 0.6),
    ing(5, 'Huile d’olive vierge extra', 'matieres_grasses', 'Matières grasses', 900, 0, profile='liquid', allowedUnits=['g', 'ml', 'tbsp'], defaultUnit='ml',
        conversions=dict(pieceWeightG=0, mlWeightG=0.92, tbspWeightG=13.5, tspWeightG=0)),
    ing(6, 'Levure chimique', 'aides_techniques', 'Aides techniques (levure, gélifiants…)', 100, 5),
]
RECS = [dict(id='rec_t1', name='Salade test', categoryId='autre', parts=2, rows=[dict(ingredientId='ing_t1', ingredientName='Tomate cerise, crue', qty=100, unit='g')])]
MENUS = [dict(id='menu_t1', title='Menu test', lines=[dict(id='l1', lane='lunch', kind='ingredient', sourceId='ing_t2', name='Avocat, cru')])]
SEED = "(d)=>{localStorage.setItem('nutriapp.ingredients.v2',JSON.stringify(d[0]));localStorage.setItem('nutriapp.recipes.v2',JSON.stringify(d[1]));localStorage.setItem('nutriapp.meals.v2',JSON.stringify(d[2]))}"
Q = '''()=>{const s=NutriStudio,r=s.root,g=[...r.querySelectorAll('#grid .flipcard')];const a=r.activeElement;
 return {noms:g.map(c=>c.querySelector('.name').textContent),compte:(r.querySelector('#num')||{}).textContent,retournees:g.filter(c=>c.classList.contains('flipped')).length,
  compact:!!r.querySelector('#grid.compact'),toast:r.querySelector('#toast').textContent,paquet:(r.querySelector('.count')||{}).textContent,
  onglet:(r.querySelector('.tabs .active')||{}).textContent,fiche:s.dlg.open,classe:s.dlg.className,avert:(s.dlg.querySelector('.warn')||{}).textContent||'',
  focus:a?(a.dataset.a||a.id||a.className||a.tagName):null,pile:NutriOverlayManager.getState().stack,overflow:document.body.style.overflow,page:document.body.dataset.activePage,
  mainCache:s.main.hidden,vide:(r.querySelector('#grid .empty')||{}).textContent||'',photos:g.filter(c=>c.querySelector('.front .pic img')).length,cases:r.querySelectorAll('.pickbox').length,
  avis:[...r.querySelectorAll('#notices .warn')].map(n=>n.textContent.slice(0,60))}}'''
res = []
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
            dialogs.append(d.message[:110]); d.accept() if answer['accept'] else d.dismiss()
        pg.on('dialog', on_dialog)
        def load():
            pg.goto(URL); pg.wait_for_function('window.NutriStudio'); pg.evaluate('()=>NutriStudio.ready'); pg.wait_for_timeout(300)
        # v19.9.0 : sur smartphone, les cellules de recherche s'ouvrent par la loupe.
        def S(sel):
            cell = sel in ('#find', '#query', '#group', '#cat', '#booksort', '#sort', '#useChoice'); phone = pg.viewport_size['width'] <= 760; opened = pg.locator('nutri-studio .libbar.cherche').count()
            if phone and cell and not opened:
                pg.locator('nutri-studio [data-a="libsearch"]').click(); pg.wait_for_timeout(100)
            if phone and opened and not cell:
                pg.locator('nutri-studio [data-a="libclose"]').click(); pg.wait_for_timeout(250)
            return pg.locator('nutri-studio ' + sel)
        card = lambda name: pg.locator('nutri-studio .flipcard', has_text=name).first
        q = lambda: pg.evaluate(Q)
        load(); pg.evaluate(SEED, [INGS, RECS, MENUS]); load()

        s = q()
        rec(tag, '01 six cartes, triées par nom, compteur de la maquette', len(s['noms']) == 6 and s['noms'] == sorted(s['noms'], key=lambda n: n.lower()) and s['compte'] == '6 ingrédients', f"{s['compte']} · {[n[:12] for n in s['noms']]}")
        rec(tag, '02 ancienne page et ancien bouton + hors de l’écran, ancienne grille vide', pg.evaluate("()=>getComputedStyle(document.querySelector('.app--nutri>.top')).display==='none'&&getComputedStyle(document.getElementById('btnOpenCreate')).display==='none'&&document.getElementById('ingGrid').children.length===0"))
        S('#query').fill('cru legumes'); pg.wait_for_timeout(150); s = q()
        rec(tag, '03 recherche « cru legumes » : chaque mot, nom ou catégorie', s['compte'] == '2 ingrédients sur 6', s['compte'])
        S('#query').fill('zzz'); pg.wait_for_timeout(150); s = q()
        rec(tag, '04 aucun résultat : message et « Effacer les filtres »', 'Aucun ingrédient trouvé' in s['vide'], s['vide'])
        S('[data-a="reset"]').click(); s = q()
        rec(tag, '05 filtres effacés', s['compte'] == '6 ingrédients', s['compte'])
        S('#cat').select_option(label='Légumes'); a = q()['compte']; S('#cat').select_option(label='Sans photo'); c = q()['compte']; S('#cat').select_option(index=0)
        S('#useChoice').select_option(index=1); d = q()['compte']; S('#useChoice').select_option(index=2); e = q()['compte']; S('#useChoice').select_option(index=0)
        rec(tag, '06 catégorie, « Sans photo », « Jamais utilisé », « Utilisé en recette »', [a, c, d, e] == ['2 ingrédients sur 6', '6 ingrédients', '5 ingrédients sur 6', '1 ingrédient sur 6'], [a, c, d, e])
        S('#sort').select_option(index=2); first = q()['noms'][0]; S('#sort').select_option(index=3); low = q()['noms'][0]; S('#sort').select_option(index=0); init = q()['noms'][0]; S('#sort').select_option(index=1)
        rec(tag, '07 tris Protéines ↓, Calories ↑, Ordre initial', first.startswith('Comté') and low.startswith('Tomate') and init.startswith('Tomate'), [first[:10], low[:10], init[:10]])
        S('[data-a="xview:1"]').click(); c = q()['compact']; S('[data-a="xview:0"]').click()
        rec(tag, '08 Collection / Compact', c and not q()['compact'])

        card('Fraise').locator('.look').click(); pg.wait_for_timeout(600); s = q()
        rec(tag, '09 clic sur la carte : elle se retourne, focus au verso', s['retournees'] == 1 and 'vbody' in str(s['focus']), s['focus'])
        pg.keyboard.press('Escape'); pg.wait_for_timeout(600)
        rec(tag, '10 Échap sur une carte retournée : retour au recto', q()['retournees'] == 0)
        card('Fraise').locator('.look').click(); pg.wait_for_timeout(600)
        ed = lambda: pg.evaluate("()=>{const d=NutriStudio.dlg,r=NutriStudio.root.activeElement;return {ouvert:d.open,classe:d.className,titre:(d.querySelector('#heading')||{}).textContent||'',nom:(d.querySelector('[data-f=name]')||{}).value,etape:(d.querySelector('.steps .active')||{}).textContent||'',avert:(d.querySelector('.warn')||{}).textContent||'',photo:!!d.querySelector('#preview img'),focus:r?(r.dataset.a||r.dataset.f||r.id):null}}")
        card('Fraise').locator('[data-a^="wedit"]').click(); pg.wait_for_timeout(300); s = q(); e = ed()
        rec(tag, '11 « Modifier » : fenêtre de la maquette, champs remplis, une entrée dans la pile', e['titre'] == 'Modifier un ingrédient' and e['nom'] == 'Fraise, crue' and e['classe'] == 'editor' and s['pile'] == ['studioDialog'] and s['overflow'] == 'hidden', f"{e} {s['pile']}")
        S('[data-f="name"]').fill('Fraise gariguette, crue'); S('[data-a="xstep:2"]').click(); pg.wait_for_timeout(200); S('[data-a="xsave"]').click(); pg.wait_for_timeout(500); s = q()
        rec(tag, '12 enregistrement : la carte de la maquette est redessinée avec le nouveau nom', any(n == 'Fraise gariguette, crue' for n in s['noms']) and s['pile'] == [] and len(s['noms']) == 6 and s['toast'] == 'Ingrédient enregistré', f"{s['pile']} {s['toast']}")
        S('[data-a="xnew:i"]').click(); pg.wait_for_timeout(300); e = ed(); pile = q()['pile']
        pg.keyboard.press('Escape'); pg.wait_for_timeout(400); s = q()
        rec(tag, '13 « + Ingrédient » : fenêtre vide ; Échap la ferme, focus rendu au bouton', e['nom'] == '' and e['titre'] == 'Créer un ingrédient' and pile == ['studioDialog'] and s['pile'] == [] and s['focus'] == 'xnew:i' and s['overflow'] != 'hidden', f"pile={pile} focus={s['focus']}")
        card('Levure').locator('.look').click(); pg.wait_for_timeout(600); card('Levure').locator('[data-a^="wcopy"]').click(); pg.wait_for_timeout(400); s = q()
        rec(tag, '14 « Copier » : copie créée, montrée au verso, message', 'Levure chimique (copie)' in s['noms'] and s['compte'] == '7 ingrédients' and s['toast'] == 'Copie créée' and s['retournees'] >= 1, s['toast'])
        dialogs.clear(); card('Tomate').locator('.look').click(); pg.wait_for_timeout(600); card('Tomate').locator('[data-a^="wdel"]').click(); pg.wait_for_timeout(250); s = q()
        rec(tag, '15 suppression d’un ingrédient utilisé : refusée, carte conservée', len(s['noms']) == 7 and dialogs and dialogs[0].startswith('Suppression impossible'), dialogs[:1])
        dialogs.clear(); answer['accept'] = False; card('(copie)').locator('[data-a^="wdel"]').click(); pg.wait_for_timeout(250); kept = len(q()['noms'])
        answer['accept'] = True; card('(copie)').locator('[data-a^="wdel"]').click(); pg.wait_for_timeout(300); s = q()
        rec(tag, '16 suppression : annulée puis confirmée', kept == 7 and len(s['noms']) == 6 and s['toast'] == 'Carte supprimée' and len(dialogs) == 2, dialogs[:1])

        card('Avocat').locator('.look').click(); pg.wait_for_timeout(600); card('Avocat').locator('.vfiche').click(); pg.wait_for_timeout(250); s = q()
        uses = pg.evaluate("()=>[...NutriStudio.dlg.querySelectorAll('.inside h3')].map(h=>h.textContent+' : '+h.nextElementSibling.textContent)")
        rec(tag, '17 fiche complète : pile centrale, utilisations directes, note', s['fiche'] and s['pile'] == ['studioDialog'] and uses == ['Utilisations directes : Menu test', 'Note et source : Ciqual 2025'], uses)
        S('[data-a^="zphoto:"]').click(); pg.wait_for_timeout(300); e = ed()
        S('#file').set_input_files(str(OUT / 'photo-trop-grosse.png')); pg.wait_for_timeout(1500); e2 = ed()
        size = pg.evaluate("()=>{const i=NutriStudio.dlg.querySelector('#preview img');if(!i)return 0;const u=i.src;return Math.ceil((u.length-u.indexOf(',')-1)*3/4)}")
        rec(tag, '18 « Photo » dans la fiche : fenêtre de l’ingrédient sur le champ photo ; une photo de 264 Ko est réduite sous 94 Ko, pas refusée', e['titre'] == 'Modifier un ingrédient' and e['focus'] == 'file' and e2['photo'] and 0 < size <= 94 * 1024 and e2['avert'] == '', f"focus={e['focus']} taille={size} avert={e2['avert']}")
        S('[data-a="xstep:2"]').click(); pg.wait_for_timeout(200); S('[data-a="xsave"]').click(); pg.wait_for_timeout(600); s = q()
        inside = pg.evaluate("()=>!!NutriStudio.dlg.querySelector('.portrait .pic img')")
        rec(tag, '19 photo enregistrée : la fiche revient, photo visible sur la carte et dans la fiche', s['photos'] == 1 and inside and s['fiche'] and 'record' in s['classe'] and str(s['focus']).startswith('zphoto'), f"{s['classe']} {s['focus']}")
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-1460-fiche-avec-photo.png'))
        pg.evaluate("()=>window.__print=matchMedia('print').matches"); pg.emulate_media(media='print')
        pr = pg.evaluate("()=>{const r=NutriStudio.root;return [getComputedStyle(r.querySelector('header')).display,getComputedStyle(r.querySelector('main')).display,getComputedStyle(NutriStudio.dlg.querySelector('.extra')).display,getComputedStyle(document.querySelector('.app--nutri')).display,getComputedStyle(NutriStudio.dlg).display]}")
        pg.emulate_media(media='screen')
        rec(tag, '20 impression : seule la fiche reste, sans ses boutons', pr[:4] == ['none', 'none', 'none', 'none'] and pr[4] == 'block', pr)
        # v19.4.0 : « Partager la carte » a quitté la fiche (décision du 28 décembre) ; le partage passe par le Paquet.
        # L'ancienne fenêtre au-dessus d'une page migrée reste vérifiée par qa/studio-parcours-echanges.py (Sauvegarde, Archivage).
        s1 = q(); labels = pg.evaluate("()=>[...NutriStudio.dlg.querySelectorAll('button')].map(b=>(b.textContent||b.getAttribute('aria-label')||'').trim())")
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300); s3 = q()
        rec(tag, '21 fiche sans « Partager la carte » (v19.4.0) ; Échap ferme la fiche et rend le défilement', s1['fiche'] and not any('Partager' in x or 'Exporter' in x for x in labels) and any('paquet' in x for x in labels) and not s3['fiche'] and s3['pile'] == [] and s3['overflow'] != 'hidden', f"{labels} -> {s3['pile']}")
        card('Avocat').locator('.vfiche').click(); pg.wait_for_timeout(250); S('[data-a^="zphoto:"]').click(); pg.wait_for_timeout(300)
        S('[data-a="xclearphoto"]').click(); pg.wait_for_timeout(150); e = ed()
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300); ask = ed()
        S('[data-a="xstay"]').click(); pg.wait_for_timeout(200); S('[data-a="xstep:2"]').click(); pg.wait_for_timeout(200); S('[data-a="xsave"]').click(); pg.wait_for_timeout(600); s = q()
        rec(tag, '22 « Retirer la photo » dans la fenêtre ; Échap avec une modification demande confirmation ; enregistré : photo retirée, fiche revenue', not e['photo'] and ask['ouvert'] and ask['avert'] == 'Abandonner les modifications ?' and s['photos'] == 0 and s['fiche'] and 'record' in s['classe'], f"{ask['avert']} photos={s['photos']}")
        S('[data-a^="zmodify"]').click(); pg.wait_for_timeout(300); s = q(); e = ed()
        rec(tag, '23 « Modifier » depuis la fiche : fiche remplacée par la fenêtre de l’ingrédient, une seule entrée dans la pile', e['classe'] == 'editor' and e['nom'] == 'Avocat, cru' and s['pile'] == ['studioDialog'], s['pile'])
        S('.cap [data-a="xcancel"]').click(); pg.wait_for_timeout(300)

        pg.evaluate("()=>NutriStudio.root.querySelectorAll('.flipcard.flipped .vbody').forEach(v=>v.click())"); pg.wait_for_timeout(600)
        card('Comté').locator('.tools .icon').click(); pg.wait_for_timeout(200); s = q()
        S('[data-a="parcel"]').click(); pg.wait_for_timeout(250)
        txt = pg.evaluate('()=>NutriStudio.dlg.textContent')
        rec(tag, '24 paquet : compteur à 1, fenêtre « Mon paquet » avec la carte, sans annonce de version', s['paquet'] == '1' and 'Comté' in txt and 'v19.4.0' not in txt and 'Ouvrir Échanges' in txt, s['paquet'])
        S('[data-a="zexchange"]').click(); pg.wait_for_timeout(350); s = q()
        vis = pg.evaluate("()=>{const r=NutriStudio.root,t=document.querySelector('.app--nutri>.top');return !!r.querySelector('.exchange #sendpanel')&&r.querySelector('#sendpanel').textContent.includes('Comté')&&getComputedStyle(t).display==='none'}")
        rec(tag, '25 « Ouvrir Échanges » : page Échanges du Studio (v19.4.0), la carte est dans « Mon paquet », ancienne page hors de l’écran', s['page'] == 'system' and s['onglet'] == 'Échanges' and not s['mainCache'] and vis and not s['fiche'], s['onglet'])
        for key, pid, label in (('recipes', 'pageRecipes', 'Recettes'), ('menus', 'pageMenus', 'Menus')):
            S(f'[data-a="xzone:{key}"]').click(); pg.wait_for_timeout(350); s = q()
            vis = pg.evaluate("(id)=>{const p=document.getElementById(id).getBoundingClientRect();return p.width>200&&p.height>60}", pid)
            fab = pg.evaluate("(id)=>{const b=document.getElementById(id);const r=b.getBoundingClientRect();return r.width>0&&getComputedStyle(b).display!=='none'}", 'btnOpenCreateRecipe' if key == 'recipes' else 'btnOpenCreateMenu')
            # v19.1.0 (Recettes) et v19.3.0 (Menus) : pages migrées, voir qa/studio-parcours-recettes.py et qa/studio-parcours-menus.py
            new = pg.evaluate("()=>!!NutriStudio.root.querySelector('.book')&&!NutriStudio.main.hidden")
            rec(tag, f'26 onglet {label} : page de la maquette, adresse #{key}', s['page'] == key and s['onglet'] == label and new and not fab and pg.evaluate('()=>location.hash') == '#' + key, f"page maquette={new} ancien bouton+={fab}")
            if vp[0] == 1460: pg.screenshot(path=str(OUT / f'parcours-1460-{key}-ancien-aspect.png'))
        pg.go_back(); pg.wait_for_timeout(300); s = q()
        rec(tag, '27 bouton Retour du navigateur : onglet précédent', s['page'] == 'recipes' and s['onglet'] == 'Recettes', s['page'])

        # Le choix d'ingrédients par la page (ancienne fenêtre de recette) n'est plus proposé à l'écran ; son code est conservé
        # (décision du propriétaire remise à plus tard). On l'ouvre ici par l'application pour vérifier qu'il fonctionne toujours.
        pg.evaluate('()=>{RecipeEditor.clear();window.openRecipeCreateModal()}'); pg.wait_for_timeout(300)
        pg.evaluate('()=>NutriRecipeLibraryBridge.openIngredientLibraryFromRecipe()'); pg.wait_for_timeout(400); s = q()
        rec(tag, '28 choix d’ingrédients pour une recette : page Ingrédients, cases visibles, « Retour recette »', s['page'] == 'ingredients' and s['cases'] == 6 and S('[data-a="composeback"]').count() == 1, s['cases'])
        card('Tomate').locator('.pickbox input').click(); pg.wait_for_timeout(200); card('Huile').locator('.pickbox input').click(); pg.wait_for_timeout(200); s = q()
        sel = pg.evaluate("()=>['ing_t1','ing_t5','ing_t2'].map(i=>NutriRecipeLibraryBridge.isIngredientSelected(i))")
        boxes = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.pickbox input:checked')].length")
        rec(tag, '29 clic sur la case : ingrédient coché, carte non retournée', sel == [True, True, False] and boxes == 2 and s['retournees'] == 0, f"{sel} cases={boxes}")
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-1460-choix-pour-recette.png'))
        S('[data-a="composeback"]').click(); pg.wait_for_timeout(450); s = q()
        rows = pg.evaluate("()=>document.querySelectorAll('#cmRecipeBody > *').length")
        rec(tag, '30 « Retour recette » : fenêtre recette rouverte avec les 2 ingrédients', s['page'] == 'recipes' and rows == 2 and 'recipeCreate' in s['pile'], f"lignes={rows} pile={s['pile']}")
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        S('[data-a="xzone:ingredients"]').click(); pg.wait_for_timeout(300); s = q()
        rec(tag, '31 retour à Ingrédients : plus de case, paquet conservé', s['cases'] == 0 and s['paquet'] == '1' and len(s['noms']) == 6, s['cases'])

        pg.evaluate("()=>localStorage.setItem('nutriapp.ingredients.v2','{\"pas\":\"une liste\"}')"); load(); s = q()
        rec(tag, '32 bibliothèque illisible : avertissement de l’application repris au-dessus de la grille', any('illisible' in a for a in s['avis']), s['avis'])
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-1460-bibliotheque-illisible.png'))
        pg.evaluate("()=>localStorage.setItem('nutriapp.ingredients.v2','[]')"); load(); s = q()
        rec(tag, '33 bibliothèque vide : message propre, pas de bouton « Effacer les filtres »', 'Aucun ingrédient enregistré' in s['vide'] and S('[data-a="reset"]').count() == 0 and s['compte'] == '0 ingrédient', s['vide'][:50])
        rec(tag, '34 aucune erreur JavaScript pendant le parcours', not errs, errs[:3])
        ctx.close()
    b.close()
server.shutdown()
json.dump(res, open(OUT / 'parcours.json', 'w'), ensure_ascii=False, indent=1)
for r in res: print(' | '.join(r))
print(sum(1 for r in res if r[2] == 'OK'), 'OK /', len(res))

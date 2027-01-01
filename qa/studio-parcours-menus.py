"""Parcours de la page Menus et de l'Atelier (v19.3.0) dans un navigateur sans affichage, à 1460 et 390 px.
Usage : python qa/studio-parcours-menus.py <dossier de sortie>      Variable facultative : CHROMIUM.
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
line = lambda i, lane, kind, sid, name, meta='': dict(id=f'l{i}', lane=lane, kind=kind, sourceId=sid, name=name, meta=meta)
MENUS = [
    dict(id='m1', title='Journée test', category='Quotidien', tags='frais', objective='Tenir la journée', prep='Préparer la veille.', createdAt='2026-11-01T08:00:00.000Z', updatedAt='2026-12-02T08:00:00.000Z', origin='saved', sourceId='src_m1',
         lines=[line(1, 'breakfast', 'recipe', 'rec_t2', 'Omelette'), line(2, 'lunch', 'recipe', 'rec_t1', 'Salade tomate avocat'), line(3, 'lunch', 'recipe', 'rec_t1', 'Salade tomate avocat'),
                dict(line(4, 'snack', 'ingredient', 'ing_t2', 'Avocat, cru'), sourceOriginalId='orig_4'), line(5, 'dinner', 'note', '', 'Soupe du placard', 'Note libre de composition')]),
    dict(id='m2', title='Menu aux sources perdues', category='Sport', tags='', objective='', prep='', updatedAt='2026-12-01T08:00:00.000Z',
         lines=[line(6, 'dinner', 'recipe', 'rec_t3', 'Soupe fantôme'), line(7, 'lunch', 'recipe', 'rec_zz', 'Recette disparue')]),
    dict(id='m3', title='Idées en vrac', category='', tags='', objective='Notes seulement', prep='', updatedAt='2026-11-30T08:00:00.000Z', lines=[line(8, 'lunch', 'note', '', 'Tartines')]),
    dict(id='m4', title='Brouillon vide', category='Famille', tags='', objective='', prep='', updatedAt='2026-11-29T08:00:00.000Z', lines=[]),
]
SEED = "(d)=>{localStorage.clear();localStorage.setItem('nutriapp.ingredients.v2',JSON.stringify(d[0]));localStorage.setItem('nutriapp.recipes.v2',JSON.stringify(d[1]));localStorage.setItem('nutriapp.meals.v2',JSON.stringify(d[2]))}"
Q = """()=>{const s=NutriStudio,r=s.root,g=[...r.querySelectorAll('.book .flipcard')],a=r.activeElement,d=s.dlg,t=r.querySelector('#tray'),b=r.querySelector('#bench');
 const vis=id=>{const e=document.getElementById(id);return !!e&&!e.classList.contains('hidden')&&getComputedStyle(e).display!=='none'};
 const txt=(n,sel)=>((n&&n.querySelector(sel))||{}).textContent||'';
 return {noms:g.map(c=>txt(c,'.front strong')),statuts:g.map(c=>(s.cardByKey(c.dataset.key)||{}).statusLabel||''),hauteurs:g.map(c=>Math.round(c.getBoundingClientRect().height)),compte:txt(r,'#found'),toast:txt(r,'#toast'),paquet:txt(r,'.count'),
  fiche:d.open,classe:d.className,titre:txt(d,'.inside h2')||txt(d,'#heading'),texte:d.open?d.textContent:'',lignes:[...d.querySelectorAll('.inside .line')].map(l=>l.textContent),voir:d.querySelectorAll('[data-a^="zlink"]').length,
  boutons:[...d.querySelectorAll('.extra button')].map(x=>x.textContent),bas:[...d.querySelectorAll('.base button')].map(x=>x.textContent),alerte:txt(d,'.warn'),
  focus:a?(a.dataset.a||a.id||a.dataset.f||a.className||a.tagName):null,pile:NutriOverlayManager.getState().stack,page:document.body.dataset.activePage,
  vide:txt(r,'.book .empty'),avis:[...r.querySelectorAll('#notices .warn')].map(n=>n.textContent.slice(0,60)),partage:vis('exchangeShareOverlay'),
  atelier:!!b,chapeau:txt(b,'.cap small'),nom:b?b.querySelector('[data-f="title"]').value:'',vivant:txt(b,'#livecard strong'),carte:(()=>{const c=b&&b.querySelector('#livecard .flipcard');if(!c)return [];const k=c.getBoundingClientRect();return [Math.round(k.width),Math.round(k.height)]})(),total:txt(b,'#livecard .stats').trim(),etat:'',kpis:(()=>{const k=[...r.querySelectorAll('#lanes .item small')].map(x=>x.textContent),n=t=>k.filter(x=>x===t).length;return [[...r.querySelectorAll('#lanes .slot')].filter(x=>x.querySelector('.item')).length,n('Recette'),n('Ingrédient'),n('Note')]})(),
  moments:[...r.querySelectorAll('#lanes .slot')].map(x=>[...x.querySelectorAll('.item b')].map(i=>i.textContent)),compteurs:[...r.querySelectorAll('#lanes .counter')].map(x=>x.textContent),
  retour:txt(r,'#feedback'),note:txt(b,'.warn'),panneau:!!(t&&t.open),bloc:[...r.querySelectorAll('#sidebox [data-a], #tray [data-a]')].filter(x=>x.getClientRects().length).map(x=>x.dataset.a),viser:(([...r.querySelectorAll('#aim')].find(x=>x.getClientRects().length))||{}).value||'',placeholders:r.querySelectorAll('#lanes .placeholder').length,choixPage:(r.querySelector('#pickinfo')||{}).textContent||'',cases:[...r.querySelectorAll('[data-mpick]')].filter(x=>x.checked).map(x=>x.dataset.mpick),retournees:r.querySelectorAll('.flipcard.flipped').length,
  menuLigne:[...r.querySelectorAll('.rowmenu button')].map(x=>x.textContent),cats:[...r.querySelectorAll('#bench select[data-f="category"] option')].map(o=>o.textContent)}}"""
res = []
import atexit
atexit.register(lambda: [print(' | '.join(r)) for r in res] if not DONE else None)  # relevé partiel si le parcours s'interrompt
DONE = []
def rec(tag, name, ok, detail=''):
    res.append([tag, name, 'OK' if ok else 'ECHEC', str(detail)[:230]])

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None, args=['--no-sandbox', '--hide-scrollbars'])
    for vp in ((1460, 800), (390, 760)):
        tag = f'{vp[0]} px'; phone = vp[0] < 761
        ctx = b.new_context(viewport={'width': vp[0], 'height': vp[1]}, accept_downloads=True); pg = ctx.new_page(); pg.set_default_timeout(6000)
        errs = []; dialogs = []; answer = {'accept': True}
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        def on_dialog(d):
            dialogs.append(d.message[:160]); d.accept() if answer['accept'] else d.dismiss()
        pg.on('dialog', on_dialog)
        def load():
            pg.goto(URL + '#menus'); pg.reload(); pg.wait_for_function('window.NutriStudio && NutriStudio.pages.menus'); pg.evaluate('()=>NutriStudio.ready'); pg.wait_for_timeout(300)
            if pg.evaluate("()=>NutriStudio.getActivePage()") != 'menus':
                pg.locator('nutri-studio [data-a="xzone:menus"]').click(); pg.wait_for_timeout(300)
        # v19.9.0 : sur smartphone, les cellules de recherche s'ouvrent par la loupe.
        def S(sel, **kw):
            cell = sel in ('#find', '#query', '#group', '#cat', '#booksort', '#sort', '#useChoice'); phone = pg.viewport_size['width'] <= 760; opened = pg.locator('nutri-studio .libbar.cherche').count()
            if phone and cell and not opened:
                pg.locator('nutri-studio [data-a="libsearch"]').click(); pg.wait_for_timeout(100)
            if phone and opened and not cell:
                pg.locator('nutri-studio [data-a="libclose"]').click(); pg.wait_for_timeout(250)
            return pg.locator('nutri-studio ' + sel, **kw)
        card = lambda name: pg.locator('nutri-studio .book .flipcard', has_text=name).first
        q = lambda: pg.evaluate(Q)
        stored = lambda: pg.evaluate("()=>JSON.parse(localStorage.getItem('nutriapp.meals.v2'))")
        raw = lambda: pg.evaluate("()=>localStorage.getItem('nutriapp.meals.v2')")
        wait = lambda ms=300: pg.wait_for_timeout(ms)
        def flip(name):
            if 'flipped' in (card(name).get_attribute('class') or ''): return
            card(name).locator('.front .catcell').click(); wait(650)
        def fiche(name): flip(name); card(name).locator('.vfiche').click(); wait()
        def choose(j):      # ouvre la bibliothèque sur le moment j (sur téléphone : le panneau)
            S(f'#lanes [data-a="wchoose:{j}"] >> nth=0').click(); wait()
        def done():
            if phone and q()['panneau']: S('[data-a="wdone"]').click(); wait()
        def pick(j, k, ids, find=''):   # v19.5.0 : « + » du moment j, page Recettes ou Ingrédients, cases cochées, retour à l'Atelier
            choose(j); pg.locator(f'nutri-studio [data-a="wlib:{k}"] >> visible=true').first.click(); wait(450)
            if find: S('#query' if k == 'i' else '#find').fill(find); wait(250)
            seen = q()
            for x in ids: S(f'[data-mpick="{k}:{x}"]').check(); wait(120)
            mid = q(); S('[data-a="menuback"]').click(); wait(450)
            return seen, mid
        def more(text):     # ouvre le menu « ⋯ » de la ligne
            S('#lanes .item', has=pg.locator(f'b:text-is("{text}")')).first.locator('.more').click(); wait(200)

        pg.goto(URL); pg.evaluate(SEED, [INGS, RECS, MENUS]); load(); s = q()
        rec(tag, 'M01 page Menus : 4 cartes, du plus récent au plus ancien, statut calculé par l’application sous les libellés de la maquette', s['noms'] == ['Journée test', 'Menu aux sources perdues', 'Idées en vrac', 'Brouillon vide'] and s['statuts'] == ['Composé', 'Source absente', 'À composer', 'Brouillon'] and s['compte'] == '4 menus', f"{s['noms']} {s['statuts']} {s['compte']}")
        old = pg.evaluate("()=>({top:getComputedStyle(document.querySelector('.app--nutri>.top')).display,cartes:document.querySelectorAll('#menusLibraryGrid .menuLibraryCard[data-menu-kind=\"saved\"]').length,plus:getComputedStyle(document.getElementById('btnOpenCreateMenu')).display,pastille:document.getElementById('menuCount').textContent,fond:getComputedStyle(document.body).backgroundColor,creation:!document.getElementById('menuCreateOverlay').classList.contains('hidden')&&getComputedStyle(document.getElementById('menuCreateOverlay')).display!=='none'})")
        rec(tag, 'M02 ancienne page hors de l’écran, ancienne grille sans menu, ancien bouton + masqué, pastille tenue à jour', old['top'] == 'none' and old['cartes'] == 0 and old['plus'] == 'none' and old['pastille'] == '4' and not old['creation'], old)
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-menus-1460-page.png'))
        mos = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.book .flipcard')].map(c=>[c.querySelectorAll('.front .st, .front .lanes, .front .between').length,(c.querySelector('.front .cover.blank')||{}).textContent||'',[...c.querySelectorAll('.front .content > *')].map(x=>x.tagName).join(' '),c.querySelector('.front small').textContent,Math.round(c.querySelector('.front .tools').getBoundingClientRect().bottom-c.querySelector('.front').getBoundingClientRect().bottom)])")
        rec(tag, 'M03 recto (v19.4.7) : nom, objectif, mention, total du menu, catégorie et colis ; ni statut, ni nombre de recettes, ni pastilles des moments ; carte de 348 px de haut à toutes les largeurs', all(m[0] == 0 and m[2] == 'STRONG SMALL SMALL SPAN SPAN' and 'Menu sans visuel' in m[1] and -12 <= m[4] <= -8 for m in mos) and mos[0][3] == 'Tenir la journée' and s['hauteurs'] == [348] * 4, f"{mos[0]} {s['hauteurs']}")

        S('#find').fill('placard'); wait(); a = q()
        S('#find').fill(''); S('#group').select_option(label='Brouillon'); wait(); b1 = q()
        S('#group').select_option(label='Sport'); wait(); b2 = q()
        S('#group').select_option(index=0); S('#booksort').select_option(index=2); wait(); b3 = q()
        S('#booksort').select_option(index=3); wait(); b4 = q()
        S('#booksort').select_option(index=0); S('#find').fill('zzz'); wait(); b5 = q(); S('[data-a="xclear"]').click(); wait(); b6 = q()
        opts = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('#group option')].map(o=>o.textContent)")
        rec(tag, 'M04 recherche dans le nom d’une ligne (règle de l’application), filtre par statut et par catégorie', a['noms'] == ['Journée test'] and a['compte'] == '1 menu sur 4' and b1['noms'] == ['Brouillon vide'] and b2['noms'] == ['Menu aux sources perdues'], f"{a['noms']} {b1['noms']} {b2['noms']}")
        rec(tag, 'M05 liste unique : toutes catégories, les cinq catégories de l’application, puis Brouillon, À composer, Source absente', opts == ['Toutes catégories', 'Quotidien', 'Sport', 'Batch', 'Famille', 'Léger', 'Brouillon', 'À composer', 'Source absente'], opts)
        rec(tag, 'M06 tri Nom Z → A, tri par nombre de recettes ; aucun résultat puis « Effacer les filtres »', b3['noms'][0] == 'Menu aux sources perdues' and b4['noms'][0] == 'Journée test' and 'Aucun résultat' in b5['vide'] and len(b6['noms']) == 4, f"{b3['noms'][0]} | {b4['noms'][0]} | {b5['vide'][:20]}")

        flip('Journée test'); flip('Menu aux sources perdues')
        v = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.book .flipcard.flipped')].map(c=>[c.querySelector('.back .brief').textContent,[...c.querySelectorAll('.back .summaryLines div')].map(d=>d.textContent),[...c.querySelectorAll('.back button')].map(x=>x.textContent.trim()||x.getAttribute('aria-label'))])")
        rec(tag, 'M07 verso : statut, nombre de recettes et moments sous le nom, une ligne par moment ; la carte en double dans un moment est numérotée « (2) » (décision du 28 décembre)', v[0][0] == 'Composé · 3 recettes · 4 moments' and 'MidiSalade tomate avocat, Salade tomate avocat (2)' in v[0][1] and v[0][1][2] == 'SoirSoupe du placard', v[0][:2])
        rec(tag, 'M08 verso : source absente signalée (recette supprimée, et recette dont un ingrédient manque) ; Modifier, Copier, Supprimer, Fiche', v[1][0] == 'Source absente · 2 recettes · 2 moments' and 'MidiRecette disparue · source absente' in v[1][1] and 'SoirSoupe fantôme · source absente' in v[1][1] and v[0][2][:2] == ['Modifier', 'Copier'] and 'Supprimer Journée test' in v[0][2] and any('Fiche' in x for x in v[0][2]), v[1][:2])
        if vp[0] == 390: pg.screenshot(path=str(OUT / 'parcours-menus-390-verso.png'))
        fit = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.book .flipcard.flipped .back .vbody')].map(v=>v.scrollHeight-v.clientHeight)")
        rec(tag, 'M08b le verso tient en entier dans la carte raccourcie, sans défilement', len(fit) == 2 and all(d <= 1 for d in fit), fit)
        card('Journée test').locator('.back .vbody').click(); wait(650)
        rec(tag, 'M09 un clic sur le verso ramène le recto', 'flipped' not in card('Journée test').get_attribute('class'), '')

        fiche('Journée test'); s = q()
        rec(tag, 'M10 fiche complète : lignes par moment, « Voir » sur les recettes et l’ingrédient, pas sur la note ; organisation', s['fiche'] and 'record' in s['classe'] and s['titre'] == 'Journée test' and len(s['lignes']) == 5 and s['voir'] == 4 and 'Préparer la veille.' in s['texte'] and 'Composé' in s['texte'], f"{s['lignes']} voir={s['voir']}")
        rec(tag, 'M11 fiche : Paquet, Imprimer (les trois sorties de la v18 retirées en v19.4.0) ; Fermer, Ouvrir l’Atelier', s['boutons'] == ['Ajouter au paquet', 'Imprimer'] and s['bas'] == ['Fermer', 'Ouvrir l’Atelier'], f"{s['boutons']} {s['bas']}")
        pg.screenshot(path=str(OUT / f'parcours-menus-{vp[0]}-fiche.png'))
        pg.locator('nutri-studio dialog#dlg [data-a="zlink:r:rec_t1"] >> nth=0').click(); wait(); r1 = q()
        pg.locator('nutri-studio dialog#dlg [data-a="zback"]').click(); wait(); r2 = q()
        rec(tag, 'M12 « Voir » une recette : sa fiche, avec « Retour » ; Retour ramène la fiche du menu, le focus sur le « Voir » d’origine', r1['titre'] == 'Salade tomate avocat' and r1['bas'][0] == 'Retour' and r2['titre'] == 'Journée test' and r2['focus'] == 'zlink:r:rec_t1' and r2['bas'][0] == 'Fermer', f"{r1['titre']} {r1['bas']} -> {r2['titre']} {r2['focus']}")
        pg.locator('nutri-studio dialog#dlg [data-a="zlink:i:ing_t2"]').click(); wait(); r1 = q()
        pg.locator('nutri-studio dialog#dlg [data-a="zback"]').click(); wait(); r2 = q()
        rec(tag, 'M13 « Voir » un ingrédient : sa fiche avec « Retour », puis retour à la fiche du menu', r1['titre'] == 'Avocat, cru' and r1['bas'][0] == 'Retour' and r2['titre'] == 'Journée test', f"{r1['titre']} {r1['bas']} -> {r2['titre']}")
        pg.locator('nutri-studio dialog#dlg [data-a="zlink:r:rec_t1"] >> nth=0').click(); wait()
        pg.locator('nutri-studio dialog#dlg [data-a^="zlink:i:"] >> nth=0').click(); wait(); r1 = q()
        pg.locator('nutri-studio dialog#dlg [data-a="zback"]').click(); wait(); r2 = q()
        pg.locator('nutri-studio dialog#dlg [data-a="zback"]').click(); wait(); r3 = q()
        rec(tag, 'M14 menu → recette → ingrédient, puis deux « Retour » : recette, puis menu', r1['bas'][0] == 'Retour' and r2['titre'] == 'Salade tomate avocat' and r2['bas'][0] == 'Retour' and r3['titre'] == 'Journée test', f"{r1['titre']} -> {r2['titre']} -> {r3['titre']}")
        pg.keyboard.press('Escape'); wait(); s = q()
        rec(tag, 'M15 Échap ferme la fiche, la pile de fenêtres est vide', not s['fiche'] and s['pile'] == [], s['pile'])
        fiche('Menu aux sources perdues'); s = q()
        rec(tag, 'M16 fiche d’un menu à source absente : « Voir » seulement pour la recette qui existe encore', s['voir'] == 1 and any('Recette disparue · source absente' in l for l in s['lignes']) and 'Source absente' in s['texte'], f"{s['lignes']} voir={s['voir']}")
        pg.keyboard.press('Escape'); wait()

        fiche('Journée test')
        pg.locator('nutri-studio dialog#dlg [data-a^="zshare:"]').click(); wait(); s = q()
        pg.keyboard.press('Escape'); wait(); S('[data-a="parcel"]').click(); wait(); pk = q()
        pg.locator('nutri-studio dialog#dlg [data-a^="zremove"]').click(); wait(); pk2 = q(); pg.keyboard.press('Escape'); wait()
        rec(tag, 'M17 Paquet : le menu s’y ajoute depuis la fiche, s’y lit et s’en retire', s['paquet'] == '1' and 'Journée test' in pk['texte'] and pk2['paquet'] == '0', f"{s['paquet']} {pk2['paquet']}")
        fiche('Journée test'); pg.evaluate("()=>{window.__imp=0;window.print=()=>{window.__imp++}}")
        pg.locator('nutri-studio dialog#dlg [data-a="zprint"]').click(); wait(150)
        rec(tag, 'M18 « Imprimer » appelle l’impression du navigateur (ajout décidé le 28 décembre)', pg.evaluate('()=>window.__imp') == 1, '')
        # v19.4.0 : les sorties de la v18 ont quitté la fiche ; le menu part par le Paquet. Les fonctions de l'application restent.
        old1 = pg.evaluate("()=>{let got=null;const X=NutriAppExchange,keep=X.downloadJSON;const m=NutriMenus.studio.read().find(x=>x.title==='Journée test');const p=X.exportCardPack([{type:'menu',id:m.id}],{});return {schema:p.meta.schema,menus:p.payload.menus.length,recettes:p.payload.recipes.length,ancien:typeof NutriMenus.studio.downloadLegacy}}")
        rec(tag, 'M19 export de l’application inchangé pour le menu (exchange.v1 avec ses recettes) ; fonction menu.v1 conservée', old1['schema'] == 'exchange.v1' and old1['menus'] == 1 and old1['recettes'] >= 1 and old1['ancien'] == 'function', old1)
        pg.locator('nutri-studio dialog#dlg [data-a^="zshare:m:"]').click(); wait(250); n1 = pg.evaluate("()=>[...NutriStudio.pack]"); s2 = q()
        pg.locator('nutri-studio dialog#dlg [data-a^="zshare:m:"]').click(); wait(250)
        rec(tag, 'M20 « Ajouter au paquet » depuis la fiche du menu : paquet à 1, la fiche reste ; second appui : retiré', len(n1) == 1 and n1[0].startswith('m:') and s2['fiche'] and s2['titre'] == 'Journée test' and pg.evaluate("()=>NutriStudio.pack.size") == 0, n1)

        before = raw()
        pg.locator('nutri-studio dialog#dlg [data-a^="zmodify"]').click(); wait(400); s = q()
        rec(tag, 'M21 « Ouvrir l’Atelier » : vue de la page Menus, nom en saisie, carte vivante = carte de menu (Collection sur ordinateur, Compact sur téléphone), quatre moments visibles', s['atelier'] and not s['fiche'] and s['chapeau'] == 'Modifier le menu' and s['nom'] == 'Journée test' and s['vivant'] == 'Journée test' and s['carte'] == ([364, 176] if phone else [322, 348]) and s['kpis'] == [4, 3, 1, 1] and s['focus'] == 'title' and len(s['moments']) == 4, f"{s['chapeau']} {s['carte']} {s['kpis']} {s['focus']}")
        rec(tag, 'M22 moments dans l’ordre Matin, Midi, Soir, Snack ; doublon numéroté ; compteurs', s['moments'][1] == ['Salade tomate avocat', 'Salade tomate avocat (2)'] and s['moments'][2] == ['Soupe du placard'] and s['moments'][3] == ['Avocat, cru'] and s['compteurs'] == ['· 1', '· 2', '· 1', '· 1'], f"{s['moments']} {s['compteurs']}")
        rec(tag, 'M23 bloc « Ajouter au menu » à la place de la bibliothèque : Recettes, Ingrédients, Note libre ; absent de l’écran sur téléphone tant qu’on ne touche pas « + » ; plus de ligne « + Ajouter »', (s['bloc'] == ['wlib:r', 'wlib:i', 'wsrc:n'] if not phone else s['bloc'] == []) and not s['panneau'] and s['placeholders'] == 0, f"{s['bloc']} {s['panneau']} {s['placeholders']}")
        rec(tag, 'M24 catégorie : liste de l’application', s['cats'] == ['Choisir', 'Quotidien', 'Sport', 'Batch', 'Famille', 'Léger'], s['cats'])
        pg.screenshot(path=str(OUT / f'parcours-menus-{vp[0]}-atelier.png'))

        choose(2); s0 = q(); done()
        rec(tag, 'M25 « + » d’un moment : le bloc vise ce moment' + (', dans le panneau remontant' if phone else ''), s0['viser'] == '2' and (s0['panneau'] if phone else True) and s0['bloc'][-3:] == ['wlib:r', 'wlib:i', 'wsrc:n'], f"{s0['viser']} {s0['panneau']} {s0['bloc']}")
        if phone: choose(2); pg.screenshot(path=str(OUT / 'parcours-menus-390-panneau.png')); done()
        seen, mid = pick(0, 'r', ['rec_t1']); s1 = q()
        if vp[0] == 1460: choose(0); pg.locator('nutri-studio [data-a="wlib:r"] >> visible=true').first.click(); wait(450); pg.screenshot(path=str(OUT / 'parcours-menus-1460-choix.png')); S('[data-a="menuback"]').click(); wait(450)
        more('Salade tomate avocat'); S('.rowmenu button', has_text='Dupliquer').click(); wait(); s2 = q()
        rec(tag, 'M26 choix sur la page Recettes : la recette déjà dans le moment est cochée, la case ne retourne pas la carte, le bandeau compte ; au retour la ligne est ajoutée une fois et l’Atelier le dit ; le doublon se fait par « Dupliquer »', seen['page'] == 'recipes' and seen['cases'] == ['r:rec_t2'] and 'Matin' in seen['choixPage'] and mid['cases'] == ['r:rec_t2', 'r:rec_t1'] and mid['retournees'] == 0 and '2 recettes' in mid['choixPage'] and s1['page'] == 'menus' and s1['atelier'] and s1['note'] == 'Matin · 1 ligne ajoutée.' and s2['moments'][0][-2:] == ['Salade tomate avocat', 'Salade tomate avocat (2)'] and s2['kpis'] == [4, 5, 1, 1], f"{seen['cases']} {mid['choixPage']} | {s1['note']} | {s2['moments'][0]} {s2['kpis']}")
        seen, mid = pick(0, 'i', ['ing_t3'], 'comt'); s4 = q()
        rec(tag, 'M27 choix sur la page Ingrédients, avec sa recherche sans accent ; au retour l’ingrédient est dans le moment', seen['page'] == 'ingredients' and mid['cases'] == ['i:ing_t3'] and s4['moments'][0][-1] == 'Comté affiné' and s4['kpis'][2] == 2 and s4['note'] == 'Matin · 1 ligne ajoutée.', f"{mid['cases']} {s4['moments'][0]} {s4['note']}")
        seen, mid = pick(0, 'i', []); s4b = q()
        rec(tag, 'M27b aller-retour sans rien cocher ni décocher : rien ne change, aucun message', s4b['moments'] == s4['moments'] and s4b['note'] == '', s4b['note'])
        choose(0)
        pg.locator('nutri-studio [data-a="wsrc:n"] >> visible=true').first.click(); wait()
        pg.locator('nutri-studio [data-a="wnote"] >> visible=true').first.click(); wait(150); e0 = q()
        pg.locator('nutri-studio #notepad >> visible=true').first.fill('Servir tiède'); pg.locator('nutri-studio [data-a="wnote"] >> visible=true').first.click(); wait(); s5 = q()
        rec(tag, 'M28 note libre : refus si vide, puis ajout au moment choisi', e0['retour'] == 'Écris une note.' and s5['moments'][0][-1] == 'Servir tiède' and s5['retour'] == 'Note enregistrée · Matin' and s5['kpis'][3] == 2, f"{e0['retour']} | {s5['retour']} {s5['moments'][0]}")
        done()
        rec(tag, 'M29 rien n’est écrit tant que « Enregistrer » n’est pas pressé', raw() == before, '')

        more('Servir tiède'); m = q()
        rec(tag, 'M30 menu « ⋯ » d’une note : trois autres moments, Éditer, Dupliquer, Retirer', m['menuLigne'] == ['→ Midi', '→ Soir', '→ Snack', 'Éditer', 'Dupliquer', 'Retirer'], m['menuLigne'])
        S('.rowmenu button', has_text='Éditer').click(); wait(); e1 = q()
        pg.locator('nutri-studio #notepad >> visible=true').first.fill('Servir chaud'); pg.locator('nutri-studio [data-a="wnote"] >> visible=true').first.click(); wait(); e2 = q(); done()
        rec(tag, 'M31 éditer une note : son texte revient dans la zone de saisie, la validation le remplace', (e1['panneau'] if phone else True) and e2['moments'][0][-1] == 'Servir chaud' and 'Servir tiède' not in str(e2['moments']), f"{e2['moments'][0]}")
        more('Servir chaud'); S('.rowmenu button', has_text='→ Soir').click(); wait(); mv = q()
        rec(tag, 'M32 déplacer une ligne vers un autre moment', mv['moments'][2] == ['Soupe du placard', 'Servir chaud'] and mv['note'] == 'Déplacé · Soir' and mv['focus'].startswith('wmore'), f"{mv['moments'][2]} {mv['note']} {mv['focus']}")
        more('Comté affiné'); S('.rowmenu button', has_text='Dupliquer').click(); wait(); du = q()
        more('Comté affiné (2)'); S('.rowmenu button', has_text='Retirer').click(); wait(); dr = q()
        rec(tag, 'M33 dupliquer puis retirer une ligne', du['note'] == 'Ligne dupliquée.' and du['moments'][0][-2:] == ['Comté affiné', 'Comté affiné (2)'] and dr['moments'][0][-1] == 'Comté affiné' and dr['kpis'][2] == 2, f"{du['moments'][0]} -> {dr['moments'][0]}")
        moved = pg.evaluate("""()=>{const r=NutriStudio.root,dt=new DataTransfer(),fire=(n,t)=>n.dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,composed:true,dataTransfer:dt}));
          const item=[...r.querySelectorAll('#lanes .item')].find(i=>i.textContent.includes('Comté affiné')),slot=r.querySelector('#lanes .slot[data-slot="3"]');
          fire(item,'dragstart');fire(slot,'dragover');const over=slot.classList.contains('over');fire(slot,'drop');fire(item,'dragend');
          return [over,[...r.querySelectorAll('#lanes .slot[data-slot="3"] .item b')].map(b=>b.textContent)]}""")
        rec(tag, 'M34 glisser-déposer d’une ligne vers un autre moment (événements simulés)', moved[0] and 'Comté affiné' in moved[1], moved)
        # v19.5.0 : la bibliothèque a quitté l'Atelier ; le glisser-déposer d'une carte de la bibliothèque (M35) n'existe plus.
        seen, mid = pick(2, 'r', ['rec_t2']); u1 = q()
        choose(2); pg.locator('nutri-studio [data-a="wlib:r"] >> visible=true').first.click(); wait(450); S('[data-mpick="r:rec_t2"]').uncheck(); wait(120); S('[data-a="xzone:menus"]').click(); wait(450); u2 = q()
        rec(tag, 'M35 décocher une carte la retire du moment ; l’onglet Menus ramène aussi à l’Atelier, sans question', any('Omelette' in x for x in u1['moments'][2]) and not any('Omelette' in x for x in u2['moments'][2]) and u2['atelier'] and not u2['fiche'] and u2['note'] == 'Soir · 1 ligne retirée.', f"{u1['moments'][2]} -> {u2['moments'][2]} {u2['note']}")

        S('#bench [data-f="title"]').fill('Journée test revue'); wait(150); t = q()
        S('#bench details summary').click(); S('#bench select[data-f="category"]').select_option(label='Batch'); S('#bench [data-f="objective"]').fill('Objectif revu'); wait(150)
        rec(tag, 'M36 le nom saisi passe aussitôt sur la carte vivante', t['vivant'] == 'Journée test revue', t['vivant'])
        S('[data-a="wexit"]').click(); wait(); x1 = q()
        pg.locator('nutri-studio dialog#dlg [data-a="wstay"] >> nth=1').click(); wait(); x2 = q()
        S('[data-a="xzone:recipes"]').click(); wait(); x3 = q()
        pg.keyboard.press('Escape'); wait(); x4 = q()
        rec(tag, 'M37 quitter avec des modifications : fenêtre « Abandonner les modifications ? » (retour à Mes menus, ou changement d’onglet) ; Continuer et Échap gardent l’Atelier', x1['fiche'] and x1['titre'] == 'Abandonner les modifications ?' and x2['atelier'] and not x2['fiche'] and x3['fiche'] and x3['page'] == 'menus' and x4['atelier'] and x4['nom'] == 'Journée test revue', f"{x1['titre']} | {x3['page']} | {x4['nom']}")
        if vp[0] == 1460: S('[data-a="wexit"]').click(); wait(); pg.screenshot(path=str(OUT / 'parcours-menus-1460-abandon.png')); pg.keyboard.press('Escape'); wait()
        pg.evaluate("()=>{location.hash='#recipes'}"); wait(400); h1 = pg.evaluate("()=>document.body.dataset.activePage")
        pg.go_back(); wait(400); h2 = q()
        rec(tag, 'M38 bouton Précédent du navigateur pendant l’Atelier : au retour sur Menus, le brouillon est intact', h1 == 'recipes' and h2['page'] == 'menus' and h2['atelier'] and h2['nom'] == 'Journée test revue' and h2['moments'][2][:2] == ['Soupe du placard', 'Servir chaud'], f"{h1} -> {h2['page']} {h2['nom']}")
        rec(tag, 'M39 toujours rien d’écrit', raw() == before, '')

        S('[data-a="wsave"]').click(); wait(500); s = q(); st = stored(); m1 = next(m for m in st if m['id'] == 'm1')
        kinds = [(l['lane'], l['kind'], l['sourceId'], l['name']) for l in m1['lines']]
        rec(tag, 'M40 « Enregistrer » : retour à la bibliothèque, carte montrée au recto, message', not s['atelier'] and s['toast'] == 'Menu enregistré' and s['noms'][0] == 'Journée test revue' and 'flipped' not in card('Journée test revue').get_attribute('class'), f"{s['toast']} {s['noms'][0]}")
        rec(tag, 'M41 stockage : même menu (identifiant, date de création, origine d’import gardés), champs modifiés, date de modification renouvelée', len(st) == 4 and m1['title'] == 'Journée test revue' and m1['category'] == 'Batch' and m1['objective'] == 'Objectif revu' and m1['prep'] == 'Préparer la veille.' and m1['createdAt'] == '2026-11-01T08:00:00.000Z' and m1['updatedAt'] > '2026-12-27' and m1.get('sourceId') == 'src_m1' and m1['origin'] == 'saved' and any(l.get('sourceOriginalId') == 'orig_4' for l in m1['lines']), {k: m1[k] for k in ('title', 'category', 'createdAt', 'origin')})
        lk = [l for l in m1['lines'] if l['sourceId'] == 'rec_t1']
        rec(tag, 'M42 lignes stockées : six champs du contrat, nom actuel de la source (« Omelette » remplacé par le nom de la recette), méta de l’application, aucune numérotation écrite', all(set(l.keys()) >= {'id', 'lane', 'kind', 'sourceId', 'name', 'meta'} for l in m1['lines']) and len(lk) == 4 and all(l['name'] == 'Salade tomate avocat' and l['meta'].startswith('Lié · Recette liée') for l in lk) and any(l['name'] == LONG for l in m1['lines']) and ('dinner', 'note', '', 'Servir chaud') in kinds and not any('(2)' in l['name'] for l in m1['lines']), kinds[:4])
        rec(tag, 'M43 identifiants de ligne tous distincts', len({l['id'] for l in m1['lines']}) == len(m1['lines']), len(m1['lines']))

        S('[data-a="xnew:m"]').click(); wait(); n0 = q()
        S('[data-a="wsave"]').click(); wait(200); n1 = q()
        rec(tag, 'M44 « + Menu » : Atelier vide (plus de fenêtre « Créer un menu »), rien d’écrit ; enregistrement refusé sans nom ni ligne, avec le texte de l’application', n0['atelier'] and n0['chapeau'] == 'Nouveau menu' and n0['total'] == 'Pas de totalMenu vide.' and n0['vivant'] == 'Menu sans titre' and len(stored()) == 4 and n1['note'].startswith('Rien à enregistrer') and n1['focus'] == 'title', f"{n0['chapeau']} {n0['etat']} | {n1['note']}")
        S('[data-a="wexit"]').click(); wait(); n2 = q()
        rec(tag, 'M45 quitter un Atelier sans modification : retour direct, sans question', not n2['atelier'] and not n2['fiche'] and len(n2['noms']) == 4, f"{n2['atelier']} {n2['fiche']}")
        S('[data-a="xnew:m"]').click(); wait(); pick(1, 'r', ['rec_t3']); n3 = q()
        S('[data-a="wsave"]').click(); wait(500); n4 = q(); st = stored(); new = st[0]
        rec(tag, 'M46 menu sans nom avec une ligne : enregistré « Menu sans titre » (règle de l’application), en tête ; statut Source absente car la recette a un ingrédient manquant', n3['total'].startswith('Pas de total') and len(st) == 5 and new['title'] == 'Menu sans titre' and new['lines'][0]['lane'] == 'lunch' and new['lines'][0]['sourceId'] == 'rec_t3' and n4['noms'][0] == 'Menu sans titre' and n4['statuts'][0] == 'Source absente', f"{n3['etat']} {new['title']} {n4['statuts'][0]}")

        flip('Idées en vrac'); card('Idées en vrac').locator('[data-a^="wcopy"]').click(); wait(); c1 = q()
        S('[data-a="wexit"]').click(); wait(); c2 = q(); pg.locator('nutri-studio dialog#dlg [data-a="wleave"]').click(); wait(); c3 = q()
        rec(tag, 'M47 « Copier » : comme l’application, l’Atelier s’ouvre sur une copie non enregistrée « … (copie) » ; la quitter demande confirmation ; Abandonner n’écrit rien', c1['atelier'] and c1['nom'] == 'Idées en vrac (copie)' and c1['chapeau'] == 'Nouveau menu' and c2['fiche'] and not c3['atelier'] and len(stored()) == 5, f"{c1['nom']} {c2['titre']} {len(stored())}")
        flip('Idées en vrac'); card('Idées en vrac').locator('[data-a^="wcopy"]').click(); wait(); S('[data-a="wsave"]').click(); wait(500); c4 = stored()
        rec(tag, 'M48 copie enregistrée : nouveau menu, l’original est intact', len(c4) == 6 and c4[0]['title'] == 'Idées en vrac (copie)' and c4[0]['id'] != 'm3' and any(m['id'] == 'm3' and m['title'] == 'Idées en vrac' for m in c4) and c4[0]['lines'][0]['name'] == 'Tartines', c4[0]['title'])

        answer['accept'] = False; dialogs.clear()
        flip('Brouillon vide'); card('Brouillon vide').locator('[data-a^="wdel"]').click(); wait(); d1 = len(stored())
        answer['accept'] = True
        card('Brouillon vide').locator('[data-a^="wdel"]').click(); wait(); d2 = q()
        rec(tag, 'M49 supprimer : question de l’application ; refusée, rien ne change ; acceptée, le menu disparaît', dialogs[:1] == ['Supprimer ce menu de la bibliothèque ?'] and d1 == 6 and len(stored()) == 5 and 'Brouillon vide' not in d2['noms'] and d2['toast'] == 'Carte supprimée', f"{dialogs[:1]} {d1} -> {len(stored())}")

        S('details.ideas summary').click(); wait(150)
        ideas = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('details.ideas button')].map(b=>b.textContent)")
        S('[data-a="zidea:0"]').click(); wait(); i1 = q(); kinds = pg.evaluate("()=>NutriStudio.root.querySelectorAll('#lanes .item small').length")
        notes = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('#lanes .item small')].every(x=>x.textContent==='Note')")
        rec(tag, 'M50 « Trouver l’inspiration » : les deux modèles de l’application ; un modèle ouvre l’Atelier avec ses sept suggestions en notes à remplacer, rien d’écrit', len(ideas) == 2 and 'Journée protéinée souple' in ideas[0] and i1['atelier'] and i1['nom'] == 'Journée protéinée souple' and kinds == 7 and notes and i1['total'].startswith('Pas de total') and len(stored()) == 5, f"{ideas} {kinds} {i1['etat']}")
        dialogs.clear(); answer['accept'] = False; S('[data-a="wwipe"]').click(); wait(200); w1 = q()
        answer['accept'] = True; S('[data-a="wwipe"]').click(); wait(); w2 = q()
        rec(tag, 'M51 « Vider » : même question que l’application ; refusée, rien ne change ; acceptée, tout est vidé', dialogs[:1] == ['Vider la composition ? Les modifications non enregistrées seront perdues.'] and w1['nom'] and w2['nom'] == '' and w2['moments'] == [[], [], [], []] and w2['total'] == 'Pas de totalMenu vide.', f"{dialogs[:1]} {w2['moments']}")
        S('[data-a="wexit"]').click(); wait(); z = q()
        if z['fiche']: pg.locator('nutri-studio dialog#dlg [data-a="wleave"]').click(); wait()

        if phone:
            flip('Menu sans titre'); card('Menu sans titre').locator('[data-a^="wedit"]').click(); wait(); choose(2); t1 = q()
            pg.keyboard.press('Escape'); wait(); t2 = q()
            rec(tag, 'M52 téléphone : Échap ferme le panneau seul, l’Atelier reste', t1['panneau'] and not t2['panneau'] and t2['atelier'] and t2['pile'] == [], f"{t1['panneau']} {t2['panneau']} {t2['pile']}")
            S('[data-a="wexit"]').click(); wait()

        pg.evaluate("()=>{const k='nutriapp.meals.v2';const l=JSON.parse(localStorage.getItem(k));l.push(42);localStorage.setItem(k,JSON.stringify(l))}"); load(); g1 = q(); kept = raw()
        flip('Idées en vrac'); card('Idées en vrac').locator('[data-a^="wedit"]').click(); wait(); S('#bench [data-f="title"]').fill('Changement refusé'); S('[data-a="wsave"]').click(); wait(); g2 = q()
        rec(tag, 'M53 bibliothèque avec une entrée non reconnue : avis de l’application repris sur la page ; « Enregistrer » refusé avec son message, la saisie reste dans l’Atelier, rien n’est écrit', any('non reconnue' in a for a in g1['avis']) and g2['atelier'] and 'Enregistrement refusé' in g2['note'] and 'Atelier' in g2['note'] and raw() == kept, f"{g1['avis']} | {g2['note'][:90]}")
        S('[data-a="wexit"]').click(); wait(); pg.locator('nutri-studio dialog#dlg [data-a="wleave"]').click(); wait()
        flip('Idées en vrac'); card('Idées en vrac').locator('[data-a^="wdel"]').click(); wait(); g3 = q()
        rec(tag, 'M54 suppression refusée par le stockage : fenêtre avec le message de l’application, rien n’est écrit', g3['fiche'] and g3['titre'] == 'Suppression refusée' and 'Enregistrement refusé' in g3['texte'] and raw() == kept, g3['texte'][:90])
        pg.keyboard.press('Escape'); wait()
        pg.evaluate("()=>localStorage.setItem('nutriapp.meals.v2','{\"pas\":\"une liste\"}')"); load(); u = q()
        rec(tag, 'M55 bibliothèque de menus illisible : avertissement de l’application repris, aucune carte', any('illisible' in a for a in u['avis']) and u['noms'] == [], u['avis'])
        pg.evaluate("()=>localStorage.setItem('nutriapp.meals.v2','[]')"); load(); e = q()
        rec(tag, 'M56 bibliothèque vide : message propre, pas de bouton « Effacer les filtres »', 'Aucun menu enregistré' in e['vide'] and S('[data-a="xclear"]').count() == 0 and e['compte'] == '0 menu', e['vide'][:50])
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-menus-1460-vide.png'))
        S('[data-a="xzone:ingredients"]').click(); wait(); p1 = pg.evaluate("()=>[document.body.dataset.activePage,NutriStudio.root.querySelectorAll('#grid .flipcard').length]")
        S('[data-a="xzone:recipes"]').click(); wait(); p2 = pg.evaluate("()=>[document.body.dataset.activePage,NutriStudio.root.querySelectorAll('.book .flipcard').length]")
        S('[data-a="xzone:system"]').click(); wait(); p3 = pg.evaluate("()=>({page:document.body.dataset.activePage,top:getComputedStyle(document.querySelector('.app--nutri>.top')).display,main:NutriStudio.main.hidden,menus:NutriStudio.root.querySelectorAll('[data-a=\"wpick:m\"]').length})")
        rec(tag, 'M57 onglets : Ingrédients (5 cartes), Recettes (3 cartes) ; Échanges migrée en v19.4.0 (ancienne page hors de l’écran)', p1 == ['ingredients', 5] and p2 == ['recipes', 3] and p3['page'] == 'system' and p3['top'] == 'none' and not p3['main'] and p3['menus'] == 1, f"{p1} {p2} {p3}")
        rec(tag, 'M58 aucune erreur JavaScript pendant le parcours', not errs, errs[:3])
        ctx.close()
    b.close()
server.shutdown()
DONE.append(1)
json.dump(res, open(OUT / 'parcours-menus.json', 'w'), ensure_ascii=False, indent=1)
for r in res: print(' | '.join(r))
print(sum(1 for r in res if r[2] == 'OK'), 'OK /', len(res))

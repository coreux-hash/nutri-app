"""Parcours de la page Échanges, du Paquet et de la réception d'un paquet (v19.4.0 ; v19.4.1 : choix des cartes dans la bibliothèque, vignettes) dans un navigateur sans affichage, à 1460 et 390 px.
Usage : python qa/studio-parcours-echanges.py <dossier de sortie>      Variable facultative : CHROMIUM.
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
Q = """()=>{const s=NutriStudio,r=s.root,d=s.dlg,a=r.activeElement,txt=(n,sel)=>((n&&n.querySelector(sel))||{}).textContent||'';
 const vis=id=>{const e=document.getElementById(id);return !!e&&!e.classList.contains('hidden')&&getComputedStyle(e).display!=='none'};
 return {page:document.body.dataset.activePage,titre:txt(r,'main h1'),onglets:[...r.querySelectorAll('main #picklib button')].map(b=>b.textContent),retour:!!r.querySelector('main [data-a="packback"]'),ancienneListe:!!r.querySelector('#sendlist,#sendquery,#sendcat'),
  liste:[...r.querySelectorAll('#sendlist .hit')].map(h=>h.querySelector('.grow').firstChild.textContent+(h.classList.contains('on')?'*':'')),trouves:txt(r,'#sendfound'),
  cats:[...r.querySelectorAll('#sendcat option')].map(o=>o.textContent),
  paquet:[...r.querySelectorAll('#sendpanel .shelf .vig')].map(i=>i.querySelector('b').textContent+'|'+(i.querySelector('small')||{textContent:''}).textContent+(i.classList.contains('ask')?'|?':'')),tailles:[...r.querySelectorAll('#sendpanel .shelf .vig')].map(v=>{const b=v.getBoundingClientRect(),k=[...v.querySelectorAll('.askrow button')].map(x=>x.getBoundingClientRect());return [Math.round(b.width),Math.round(b.height),v.scrollHeight<=v.clientHeight+1,k.length?[Math.round(k[0].top)===Math.round(k[1].top)&&k[1].bottom<=b.bottom&&k[1].right<=b.right&&k[0].left>=b.left,Math.round(k[0].width),Math.round(k[0].height),[...v.querySelectorAll('.askrow button')].map(x=>x.textContent.trim()).join('')]:null]}),coin:[...r.querySelectorAll('#sendpanel .shelf .mark')].map(m=>{const b=m.getBoundingClientRect(),v=m.closest('.vig').getBoundingClientRect(),s=r.querySelector('#sendpanel .shelf').getBoundingClientRect();return [Math.round(b.left+b.width/2-v.right),Math.round(b.top+b.height/2-v.top),b.top>=s.top&&b.right<=s.right]}),noms:[...r.querySelectorAll('#sendpanel .shelf .vig:not(.ask) .grow b')].map(b=>{const c=getComputedStyle(b);return [Math.round(b.getBoundingClientRect().height),c.whiteSpace,c.textOverflow,b.scrollWidth>b.clientWidth]}),croix:[...r.querySelectorAll('#sendpanel .shelf .mark')].map(m=>{const b=m.getBoundingClientRect();return Math.round(b.width)+'/'+getComputedStyle(m.querySelector('svg')).transform.slice(0,6)}),compte:txt(r,'#sendpanel .between b'),
  liees:txt(r,'#sendpanel details:not(.packmeta) summary'),lieesNoms:txt(r,'#sendpanel details:not(.packmeta) p'),absent:[...r.querySelectorAll('#sendpanel > p')].map(p=>p.textContent).filter(t=>t.startsWith('Source absente')).join(''),
  synthese:txt(r,'#packsummary'),etat:txt(r,'#packstatus'),videTexte:txt(r,'#sendpanel > p'),pastille:txt(r,'.count'),toast:txt(r,'#toast'),recu:txt(r,'#receivestatus'),
  fenetre:d.open,entete:txt(d,'#heading'),texte:d.open?d.textContent:'',statut:txt(d,'[role="status"]'),couleur:d.querySelector('[role="status"]')?getComputedStyle(d.querySelector('[role="status"]')).color:'',avis:[...d.querySelectorAll('.notice')].map(n=>n.className.replace('notice','').trim()+':'+n.querySelector('b,p').textContent),
  puces:[...d.querySelectorAll('.received .chips span')].map(x=>x.textContent),appliquer:(d.querySelector('[data-a="wimportapply"]')||{}).disabled,boutons:[...d.querySelectorAll('button')].map(b=>b.textContent.trim()||b.getAttribute('aria-label')),
  carte:txt(d,'.packet h2'),genre:txt(d,'.packet > b'),focus:a?(a.dataset.a||a.id||a.dataset.p||a.tagName):null,pile:NutriOverlayManager.getState().stack,sauvegarde:vis('backupOverlay'),archive:vis('archiveOverlay'),partage:vis('exchangeShareOverlay')}}"""
STORE = "()=>({i:JSON.parse(localStorage.getItem('nutriapp.ingredients.v2')||'[]'),r:JSON.parse(localStorage.getItem('nutriapp.recipes.v2')||'[]'),m:JSON.parse(localStorage.getItem('nutriapp.meals.v2')||'[]')})"
RAW = "()=>['nutriapp.ingredients.v2','nutriapp.recipes.v2','nutriapp.meals.v2'].map(k=>localStorage.getItem(k)).join('§')"
res = []
import atexit
DONE = []
atexit.register(lambda: [print(' | '.join(r)) for r in res] if not DONE else None)  # relevé partiel si le parcours s'interrompt
def rec(tag, name, ok, detail=''):
    res.append([tag, name, 'OK' if ok else 'ECHEC', str(detail)[:260]])

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None, args=['--no-sandbox', '--hide-scrollbars'])
    for vp in ((1460, 800), (390, 760)):
        tag = f'{vp[0]} px'
        ctx = b.new_context(viewport={'width': vp[0], 'height': vp[1]}, accept_downloads=True); pg = ctx.new_page(); pg.set_default_timeout(6000)
        errs = []; dialogs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.on('dialog', lambda d: (dialogs.append(d.message[:120]), d.accept()))
        def load(hash='system'):
            pg.goto(URL + '#' + hash); pg.reload(); pg.wait_for_function('window.NutriStudio && NutriStudio.pages.system'); pg.evaluate('()=>NutriStudio.ready'); pg.wait_for_timeout(300)
            if pg.evaluate("()=>NutriStudio.getActivePage()") != hash:
                pg.locator(f'nutri-studio [data-a="xzone:{hash}"]').click(); pg.wait_for_timeout(300)
        S = lambda sel, **kw: pg.locator('nutri-studio ' + sel, **kw)
        D = lambda sel, **kw: pg.locator('nutri-studio dialog#dlg ' + sel, **kw)
        q = lambda: pg.evaluate(Q)
        wait = lambda ms=300: pg.wait_for_timeout(ms)

        pg.goto(URL); pg.evaluate(SEED, [INGS, RECS, MENUS]); load(); s = q()
        old = pg.evaluate("()=>({top:getComputedStyle(document.querySelector('.app--nutri>.top')).display,main:NutriStudio.main.hidden,hash:location.hash,onglet:(NutriStudio.root.querySelector('.tabs .active')||{}).textContent})")
        rec(tag, 'E01 page Échanges de la maquette sous la nouvelle barre : ancienne page hors de l’écran, adresse #system, onglet actif', s['page'] == 'system' and s['titre'] == 'Échanges' and old['top'] == 'none' and not old['main'] and old['hash'] == '#system' and 'changes' in old['onglet'], old)
        rec(tag, 'E02 « Choisir les cartes » : trois boutons vers la bibliothèque, plus de liste propre à la page ; paquet vide et son texte', s['onglets'] == ['Ingrédients', 'Recettes', 'Menus'] and not s['ancienneListe'] and s['compte'] == '0 carte' and s['videTexte'].startswith('Ton paquet est vide') and not s['retour'], f"{s['onglets']} {s['compte']}")
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-echanges-1460-vide.png'), full_page=True)
        SEL = {'i': '#grid .flipcard', 'r': '.book .flipcard', 'm': '.book .flipcard'}
        def colis(k, name): pg.locator('nutri-studio ' + SEL[k], has_text=name).first.locator('.tools .icon').first.click(); wait()
        def choisir(k, name): S(f'#picklib [data-a="wpick:{k}"]').click(); wait(); colis(k, name); S('main [data-a="packback"]').click(); wait()
        S('#picklib [data-a="wpick:i"]').click(); wait(); a = q(); colis('i', 'Comté affiné')
        if vp[0] == 1460: pg.screenshot(path=str(OUT / 'parcours-echanges-1460-choix-bibliotheque.png'))
        S('[data-a="xzone:recipes"]').click(); wait(); c1 = q(); S('[data-a="xzone:ingredients"]').click(); wait()
        rec(tag, 'E03 « Ingrédients » ouvre la page de la bibliothèque avec « Retour Échanges » ; le bouton suit sur Recettes', a['page'] == 'ingredients' and a['retour'] and c1['page'] == 'recipes' and c1['retour'], f"{a['page']} {a['retour']} {c1['retour']}")
        S('main [data-a="packback"]').click(); wait(); s = q()
        rec(tag, 'E04 colis d’une carte puis « Retour Échanges » : vignette dans « Mon paquet », compteur du bouton et pastille de la barre à 1', s['page'] == 'system' and s['paquet'] == ['Comté affiné|ingrédient'] and s['compte'] == '1 carte' and s['onglets'][0] == 'Ingrédients1' and s['pastille'] == '1' and s['liees'] == '', f"{s['paquet']} {s['onglets']} {s['pastille']}")
        rec(tag, 'E05 synthèse : contenu et taille estimée', s['synthese'].startswith('Le paquet contiendra 1 ingrédient · ≈ ') and s['synthese'].endswith('Ko.'), s['synthese'])
        choisir('r', 'Salade tomate avocat'); s = q()
        rec(tag, 'E06 une recette emporte ses ingrédients : « Cartes liées » calculées par l’application', s['paquet'] == ['Comté affiné|ingrédient', 'Salade tomate avocat|recette'] and s['liees'] == 'Cartes liées · 3' and 'Avocat, cru' in s['lieesNoms'] and 'Comté' not in s['lieesNoms'] and '(dont 3 cartes liées)' in s['synthese'] and '1 recette et 4 ingrédients' in s['synthese'], f"{s['liees']} | {s['lieesNoms']} | {s['synthese']}")
        choisir('m', 'Menu aux sources perdues'); s = q()
        rec(tag, 'E07 un menu choisi dans sa page ; source absente nommée', 'Menu aux sources perdues|menu' in s['paquet'] and s['absent'].startswith('Source absente · ') and 'Recette disparue' in s['absent'] and 'Attention' in s['synthese'], f"{s['absent']} | {s['synthese']}")
        S('#sendpanel [data-a="wunsend:m:m2"]').click(); wait(); o1 = q()
        S('#sendpanel').screenshot(path=str(OUT / f'parcours-echanges-{vp[0]}-retirer.png'))
        S('#sendpanel [data-a="wunsendno:m:m2"]').click(); wait(); o2 = q()
        S('#sendpanel [data-a="wunsend:m:m2"]').click(); wait(); S('#sendpanel [data-a="wunsendyes:m:m2"]').click(); wait(); o3 = q()
        rec(tag, 'E08 vignette : petite croix (le + tourné de 45°) -> « Retirer ? » dans la vignette ; « Garder » ne change rien ; « Retirer » l’enlève', o1['paquet'][-1] == 'Retirer ?|Menu aux sources perdues|?' and o1['compte'] == '3 cartes' and o1['focus'] == 'wunsendno:m:m2' and o1['croix'][0].startswith('26/matrix') and o2['paquet'][-1] == 'Menu aux sources perdues|menu' and o2['focus'] == 'wunsend:m:m2' and o3['paquet'] == ['Comté affiné|ingrédient', 'Salade tomate avocat|recette'] and o3['compte'] == '2 cartes' and o3['pastille'] == '2' and o3['absent'] == '', f"{o1['paquet']} {o1['focus']} {o1['croix']} | {o2['focus']} | {o3['paquet']}")
        t1 = o1['tailles']; t2 = o2['tailles']
        rec(tag, 'E08c vignette de taille fixe : même taille avec ou sans confirmation, rien ne déborde, deux cases ✔ / ✘ sans texte, 56 x 54 px comme une valeur nutritionnelle, sur une ligne dans la vignette, verticale (144 x 184 px) ; croix centrée sur le coin de la vignette, non rognée', len(set((a[0], a[1]) for a in t1 + t2)) == 1 and all(a[2] for a in t1 + t2) and t1[-1][3] == [True, 56, 54, ''] and t1[-1][:2] == [144, 184] and all(abs(c[0]) <= 4 and abs(c[1]) <= 4 and c[2] for c in o2['coin']), f"{t1} {o2['coin']}")
        choisir('r', 'Omelette au comté'); n = q()
        rec(tag, 'E08d nom de la vignette sur une ligne avec ellipse : un nom long est coupé, la vignette garde sa taille', all(x[0] <= 17 and x[1] == 'nowrap' and x[2] == 'ellipsis' for x in n['noms']) and n['noms'][-1][3] is True and n['tailles'][-1][:3] == [144, 184, True], f"{n['noms']} {n['tailles'][-1]}")
        S('#sendpanel [data-a="wunsend:r:rec_t2"]').click(); wait(); S('#sendpanel [data-a="wunsendyes:r:rec_t2"]').click(); wait()
        choisir('m', 'Journée test'); s = q()
        S('[data-a="xzone:menus"]').click(); wait(); plain = q(); S('[data-a="xzone:system"]').click(); wait()
        rec(tag, 'E08b un menu emporte ses recettes et leurs ingrédients ; hors choix, la page Menus n’affiche pas « Retour Échanges »', s['paquet'][-1] == 'Journée test|menu' and s['liees'] == 'Cartes liées · 5' and 'Omelette' in s['lieesNoms'] and s['absent'] == '' and '1 menu, 2 recettes et 5 ingrédients' in s['synthese'] and not plain['retour'], f"{s['paquet']} {s['liees']} | {s['synthese']} retour={plain['retour']}")
        pg.screenshot(path=str(OUT / f'parcours-echanges-{vp[0]}-paquet.png'), full_page=True)

        S('[data-a="xzone:recipes"]').click(); wait()
        pg.locator('nutri-studio .book .flipcard', has_text='Soupe fantôme').first.locator('.tools .icon').first.click(); wait()
        S('[data-a="parcel"]').click(); wait(); w = q()
        rec(tag, 'E09 fenêtre « Mon paquet » de la barre : même paquet (colis d’une carte Recettes compris), cartes liées, plus de message d’attente', w['fenetre'] and w['entete'] == 'Mon paquet' and 'Soupe fantôme' in w['texte'] and 'Cartes liées · 5' in w['texte'] and 'v19.4.0' not in w['texte'] and 'Source absente' in w['texte'] and w['boutons'][-1] == 'Ouvrir Échanges', w['texte'][:200])
        D('[data-a="zremove:r:rec_t3"]').click(); wait(); D('[data-a="zexchange"]').click(); wait(); s = q()
        rec(tag, 'E10 « Ouvrir Échanges » mène à la page, le paquet est conservé', s['page'] == 'system' and not s['fenetre'] and len(s['paquet']) == 3 and s['pastille'] == '3', f"{s['page']} {s['paquet']}")

        S('.packmeta summary').click(); wait(150)
        S('[data-p="title"]').fill('Menus de la semaine'); S('[data-p="sender"]').fill('Camille'); S('[data-p="message"]').fill('Pour dimanche'); wait(150); f = q()
        rec(tag, 'E11 bloc replié « Nom et message » : la saisie garde le focus, le panneau n’est pas redessiné', f['focus'] == 'message' and S('[data-p="title"]').input_value() == 'Menus de la semaine', f['focus'])
        before = pg.evaluate(RAW)
        with pg.expect_download() as dl: S('[data-a="wseal"]').click()
        wait(); s = q(); name = dl.value.suggested_filename; text = open(dl.value.path(), encoding='utf-8').read(); pk = json.loads(text)
        rec(tag, 'E12 « Télécharger le paquet » : fichier exchange.v1 de l’application, avec nom, expéditeur, message et dépendances', pk['meta']['schema'] == 'exchange.v1' and pk['meta']['title'] == 'Menus de la semaine' and pk['meta']['createdBy'] == 'Camille' and pk['meta']['message'] == 'Pour dimanche' and pk['meta']['counts'] == {'ingredients': 5, 'recipes': 2, 'menus': 1} and len(pk['primary']) == 3 and pk['dependencies']['missing'] == [], f"{pk['meta']['counts']} {len(pk['primary'])}")
        import re as _re
        rec(tag, 'E13 nom du fichier, message de fin, rien d’écrit dans les bibliothèques, expéditeur retenu', bool(_re.fullmatch(r'nutriapp-paquet-menus-de-la-semaine-\d{4}-\d\d-\d\d-1m-2r-5i\.json', name)) and name in s['etat'] and 'Rien n’a été modifié' in s['etat'] and pg.evaluate(RAW) == before and pg.evaluate("()=>localStorage.getItem('nutriapp.exchange.sender.v1')") == 'Camille', f"{name} | {s['etat']}")
        pg.evaluate("()=>{window.__clip='';navigator.clipboard.writeText=t=>{window.__clip=t;return Promise.resolve()}}")
        S('[data-a="wcopypack"]').click(); wait(); s = q(); clip = json.loads(pg.evaluate('()=>window.__clip') or '{}')
        rec(tag, 'E14 « Copier JSON » : même paquet dans le presse-papiers (presse-papiers simulé)', clip.get('meta', {}).get('title') == 'Menus de la semaine' and clip.get('payload', {}).keys() == pk['payload'].keys() and s['etat'] == 'JSON du paquet copié.', s['etat'])
        S('#sendpanel [data-a="wunsend:i:ing_t3"]').click(); wait(); S('#sendpanel [data-a="wunsendyes:i:ing_t3"]').click(); wait(); o1 = q()
        S('#picklib [data-a="wpick:i"]').click(); wait(); colis('i', 'Comté affiné'); S('main [data-a="packback"]').click(); wait(); o2 = q()
        rec(tag, 'E15 retirer une carte que le paquet emporte déjà par une recette : elle reste une carte liée ; rechoisie dans la bibliothèque, elle revient en vignette', o1['compte'] == '2 cartes' and o1['liees'] == 'Cartes liées · 6' and 'Comté affiné' in o1['lieesNoms'] and o2['compte'] == '3 cartes' and o2['paquet'][-1] == 'Comté affiné|ingrédient' and o2['liees'] == 'Cartes liées · 5', f"{o1['compte']} {o1['liees']} | {o2['paquet']} {o2['liees']}")

        fiches = []
        for zone, sel, name_ in (('ingredients', '#grid .flipcard', 'Avocat, cru'), ('recipes', '.book .flipcard', 'Salade tomate avocat'), ('menus', '.book .flipcard', 'Journée test')):
            S(f'[data-a="xzone:{zone}"]').click(); wait()
            cardn = pg.locator('nutri-studio ' + sel, has_text=name_).first
            cardn.locator('.front .catcell, .front [data-a^="wflip"]').first.click(); wait(700); cardn.locator('.vfiche').click(); wait()
            fiches.append(pg.evaluate("()=>[...NutriStudio.dlg.querySelectorAll('.extra button')].map(b=>b.textContent)")); pg.keyboard.press('Escape'); wait()
        flat = ' '.join(' '.join(f) for f in fiches)
        rec(tag, 'E16 fiches : « Partager la carte », « Exporter le paquet JSON » et « menu.v1 » ont quitté l’écran ; le colis reste', 'Partager' not in flat and 'Exporter' not in flat and 'menu.v1' not in flat and all(any('paquet' in x for x in f) for f in fiches), fiches)

        S('[data-a="xzone:system"]').click(); wait()
        S('#packfile').set_input_files({'name': 'recu.json', 'mimeType': 'application/json', 'buffer': text.encode('utf-8')}); wait(500); r = q()
        rec(tag, 'E17 « Importer un fichier » : paquet reconnu, fenêtre « Recevoir un paquet » avec nom, expéditeur, message et contenu', r['fenetre'] and r['entete'] == 'Recevoir un paquet' and 'Menus de la semaine' in r['texte'] and 'De la part de Camille' in r['texte'] and 'Pour dimanche' in r['texte'] and 'recu.json' in r['texte'] and r['puces'] == ['1 menu', '2 recettes', '5 ingrédients'], r['puces'])
        rec(tag, 'E18 rapport de l’application : paquet valide, conflits de noms annoncés « copie créée », ajout permis', r['statut'].startswith('Paquet valide') and r['couleur'] == 'rgb(29, 90, 68)' and any(a.startswith(':Conflits de noms') for a in r['avis']) and 'copie créée' in r['texte'] and r['appliquer'] is False, f"{r['statut']} {r['avis']}")
        pg.screenshot(path=str(OUT / f'parcours-echanges-{vp[0]}-recu.png'))
        D('[data-a="wimportview"]').click(); wait(); v1 = q()
        if vp[0] == 390: pg.screenshot(path=str(OUT / 'parcours-echanges-390-visionneuse.png'))
        D('[data-a="wnext"]').click(); wait(); v2 = q(); D('[data-a="wnext"]').click(); wait(); D('[data-a="wnext"]').click(); wait(); v4 = q()
        D('[data-a="wprevious"]').click(); wait(); v3 = q()
        for _ in range(5): D('[data-a="wnext"]').click(); wait(120)
        v8 = q(); D('.row [data-a="wviewdone"]').click(); wait(); back = q()
        rec(tag, 'E19 visionneuse de la maquette, en aperçu du paquet reçu : « Carte 1 sur 8 », menu, recettes, ingrédients ; Suivante, Précédente', v1['entete'] == 'Carte 1 sur 8' and v1['carte'] == 'Journée test' and v1['genre'] == 'Menu' and v2['genre'].startswith('Recette · ') and v4['genre'] == 'Ingrédient · 100 g' and v3['entete'] == 'Carte 3 sur 8', f"{v1['entete']} {v1['carte']} | {v2['genre']} | {v4['genre']} | {v3['entete']}")
        rec(tag, 'E20 dernière carte : « Retour au paquet reçu » ramène au rapport, focus sur « Voir les cartes »', v8['entete'] == 'Carte 8 sur 8' and 'Retour au paquet reçu' in v8['boutons'] and back['entete'] == 'Recevoir un paquet' and back['focus'] == 'wimportview', f"{v8['entete']} {back['focus']}")
        st0 = pg.evaluate(STORE)
        kcal0 = pg.evaluate("()=>['r:rec_t1','r:rec_t2'].map(k=>Math.round(NutriStudio.cardByKey(k).kcal))")
        D('[data-a="wimportapply"]').click(); wait(900); d = q(); st1 = pg.evaluate(STORE)
        names = lambda l: sorted(x.get('name') or x.get('title') for x in l)
        rec(tag, 'E21 « Ajouter à ma bibliothèque » : compte rendu de l’application ; 5 ingrédients, 2 recettes et 1 menu ajoutés en copie', 'Import terminé' in d['texte'] and 'Cartes ajoutées : 5 ingrédient(s), 2 recette(s), 1 menu(s).' in d['texte'] and len(st1['i']) == len(st0['i']) + 5 and len(st1['r']) == len(st0['r']) + 2 and len(st1['m']) == len(st0['m']) + 1, f"{len(st1['i'])} {len(st1['r'])} {len(st1['m'])}")
        # L'application réécrit ses bibliothèques à l'import et y normalise les lignes de recette (champs de calcul ajoutés) :
        # on compare donc ce que l'utilisateur a saisi, et les valeurs affichées avant et après.
        core_i = lambda x: [x.get(k) for k in ('id', 'name', 'kcal', 'p', 'carbs', 'fat', 'category', 'defaultUnit')]
        core_r = lambda x: [x.get('id'), x.get('name'), x.get('parts'), [[r.get('ingredientId'), r.get('qty'), r.get('unit')] for r in x.get('rows', [])]]
        core_m = lambda x: [x.get('id'), x.get('title'), [[l.get('id'), l.get('lane'), l.get('kind'), l.get('sourceId'), l.get('name')] for l in x.get('lines', [])]]
        parts = [all(any(core_i(n) == core_i(o) for n in st1['i']) for o in st0['i']), all(any(core_r(n) == core_r(o) for n in st1['r']) for o in st0['r']), all(any(core_m(n) == core_m(o) for n in st1['m']) for o in st0['m'])]
        kept = all(parts)
        if not kept: print('E22 detail', parts, [core_i(o) for o in st0['i']][:1], [core_i(o) for o in st1['i']][:1], [core_r(o) for o in st0['r']][:1], [core_r(o) for o in st1['r']][:1])
        kcal1 = pg.evaluate("()=>['r:rec_t1','r:rec_t2'].map(k=>Math.round(NutriStudio.cardByKey(k).kcal))")
        kept = kept and kcal1 == kcal0
        newm = [m for m in st1['m'] if m['id'] not in {o['id'] for o in st0['m']}][0]
        newr = {r['id'] for r in st1['r']} - {r['id'] for r in st0['r']}
        rec(tag, 'E22 rien n’est écrasé : saisie et valeurs affichées des cartes d’origine inchangées ; le menu copié pointe vers les recettes copiées', kept and kcal0[0] > 0 and newm['title'] != 'Journée test' and all(l['sourceId'] in newr for l in newm['lines'] if l['kind'] == 'recipe'), f"{newm['title']} {kcal0} {kcal1}")
        D('[data-a="close"] >> nth=1').click(); wait(); s = q()
        rec(tag, 'E23 « Terminer » ferme la fenêtre ; la liste de la page compte les nouvelles cartes', not s['fenetre'] and s['pile'] == [] and pg.evaluate("()=>NutriStudio.lists.i().length") == 10, pg.evaluate("()=>NutriStudio.lists.i().length"))

        S('[data-a="wimportpaste"]').click(); wait(); p0 = q()
        D('[data-a="wimportcheck"]').click(); wait(150); p1 = q()
        D('#packtext').fill('abc'); D('[data-a="wimportcheck"]').click(); wait(150); p2 = q()
        D('#packtext').fill('{"meta":{"schema":"exchange.v1"},"payload":{}}'); D('[data-a="wimportcheck"]').click(); wait(150); p3 = q()
        rec(tag, 'E24 « Coller un paquet » : zone vide, texte illisible, paquet vide — messages de l’application, ajout interdit', p0['focus'] == 'packtext' and p1['statut'] == 'Zone JSON vide.' and p2['statut'] == 'JSON invalide.' and p3['statut'].startswith('Paquet refusé : ') and 'Paquet vide.' in p3['statut'] and p3['appliquer'] is True and any(a.startswith('bad:Bloquant') for a in p3['avis']), f"{p1['statut']} | {p2['statut']} | {p3['statut']}")
        pg.keyboard.press('Escape'); wait(); e = q()
        S('[data-a="wimportpaste"]').click(); wait()
        D('#packtext').fill('{"meta":{"schema":"menu.v1"},"menu":{"title":"x"}}'); D('[data-a="wimportcheck"]').click(); wait(150); p4 = q()
        D('#packtext').fill('{"meta":{"schema":"backup.v3"},"ingredients":[],"recipes":[],"menus":[]}'); D('[data-a="wimportcheck"]').click(); wait(150); p5 = q()
        D('[data-a="wtobackup"]').click(); wait(500); p6 = q()
        rec(tag, 'E25 Échap ferme la fenêtre ; un menu.v1 et une sauvegarde collés sont reconnus et refusés ; « Ouvrir dans la sauvegarde » ouvre l’ancienne fenêtre', not e['fenetre'] and e['pile'] == [] and p4['statut'].startswith('Ce JSON menu.v1') and p5['statut'].startswith('Ce fichier est une sauvegarde complète (backup.v3)') and p6['sauvegarde'] and not p6['fenetre'], f"{p4['statut'][:40]} | {p5['statut'][:50]} | {p6['sauvegarde']}")
        pg.keyboard.press('Escape'); wait(400)
        S('#packfile').set_input_files({'name': 'sauvegarde.json', 'mimeType': 'application/json', 'buffer': b'{"meta":{"schema":"backup.v3"},"ingredients":[],"recipes":[],"menus":[]}'}); wait(500); r1 = q()
        pg.keyboard.press('Escape'); wait(400)
        S('#packfile').set_input_files({'name': 'notes.json', 'mimeType': 'application/json', 'buffer': b'pas du json'}); wait(400); r2 = q()
        rec(tag, 'E26 fichier de sauvegarde : routé vers la fenêtre de sauvegarde ; fichier illisible : message sur la page', r1['sauvegarde'] and not r1['fenetre'] and 'notes.json' in r2['recu'] and 'JSON lisible' in r2['recu'] and not r2['fenetre'], f"{r1['sauvegarde']} | {r2['recu']}")
        S('[data-a="wbackup"]').click(); wait(400); k1 = q(); pg.keyboard.press('Escape'); wait(400); k2 = q()
        S('[data-a="warchive"]').click(); wait(400); k3 = q(); pg.keyboard.press('Escape'); wait(400); k4 = q()
        rec(tag, 'E27 « Sauvegarde complète » et « Archiver des ingrédients » ouvrent leurs fenêtres (présentation du Studio depuis la v19.6.3) ; Échap les ferme', k1['sauvegarde'] and not k2['sauvegarde'] and k3['archive'] and not k4['archive'] and k4['page'] == 'system', f"{k1['sauvegarde']} {k2['sauvegarde']} {k3['archive']} {k4['archive']}")
        if vp[0] == 1460: S('[data-a="wbackup"]').click(); wait(400); pg.screenshot(path=str(OUT / 'parcours-echanges-1460-sauvegarde.png')); pg.keyboard.press('Escape'); wait(400)

        pg.evaluate("()=>localStorage.setItem('nutriapp.recipes.v2','{\"pas\":\"une liste\"}')"); load(); kept = pg.evaluate(RAW)
        S('#packfile').set_input_files({'name': 'recu.json', 'mimeType': 'application/json', 'buffer': text.encode('utf-8')}); wait(500)
        D('[data-a="wimportapply"]').click(); wait(700); x = q()
        rec(tag, 'E28 bibliothèque de recettes illisible : import refusé avec le message de l’application, rien n’est écrit', x['fenetre'] and 'Import terminé' not in x['texte'] and len(x['statut']) > 20 and pg.evaluate(RAW) == kept, x['statut'][:120])
        pg.keyboard.press('Escape'); wait()

        pg.evaluate("()=>{localStorage.removeItem('nutriapp.ingredients.v2');localStorage.removeItem('nutriapp.recipes.v2');localStorage.removeItem('nutriapp.meals.v2')}"); load(); e0 = q()
        S('[data-a="wimportpaste"]').click(); wait(); D('#packtext').fill(text); D('[data-a="wimportcheck"]').click(); wait(400); e1 = q()
        D('[data-a="wimportapply"]').click(); wait(900); e2 = q(); st = pg.evaluate(STORE)
        rec(tag, 'E29 aller-retour dans une bibliothèque vide, par texte collé : aucun conflit, 5 ingrédients, 2 recettes, 1 menu', e0['videTexte'].startswith('Ton paquet est vide') and not any('Conflits' in a for a in e1['avis']) and 'Import terminé' in e2['texte'] and (len(st['i']), len(st['r']), len(st['m'])) == (5, 2, 1), f"{e1['avis']} {len(st['i'])} {len(st['r'])} {len(st['m'])}")
        src_i = {i['name']: i for i in INGS}; same = all(all(got.get(k) == src_i[got['name']].get(k) for k in ('kcal', 'p', 'carbs', 'fat', 'category', 'allowedUnits', 'defaultUnit')) for got in st['i'] if got['name'] in src_i)
        m = st['m'][0]; rid = {r['id'] for r in st['r']}; iid = {i['id'] for i in st['i']}
        rec(tag, 'E30 contenu reçu : valeurs des ingrédients identiques, lignes du menu reliées aux recettes et à l’ingrédient reçus, note conservée', same and len(st['i']) == 5 and [l['lane'] for l in m['lines']] == ['breakfast', 'lunch', 'lunch', 'snack', 'dinner'] and all(l['sourceId'] in rid for l in m['lines'] if l['kind'] == 'recipe') and all(l['sourceId'] in iid for l in m['lines'] if l['kind'] == 'ingredient') and m['lines'][-1]['name'] == 'Soupe du placard', [l['kind'] for l in m['lines']])
        D('[data-a="close"] >> nth=1').click(); wait(); S('[data-a="xzone:menus"]').click(); wait()
        ms = pg.evaluate("()=>[...NutriStudio.root.querySelectorAll('.book .flipcard')].map(c=>(NutriStudio.cardByKey(c.dataset.key)||{}).statusLabel)")
        rec(tag, 'E31 page Menus après réception : le menu reçu est « Composé » (ses sources sont arrivées avec lui)', ms == ['Composé'], ms)
        for zone in ('ingredients', 'recipes', 'system'): S(f'[data-a="xzone:{zone}"]').click(); wait()
        rec(tag, 'E32 aucune erreur JavaScript pendant le parcours ; aucune boîte du navigateur ouverte', not errs and not dialogs, f"{errs[:3]} {dialogs[:2]}")
        ctx.close()
    b.close()
server.shutdown()
DONE.append(1)
json.dump(res, open(OUT / 'parcours-echanges.json', 'w'), ensure_ascii=False, indent=1)
for r in res: print(' | '.join(r))
print(sum(1 for r in res if r[2] == 'OK'), 'OK /', len(res))

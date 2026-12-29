"""Critère d'acceptation de la v19 : maquette contre application, élément par élément.
Usage : python qa/studio-compare.py <NutriApp_Studio_v1.8.html> <dossier de sortie> [maquette|reel|vide] [ingredients|recettes|creation|menus|echanges]
  maquette : les 473 ingrédients, les recettes et les menus de la maquette, convertis aux contrats de l'application ;
  reel     : 532 ingrédients, un nom sur trois de plus de 60 caractères, quatre sur cinq sans photo ;
  vide     : bibliothèque vide (captures de l'application seulement).
Les mêmes données sont chargées des deux côtés, et les amendements du propriétaire (assets/css/studio/amendements-maquette.css)
sont injectés dans la maquette : la référence est « maquette + amendements ». Pour chaque largeur et chaque état, chaque élément de la barre
du haut, de la page et de la fenêtre est comparé : position, taille et 20 propriétés de style. Écart toléré : 1 px.
Page Recettes (v19.1.0) : les catégories de démonstration de la maquette sont créées dans l'application comme catégories
personnalisées, avec leur couleur ; la maquette reçoit en retour la teinte foncée calculée par l'application, une photo
à la place de sa planche de démonstration, et le format de quantité de l'application (une décimale).
Page Menus et Atelier (v19.3.0) : même méthode. La maquette reçoit en plus la liste de catégories de l'application dans l'Atelier
(qa/studio-amendements.js). Jeu « reel » : 30 menus, un nom sur deux très long, lignes nombreuses, notes ; ni doublon dans un
moment ni source absente, que la maquette n'affiche pas comme l'application (contrôlés par qa/studio-parcours-menus.py).
Page Échanges (v19.4.0) : la maquette est une démonstration ; ses textes de simulation sont remplacés par ceux de l'application
(qa/studio-amendements.js). Les aides de l'export, le bloc « Nom et message », la synthèse, « Copier JSON » et les sections
« Recevoir un paquet » et « Sauvegarde et archivage » n'ont pas de référence dans la maquette : la mesure stricte les retire.
v19.4.1 (retour du propriétaire) : les cartes se choisissent dans la bibliothèque et reviennent en vignettes. La liste « Choisir les
cartes » et la liste « Mon paquet » de la maquette n'ont plus d'équivalent : la mesure stricte les retire des deux côtés
(maquette : contenu de la première section hors titre, .bundle ; application : .pickhelp, .picklib, .shelf, .asidehelp).
La visionneuse est mesurée sur un paquet reçu (l'application la montre là) ; son titre compte donc aussi les cartes liées.
Variable facultative : CHROMIUM (chemin du navigateur)."""
import functools, http.server, json, os, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

APP = Path(__file__).resolve().parents[1]
MQ = Path(sys.argv[1]).resolve(); OUT = Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
DATASET = sys.argv[3] if len(sys.argv) > 3 else 'maquette'
PAGE = sys.argv[4] if len(sys.argv) > 4 else 'ingredients'
REC = PAGE == 'recettes'
EDIT = PAGE == 'creation'
MEN = PAGE == 'menus'
ECH = PAGE == 'echanges'
TAG = DATASET + ('-recettes' if REC else '-creation' if EDIT else '-menus' if MEN else '-echanges' if ECH else '')
AMEND = (APP / 'assets/css/studio/amendements-maquette.css').read_text(encoding='utf-8')
AMEND_JS = (APP / 'qa/studio-amendements.js').read_text(encoding='utf-8')
WIDTHS = [int(x) for x in os.environ['WIDTHS'].split(',')] if os.environ.get('WIDTHS') else [1900, 1460, 1440, 1024, 768, 390, 360]
STATES = ['collection-recto', 'collection-verso', 'compact-recto', 'compact-verso', 'fiche']
# v19.2.0 — fenêtres de création : nouvelle fiche, puis les trois étapes d'une modification, pour un ingrédient et une recette.
EDIT_STATES = ['i-nouveau', 'i-etape1', 'i-etape2', 'i-etape3', 'r-nouveau', 'r-etape1', 'r-etape2', 'r-etape3']
if EDIT: STATES = EDIT_STATES
MENU_STATES = ['collection-recto', 'collection-verso', 'compact-recto', 'compact-verso', 'fiche', 'atelier-vide', 'atelier', 'atelier-choix']
if MEN: STATES = MENU_STATES if DATASET != 'vide' else ['collection-recto', 'atelier-vide', 'atelier-choix']
ECH_STATES = ['vide', 'paquet', 'fenetre-paquet', 'visionneuse']
if ECH: STATES = ECH_STATES if DATASET != 'vide' else ['vide']
SHOTS = (1460, 390)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(APP)))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_address[1]}/index.html'

REAL = '''()=>{const src=data.slice(),out=[];for(let k=0;k<532;k++){const b=src[k%src.length];
 out.push(Object.assign({},b,{name:k%3===0?b.name+' — préparation maison longue durée, conservée au frais, lot n° '+k:b.name+' · '+k,thumb:k%5===0?b.thumb:''}))}
 data.length=0;out.forEach(x=>data.push(x));n=data.length}'''
EMPTY = '()=>{data.length=0;n=0;recipes.length=0;menus.length=0}'
EXPORT = '''()=>({ingredients:data.map((x,i)=>({id:'mq_i'+i,name:x.name,categoryLabel:x.categoryLabel,profile:x.profile==='Liquide'?'liquid':'solid',
   allowedUnits:['g'],defaultUnit:'g',conversions:{pieceWeightG:0,mlWeightG:0,tbspWeightG:0,tspWeightG:0},kcal:x.kcal,p:x.p,carbs:x.carbs,fat:x.fat,note:x.note||'',thumb:x.thumb||''})),
 recipes:recipes.map((r,i)=>({id:'mq_r'+i,name:r.name,categoryId:r.category?'user_mq'+[...new Set(recipes.map(x=>x.category))].indexOf(r.category):'autre',categoryLabel:r.category||'',thumbDataUrl:r.image||'',tags:r.tags||'',parts:r.parts||1,prepTime:r.prepTime||'',prep:r.prep||'',cookedWeight:r.cookedWeight||0,
   rows:r.rows.filter(a=>data[a[0]]).map(a=>({ingredientId:'mq_i'+a[0],ingredientName:data[a[0]].name,qty:a[1],unit:'g'}))})),
 menus:menus.map((m,i)=>({id:'mq_m'+i,title:m.name,category:m.category||'',tags:m.tags||'',objective:m.objective||'',prep:m.prep||'',updatedAt:new Date(Date.UTC(2026,11,1)-i*60000).toISOString(),
   lines:m.rows.map((a,j)=>({id:'mq_m'+i+'_'+j,lane:['breakfast','lunch','dinner','snack'][a[0]],kind:{r:'recipe',i:'ingredient',n:'note'}[a[1]],
     sourceId:a[1]==='n'?'':(a[1]==='r'?'mq_r':'mq_i')+a[2],name:a[1]==='n'?String(a[2]):(a[1]==='r'?(recipes[a[2]]||{}).name:(data[a[2]]||{}).name)||''}))}))})'''
# Deux libellés de démonstration de la maquette n'existent pas dans l'application : on leur donne l'identifiant
# de la catégorie correspondante et on garde le texte de la maquette, pour comparer à contenu égal.
SEED = '''(d)=>{const norm=NutriIngredients.domain.normalizeCategory,alias={'Épices & arômes':'epices_aromes','Autre':'autre'};d.ingredients.forEach(x=>{x.categoryId=alias[x.categoryLabel]||norm(x.categoryLabel).id});
 const cats=new Map();d.recipes.forEach(r=>{if(r.categoryLabel)cats.set(r.categoryId,r.categoryLabel);delete r.categoryLabel});
 localStorage.setItem('nutriapp_recipeCatsCustom_v1',JSON.stringify([...cats].map(([id,label])=>({id,label,color:d.colors[label]||'#B3A276'}))));
 localStorage.setItem('nutriapp.ingredients.v2',JSON.stringify(d.ingredients));localStorage.setItem('nutriapp.recipes.v2',JSON.stringify(d.recipes));localStorage.setItem('nutriapp.meals.v2',JSON.stringify(d.menus));
 return window.NutriImageStore&&NutriImageStore.prepare?true:false}'''
MQ_STATE = '''(st)=>{if(dlg.open)dlg.close();flipped.clear();sort=1;mode=view=layouts[0]=st.includes('compact')?1:0;render();
 const first=$('#grid .flipcard');if(first&&st.includes('verso')){flipped.add(first.dataset.key);list()}
 if(first&&st==='fiche')full('i',+first.dataset.key.split(':')[1]);window.__fitVersos&&__fitVersos();scrollTo(0,0)}'''
MEASURE = '''([inShadow,scope,drop])=>{const root=inShadow?document.getElementById('studioHost').shadowRoot:document;
 const P=['fontSize','fontFamily','fontWeight','lineHeight','letterSpacing','color','backgroundColor','borderTopLeftRadius','borderBottomRightRadius','borderTopWidth','borderTopColor','paddingTop','paddingLeft','marginTop','boxShadow','transform','display','textAlign','textTransform','opacity'];
 if(drop)root.querySelectorAll('[data-a^="zexport"],[data-a^="zlegacy"],[data-a^="zshareold"],[data-a^="zphotoremove"],[data-a^="zsuivi"],.whole,.catnew,.photox,.libbtn,.catdel,.scanprep,.sendtools,#sendfound,.exchange.more,.packmeta,#packsummary,[data-a="wcopypack"],.pickhelp,.picklib,.shelf,.asidehelp').forEach(e=>e.remove());
 if(drop&&!inShadow)document.querySelectorAll('.exchange>section:first-child>*:not(h2),.exchange .bundle').forEach(e=>e.remove());
 const skip=e=>e.closest('#notices,.pickbox,#studioFile,footer')||e.tagName==='OPTION';
 const els=[...root.querySelectorAll(scope)].filter(e=>!skip(e));
 return {vw:document.documentElement.clientWidth,doc:document.documentElement.scrollHeight,font:document.fonts.check('700 15px M')&&document.fonts.check('400 15px M'),
  els:els.map(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return [e.tagName.toLowerCase()+(typeof e.className==='string'&&e.className?'.'+e.className.trim().split(/\\s+/).join('.'):''),[r.x,r.y,r.width,r.height],P.map(p=>c[p]),(e.children.length?'':e.textContent.trim().slice(0,40))]})}}'''
FONTS = "()=>Promise.all([document.fonts.load('700 15px M'),document.fonts.load('400 15px M'),document.fonts.ready])"

# Recettes — préparation de la maquette : photo à la place de la planche de démonstration ; jeu « reel » : 40 recettes,
# un nom sur deux très long, quatre sur cinq sans photo.
R_PHOTO = "()=>{const t=(data.find(x=>x.thumb)||{}).thumb||'';recipes.forEach(r=>{r.image=r.photo>=0?t:'';r.photo=-1})}"
R_REAL = """()=>{const src=recipes.slice(),out=[];for(let k=0;k<40;k++){const b=src[k%src.length];
 out.push(Object.assign({},b,{rows:b.rows.map(a=>a.slice()),name:k%2===0?b.name+' — version familiale préparée la veille, à réchauffer doucement, essai n° '+k:b.name+' · '+k,image:k%5===0?b.image:'',photo:-1}))}
 recipes.length=0;out.forEach(x=>recipes.push(x))}"""
R_COLORS = "()=>Object.assign({},RCAT18)"
R_THEMES = "()=>Object.fromEntries(CategoryDomain.getCustomRecipeCategories().map(c=>[c.label,[CategoryDomain.getRecipeCategoryTheme(c.id).main,CategoryDomain.getRecipeCategoryTheme(c.id).deep]]))"
R_TONE = "(t)=>{const base=tone18;tone18=function(k,i){const x=db[k]&&db[k][i];return k==='r'&&x&&t[x.category]?t[x.category]:base(k,i)}}"
# Quantités : format de l'application (une décimale, virgule), appliqué au texte de la maquette après rendu.
R_QTY = """()=>{document.querySelectorAll('.summaryLines b, #serving .line>b').forEach(b=>{const m=/^([\\d\\s.,]+) g$/.exec(b.textContent);if(!m)return;
 const v=Math.round(parseFloat(m[1].replace(/\\s/g,'').replace(',','.'))*10)/10;b.textContent=String(v).replace('.',',')+' g'})}"""
MQ_STATE_R = """(st)=>{if(dlg.open)dlg.close();flipped.clear();zone=1;orders[1]=1;search=group='';layouts[1]=st.includes('compact')?1:0;render();
 const first=$('.book .flipcard');if(first&&st.includes('verso')){flipped.add(first.dataset.key);books()}
 if(first&&st==='fiche')full('r',+first.dataset.key.split(':')[1]);scrollTo(0,0)}"""

# Menus — jeu « reel » : 30 menus tirés des recettes et ingrédients de la maquette.
M_REAL = """()=>{const src=menus.slice(),out=[],cats=['Quotidien','Sport','Batch','Famille','Léger',''];for(let k=0;k<30;k++){const b=src[k%src.length];
 const rows=[];for(let j=0;j<(k%7)+1;j++){const lane=(k+j)%4;const r=j%3===2?[lane,'n','Note de service n° '+k+'-'+j]:j%3===1?[lane,'i',(k*7+j*3)%data.length]:[lane,'r',(k+j)%recipes.length];
  if(!rows.some(x=>x[0]===r[0]&&x[1]===r[1]&&x[2]===r[2]))rows.push(r)}
 out.push(tidyMenu({name:k%2===0?b.name+' — semaine de reprise, repas préparés le dimanche pour toute la famille, essai n° '+k:b.name+' · '+k,category:cats[k%6],tags:k%3?'essai, long':'',objective:k%4?b.objective:'',prep:k%5?b.prep:'',rows:k%10===9?[]:rows}))}
 menus.length=0;out.forEach(x=>menus.push(x))}"""
MQ_STATE_M = """(st)=>{if(dlg.open)dlg.close();if(draft&&kind==='m'){dirty=false;noteText='';leave(2)}flipped.clear();zone=2;orders[2]=0;search=group='';layouts[2]=st.includes('compact')?1:0;render();
 const first=$('.book .flipcard'),id=first?+first.dataset.key.split(':')[1]:-1;if(first&&st.includes('verso')){flipped.add(first.dataset.key);books()}
 if(first&&st==='fiche')full('m',id);
 if(st==='atelier-vide'||(st.startsWith('atelier')&&!first))begin('m');else if(st.startsWith('atelier'))begin('m',id);
 if(st==='atelier-choix')choose(1);
 document.activeElement&&document.activeElement.blur();scrollTo(0,0)}"""
def app_state_m(page, st):
    page.evaluate("()=>{const s=window.NutriStudio;s.closeDialog();scrollTo(0,0)}")
    if page.evaluate("()=>NutriStudio.getActivePage()") != 'menus':
        page.locator('nutri-studio [data-a="xzone:menus"]').click(); page.wait_for_timeout(300)
    if page.evaluate("()=>NutriStudio.pages.menus.isComposing()"):
        page.evaluate("()=>{const t=NutriStudio.root.querySelector('#tray');if(t.open)t.close()}")
        page.locator('nutri-studio [data-a="wexit"]').click(); page.wait_for_timeout(200)
    want = 1 if 'compact' in st else 0
    page.evaluate("()=>NutriStudio.root.querySelectorAll('.flipcard.flipped .vbody').forEach(v=>v.click())"); page.wait_for_timeout(600)
    page.locator(f'nutri-studio [data-a="xview:{want}"]').click()
    has = page.evaluate("()=>!!NutriStudio.root.querySelector('.book .flipcard')")
    first = page.locator('nutri-studio .book .flipcard >> nth=0')
    if has and ('verso' in st or st == 'fiche' or st in ('atelier', 'atelier-choix')):
        first.locator('.front .catcell').click(); page.wait_for_timeout(700)
    if has and st == 'fiche':
        first.locator('.vfiche').click(); page.wait_for_timeout(250)
    if st == 'atelier-vide' or (st.startswith('atelier') and not has):
        page.locator('nutri-studio [data-a="xnew:m"]').click(); page.wait_for_timeout(300)
    elif st.startswith('atelier'):
        first.locator('[data-a^="wedit"]').click(); page.wait_for_timeout(300)
    if st == 'atelier-choix':
        page.locator('nutri-studio #lanes [data-a="wchoose:1"] >> nth=0').click(); page.wait_for_timeout(300)
    page.evaluate("()=>{const a=NutriStudio.root.activeElement;a&&a.blur();scrollTo(0,0)}")
    page.mouse.move(1, 1)

MQ_STATE_X = """(st)=>{if(dlg.open)dlg.close();if(typeof draft!=='undefined'&&draft&&kind==='m'){dirty=false;noteText='';leave(3)}pack.clear();sendType='i';sendTerm='';
 const has=k=>db[k]&&db[k].length;if(st!=='vide'){if(has('m'))pack.add('m:0');if(db.r.length>1)pack.add('r:1');if(db.i.length>2)pack.add('i:2')}
 zone=3;render();if(st==='fenetre-paquet')quick();if(st==='visionneuse'&&pack.size){idx=0;reveal()}
 document.activeElement&&document.activeElement.blur();scrollTo(0,0)}"""
def app_state_x(page, st):
    S = lambda sel: page.locator('nutri-studio ' + sel)
    page.evaluate("()=>{const s=window.NutriStudio;s.closeDialog();s.pack.clear();scrollTo(0,0)}")
    if page.evaluate("()=>NutriStudio.getActivePage()") != 'system':
        S('[data-a="xzone:system"]').click(); page.wait_for_timeout(300)
    if st != 'vide':
        # v19.4.1 : mêmes rangs que la maquette (menu 0, recette 1, ingrédient 2), posés dans le Paquet de l'application.
        page.evaluate("()=>{const s=NutriStudio;[['m',0],['r',1],['i',2]].forEach(([k,n])=>{const c=s.lists[k]()[n];if(c)s.pack.add(k+':'+c.id)});s.pages.system.show()}")
        page.wait_for_timeout(200)
    if st == 'fenetre-paquet': S('[data-a="parcel"]').click(); page.wait_for_timeout(250)
    if st == 'visionneuse' and page.evaluate("()=>NutriStudio.pack.size") > 0:
        text = page.evaluate("()=>JSON.stringify(NutriAppExchange.exportCardPack([...NutriStudio.pack].map(k=>({type:({i:'ingredient',r:'recipe',m:'menu'})[k[0]],id:k.slice(2)})),{title:'Mesure'}))")
        S('#packfile').set_input_files({'name': 'mesure.json', 'mimeType': 'application/json', 'buffer': text.encode('utf-8')}); page.wait_for_timeout(500)
        S('dialog#dlg [data-a="wimportview"]').click(); page.wait_for_timeout(250)
    page.evaluate("()=>{const a=NutriStudio.root.activeElement;a&&a.blur();scrollTo(0,0)}")
    page.mouse.move(1, 1)

MQ_STATE_E = """(st)=>{if(dlg.open)dlg.close();const k=st[0],fresh=st.includes('nouveau'),n=fresh?0:+st.slice(-1)-1;zone=k==='i'?0:1;render();
 begin(k,fresh?-1:0);step=n;draw();document.activeElement&&document.activeElement.blur();scrollTo(0,0)}"""
def app_state_e(page, st):
    k, fresh, n = st[0], 'nouveau' in st, (0 if 'nouveau' in st else int(st[-1]) - 1)
    page.evaluate("()=>{const s=window.NutriStudio;s.closeDialog();scrollTo(0,0)}")
    key = 'ingredients' if k == 'i' else 'recipes'
    if page.evaluate("()=>NutriStudio.getActivePage()") != key:
        page.locator(f'nutri-studio [data-a="xzone:{key}"]').click(); page.wait_for_timeout(300)
    page.evaluate("([k,fresh])=>{const e=NutriStudio.editor;if(k==='i')e.openIngredient(fresh?{}:{id:'mq_i0'});else e.openRecipe(fresh?'':'mq_r0')}", [k, fresh]); page.wait_for_timeout(200)
    if n: page.locator(f'nutri-studio [data-a="xstep:{n}"]').click(); page.wait_for_timeout(200)
    page.evaluate("()=>{const a=NutriStudio.root.activeElement;a&&a.blur();scrollTo(0,0)}")
    page.mouse.move(1, 1)

def app_state_r(page, st):
    page.evaluate("()=>{const s=window.NutriStudio;s.closeDialog();scrollTo(0,0)}")
    if page.evaluate("()=>NutriStudio.getActivePage()") != 'recipes':
        page.locator('nutri-studio [data-a="xzone:recipes"]').click(); page.wait_for_timeout(300)
    want = 1 if 'compact' in st else 0
    page.evaluate("()=>NutriStudio.root.querySelectorAll('.flipcard.flipped .vbody').forEach(v=>v.click())"); page.wait_for_timeout(600)
    page.locator(f'nutri-studio [data-a="xview:{want}"]').click()
    if not page.evaluate("()=>!!NutriStudio.root.querySelector('.book .flipcard')"): return
    first = page.locator('nutri-studio .book .flipcard >> nth=0')
    if 'verso' in st or st == 'fiche':
        first.locator('.front .catcell').click(); page.wait_for_timeout(700)
    if st == 'fiche':
        first.locator('.vfiche').click(); page.wait_for_timeout(250)
    page.mouse.move(1, 1)
    page.evaluate('()=>scrollTo(0,0)')

def app_state(page, st):
    page.evaluate("()=>{const s=window.NutriStudio;s.closeDialog();scrollTo(0,0)}")
    want = 1 if 'compact' in st else 0
    page.evaluate("()=>NutriStudio.root.querySelectorAll('.flipcard.flipped .vbody').forEach(v=>v.click())"); page.wait_for_timeout(600)
    page.locator(f'nutri-studio [data-a="xview:{want}"]').click()  # redessine la page : aucun verso laissé dans le balisage
    if not page.evaluate("()=>!!NutriStudio.root.querySelector('#grid .flipcard')"): return
    if 'verso' in st or st == 'fiche':
        page.locator('nutri-studio #grid .flipcard >> nth=0').locator('.look').click(); page.wait_for_timeout(700)
    if st == 'fiche':
        page.locator('nutri-studio #grid .flipcard >> nth=0').locator('.vfiche').click(); page.wait_for_timeout(250)
    page.mouse.move(1, 1)  # aucun bouton survolé pendant la mesure
    page.evaluate('()=>scrollTo(0,0)')

def diff(a, c, bag, w, st, label):
    n = min(len(a['els']), len(c['els'])); mx = 0; over = 0; sty = 0; txt = 0
    for i in range(n):
        ea, ec = a['els'][i], c['els'][i]
        d = max(abs(x - y) for x, y in zip(ea[1], ec[1])); mx = max(mx, d)
        if d > 1:
            over += 1
            if len(bag) < 60: bag.append([w, st, label, ea[0][:60], [round(v, 1) for v in ea[1]], [round(v, 1) for v in ec[1]], ea[3], ec[3]])
        if ea[0] != ec[0] or ea[2] != ec[2]:
            sty += 1
            if len(bag) < 40: bag.append([w, st, label + ' STYLE', ea[0][:50] + ' / ' + ec[0][:50], [x for x, y in zip(ea[2], ec[2]) if x != y][:3], [y for x, y in zip(ea[2], ec[2]) if x != y][:3], ea[3], ec[3]])
        if ea[3] != ec[3]:
            txt += 1
            if len(bag) < 40: bag.append([w, st, label + ' TEXTE', ea[0][:50], ea[3], ec[3], '', ''])
    return dict(w=w, etat=st, zone=label, hauteur_document_maquette=a['doc'], hauteur_document_application=c['doc'], elements_maquette=len(a['els']), elements_application=len(c['els']), police=a['font'] and c['font'],
                ecart_max_px=round(mx, 2), plus_de_1px=over, style_different=sty, texte_different=txt)

def side(w, st, h):
    a = Image.open(OUT / f'{TAG}-{w}-{st}-maquette.png').crop((0, 0, w, h)); b = Image.open(OUT / f'{TAG}-{w}-{st}-application.png').crop((0, 0, w, h))
    out = Image.new('RGB', (2 * w + 20, h + 30), 'white'); d = ImageDraw.Draw(out)
    d.text((8, 8), f'MAQUETTE v1.8 + amendements - {w} px - {st} - jeu {TAG}', fill='black'); d.text((w + 28, 8), f'APPLICATION v19.4.6 - {w} px', fill='black')
    out.paste(a, (0, 30)); out.paste(b, (w + 20, 30)); out.save(OUT / f'cote-a-cote-{TAG}-{w}-{st}.png')
    for side_name in ('maquette', 'application'): (OUT / f'{TAG}-{w}-{st}-{side_name}.png').unlink()

rows = []; bag = []; errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None, args=['--no-sandbox', '--hide-scrollbars'])
    ctx = b.new_context()
    for w in WIDTHS:
        mq = b.new_page(viewport={'width': w, 'height': 1000}); mq.goto(MQ.as_uri()); mq.wait_for_selector('nav .logo')
        mq.add_style_tag(content=AMEND); mq.add_script_tag(content=AMEND_JS)  # la référence est « maquette + amendements du propriétaire »
        if DATASET == 'reel': mq.evaluate(REAL)
        if DATASET == 'vide': mq.evaluate(EMPTY)
        mq.evaluate(R_PHOTO)
        if DATASET == 'reel' and REC: mq.evaluate(R_REAL)
        if DATASET == 'reel' and MEN: mq.evaluate(M_REAL)
        ap = ctx.new_page(); ap.set_viewport_size({'width': w, 'height': 1000}); ap.on('pageerror', lambda e: errors.append(str(e)[:200]))
        ap.goto(URL); ap.wait_for_function('window.NutriStudio && NutriStudio.editor'); ap.evaluate('()=>NutriStudio.ready')
        if w == WIDTHS[0]:
            seed = mq.evaluate(EXPORT); seed['colors'] = mq.evaluate(R_COLORS)
            ap.evaluate(SEED, seed); ap.wait_for_timeout(1500)
            ap.reload(); ap.wait_for_function('window.NutriStudio && NutriStudio.editor'); ap.evaluate('()=>NutriStudio.ready')
            themes = ap.evaluate(R_THEMES)
        mq.evaluate(R_TONE, themes)
        for st in STATES:
            if EDIT: mq.evaluate(MQ_STATE_E, st); app_state_e(ap, st)
            elif MEN: mq.evaluate(MQ_STATE_M, st); app_state_m(ap, st)
            elif ECH: mq.evaluate(MQ_STATE_X, st); app_state_x(ap, st)
            elif REC: mq.evaluate(MQ_STATE_R, st); mq.evaluate(R_QTY); app_state_r(ap, st)
            else: mq.evaluate(MQ_STATE, st); app_state(ap, st)
            for pg in (mq, ap): pg.evaluate(FONTS); pg.wait_for_timeout(300)
            if st == 'fiche' or EDIT or st in ('fenetre-paquet', 'visionneuse'):
                if DATASET == 'vide' and not EDIT: continue
                if w in SHOTS:
                    mq.screenshot(path=str(OUT / f'{TAG}-{w}-{st}-maquette.png')); ap.screenshot(path=str(OUT / f'{TAG}-{w}-{st}-application.png')); side(w, st, 1000)
                scope = 'dialog#dlg, dialog#dlg *'
                rows.append(diff(mq.evaluate(MEASURE, [False, scope, False]), ap.evaluate(MEASURE, [True, scope, False]), [], w, st, 'fenêtre telle que livrée (éléments ajoutés)'))
                rows.append(diff(mq.evaluate(MEASURE, [False, scope, False]), ap.evaluate(MEASURE, [True, scope, True]), bag, w, st, 'fenêtre sans les éléments ajoutés'))
            else:
                if w in SHOTS:
                    mq.screenshot(path=str(OUT / f'{TAG}-{w}-{st}-maquette.png')); ap.screenshot(path=str(OUT / f'{TAG}-{w}-{st}-application.png')); side(w, st, 1000)
                scope = 'header, header *' if DATASET == 'vide' and not MEN else 'header, header *, main, main *'
                rows.append(diff(mq.evaluate(MEASURE, [False, scope, False]), ap.evaluate(MEASURE, [True, scope, False]), [] if ECH else bag, w, st, ('page telle que livrée (éléments ajoutés)' if ECH else 'coque' if DATASET == 'vide' and not MEN else 'coque et page')))
                if ECH: rows.append(diff(mq.evaluate(MEASURE, [False, scope, True]), ap.evaluate(MEASURE, [True, scope, True]), bag, w, st, 'coque et page sans les éléments ajoutés'))
                if MEN and st == 'atelier-choix' and w <= 760:
                    scope = 'dialog#tray, dialog#tray *'
                    rows.append(diff(mq.evaluate(MEASURE, [False, scope, False]), ap.evaluate(MEASURE, [True, scope, False]), bag, w, st, 'panneau du téléphone'))
        mq.close(); ap.close()
    b.close()
server.shutdown()
json.dump({'jeu': DATASET, 'page': PAGE, 'mesures': rows, 'ecarts': bag, 'erreurs_javascript': errors}, open(OUT / f'mesures-{TAG}.json', 'w'), ensure_ascii=False, indent=1)
for r in rows: print(r['w'], r['etat'].ljust(17), r['zone'][:34].ljust(34), 'elts', r['elements_maquette'], r['elements_application'], 'police', r['police'], 'doc', r['hauteur_document_application'] - r['hauteur_document_maquette'], 'max', r['ecart_max_px'], '>1px', r['plus_de_1px'], 'style', r['style_different'], 'texte', r['texte_different'])
for x in bag[:40]: print(x)
print('erreurs JavaScript :', errors[:5])

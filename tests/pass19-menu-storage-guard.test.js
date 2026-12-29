'use strict';
// Passe 19 (v18.1.11, constat X) : une valeur illisible de nutriapp.meals.v2 n'est jamais réécrite ni supprimée
// par la réception de cartes, la fusion, l'export, le démarrage ou la migration. Seule la restauration complète
// peut la remplacer, avec l'option explicite posée par la fenêtre de sauvegarde après copie brute.
// Les scripts réels sont chargés dans le harnais. Aucun navigateur ici : voir qa/p8.py (écrans, téléchargement).
// PASS19_ROOT=<dossier d'une autre version> rejoue les mêmes tests contre ses scripts (contrôle inverse).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {MemoryStorage, MiniElement, createBrowserHarness} = require('./helpers/browser-harness');

const root = process.env.PASS19_ROOT ? path.resolve(process.env.PASS19_ROOT) : path.join(__dirname, '..');
const ING = 'nutriapp.ingredients.v2';
const REC = 'nutriapp.recipes.v2';
const MEALS = 'nutriapp.meals.v2';
const MENUS_V1 = 'nutriapp.menus.v1';
const CATS = 'nutriapp_recipeCatsCustom_v1';

// Journalise chaque écriture et chaque suppression ; peut refuser une clé en écriture ou en lecture.
class GuardedStorage extends MemoryStorage {
  constructor(initial){ super(initial); this.deny = ''; this.denyRead = ''; this.writes = []; }
  getItem(key){
    if(String(key) === this.denyRead) throw new Error('lecture refusée');
    return super.getItem(key);
  }
  setItem(key, value){
    if(String(key) === this.deny){ const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    this.writes.push(String(key));
    super.setItem(key, value);
  }
  removeItem(key){ this.writes.push('remove:' + String(key)); super.removeItem(key); }
}
const raw = (storage, key) => MemoryStorage.prototype.getItem.call(storage, key);
const STAMP = {createdAt:'2026-01-01T00:00:00.000Z', updatedAt:'2026-01-02T00:00:00.000Z'};
const ingredient = (id, name) => ({id, name, categoryId:'cereales_feculents', kcal:389, p:17, carbs:66, fat:7, note:'fictif', ...STAMP});
const recipe = (id, name, ingId, ingName) => ({id, name, categoryId:'autre', parts:2, rows:[{ingredientId:ingId, ingredientName:ingName, qty:100, unit:'g'}], ...STAMP});
const menu = (id, title, lines) => ({id, title, name:title, category:'', tags:'', objective:'', prep:'', origin:'saved', lines, ...STAMP});
const line = (id, kind, sourceId, name) => ({id, lane:'breakfast', kind, sourceId, name, meta:''});

const LOCAL = {[ING]:JSON.stringify([ingredient('i9', 'Riz local')]), [REC]:JSON.stringify([recipe('r9', 'Plat local', 'i9', 'Riz local')])};
const LOCAL_MENU = menu('m9', 'Midi local', [line('l9', 'recipe', 'r9', 'Plat local')]);
const BAD = {
  'texte tronqué':JSON.stringify([LOCAL_MENU, menu('m8', 'Soir local', [])]).slice(0, -40),
  'objet':JSON.stringify(LOCAL_MENU),
  'null':'null'
};
// Sauvegarde et paquets venus d'un autre profil.
const backup = () => ({meta:{app:'NutriApp', schema:'backup.v3'},
  ingredients:[ingredient('i1', 'Avoine')], recipes:[{...recipe('r1', 'Bol', 'i1', 'Avoine'), categoryId:'user_brunch'}],
  menus:[menu('m1', 'Matin', [line('a', 'recipe', 'r1', 'Bol'), line('b', 'ingredient', 'i1', 'Avoine')])],
  recipeCategories:[{id:'user_brunch', label:'Brunch', color:'#D36F45'}]});
const pack = withMenu => ({meta:{app:'NutriApp', schema:'exchange.v1', kind:'card_pack', title:'Paquet', counts:{ingredients:1, recipes:1, menus:withMenu ? 1 : 0}},
  primary:[withMenu ? {type:'menu', id:'m1', name:'Matin'} : {type:'recipe', id:'r1', name:'Bol'}],
  payload:{ingredients:[ingredient('i1', 'Avoine')], recipes:[recipe('r1', 'Bol', 'i1', 'Avoine')],
    menus:withMenu ? [menu('m1', 'Matin', [line('a', 'recipe', 'r1', 'Bol')])] : []},
  dependencies:{included:true, policy:'embed_required_cards', missing:[]},
  importPolicy:{defaultMode:'add_copy', conflictKey:'type_name', neverOverwriteSilently:true}});

function boot(storage, confirm){
  const h = createBrowserHarness({localStorage:storage, window:{alert(){}, confirm:confirm || (() => true)}});
  const d = h.document;
  const byId = d.getElementById.bind(d);
  d.getElementById = id => byId(id) || d.createElementWithId(id);
  d.getElementById('ingGrid').insertAdjacentHTML = () => {};
  Object.assign(h.context, {HTMLElement:MiniElement, HTMLInputElement:MiniElement, MutationObserver:class { observe(){} }, FileReader:class {}});
  const sync = () => Object.assign(h.context, h.window, {window:h.window});
  const load = file => { h.loadClassicScript(path.join(root, 'assets/js', file)); sync(); };
  const cm = {};
  ['name','cat','kcal','p','c','f','note'].forEach(key => { cm[key] = d.createElement('input'); });
  load('core/01-dom-refs-and-storage.js');
  load('core/04-data-contracts-and-state.js');
  h.window.NutriIngredients = {ui:{cm, ingGrid:d.getElementById('ingGrid'), closeCreateModal(){}, openCreateModal(){}, setCreateMode(){}}};
  load('features/ingredients/02-cards-filters-manual.js');
  h.window.NutriIngredients.ui.applyIngredientFilters = () => {};
  load('features/ingredients/03-storage-and-backup.js');
  load('domain/01-recipe-domains.js');
  load('features/recipes/03-store-runtime.js');
  load('features/shared/02-card-exchange.js');
  h.window.NutriArchive = {computeUsage:() => new Map()};
  sync();
  return {w:h.window, storage};
}
const start = (initial, confirm) => { const storage = new GuardedStorage(initial); const app = boot(storage, confirm); return app; };
const list = (storage, key) => JSON.parse(raw(storage, key) || '[]');
const snapshot = storage => [ING, REC, MEALS, CATS, MENUS_V1].map(key => raw(storage, key));
const touched = (storage, key) => storage.writes.filter(entry => entry === key || entry === 'remove:' + key);
// Un refus nomme les menus, dit que rien n'a été écrit et n'annonce aucun succès.
function assertRefusal(out, opening){
  assert.equal(out.ok, false);
  assert.match(out.error, opening);
  assert.match(out.error, /Menus/);
  assert.match(out.error, /illisible/);
  assert.match(out.error, /Rien n’a été écrit/);
  assert.doesNotMatch(out.error, /ajouté|appliqué\.|terminé/i);
}

for(const [kind, bad] of Object.entries(BAD)){
  test(`${kind} : démarrage, migration et rechargement laissent la valeur brute intacte`, () => {
    const v1 = JSON.stringify([menu('mv1', 'Menu v1', [])]);
    const storage = new GuardedStorage({...LOCAL, [MEALS]:bad, [MENUS_V1]:v1});
    const app = boot(storage);
    assert.equal(raw(storage, MEALS), bad);
    assert.deepEqual(touched(storage, MEALS), [], 'aucune écriture de la clé au démarrage');
    assert.equal(app.w.NutriStorage.libraryState(MEALS), 'unreadable');
    const libs = Array.from(app.w.NutriAppData.unreadableLibraries());
    assert.deepEqual(libs.map(lib => [lib.label, lib.slug, lib.raw]), [['Menus', 'menus', bad]]);
    // Verrou unique : ni écriture, ni suppression par la façade.
    assert.equal(app.w.NutriStorage.set(MEALS, '[]'), false);
    assert.equal(app.w.NutriStorage.writeJSON(MEALS, []), false);
    assert.equal(app.w.NutriStorage.remove(MEALS), false);
    assert.match(app.w.NutriStorageNotice.message('Menus'), /^Enregistrement refusé : les menus stockés dans ce navigateur sont illisibles\. Rien n’a été écrit/);
    boot(storage);
    boot(storage);
    assert.equal(raw(storage, MEALS), bad);
    assert.equal(raw(storage, MENUS_V1), v1);
    assert.deepEqual(touched(storage, MEALS), []);
  });

  for(const withMenu of [true, false]){
    test(`${kind} : réception d'un paquet ${withMenu ? 'avec' : 'sans'} menu refusée, aucune des clés n'est écrite`, () => {
      const app = start({...LOCAL, [MEALS]:bad});
      const before = snapshot(app.storage);
      app.storage.writes.length = 0;
      const out = app.w.NutriAppExchange.importPack(pack(withMenu), {mode:'add_copy'});
      assertRefusal(out, /^Import non appliqué/);
      assert.deepEqual(app.storage.writes, [], 'ni ingrédients, ni recettes, ni menus, ni catégories');
      assert.deepEqual(snapshot(app.storage), before);
    });
  }

  test(`${kind} : fusion refusée, ni bibliothèques ni catégories personnalisées écrites`, () => {
    const app = start({...LOCAL, [MEALS]:bad});
    const before = snapshot(app.storage);
    app.storage.writes.length = 0;
    assertRefusal(app.w.NutriAppData.importAll(backup(), {mode:'merge'}), /^Fusion refusée/);
    assertRefusal(app.w.NutriAppData.importAll(backup(), {mode:'merge', replaceUnreadable:true}), /^Fusion refusée/);
    assertRefusal(app.w.NutriAppData.commitStorageSnapshot({ingredients:[], recipes:[], menus:[LOCAL_MENU]}), /^Import non appliqué/);
    assert.deepEqual(app.storage.writes, []);
    assert.deepEqual(snapshot(app.storage), before);
    assert.equal(raw(app.storage, CATS), null);
  });

  test(`${kind} : export refusé, aucune sauvegarde à 0 menu`, () => {
    const app = start({...LOCAL, [MEALS]:bad});
    app.storage.writes.length = 0;
    const message = app.w.NutriAppData.exportBlockedMessage();
    assert.match(message, /^Export refusé : la bibliothèque Menus stockée dans ce navigateur est illisible\./);
    assert.match(message, /la présenterait comme vide/);
    assert.throws(() => app.w.NutriAppData.exportAll(), err => err.code === 'NUTRIAPP_UNREADABLE' && err.message === message);
    assert.deepEqual(app.storage.writes, []);
    assert.equal(raw(app.storage, MEALS), bad);
  });

  test(`${kind} : restauration complète, refusée sans l'option, appliquée avec l'option`, () => {
    const app = start({...LOCAL, [MEALS]:bad});
    const before = snapshot(app.storage);
    app.storage.writes.length = 0;
    // Annulée ou appelée directement : rien n'est écrit.
    assertRefusal(app.w.NutriAppData.importAll(backup()), /^Restauration non appliquée/);
    assertRefusal(app.w.NutriAppData.importAll(backup(), {mode:'replace'}), /^Restauration non appliquée/);
    assert.deepEqual(app.storage.writes, []);
    assert.deepEqual(snapshot(app.storage), before);
    // Acceptée (option posée par la fenêtre de sauvegarde après copie brute et confirmation).
    const out = app.w.NutriAppData.importAll(backup(), {mode:'replace', replaceUnreadable:true});
    assert.equal(out.ok, true);
    assert.deepEqual(list(app.storage, MEALS).map(m => m.id), ['m1']);
    assert.deepEqual(list(app.storage, ING).map(i => i.id), ['i1']);
    assert.deepEqual(list(app.storage, REC).map(r => r.id), ['r1']);
    assert.equal(app.w.NutriStorage.libraryState(MEALS), 'ok');
    assert.equal(Array.from(app.w.NutriAppData.unreadableLibraries()).length, 0);
    assert.equal(app.w.NutriAppData.exportAll().menus.length, 1);
  });

  test(`${kind} : restauration acceptée mais écriture refusée en cours, la valeur illisible est remise en place`, () => {
    const app = start({...LOCAL, [MEALS]:bad});
    const before = snapshot(app.storage);
    app.storage.deny = MEALS;
    const out = app.w.NutriAppData.importAll(backup(), {mode:'replace', replaceUnreadable:true});
    app.storage.deny = '';
    assert.equal(out.ok, false);
    assert.match(out.error, /^Import non appliqué/);
    assert.deepEqual(snapshot(app.storage), before, 'trois bibliothèques et catégories revenues à leur valeur d’avant');
  });
}

test('lecture refusée de la clé des menus : rien n’est écrit, même avec une v1 et une écriture possible', () => {
  const v1 = JSON.stringify([menu('mv1', 'Menu v1', [])]);
  const storage = new GuardedStorage({...LOCAL, [MEALS]:BAD['texte tronqué'], [MENUS_V1]:v1});
  storage.denyRead = MEALS;
  const app = boot(storage);
  assert.deepEqual(touched(storage, MEALS), [], 'la migration ne copie pas la v1');
  assert.equal(app.w.NutriStorage.libraryState(MEALS), 'unreadable');
  storage.writes.length = 0;
  assertRefusal(app.w.NutriAppExchange.importPack(pack(true), {mode:'add_copy'}), /^Import non appliqué/);
  assertRefusal(app.w.NutriAppData.importAll(backup(), {mode:'merge'}), /^Fusion refusée/);
  assert.throws(() => app.w.NutriAppData.exportAll(), err => err.code === 'NUTRIAPP_UNREADABLE');
  assert.deepEqual(storage.writes, []);
  assert.equal(raw(storage, MEALS), BAD['texte tronqué']);
});

test('ingrédients ou recettes illisibles : verrous de la v18.1.8 inchangés, les menus lisibles ne sont pas touchés', () => {
  for(const key of [ING, REC]){
    const menus = JSON.stringify([LOCAL_MENU]);
    const app = start({...LOCAL, [key]:'{"a":1}', [MEALS]:menus});
    app.storage.writes.length = 0;
    const libs = Array.from(app.w.NutriAppData.unreadableLibraries()).map(lib => lib.label);
    assert.deepEqual(libs, [key === ING ? 'Ingrédients' : 'Recettes']);
    assert.equal(app.w.NutriAppExchange.importPack(pack(true), {mode:'add_copy'}).ok, false);
    assert.equal(app.w.NutriAppData.importAll(backup(), {mode:'merge'}).ok, false);
    assert.deepEqual(app.storage.writes, []);
    assert.equal(raw(app.storage, MEALS), menus);
    assert.equal(app.w.NutriStorage.set(MEALS, menus), true, 'la clé des menus reste inscriptible quand elle est lisible');
  }
});

// ---------- Non-régression ----------

for(const [label, value] of [['clé absente', undefined], ['chaîne vide', ''], ['tableau vide', '[]']]){
  test(`non-régression, ${label} : réception d'un paquet menu, fusion et export fonctionnent`, () => {
    const initial = {...LOCAL};
    if(value !== undefined) initial[MEALS] = value;
    const app = start(initial);
    assert.notEqual(app.w.NutriStorage.libraryState(MEALS), 'unreadable');
    assert.equal(Array.from(app.w.NutriAppData.unreadableLibraries()).length, 0);
    assert.equal(app.w.NutriAppData.exportAll().menus.length, 0);
    const out = app.w.NutriAppExchange.importPack(pack(true), {mode:'add_copy'});
    assert.equal(out.ok, true);
    assert.deepEqual({...out.counts}, {ingredients:1, recipes:1, menus:1});
    assert.equal(list(app.storage, MEALS).length, 1);
    assert.equal(list(app.storage, ING).length, 2);
    assert.equal(app.w.NutriAppData.importAll(backup(), {mode:'merge'}).ok, true);
    assert.equal(list(app.storage, MEALS).length, 2);
    assert.equal(app.w.NutriAppData.exportAll().menus.length, 2);
  });
}

test('non-régression, menus normaux : la réception ajoute une copie, les menus existants sont conservés', () => {
  const app = start({...LOCAL, [MEALS]:JSON.stringify([LOCAL_MENU])});
  const out = app.w.NutriAppExchange.importPack(pack(true), {mode:'add_copy'});
  assert.equal(out.ok, true);
  const menus = list(app.storage, MEALS);
  assert.equal(menus.length, 2);
  assert.ok(menus.some(m => m.id === 'm9' && m.title === 'Midi local'));
  const copy = menus.find(m => m.id !== 'm9');
  assert.equal(copy.sourceId, 'm1');
  assert.equal(copy.lines[0].sourceId, out.maps.recipes.r1, 'lien du menu reçu réaffecté à la copie de la recette');
  // Paquet sans menu : la liste des menus n'est pas réduite.
  assert.equal(app.w.NutriAppExchange.importPack(pack(false), {mode:'add_copy'}).ok, true);
  assert.equal(list(app.storage, MEALS).length, 2);
});

test('non-régression, paquet menu reçu dans un profil vide', () => {
  const app = start({});
  const out = app.w.NutriAppExchange.importPack(pack(true), {mode:'add_copy'});
  assert.equal(out.ok, true);
  assert.equal(list(app.storage, ING).length, 1);
  assert.equal(list(app.storage, REC).length, 1);
  const menus = list(app.storage, MEALS);
  assert.equal(menus.length, 1);
  assert.equal(menus[0].lines[0].sourceId, list(app.storage, REC)[0].id);
});

test('non-régression, migration des menus v1 vers v2 : clé absente ou tableau vide, jamais par-dessus des menus présents', () => {
  const v1 = JSON.stringify([menu('mv1', 'Menu v1', [])]);
  for(const value of [undefined, '[]']){
    const initial = {...LOCAL, [MENUS_V1]:v1};
    if(value !== undefined) initial[MEALS] = value;
    const app = start(initial);
    assert.equal(raw(app.storage, MEALS), v1);
    assert.equal(raw(app.storage, MENUS_V1), v1, 'la v1 est conservée');
  }
  const present = JSON.stringify([LOCAL_MENU]);
  const app = start({...LOCAL, [MEALS]:present, [MENUS_V1]:v1});
  assert.equal(raw(app.storage, MEALS), present);
});

test('non-régression, fusion avec réaffectation des liens directs d’ingrédients (constat G), menus locaux conservés', () => {
  const local = {[ING]:JSON.stringify([ingredient('local', 'Avoine')]), [REC]:'[]',
    [MEALS]:JSON.stringify([menu('m9', 'Midi local', [line('l9', 'ingredient', 'local', 'Avoine')])])};
  const app = start(local);
  const out = app.w.NutriAppData.importAll(backup(), {mode:'merge'});
  assert.equal(out.ok, true);
  const menus = list(app.storage, MEALS);
  assert.deepEqual(menus.map(m => m.id).sort(), ['m1', 'm9']);
  const incoming = menus.find(m => m.id === 'm1');
  assert.equal(incoming.lines.find(l => l.kind === 'ingredient').sourceId, 'local', 'lien direct entrant réaffecté à l’identifiant local');
  assert.equal(menus.find(m => m.id === 'm9').lines[0].sourceId, 'local');
  assert.equal(list(app.storage, REC)[0].rows[0].ingredientId, 'local');
  assert.equal(list(app.storage, ING).length, 1);
});

test('non-régression, restauration ordinaire (menus lisibles) : aucune option demandée', () => {
  const app = start({...LOCAL, [MEALS]:JSON.stringify([LOCAL_MENU])});
  assert.equal(app.w.NutriAppData.importAll(backup()).ok, true);
  assert.deepEqual(list(app.storage, MEALS).map(m => m.id), ['m1']);
});

// v18.1.12 : le studio des menus est modifié par le constat W (voir pass20) ; son empreinte v18.1.6 n'est plus attendue ici.
test('périmètre : le manifeste n’est pas modifié', () => {
  const sha = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
  assert.equal(sha('manifest.webmanifest'), 'f415077b0d426cdb16f2e9df7b185f23f08fba20622fd11fa58649afe27254a9');
});

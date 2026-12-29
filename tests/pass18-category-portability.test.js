'use strict';
// Passe 18 (v18.1.10, constat O) : portabilité des catégories personnalisées de recettes dans backup.v3.
// Bloc facultatif recipeCategories:[{id,label,color}] à la racine de la sauvegarde.
// Règle décidée : en restauration le fichier l'emporte sur un même identifiant ; en fusion la catégorie
// locale est conservée et un homonyme d'identifiant différent réaffecte les recettes entrantes.
// Les scripts réels sont chargés dans le harnais. Aucun navigateur ici.
// PREVIOUS=<dossier v18.1.9> active les deux comparaisons avec la version précédente.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {MemoryStorage, MiniElement, createBrowserHarness} = require('./helpers/browser-harness');

const root = path.join(__dirname, '..');
const previous = process.env.PREVIOUS ? path.resolve(process.env.PREVIOUS) : '';
const ING = 'nutriapp.ingredients.v2';
const REC = 'nutriapp.recipes.v2';
const MEALS = 'nutriapp.meals.v2';
const CATS = 'nutriapp_recipeCatsCustom_v1';

class GuardedStorage extends MemoryStorage {
  constructor(initial){ super(initial); this.deny = ''; this.writes = []; }
  setItem(key, value){
    if(String(key) === this.deny){ const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    this.writes.push(String(key));
    super.setItem(key, value);
  }
  removeItem(key){ this.writes.push('remove:' + String(key)); super.removeItem(key); }
}
const STAMP = {createdAt:'2026-01-01T00:00:00.000Z', updatedAt:'2026-01-02T00:00:00.000Z'};
const ingredient = {id:'i1', name:'Avoine', categoryId:'cereales_feculents', kcal:389, p:17, carbs:66, fat:7, note:'fictif', ...STAMP};
const recipeOf = (id, name, categoryId) => ({id, name, categoryId, tags:'matin', parts:2, cookedWeight:310, prepTime:'5 min', prep:'Mélanger',
  rows:[{categoryId:'cereales_feculents', ingredientId:'i1', ingredientName:'Avoine', qty:100, unit:'g'}], ...STAMP});
const cat = (id, label, color) => ({id, label, color});

function boot(initial, base){
  const storage = new GuardedStorage(initial || {});
  const dir = base || root;
  const h = createBrowserHarness({localStorage:storage, window:{alert(){}, confirm(){ return true; }}});
  const d = h.document;
  const byId = d.getElementById.bind(d);
  d.getElementById = id => byId(id) || d.createElementWithId(id);
  d.getElementById('ingGrid').insertAdjacentHTML = () => {};
  Object.assign(h.context, {HTMLElement:MiniElement, HTMLInputElement:MiniElement, MutationObserver:class { observe(){} }, FileReader:class {}});
  const sync = () => Object.assign(h.context, h.window, {window:h.window});
  const load = file => { h.loadClassicScript(path.join(dir, 'assets/js', file)); sync(); };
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
  const events = {cats:0};
  h.window.NutriStore.subscribe('categories:changed', () => { events.cats += 1; });
  h.window.NutriArchive = {computeUsage:() => new Map()};
  sync();
  storage.writes.length = 0;
  return {w:h.window, storage, events, load};
}
const plain = value => JSON.parse(JSON.stringify(value));
const read = (storage, key) => { const raw = storage.getItem(key); return raw == null ? null : JSON.parse(raw); };
const cats = app => read(app.storage, CATS) || [];
const recipes = app => read(app.storage, REC) || [];
const touched = (app, key) => app.storage.writes.filter(entry => entry === key || entry === 'remove:' + key);
const profile = (recipeList, catList) => {
  const initial = {[ING]:JSON.stringify([ingredient]), [REC]:JSON.stringify(recipeList), [MEALS]:'[]'};
  if(catList) initial[CATS] = JSON.stringify(catList);
  return initial;
};
// Profil A : deux catégories personnalisées, deux recettes qui les utilisent.
const A_CATS = [cat('user_brunch', 'Brunch', '#D36F45'), cat('user_repas_du_soir', 'Repas du soir', '#3EA2C7')];
const exportFromA = (catList = A_CATS, recipeList) => {
  const a = boot(profile(recipeList || [recipeOf('ra1', 'Bol A', 'user_brunch'), recipeOf('ra2', 'Dahl A', 'user_repas_du_soir')], catList));
  return plain(a.w.NutriAppData.exportAll());
};
const hasNote = (list, re) => plain(list || []).some(text => re.test(text));

test('export : le bloc recipeCategories porte identifiant, nom et couleur ; le reste du contrat ne change pas', () => {
  const file = exportFromA();
  assert.equal(file.meta.schema, 'backup.v3');
  assert.deepEqual(Object.keys(file), ['meta', 'ingredients', 'recipes', 'menus', 'recipeCategories', 'menuCategories']); // v19.6.1 : second bloc facultatif
  assert.deepEqual(Object.keys(file.meta), ['app', 'schema', 'exportedAt', 'counts', 'storageKeys']);
  assert.deepEqual(Object.keys(file.meta.counts), ['ingredients', 'recipes', 'menus']);
  assert.deepEqual(file.recipeCategories, A_CATS);
  assert.deepEqual(file.recipes.map(r => r.categoryId), ['user_brunch', 'user_repas_du_soir']);
  const empty = plain(boot(profile([recipeOf('r', 'Bol', 'autre')])).w.NutriAppData.exportAll());
  assert.deepEqual(empty.recipeCategories, []);
});

test('A vers B vide, restauration : noms et couleurs reconstruits, identifiants des recettes inchangés', () => {
  const file = exportFromA();
  const b = boot({});
  const res = b.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(res.ok, true);
  assert.deepEqual(cats(b), A_CATS);
  assert.deepEqual(recipes(b).map(r => r.categoryId), ['user_brunch', 'user_repas_du_soir']);
  assert.equal(b.w.CategoryDomain.labelForCategoryId('user_brunch'), 'Brunch');
  assert.equal(b.w.CategoryDomain.getRecipeCategoryColor('user_repas_du_soir'), '#3EA2C7');
  assert.equal(plain(res.report.categories).added, 2);
  assert.ok(hasNote(res.report.info, /2 ajoutée\(s\)/));
  assert.equal(b.events.cats, 1);
  // Les catégories sont écrites avant les trois bibliothèques.
  assert.ok(b.storage.writes.indexOf(CATS) < b.storage.writes.indexOf(ING));
});

test('A vers B, fusion sans conflit : catégories ajoutées, recettes et catégories locales intactes', () => {
  const file = exportFromA();
  const b = boot(profile([recipeOf('rb1', 'Tarte B', 'user_gouter')], [cat('user_gouter', 'Goûter', '#9D8DB7')]));
  const res = b.w.NutriAppData.importAll(file, {mode:'merge'});
  assert.equal(res.ok, true);
  assert.deepEqual(cats(b), [cat('user_gouter', 'Goûter', '#9D8DB7'), ...A_CATS]);
  assert.deepEqual(recipes(b).map(r => [r.id, r.categoryId]), [['rb1', 'user_gouter'], ['ra1', 'user_brunch'], ['ra2', 'user_repas_du_soir']]);
});

test('même identifiant, nom et couleur différents : la restauration applique le fichier et l’annonce', () => {
  const file = exportFromA();
  const local = [cat('user_brunch', 'Brunch du dimanche', '#4E8B43'), cat('user_gouter', 'Goûter', '#9D8DB7')];
  const b = boot(profile([recipeOf('rb1', 'Tarte B', 'user_gouter')], local));
  const before = plain(b.w.NutriAppData.validateAll(file));
  assert.ok(hasNote(before.warnings, /autre nom ou une autre couleur \(« Brunch du dimanche »\) : 1\. Remplacer applique.*Fusionner conserve/));
  const res = b.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(res.ok, true);
  // Le fichier l'emporte sur user_brunch ; la catégorie locale absente du fichier reste en place.
  assert.deepEqual(cats(b), [cat('user_brunch', 'Brunch', '#D36F45'), cat('user_gouter', 'Goûter', '#9D8DB7'), cat('user_repas_du_soir', 'Repas du soir', '#3EA2C7')]);
  assert.ok(hasNote(res.report.warnings, /mises au nom et à la couleur du fichier : 1 \(« Brunch du dimanche » → « Brunch »\)/));
  assert.equal(plain(res.report.categories).overwritten, 1);
});

test('même identifiant, nom et couleur différents : la fusion ne remplace jamais la catégorie locale', () => {
  const file = exportFromA();
  const local = [cat('user_brunch', 'Brunch du dimanche', '#4E8B43')];
  const b = boot(profile([recipeOf('rb1', 'Oeufs B', 'user_brunch')], local));
  const res = b.w.NutriAppData.importAll(file, {mode:'merge'});
  assert.equal(res.ok, true);
  assert.deepEqual(cats(b), [cat('user_brunch', 'Brunch du dimanche', '#4E8B43'), cat('user_repas_du_soir', 'Repas du soir', '#3EA2C7')]);
  assert.ok(hasNote(res.report.warnings, /conservée\(s\) telle\(s\) que sur cet appareil.*« Brunch du dimanche »/));
  assert.equal(plain(res.report.categories).kept, 1);
  // Seule la couleur diffère : même règle.
  const c = boot(profile([], [cat('user_brunch', 'Brunch', '#4E8B43')]));
  assert.equal(c.w.NutriAppData.importAll(file, {mode:'merge'}).ok, true);
  assert.equal(cats(c)[0].color, '#4E8B43');
});

test('même nom, identifiants différents : la fusion rattache les recettes entrantes à l’identifiant local', () => {
  // Dans A, la catégorie a été créée sous un autre nom puis renommée « Brunch » : identifiant user_tardif.
  const file = exportFromA([cat('user_tardif', 'brunch ', '#B93B27')], [recipeOf('ra1', 'Bol A', 'user_tardif')]);
  const local = [cat('user_brunch', 'Brunch', '#D36F45')];
  const b = boot(profile([recipeOf('rb1', 'Oeufs B', 'user_brunch')], local));
  const before = plain(b.w.NutriAppData.validateAll(file));
  assert.ok(hasNote(before.warnings, /dont le nom existe déjà ici sous un autre identifiant \(« Brunch »\) : 1\./));
  const res = b.w.NutriAppData.importAll(file, {mode:'merge'});
  assert.equal(res.ok, true);
  assert.deepEqual(cats(b), local);
  assert.deepEqual(touched(b, CATS), []);
  assert.deepEqual(recipes(b).map(r => [r.id, r.categoryId]), [['rb1', 'user_brunch'], ['ra1', 'user_brunch']]);
  assert.ok(hasNote(res.report.warnings, /rattachées à la catégorie locale de même nom \(« Brunch »\)/));
  assert.equal(plain(res.report.categories).remapped, 1);
});

test('même nom, identifiants différents : la restauration garde les deux, sans réaffectation', () => {
  const file = exportFromA([cat('user_tardif', 'Brunch', '#B93B27')], [recipeOf('ra1', 'Bol A', 'user_tardif')]);
  const b = boot(profile([], [cat('user_brunch', 'Brunch', '#D36F45')]));
  const res = b.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(res.ok, true);
  assert.deepEqual(cats(b), [cat('user_brunch', 'Brunch', '#D36F45'), cat('user_tardif', 'Brunch', '#B93B27')]);
  assert.deepEqual(recipes(b).map(r => r.categoryId), ['user_tardif']);
  assert.ok(hasNote(res.report.warnings, /plusieurs exemplaires de même nom/));
});

test('fusion : plusieurs homonymes locaux, aucune réaffectation, catégorie ajoutée telle quelle', () => {
  const file = exportFromA([cat('user_tardif', 'Brunch', '#B93B27')], [recipeOf('ra1', 'Bol A', 'user_tardif')]);
  const local = [cat('user_brunch', 'Brunch', '#D36F45'), cat('user_autre_brunch', 'brunch', '#4E8B43')];
  const b = boot(profile([], local));
  const res = b.w.NutriAppData.importAll(file, {mode:'merge'});
  assert.equal(res.ok, true);
  assert.deepEqual(cats(b), [...local, cat('user_tardif', 'Brunch', '#B93B27')]);
  assert.deepEqual(recipes(b).map(r => r.categoryId), ['user_tardif']);
});

test('catégorie référencée mais absente du bloc et de l’appareil : identifiant conservé et nommé', () => {
  const file = exportFromA();
  file.recipes.push(recipeOf('ra3', 'Soupe A', 'user_fantome'));
  for(const mode of ['replace', 'merge']){
    const b = boot({});
    const before = plain(b.w.NutriAppData.validateAll(file));
    assert.ok(hasNote(before.warnings, /1 recette\(s\) utilisent une catégorie absente du fichier et de cet appareil \(user_fantome\)/));
    const res = b.w.NutriAppData.importAll(file, {mode});
    assert.equal(res.ok, true);
    assert.equal(recipes(b).find(r => r.id === 'ra3').categoryId, 'user_fantome');
    assert.deepEqual(plain(res.report.categories).missing, ['user_fantome']);
    assert.ok(hasNote(res.report.warnings, /gardent un identifiant sans nom ni couleur \(user_fantome\)/));
    assert.equal(b.w.CategoryDomain.labelForCategoryId('user_fantome'), 'user_fantome');
  }
});

test('ancien fichier backup.v3 sans bloc : aucune écriture des catégories, avertissement conservé', () => {
  const file = exportFromA();
  delete file.recipeCategories;
  const local = [cat('user_gouter', 'Goûter', '#9D8DB7')];
  for(const mode of ['replace', 'merge']){
    const b = boot(profile([recipeOf('rb1', 'Tarte B', 'user_gouter')], local));
    const before = plain(b.w.NutriAppData.validateAll(file));
    assert.equal(before.ok, true);
    assert.ok(hasNote(before.warnings, /^Catégories personnalisées : ce fichier ne contient pas leur nom ni leur couleur/));
    const res = b.w.NutriAppData.importAll(file, {mode});
    assert.equal(res.ok, true);
    assert.deepEqual(touched(b, CATS), []);
    assert.deepEqual(cats(b), local);
    assert.equal(res.report.categories.applied, false);
    assert.equal(b.events.cats, 0);
    assert.equal(recipes(b).find(r => r.id === 'ra1').categoryId, 'user_brunch');
    // Seul ajout au rapport d'import : la liste des identifiants restés sans nom ni couleur.
    const notes = plain(res.report.warnings).concat(plain(res.report.info)).filter(text => /Catégories personnalisées/.test(text));
    assert.deepEqual(notes, ['Catégories personnalisées : 2 recette(s) gardent un identifiant sans nom ni couleur (user_brunch, user_repas_du_soir).']);
  }
  // Fichier sans catégorie personnalisée et sans bloc : aucun message sur les catégories.
  const bare = {meta:{schema:'backup.v3'}, ingredients:[ingredient], recipes:[recipeOf('r', 'Bol', 'autre')], menus:[]};
  const report = plain(boot({}).w.NutriAppData.validateAll(bare));
  assert.equal(hasNote(report.warnings.concat(report.info), /Catégories personnalisées/), false);
});

test('ancien fichier sans bloc : les trois bibliothèques sont écrites comme en v18.1.9', {skip:!previous && 'PREVIOUS non fourni'}, () => {
  const file = exportFromA();
  delete file.recipeCategories;
  for(const mode of ['replace', 'merge']){
    const seed = () => profile([recipeOf('rb1', 'Tarte B', 'user_gouter')], [cat('user_gouter', 'Goûter', '#9D8DB7')]);
    const now = boot(seed());
    const old = boot(seed(), previous);
    assert.equal(now.w.NutriAppData.importAll(plain(file), {mode}).ok, true);
    assert.equal(old.w.NutriAppData.importAll(plain(file), {mode}).ok, true);
    for(const key of [ING, REC, MEALS, CATS]) assert.equal(now.storage.getItem(key), old.storage.getItem(key), mode + ' ' + key);
  }
});

test('fichier nouveau lu par la v18.1.9 : valide, restauré, bloc ignoré', {skip:!previous && 'PREVIOUS non fourni'}, () => {
  const file = exportFromA();
  const old = boot({}, previous);
  assert.equal(plain(old.w.NutriAppData.validateAll(file)).ok, true);
  assert.equal(old.w.NutriAppData.importAll(file, {mode:'replace'}).ok, true);
  assert.deepEqual(recipes(old).map(r => r.categoryId), ['user_brunch', 'user_repas_du_soir']);
  assert.equal(old.storage.getItem(CATS), null);
});

test('bloc mal formé ou entrées invalides : jamais bloquant, jamais écrit à tort', () => {
  const file = exportFromA();
  const bad = {...file, recipeCategories:{user_brunch:'Brunch'}};
  const b = boot({});
  const before = plain(b.w.NutriAppData.validateAll(bad));
  assert.equal(before.ok, true);
  assert.ok(hasNote(before.warnings, /n’est pas une liste\. Il sera ignoré/));
  assert.equal(b.w.NutriAppData.importAll(bad, {mode:'replace'}).ok, true);
  assert.deepEqual(touched(b, CATS), []);
  // Catégorie de base, « autre », doublon, sans nom, non-objet : écartés, comptés, le reste est appliqué.
  const mixed = {...file, recipeCategories:[cat('user_brunch', 'Brunch', '#D36F45'), cat('soupes', 'Pirate', '#000000'), cat('autre', 'Pirate', '#000000'),
    cat('user_brunch', 'Doublon', '#111111'), {id:'user_vide', label:'  ', color:'#222222'}, null, 'texte']};
  const c = boot({});
  assert.ok(hasNote(plain(c.w.NutriAppData.validateAll(mixed)).warnings, /6 entrée\(s\) du bloc ignorée\(s\)/));
  assert.equal(c.w.NutriAppData.importAll(mixed, {mode:'replace'}).ok, true);
  assert.deepEqual(cats(c), [cat('user_brunch', 'Brunch', '#D36F45')]);
  // Couleur invalide : couleur par défaut du domaine, pas de rejet.
  const d = boot({});
  assert.equal(d.w.NutriAppData.importAll({...file, recipeCategories:[cat('user_brunch', 'Brunch', 'rouge')]}, {mode:'replace'}).ok, true);
  assert.equal(cats(d)[0].color, '#D7A27E');
});

test('écriture des catégories refusée : import refusé, rien n’est écrit', () => {
  const file = exportFromA();
  const b = boot(profile([recipeOf('rb1', 'Tarte B', 'user_gouter')], [cat('user_gouter', 'Goûter', '#9D8DB7')]));
  const snapshot = [ING, REC, MEALS, CATS].map(key => b.storage.getItem(key));
  b.storage.deny = CATS;
  const res = b.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(res.ok, false);
  assert.match(res.error, /catégories personnalisées n’ont pas pu être enregistrées.*Rien n’a été écrit/);
  assert.deepEqual([ING, REC, MEALS, CATS].map(key => b.storage.getItem(key)), snapshot);
  assert.deepEqual(b.storage.writes, []);
  assert.equal(b.events.cats, 0);
});

test('écriture des bibliothèques refusée : les catégories reprennent leur valeur d’avant', () => {
  const file = exportFromA();
  for(const initialCats of [[cat('user_gouter', 'Goûter', '#9D8DB7')], null]){
    const b = boot(profile([recipeOf('rb1', 'Tarte B', 'autre')], initialCats));
    const snapshot = [ING, REC, MEALS, CATS].map(key => b.storage.getItem(key));
    b.storage.deny = REC;
    const res = b.w.NutriAppData.importAll(file, {mode:'replace'});
    assert.equal(res.ok, false);
    assert.deepEqual([ING, REC, MEALS, CATS].map(key => b.storage.getItem(key)), snapshot);
    assert.equal(b.events.cats, 0);
  }
});

test('catégories locales illisibles : valeur jamais touchée, bloc non appliqué, import du reste inchangé', () => {
  const file = exportFromA();
  for(const raw of ['{"a":1}', '[{"id":"user_x","label":"X"', 'null']){
    const initial = profile([], null);
    initial[CATS] = raw;
    const b = boot(initial);
    assert.ok(hasNote(plain(b.w.NutriAppData.validateAll(file)).warnings, /celles de cet appareil sont illisibles/));
    const res = b.w.NutriAppData.importAll(file, {mode:'merge'});
    assert.equal(res.ok, true);
    assert.equal(b.storage.getItem(CATS), raw);
    assert.deepEqual(touched(b, CATS), []);
    assert.ok(hasNote(res.report.warnings, /Le bloc du fichier n’a pas été appliqué/));
  }
});

test('restauration identique : aucune écriture des catégories, aucun événement', () => {
  const file = exportFromA();
  const b = boot(profile([], A_CATS));
  const res = b.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(res.ok, true);
  assert.deepEqual(touched(b, CATS), []);
  assert.equal(b.events.cats, 0);
  assert.ok(hasNote(res.report.info, /déjà identiques sur cet appareil/));
});

test('restauration puis fusion dans B : la règle de chaque mode s’applique à la suite', () => {
  const b = boot(profile([recipeOf('rb1', 'Oeufs B', 'user_brunch')], [cat('user_brunch', 'Brunch maison', '#4E8B43')]));
  assert.equal(b.w.NutriAppData.importAll(exportFromA(), {mode:'replace'}).ok, true);
  assert.deepEqual(cats(b), A_CATS);
  // B renomme, puis fusionne une nouvelle sauvegarde de A : le nom de B est conservé.
  assert.equal(b.w.CategoryDomain.renameRecipeCategory('user_brunch', 'Brunch de B'), true);
  const second = exportFromA([...A_CATS, cat('user_soir', 'Soir', '#9D8DB7')], [recipeOf('ra9', 'Soupe A', 'user_soir')]);
  assert.equal(b.w.NutriAppData.importAll(second, {mode:'merge'}).ok, true);
  assert.deepEqual(cats(b), [cat('user_brunch', 'Brunch de B', '#D36F45'), A_CATS[1], cat('user_soir', 'Soir', '#9D8DB7')]);
  assert.deepEqual(recipes(b).map(r => [r.id, r.categoryId]), [['ra1', 'user_brunch'], ['ra2', 'user_repas_du_soir'], ['ra9', 'user_soir']]);
});

test('paquet exchange.v1 : contrat inchangé, catégorie inconnue signalée à la réception', () => {
  const a = boot(profile([recipeOf('ra1', 'Bol A', 'user_brunch')], A_CATS));
  a.load('features/shared/02-card-exchange.js');
  const pack = plain(a.w.NutriAppExchange.exportCardPack([{type:'recipe', id:'ra1'}], {title:'Bol'}));
  assert.deepEqual(Object.keys(pack), ['meta', 'primary', 'payload', 'dependencies', 'importPolicy']);
  assert.equal(pack.payload.recipes[0].categoryId, 'user_brunch');
  assert.equal(hasNote(a.w.NutriAppExchange.buildImportPreview(pack).report.warnings, /catégorie personnalisée inconnue/), false);
  const b = boot({});
  b.load('features/shared/02-card-exchange.js');
  const preview = b.w.NutriAppExchange.buildImportPreview(pack);
  assert.equal(preview.ok, true);
  assert.ok(hasNote(preview.report.warnings, /1 recette\(s\) utilisent une catégorie personnalisée inconnue sur cet appareil \(user_brunch\)\. Un paquet de cartes transporte son identifiant/));
  assert.equal(b.w.NutriAppExchange.importPack(pack).ok, true);
  assert.equal(recipes(b)[0].categoryId, 'user_brunch');
  assert.equal(b.storage.getItem(CATS), null);
});

test('textes : la fenêtre de sauvegarde dit ce qui est transporté', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /sont exportées avec leur nom et leur couleur\. Une sauvegarde antérieure à la v18\.1\.10 ne contient que leur identifiant ; un paquet de cartes aussi\./);
  assert.doesNotMatch(html, /conservent uniquement leur identifiant/);
  const modal = fs.readFileSync(path.join(root, 'assets/js/core/02-modal-and-form-runtime.js'), 'utf8');
  assert.doesNotMatch(modal, /seuls les identifiants sont transférés/);
  assert.match(modal, /NutriAppData\.validateAll\(parsed\.value\)/);
});

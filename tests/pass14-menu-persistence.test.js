'use strict';
// Passe 14 (v18.1.6, constat C) : persistance des menus dans assets/js/ui/menus/02-menus-studio.js.
// Le script réel est chargé dans le harnais. Aucun navigateur : le rendu visuel n'est pas vérifié ici.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {MemoryStorage, createEvent, createBrowserHarness} = require('./helpers/browser-harness');

const root = path.join(__dirname, '..');
const KEY = 'nutriapp.meals.v2';
const SUCCESS = /Menu enregistré|Brouillon enregistré/;

class GuardedStorage extends MemoryStorage {
  constructor(initial){ super(initial); this.deny = false; this.menuWrites = 0; }
  setItem(key, value){
    if(String(key) === KEY){
      if(this.deny){ const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
      this.menuWrites += 1;
    }
    super.setItem(key, value);
  }
}

function boot(storage){
  const answers = {confirm:true, asked:0};
  const h = createBrowserHarness({localStorage:storage, window:{confirm(){ answers.asked += 1; return answers.confirm; }}});
  const d = h.document;
  const el = {};
  ['pageMenus','mealName','mealCategory','mealTags','mealNote','mealPrep','menuEditorStatus','menuCount',
    'menusLibraryGrid','menusStorageEmpty','menuDetailOverlay','menuDetailBody','menuDetailTitle','menuDetailClose',
    'btnOpenCreateMenu','menuCreateOverlay','menuCreateModal','btnMenuCreateJumpStudio','btnMenuCreateSaveDraft',
    'menuCreateName','menuCreateStatus'].forEach(id => { el[id] = d.createElementWithId(id); });
  el.libraryView = d.createElement('section');
  el.editorView = d.createElement('section');
  el.pageMenus.querySelector = selector => ({
    '[data-menu-view="library"]': el.libraryView,
    '[data-menu-view="editor"]': el.editorView
  })[selector] || null;
  h.loadClassicScript(path.join(root, 'assets/js/core/04-data-contracts-and-state.js'));
  h.loadClassicScript(path.join(root, 'assets/js/ui/menus/02-menus-studio.js'));
  const hit = selector => ({closest: s => (s === selector ? {dataset:{}} : null)});
  return {
    h, el, answers, api:h.window.NutriMenus,
    view(){ return el.editorView.classList.contains('is-active') ? 'editor' : (el.libraryView.classList.contains('is-active') ? 'library' : ''); },
    clickPage(selector){ el.pageMenus.dispatchEvent(createEvent('click', {target:hit(selector)})); },
    openSaved(id){
      const card = {dataset:{menuId:id, menuKind:'saved'}};
      const button = {dataset:{menuOpenEditor:'saved'}, closest: s => (s === '.menuLibraryCard' ? card : null)};
      el.pageMenus.dispatchEvent(createEvent('click', {target:{closest: s => (s === '[data-menu-open-editor]' ? button : null)}}));
    },
    detailAction(action){
      const button = {dataset:{menuDetailAction:action}};
      el.menuDetailOverlay.dispatchEvent(createEvent('click', {target:{closest: s => (s === '[data-menu-detail-action]' ? button : null)}}));
    },
    detailError(){ return el.menuDetailBody.children.map(node => node.textContent).join(' '); }
  };
}
const stored = storage => JSON.parse(storage.getItem(KEY));
const seedMenu = () => JSON.stringify([{id:'m1', title:'Matin QA', category:'', tags:'', objective:'', prep:'', lines:[],
  origin:'saved', createdAt:'2026-12-01T08:00:00.000Z', updatedAt:'2026-12-01T08:00:00.000Z'}]);

test('brouillon : refus d’écriture, erreur visible, saisie et vue conservées, puis une seule copie', () => {
  const storage = new GuardedStorage();
  const app = boot(storage);
  app.clickPage('#btnMenuStart');
  app.el.mealName.value = 'Brouillon QA';
  storage.deny = true;
  app.clickPage('#btnSaveMeal');
  assert.match(app.el.menuEditorStatus.textContent, /Enregistrement impossible/);
  assert.doesNotMatch(app.el.menuEditorStatus.textContent, SUCCESS);
  assert.equal(app.el.mealName.value, 'Brouillon QA');
  assert.equal(app.view(), 'editor');
  assert.equal(storage.getItem(KEY), null);
  assert.equal(app.el.menuCount.textContent, '0');

  storage.deny = false;
  app.clickPage('#btnSaveMeal');
  assert.match(app.el.menuEditorStatus.textContent, /Menu enregistré/);
  assert.equal(app.view(), 'library');
  assert.equal(stored(storage).length, 1);
  app.clickPage('#btnSaveMeal'); // même menu : mise à jour, pas de doublon
  assert.equal(stored(storage).length, 1);

  const reloaded = boot(storage); // rechargement : nouveau script, même stockage
  assert.equal(reloaded.el.menuCount.textContent, '1');
  assert.equal(stored(storage)[0].title, 'Brouillon QA');
});

test('menu existant : refus d’écriture, valeur stockée intacte, puis mise à jour du même menu', () => {
  const storage = new GuardedStorage({[KEY]:seedMenu()});
  const before = storage.getItem(KEY);
  const app = boot(storage);
  app.openSaved('m1');
  assert.equal(app.el.mealName.value, 'Matin QA');
  app.el.mealName.value = 'Matin modifié';
  storage.deny = true;
  app.clickPage('#btnSaveMeal');
  assert.match(app.el.menuEditorStatus.textContent, /Enregistrement impossible/);
  assert.doesNotMatch(app.el.menuEditorStatus.textContent, SUCCESS);
  assert.equal(app.el.mealName.value, 'Matin modifié');
  assert.equal(app.view(), 'editor');
  assert.equal(storage.getItem(KEY), before);
  assert.equal(app.el.menuCount.textContent, '1');

  storage.deny = false;
  app.clickPage('#btnSaveMeal'); // currentMenuId inchangé : met à jour m1
  const list = stored(storage);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'm1');
  assert.equal(list[0].title, 'Matin modifié');
  assert.equal(list[0].createdAt, '2026-12-01T08:00:00.000Z');
  assert.equal(boot(storage).el.menuCount.textContent, '1');
});

test('création depuis la fenêtre « Nouveau menu » : les deux boutons refusent sans fermer ni vider', async () => {
  const storage = new GuardedStorage();
  const app = boot(storage);
  const {el} = app;
  el.btnOpenCreateMenu.dispatchEvent(createEvent('click'));
  el.menuCreateName.value = 'Semaine QA';
  storage.deny = true;

  el.btnMenuCreateSaveDraft.dispatchEvent(createEvent('click'));
  assert.match(el.menuCreateStatus.textContent, /Enregistrement impossible/);
  assert.doesNotMatch(el.menuCreateStatus.textContent, SUCCESS);
  await new Promise(resolve => setTimeout(resolve, 300)); // délai de fermeture du parcours réussi
  assert.equal(el.menuCreateOverlay.classList.contains('hidden'), false);
  assert.equal(el.menuCreateName.value, 'Semaine QA');

  el.menuCreateStatus.textContent = '';
  el.btnMenuCreateJumpStudio.dispatchEvent(createEvent('click'));
  assert.match(el.menuCreateStatus.textContent, /Enregistrement impossible/);
  assert.equal(el.menuCreateOverlay.classList.contains('hidden'), false);
  assert.equal(el.menuCreateName.value, 'Semaine QA');
  assert.equal(app.view(), 'library');
  assert.equal(el.mealName.value, '');
  assert.equal(storage.getItem(KEY), null);
  assert.equal(app.api.createAndOpenEditor({title:'Direct'}), null);
  assert.equal(app.api.createMenuShell({title:'Direct'}), null);

  storage.deny = false;
  el.btnMenuCreateJumpStudio.dispatchEvent(createEvent('click'));
  assert.equal(el.menuCreateOverlay.classList.contains('hidden'), true);
  assert.equal(el.menuCreateName.value, '');
  assert.equal(app.view(), 'editor');
  assert.equal(el.mealName.value, 'Semaine QA');
  assert.equal(stored(storage).length, 1);
  assert.equal(boot(storage).el.menuCount.textContent, '1');
});

test('création « Enregistrer le brouillon » : succès annoncé seulement après écriture', () => {
  const storage = new GuardedStorage();
  const app = boot(storage);
  app.el.menuCreateName.value = 'Rapide QA';
  app.el.btnMenuCreateSaveDraft.dispatchEvent(createEvent('click'));
  assert.match(app.el.menuCreateStatus.textContent, /Brouillon enregistré/);
  assert.equal(stored(storage).length, 1);
  assert.equal(stored(storage)[0].title, 'Rapide QA');
});

test('suppression : refus d’écriture, fiche ouverte, erreur dans la fiche, menu conservé', () => {
  const storage = new GuardedStorage({[KEY]:seedMenu()});
  const before = storage.getItem(KEY);
  const app = boot(storage);
  app.api.openMenuDetail(stored(storage)[0], 'saved');
  storage.deny = true;
  app.detailAction('delete');
  assert.equal(app.answers.asked, 1);
  assert.equal(app.el.menuDetailOverlay.classList.contains('show'), true);
  assert.match(app.detailError(), /Enregistrement impossible/);
  assert.equal(app.el.menuDetailBody.children[0].getAttribute('role'), 'alert');
  assert.equal(storage.getItem(KEY), before);
  assert.equal(app.el.menuCount.textContent, '1');

  storage.deny = false;
  app.detailAction('delete');
  assert.equal(app.el.menuDetailOverlay.classList.contains('show'), false);
  assert.deepEqual(stored(storage), []);
  assert.equal(boot(storage).el.menuCount.textContent, '0');
});

for (const raw of ['{illisible', '{"menus":[]}', 'null']) {
  test(`valeur illisible ${raw} : aucune écriture, valeur brute conservée, refus signalé`, () => {
    const storage = new GuardedStorage({[KEY]:raw});
    const app = boot(storage);
    const {el} = app;

    app.clickPage('#btnMenuStart');
    el.mealName.value = 'Ne doit pas écraser';
    app.clickPage('#btnSaveMeal');
    assert.match(el.menuEditorStatus.textContent, /illisibles/);
    assert.doesNotMatch(el.menuEditorStatus.textContent, SUCCESS);
    assert.equal(el.mealName.value, 'Ne doit pas écraser');
    assert.equal(app.view(), 'editor');

    el.menuCreateName.value = 'Ne doit pas écraser';
    el.btnMenuCreateSaveDraft.dispatchEvent(createEvent('click'));
    assert.match(el.menuCreateStatus.textContent, /illisibles/);
    el.btnMenuCreateJumpStudio.dispatchEvent(createEvent('click'));
    assert.equal(el.menuCreateName.value, 'Ne doit pas écraser');

    app.api.openMenuDetail({id:'m1', title:'Fantôme', lines:[]}, 'saved');
    app.detailAction('delete');
    assert.match(app.detailError(), /illisibles/);
    assert.equal(el.menuDetailOverlay.classList.contains('show'), true);

    assert.equal(storage.menuWrites, 0);
    assert.equal(storage.getItem(KEY), raw);
  });
}

test('clé absente ou tableau vide : l’écriture reste autorisée', () => {
  for (const initial of [{}, {[KEY]:'[]'}, {[KEY]:''}]) {
    const storage = new GuardedStorage(initial);
    const app = boot(storage);
    assert.ok(app.api.createMenuShell({title:'Premier'}));
    assert.equal(stored(storage).length, 1);
  }
});

test('constat R : #btnMealReset demande toujours confirmation', () => {
  const app = boot(new GuardedStorage());
  app.clickPage('#btnMenuStart');
  app.el.mealName.value = 'À garder';
  app.answers.confirm = false;
  app.clickPage('#btnMealReset');
  assert.equal(app.answers.asked, 1);
  assert.equal(app.el.mealName.value, 'À garder');
  app.answers.confirm = true;
  app.clickPage('#btnMealReset');
  assert.equal(app.answers.asked, 2);
  assert.equal(app.el.mealName.value, '');
});

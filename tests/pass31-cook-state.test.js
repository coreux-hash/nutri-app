'use strict';
// Passe 31 (v19.8.0) : cru ou cuit, simple étiquette de l'ingrédient (champ facultatif cookState).
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../assets/js/core/04-data-contracts-and-state.js');
const AD = require('../assets/js/studio/02-adaptation.js');
const R = require('../assets/js/studio/01-rendu.js');
const ING = { id:'i', name:'Spaghetti', categoryId:'cereales_feculents', profile:'solid', allowedUnits:['g'], defaultUnit:'g', conversions:{}, kcal:350, p:12, carbs:72, fat:1.5 };

test('contrat : champ gardé s’il est valable, absent sinon ; le reste ne change pas', () => {
  const before = state.normalizeIngredient(ING);
  assert.ok(!('cookState' in before));
  for(const v of ['raw', 'cooked']) assert.deepEqual(state.normalizeIngredient(Object.assign({ cookState:v }, ING)), Object.assign({}, before, { cookState:v }));
  for(const v of ['', 'cru', null, true]) assert.deepEqual(state.normalizeIngredient(Object.assign({ cookState:v }, ING)), before);
});
test('lecture du nom', () => {
  const S = AD.cookStateFromName;
  for(const n of ['Carotte, crue', 'Tomates cerises, crues', 'Riz cru', 'Œuf (cru)', 'CRU']) assert.equal(S(n), 'raw', n);
  for(const n of ['Croissant (cuit)', 'Haricots verts, cuits', 'Pomme de terre, cuite à l’eau']) assert.equal(S(n), 'cooked', n);
  for(const n of ['Prosciutto Crudo', 'Biscuit', 'Biscuits', 'Saumon mi-cuit', 'Crustacés', 'Riz précuit', 'Légumes crus et cuits', '', null]) assert.equal(S(n), '', String(n));
});
test('verso : « Solide », « Solide cru », « Solide cuit » ; le choix l’emporte sur le nom ; liquide jamais', () => {
  const P = x => AD.toCard(Object.assign({}, ING, x)).profileLabel;
  assert.deepEqual([P({}), P({ cookState:'raw' }), P({ cookState:'cooked' }), P({ name:'Riz, cuit' }), P({ name:'Riz, cuit', cookState:'raw' }), P({ profile:'liquid', cookState:'raw' })], ['Solide', 'Solide cru', 'Solide cuit', 'Solide cuit', 'Solide cru', 'Liquide']);
});
test('fenêtre : facultatif, proposé d’après le nom, effaçable ; rien d’écrit si le nom le dit déjà', () => {
  const d = AD.ingredientDraft(ING), raw = () => AD.ingredientRaw(d, 'i', '—').cookState;
  assert.equal(AD.draftCookState(d), ''); assert.equal(raw(), '');
  d.cookState = 'raw'; assert.equal(raw(), 'raw');
  d.profile = 'liquid'; assert.equal(raw(), ''); d.profile = 'solid';
  d.cookState = ''; assert.equal(raw(), '', 'choix effacé');
  const n = AD.ingredientDraft(Object.assign({}, ING, { name:'Riz, cuit' }));
  assert.equal(AD.draftCookState(n), 'cooked'); n.cookState = 'cooked'; assert.equal(AD.ingredientRaw(n, 'i', '—').cookState, '');
  const o = { kind:'i', step:2, draft:d, cookState:'cooked', enabled:[], categories:[], pre:{ mode:'' }, preOptions:{ kind:'i' } };
  assert.match(R.editorFrame(o), /<label><input type="checkbox" data-ck="raw">Cru<\/label><label><input type="checkbox" data-ck="cooked" checked>Cuit<\/label>.*Pèse l’ingrédient dans le même état que ces valeurs/);
  d.profile = 'liquid'; assert.doesNotMatch(R.editorFrame(o), /data-ck/);
});
test('recette : mention sur la ligne, note sous le poids total cuit', () => {
  const row = { name:'Spaghetti', categoryLabel:'Céréales & féculents', cookLabel:'cru', qty:100, unit:'g', units:['g'], grams:100 };
  assert.match(R.editorRows([row]), /Céréales &amp; féculents <em class="cook"><i>·<\/i> cru<\/em>/);
  assert.doesNotMatch(R.editorRows([Object.assign({}, row, { cookLabel:'' })]), /class="cook"/);
  const r = AD.recipeDraft({});
  assert.match(R.editorFrame({ kind:'r', step:2, draft:r, enabled:[], categories:[], pre:{ mode:'' }, preOptions:{ kind:'r' } }), /data-f="cookedWeight".*Utile si le plat réduit/);
});

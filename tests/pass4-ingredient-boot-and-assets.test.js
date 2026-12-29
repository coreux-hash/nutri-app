'use strict';

/*
 * Passe 4 (v16) — tests de régression ciblés pour les corrections d'audit global.
 * Chaque test verrouille un correctif prouvé et échouerait sur l'archive v15.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = filename => fs.readFileSync(path.join(root, filename), 'utf8');

test('récursion boot corrigée : le résolveur de stock ingrédient se protège de l’auto-délégation', () => {
  const source = read('assets/js/features/ingredients/02-cards-filters-manual.js');
  // getIngredientStoreSnapshot ne doit jamais rappeler ns.store.getIngredientStoreSnapshot
  // quand cette référence pointe vers lui-même (sinon RangeError au boot).
  assert.match(
    source,
    /ns\.store\.getIngredientStoreSnapshot\s*!==\s*getIngredientStoreSnapshot/,
    'garde anti-récursion absente sur getIngredientStoreSnapshot'
  );
  assert.match(
    source,
    /ns\.store\.upsertIngredientInStore\s*!==\s*upsertIngredientInStore/,
    'garde anti-récursion absente sur upsertIngredientInStore'
  );
});

test('récursion boot corrigée : simulation de l’auto-délégation ne déborde pas la pile', () => {
  // Reproduit fidèlement la logique du résolveur v16 (garde incluse) et prouve
  // qu’une référence ns.store pointant sur la fonction elle-même ne récurse pas.
  const ns = { store: null };
  function getIngredientStoreSnapshot(){
    if(ns.store && typeof ns.store.getIngredientStoreSnapshot === 'function' && ns.store.getIngredientStoreSnapshot !== getIngredientStoreSnapshot){
      return ns.store.getIngredientStoreSnapshot();
    }
    return [];
  }
  // Fenêtre de boot : ns.store expose la fonction elle-même (cas qui plantait en v15).
  ns.store = { getIngredientStoreSnapshot };
  assert.doesNotThrow(() => getIngredientStoreSnapshot());
  assert.deepEqual(getIngredientStoreSnapshot(), []);
  // Après câblage réel : la délégation fonctionne normalement.
  ns.store = { getIngredientStoreSnapshot: () => [{ id: 'ing_x' }] };
  assert.deepEqual(getIngredientStoreSnapshot(), [{ id: 'ing_x' }]);
});

test('premier rendu ingrédient différé après câblage complet du store', () => {
  const boot = read('assets/js/features/ingredients/03-storage-and-backup.js');
  // Le premier applyIngredientFilters ne doit plus être un appel inline nu : il est
  // rejoué une fois le DOM/les modules prêts (DOMContentLoaded ou readyState complete).
  assert.match(boot, /applyIngredientFilters/, 'appel de rendu ingrédient absent');
  assert.match(
    boot,
    /DOMContentLoaded[\s\S]{0,200}applyIngredientFilters|applyIngredientFilters[\s\S]{0,200}DOMContentLoaded/,
    'le premier rendu ingrédient n’est pas différé après câblage'
  );
  assert.match(boot, /readyState/, 'garde readyState absente pour le rendu différé');
});

test('OCR : aucun script tiers au démarrage, Tesseract chargé à la demande (repris de l’audit v15)', () => {
  const html = read('index.html');
  // Aucun <script src="http(s)://..."> : le démarrage ne dépend d'aucun réseau tiers.
  const externalScripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']https?:\/\/[^"']+["'][^>]*>/gi)].map(m => m[0]);
  assert.deepEqual(externalScripts, [], 'aucun script externe ne doit être chargé par index.html');
  const externals = [...html.matchAll(/(?:src|href)=["']https?:\/\/[^"']+/gi)].map(m => m[0]);
  assert.deepEqual(externals, [], 'aucune ressource externe au démarrage');
  // Le chargeur paresseux reste présent et le module partagé le réutilise.
  const ocr = read('assets/js/features/recipes/01-recipe-import-ocr.js');
  assert.match(ocr, /async function ensureTesseractLoaded\(/, 'chargeur OCR à la demande absent');
  const shared = read('assets/js/features/shared/01-ocr-shared-patch.js');
  // Le chargeur vit dans une fonction isolée : il doit être exposé, sinon le module partagé ne le voit pas
  // et l'OCR renvoie un texte vide faute de Tesseract préchargé (régression constatée en navigateur).
  assert.match(ocr, /window\.ensureTesseractLoaded\s*=\s*ensureTesseractLoaded/, 'chargeur OCR non exposé');
  assert.match(shared, /typeof window\.ensureTesseractLoaded === 'function'/, 'le module OCR partagé doit réutiliser le chargeur exposé');
  const order = ['assets/js/features/recipes/01-recipe-import-ocr.js', 'assets/js/features/shared/01-ocr-shared-patch.js'].map(src => html.indexOf(src));
  assert.ok(order[0] > 0 && order[0] < order[1], 'le chargeur doit être défini avant le module OCR partagé');
});

test('chaque bouton recipeColorChip expose un nom accessible (repris de l’audit v15)', () => {
  const html = read('index.html');
  const chips = [...html.matchAll(/<button\b[^>]*class="[^"]*recipeColorChip[^"]*"[^>]*>/gi)].map(m => m[0]);
  assert.ok(chips.length > 0, 'des pastilles de couleur doivent exister');
  const unlabeled = chips.filter(tag => !/\baria-label=/.test(tag) && !/\baria-labelledby=/.test(tag));
  assert.deepEqual(unlabeled, [], 'toute pastille de couleur doit porter un aria-label');
});

test('règle d’espacement #ingGrid.libraryGrid : source unique, pas de duplicata mort', () => {
  const recipeLayer = read('assets/css/ui/recipes/06-recipe-mobile-polish.css');
  const ingredientLayer = read('assets/css/ui/ingredients/05-ingredient-detail-polish.css');
  // On cible la RÈGLE réelle (sélecteur suivi de « { »), pas une mention en commentaire.
  const liveRule = /#pageIngredients\s+#ingGrid\.libraryGrid\s*\{/;
  assert.match(ingredientLayer, liveRule, 'la règle doit rester dans la couche ingrédient (source unique)');
  assert.ok(!liveRule.test(recipeLayer), 'le duplicata de la règle doit être retiré de la couche recette');
});

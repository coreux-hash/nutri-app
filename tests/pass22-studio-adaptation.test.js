'use strict';
// v19.0.0 — couche d'adaptation : objet de l'application -> champs du rendu de la maquette.
const test = require('node:test');
const assert = require('node:assert/strict');
const AD = require('../assets/js/studio/02-adaptation.js');

const ING = {
  id:'ing_a', name:'Lait demi-écrémé', categoryId:'liquides_boissons', categoryLabel:'Liquides & boissons', profile:'liquid',
  allowedUnits:['g','ml','tbsp'], defaultUnit:'ml', conversions:{ pieceWeightG:55, mlWeightG:1.03, tbspWeightG:15, tspWeightG:0 },
  kcal:46.4, p:3.25, carbs:4.8, fat:1.55, thumb:'data:image/png;base64,AAAA', note:'Ciqual', createdAt:'2026-01-01', updatedAt:'2026-01-02'
};

test('toCard : champs du contrat Ingrédient repris sans arrondi ni perte', () => {
  const before = JSON.stringify(ING);
  const card = AD.toCard(ING, { tone:{ main:'#3EA2C7', deep:'#207392' }, usage:{ totalRecipes:8, usedInRecipes:2, rate:25, stars:3 }, menus:1 });
  assert.equal(JSON.stringify(ING), before, 'l’objet de l’application n’est pas modifié');
  assert.deepEqual([card.id, card.name, card.categoryId, card.categoryLabel], ['ing_a', 'Lait demi-écrémé', 'liquides_boissons', 'Liquides & boissons']);
  assert.deepEqual([card.kcal, card.p, card.carbs, card.fat], [46.4, 3.25, 4.8, 1.55]);
  assert.equal(card.profileLabel, 'Liquide');
  assert.equal(card.unitLabel, 'ml');
  assert.equal(card.thumb, ING.thumb);
  assert.equal(card.note, 'Ciqual');
  assert.deepEqual(card.usage, { used:2, total:8, rate:25, stars:3 });
  assert.equal(card.menus, 1);
  assert.deepEqual([card.cat, card.deep], ['#3EA2C7', '#207392']);
});

test('toCard : une conversion n’est montrée que si l’unité est autorisée et son poids renseigné', () => {
  const card = AD.toCard(ING, {});
  // pièce : poids renseigné mais unité non autorisée ; c. à café : poids nul.
  assert.deepEqual(card.convs.map(c => [c.unit, c.long, c.short, c.grams]), [['ml', 'Millilitre', 'ml', 1.03], ['tbsp', 'C. à soupe', 'c. à s.', 15]]);
});

test('toCard : valeurs absentes ou abîmées -> affichage sûr, sans NaN', () => {
  const card = AD.toCard({ id:7, name:'X', kcal:'abc', p:null, note:'undefined', thumb:'nutriimg:zz' }, { tone:{ main:'rouge' } });
  assert.deepEqual([card.id, card.kcal, card.p, card.carbs, card.fat], ['7', 0, 0, 0, 0]);
  assert.equal(card.note, '');
  assert.equal(card.thumb, '', 'une référence non résolue n’est pas donnée comme image');
  assert.equal(card.categoryLabel, '—');
  assert.equal(card.profileLabel, 'Solide');
  assert.equal(card.unitLabel, 'g');
  assert.deepEqual(card.convs, []);
  assert.deepEqual([card.cat, card.deep], ['#B3A276', '#85754F'], 'couleur « autre » de l’application');
  assert.deepEqual(card.usage, { used:0, total:0, rate:0, stars:0 });
  assert.doesNotThrow(() => AD.toCard(null, null));
});

test('couleur douce : mélange de la maquette (26 % de la couleur de catégorie, 74 % de crème)', () => {
  assert.equal(AD.mixWithCream('#4E8B43', .26), '#d1dfc7');
  assert.equal(AD.toCard({ id:'a' }, { tone:{ main:'#4E8B43', deep:'#34652E' } }).soft, '#d1dfc7');
});

const cards = [
  { id:'1', name:'Œuf entier, cru', categoryLabel:'Œufs', catKey:'oeufs', p:12.7, kcal:140, thumb:'x', usage:{ used:3, total:10, stars:3 } },
  { id:'2', name:'Abricot sec', categoryLabel:'Fruits', catKey:'fruits', p:3, kcal:271, thumb:'', usage:{ used:0, total:10, stars:0 } },
  { id:'3', name:'Épinard, cru', categoryLabel:'Légumes', catKey:'legumes', p:2.9, kcal:23, thumb:'', usage:{ used:1, total:100, stars:0 } },
  { id:'4', name:'Comté affiné', categoryLabel:'Fromages', catKey:'fromages', p:26, kcal:417, thumb:'x', usage:{ used:1, total:10, stars:2 } }
];
const ids = (criteria) => AD.filterSort(cards, criteria).map(c => c.id).join('');

test('recherche de la maquette : chaque mot, dans le nom ou la catégorie, sans accent ni casse', () => {
  assert.equal(ids({ q:'oeuf', sort:0 }), '1', 'œ = oe');
  assert.equal(ids({ q:'EPINARD', sort:0 }), '3');
  assert.equal(ids({ q:'fruits', sort:0 }), '2', 'mot trouvé dans la catégorie');
  assert.equal(ids({ q:'  cru   legumes ', sort:0 }), '3', 'tous les mots, nom ou catégorie');
  assert.equal(ids({ q:'cru fromages', sort:0 }), '');
  assert.equal(ids({ q:'', sort:0 }), '1234');
});

test('tri : Nom par défaut (décision du propriétaire), Ordre initial conservé, Protéines ↓, Calories ↑', () => {
  assert.equal(AD.DEFAULT_SORT, 1);
  assert.deepEqual(AD.SORTS, ['Ordre initial', 'Nom A → Z', 'Protéines ↓', 'Calories ↑']);
  assert.equal(ids({}), '2431', 'Abricot, Comté, Épinard, Œuf');
  assert.equal(ids({ sort:0 }), '1234');
  assert.equal(ids({ sort:2 }), '4123');
  assert.equal(ids({ sort:3 }), '3124');
  assert.equal(cards.map(c => c.id).join(''), '1234', 'la liste d’origine n’est pas réordonnée');
});

test('filtres : catégorie, « Sans photo », usage (7 choix de la maquette)', () => {
  assert.equal(ids({ cat:'fruits', sort:0 }), '2');
  assert.equal(ids({ cat:AD.NO_PHOTO, sort:0 }), '23');
  assert.equal(AD.USAGE_CHOICES.length, 7);
  assert.equal(ids({ use:1, sort:0 }), '2', 'jamais utilisé');
  assert.equal(ids({ use:2, sort:0 }), '134', 'utilisé en recette');
  assert.equal(ids({ use:3, sort:0 }), '3', 'utilisé, moins de 2 %');
  assert.equal(ids({ use:5, sort:0 }), '4', '2 segments');
  assert.equal(ids({ use:6, sort:0 }), '1', '3 segments');
  assert.equal(ids({ use:4, sort:0 }), '', '1 segment');
  assert.equal(AD.isFiltered({ q:' ', cat:'', use:0 }), false);
  assert.equal(AD.isFiltered({ q:'a' }), true);
});

test('catégories présentes, par ordre alphabétique', () => {
  assert.deepEqual(AD.categoriesOf(cards).map(c => c.label), ['Fromages', 'Fruits', 'Légumes', 'Œufs']);
});

test('utilisations directes : même rattachement que le refus de suppression (identifiant, sinon nom)', () => {
  const ingredients = [{ id:'a', name:'Farine' }, { id:'b', name:'Sucre' }];
  const recipes = [
    { name:'Par identifiant', rows:[{ ingredientId:'a', ingredientName:'autre nom' }] },
    { name:'Par nom', rows:[{ ingredientId:'inconnu', ingredientName:' FARINE ' }] },
    { name:'Identifiant d’un autre', rows:[{ ingredientId:'b', ingredientName:'Farine' }] },
    { name:'Sans lignes' }
  ];
  const menus = [
    { title:'Menu direct', lines:[{ kind:'ingredient', sourceId:'a' }] },
    { title:'Menu par recette', lines:[{ kind:'recipe', sourceId:'a' }] }
  ];
  assert.deepEqual(AD.directUses('a', ingredients, recipes, menus), { recipes:['Par identifiant', 'Par nom'], menus:['Menu direct'] });
  assert.deepEqual(AD.directUses('b', ingredients, recipes, menus), { recipes:['Identifiant d’un autre'], menus:[] });
  assert.deepEqual(AD.directUses('a', null, null, null), { recipes:[], menus:[] });
});

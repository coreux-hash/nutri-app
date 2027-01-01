'use strict';
// v19.9.0 : bandeau des bibliothèques sur smartphone. Contrôle du rendu pur et des feuilles ; le comportement est dans qa/studio-parcours-smartphone.py.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('les trois bibliothèques passent par le même bandeau, avec Effacer et Voir', () => {
  const render = read('assets/js/studio/01-rendu.js');
  assert.equal(render.split('return libraryBar(').length - 1, 3);
  assert.equal(render.split('+ barFoot() +').length - 1, 3);
  for(const page of ['04-page-ingredients', '05-page-recettes', '07-page-menus']) assert.match(read(`assets/js/studio/${page}.js`), /S\.paintBar\(\)/);
});
test('la recherche passe par la pile centrale, sans écouteur Échap propre', () => {
  const shell = read('assets/js/studio/03-coque.js');
  assert.match(shell, /id:'librarySearch'/);
  const block = shell.slice(shell.indexOf('v19.9.0 : bandeau'), shell.indexOf("case 'xzone':"));
  assert.doesNotMatch(block, /Escape/);
});
test('le bandeau ne compte pas sur PC, et rien n’y piège le « + » fixe', () => {
  const css = read('assets/css/studio/ajouts.css');
  assert.match(css, /\.libbar\{display:contents\}/);
  const rule = css.match(/\n \.libbar\{position:sticky[^}]*\}/)[0];
  assert.doesNotMatch(rule, /transform|filter|contain|perspective/);
});

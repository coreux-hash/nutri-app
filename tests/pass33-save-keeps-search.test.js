'use strict';
// v19.9.2 : enregistrer ne vide plus la recherche. Le comportement est contrôlé par qa/studio-parcours-filtres.py.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '../assets/js/studio', file + '.js'), 'utf8');

test('une carte modifiée garde les filtres ; seule une carte neuve hors filtres les vide', () => {
  for(const page of ['04-page-ingredients', '05-page-recettes', '07-page-menus']){
    const source = read(page);
    assert.match(source, /if\(!seen && !edited\) reset\(\);/, page);
    assert.equal(source.split(/\breset\(\);/).length - 1, 2, page + ' : reveal et « Effacer les filtres » seulement');
  }
  assert.equal(read('06-fenetres-creation').split('page.showCard(shownId, edited)').length - 1, 2);
});

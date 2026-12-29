'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const fs = require('node:fs');
const { MemoryStorage } = require('./helpers/browser-harness');

const file = path.join(__dirname, '../assets/js/features/ingredients/03-storage-and-backup.js');
const script = new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file });
const v1 = 'nutriapp.recipes.v1';
const v2 = 'nutriapp.recipes.v2';
const source = '[ { "id":"r1", "name":"Crêpes", "rows":[], "custom":42 } ]';
function boot(storage) {
  const warnings = [];
  script.runInNewContext({
    localStorage: storage, window: {}, el: { ingGrid: null },
    STORAGE_KEYS: { ingredients:'nutriapp.ingredients.v2', recipes:v2, meals:'nutriapp.meals.v2' },
    console: { warn: (...args) => warnings.push(args) }
  });
  return warnings;
}

test('migration recettes : copie exacte au premier démarrage et conservation de la v1', () => {
  const db = new MemoryStorage({[v1]:source});
  assert.equal(boot(db).length, 0);
  assert.equal(db.getItem(v2), source);
  assert.equal(db.getItem(v1), source);
  db.setItem(v2, '[]');
  boot(db);
  assert.equal(db.getItem(v2), '[]', 'ne pas ressusciter une recette supprimée');
  assert.equal(db.getItem(v1), source);
});

test('migration recettes : quota, puis nouvelle tentative au démarrage suivant', () => {
  const db = new MemoryStorage({[v1]:source});
  const write = db.setItem;
  db.setItem = function(key, value) {
    if (key === v2) throw new DOMException('quota', 'QuotaExceededError');
    write.call(this, key, value);
  };
  const warnings = boot(db);
  assert.equal(db.getItem(v1), source);
  assert.equal(db.getItem(v2), null);
  assert.ok(warnings.length);
  db.setItem = write;
  boot(db);
  assert.equal(db.getItem(v2), source);
});

test('migration recettes : une v2 présente reste prioritaire, même vide ou illisible', () => {
  for (const existing of ['[{"id":"autre"}]', '[]', '', '{invalide']) {
    const db = new MemoryStorage({[v1]:source, [v2]:existing});
    boot(db);
    assert.equal(db.getItem(v2), existing);
    assert.equal(db.getItem(v1), source);
  }
});

test('migration recettes : une erreur de lecture ne vaut pas absence', () => {
  for (const key of [v1,v2]) {
    const db = new MemoryStorage({[v1]:source, ...(key === v2 ? {[v2]:'[{"id":"autre"}]'} : {}),
      'nutriapp.menus.v1':'[{"id":"menu"}]'});
    db.getItem = function(k) {
      if (k === key) throw new Error('lecture refusée');
      return MemoryStorage.prototype.getItem.call(this,k);
    };
    boot(db);
    assert.equal(db.values.get(v1), source);
    assert.equal(db.values.get(v2), key === v2 ? '[{"id":"autre"}]' : undefined);
    assert.equal(db.values.get('nutriapp.meals.v2'), '[{"id":"menu"}]');
  }
});

test('migration recettes : v1 absente, vide ou JSON non exploitable', () => {
  for (const raw of [null, '', '[]', ' [ ] ', '{', 'null', '{}']) {
    const db = new MemoryStorage(raw === null ? {} : {[v1]:raw});
    boot(db);
    assert.equal(db.getItem(v1),raw);
    assert.equal(db.getItem(v2),null);
  }
});

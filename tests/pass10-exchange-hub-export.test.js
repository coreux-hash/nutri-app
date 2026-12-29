const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('v18.1 : page Échanges — 4 encarts-boutons, plus de badge technique ni de rangée de boutons séparée', () => {
  const html = read('index.html');
  const start = html.indexOf('<section class="systemBackupHero"');
  const hero = html.slice(start, html.indexOf('</section>', start));
  assert.ok(!/systemBackupBadge|exchange\.v1 · backup\.v3|systemBackupActions|systemBackupGrid/.test(hero));
  const tiles = [...hero.matchAll(/<button class="systemAction" id="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(tiles, ['btnOpenExport', 'btnSystemImportFile', 'btnOpenBackup', 'btnOpenArchive']);
  assert.match(hero, /id="btnOpenExchangeImport"/);
  assert.match(hero, /id="systemImportFileInput"/);
});

test('v18.1 : fenêtre « Exporter des cartes » câblée (HTML, pile d’overlays, script, CSS)', () => {
  const html = read('index.html');
  ['exportOverlay','btnExportClose','btnExportBack','btnExportTabIngredients','btnExportTabRecipes','exportSearch','exportCategory',
   'btnExportSelectVisible','exportList','exportTitle','exportSummary','btnExportClear','btnExportDownload']
    .forEach(id => assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, id));
  assert.ok(html.indexOf('03-archive-to-file.js') < html.indexOf('04-export-selection.js'));
  assert.match(html, /12-exchange-hub-and-export\.css/);
  assert.match(read('assets/js/core/05-navigation-and-overlays.js'), /\['export','exportOverlay',visibleByHiddenClass,'btnExportClose'\]/);
});

test('v18.1 : l’export passe par le moteur de partage, valide le paquet et ne modifie pas l’app', () => {
  const src = read('assets/js/features/shared/04-export-selection.js');
  assert.match(src, /NutriAppExchange\.exportCardPack\(sel,/);
  assert.match(src, /\{ type:"recipe", id \}/);
  assert.match(src, /\{ type:"ingredient", id \}/);
  assert.match(src, /validateExchangePack/);
  assert.doesNotMatch(src, /setItem|deleteIngredients|commitStorageSnapshot|setIngredientStoreSnapshot/);
  assert.doesNotMatch(src, /type:"menu"/, 'menus hors périmètre v18.1');
});

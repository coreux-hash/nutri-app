'use strict';
// Passe 30 (v19.6.3) : plus d'ancienne présentation à l'écran — archivage, paquet chargé dans la sauvegarde, démarrage.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('archivage : mêmes classes que la sauvegarde, identifiants câblés présents une fois, aucune ancienne classe', () => {
  const html = read('index.html');
  const block = html.slice(html.indexOf('id="archiveOverlay"'), html.indexOf('id="exportOverlay"'));
  ['archiveModal', 'btnArchiveBack', 'btnArchiveClose', 'archiveStorage', 'archiveSearch', 'archiveCategory', 'btnArchiveSelectVisible', 'archiveList', 'archiveSummary', 'btnArchiveDownload', 'btnArchiveRemove'].forEach(id => assert.equal(block.split('id="' + id + '"').length - 1, 1, id));
  const backup = html.slice(html.indexOf('id="backupOverlay"'), html.indexOf('id="exchangeShareOverlay"'));
  [block.slice(0, block.lastIndexOf('<div')), backup.slice(0, backup.lastIndexOf('<div'))].forEach(part => {
    assert.match(part, /class="winBox"/);
    assert.equal(/createModal|createTop|createBody|pillBtn|modalIconBtn|exchangeModal/.test(part), false);
  });
  assert.match(block, /id="btnArchiveRemove" type="button" disabled=""/);
  assert.equal(/#(archive|backup)Overlay/.test(read('assets/css/ui/shared/11-archive-to-file.css') + read('assets/css/ui/shared/09-responsive-cousin-fix.css')), false, 'ancienne présentation retirée à la source');
});

test('paquet de cartes chargé dans la sauvegarde : fenêtre du Studio', () => {
  assert.match(read('assets/js/studio/08-page-echanges.js'), /window\.NutriExchangeUI = Object\.assign\(\{\}, window\.NutriExchangeUI \|\| \{\}, \{ receiveText:receive \}\);/);
  const html = read('index.html');
  assert.ok(html.indexOf('02-card-exchange.js') < html.indexOf('08-page-echanges.js'), 'le Studio remplace l’entrée de l’ancienne fenêtre');
});

test('démarrage : la page de départ est annoncée dans le HTML', () => {
  assert.match(read('index.html'), /<body data-active-page="ingredients">/);
});

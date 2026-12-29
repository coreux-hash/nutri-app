'use strict';
// Passe 29 (v19.6.2) : curseurs de couleur de NutriApp et fenêtre « Sauvegarde complète » à la présentation du Studio.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const context = { window:{}, console };
context.window.window = context.window;
vm.createContext(context);
vm.runInContext(read('assets/js/studio/02-adaptation.js'), context);
const AD = context.window.NutriStudioAdapt;

test('teinte, saturation, valeur : couleurs repères dans les deux sens', () => {
  [['#FF0000', 0, 100, 100], ['#FFFF00', 60, 100, 100], ['#00FF00', 120, 100, 100], ['#00FFFF', 180, 100, 100], ['#0000FF', 240, 100, 100], ['#FF00FF', 300, 100, 100], ['#000000', 0, 0, 0], ['#FFFFFF', 0, 0, 100]].forEach(([hex, h, s, v]) => {
    assert.equal(AD.hsvToHex(h, s, v), hex);
    assert.deepEqual(Object.assign({}, AD.hexToHsv(hex)), { h, s, v }, hex);
  });
  assert.equal(AD.hsvToHex(360, 100, 100), '#FF0000');
});

test('aller-retour : au plus 4 niveaux d’écart par composante (curseurs au pas de 1)', () => {
  ['#D7A27E', '#9D8DB7', '#7A3FB0', '#4E8B43', '#123456', '#FEDCBA'].forEach(hex => {
    const c = AD.hexToHsv(hex), back = AD.hsvToHex(c.h, c.s, c.v);
    assert.match(back, /^#[0-9A-F]{6}$/);
    [1, 3, 5].forEach(j => assert.ok(Math.abs(parseInt(hex.substr(j, 2), 16) - parseInt(back.substr(j, 2), 16)) <= 4, hex + ' ' + back));
  });
});

test('plus aucun nuancier du système dans l’application', () => {
  ['index.html', 'assets/js/studio/01-rendu.js'].forEach(file => assert.equal(/type="color"/.test(read(file)), false, file));
});

test('fenêtre de sauvegarde : chaque identifiant câblé est présent une fois ; état initial inchangé', () => {
  const html = read('index.html');
  const start = html.indexOf('id="backupOverlay"'), block = html.slice(start, html.indexOf('id="exchangeShareOverlay"'));
  ['backupModal', 'btnBackupBack', 'btnBackupClose', 'backupReport', 'btnIngJsonExport', 'btnIngJsonDownload', 'backupEmail', 'btnBackupEmail', 'backupFileInput', 'btnBackupLoadFile', 'btnIngJsonValidate', 'ingImportModeReplace', 'ingImportModeMerge', 'btnModeReplace', 'btnModeMerge', 'ingJsonBox', 'btnIngJsonTemplate', 'btnIngJsonCopyTemplate', 'ingJsonModalStatus', 'btnIngJsonClose', 'btnIngJsonApply'].forEach(id => {
    assert.equal(block.split('id="' + id + '"').length - 1, 1, id);
  });
  assert.match(block, /<button class="backupBtn green" disabled="" id="btnIngJsonApply"/);
  assert.match(block, /<input checked="" class="hidden" id="ingImportModeReplace"/);
});

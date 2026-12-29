'use strict';
// Passe 17 (v18.1.9, constat D) : aucune référence nutriimg: sans image confirmée dans IndexedDB.
// Le module réel est chargé dans un faux navigateur : faux localStorage, FAUX IndexedDB (transactions
// validées au tour suivant, annulables sur demande), minuteries raccourcies. Le vrai IndexedDB est testé par qa/p6.py.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const file = path.join(root, 'assets/js/core/00-image-store.js');
const source = fs.readFileSync(file, 'utf8');
const pure = require(file);
const ING = 'nutriapp.ingredients.v2';
const REC = 'nutriapp.recipes.v2';
const img = n => 'data:image/png;base64,' + String(n).repeat(40);
const id = n => pure.imageId(img(n));
const ref = n => pure.PREFIX + id(n);
const list = (...thumbs) => JSON.stringify(thumbs.map((thumb, i) => ({id:'i' + (i + 1), name:'N' + (i + 1), thumb})));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const GC = 90;      // durée réelle donnée au nettoyage différé (2 s dans le navigateur)

function fakeIndexedDB(initial){
  const data = new Map(Object.entries(initial || {}));
  const api = {
    data, failPuts:false, hold:false, held:[], deletes:[],
    open(){
      const req = {};
      setTimeout(() => {
        req.result = {
          objectStoreNames:{contains:() => true},
          createObjectStore(){},
          transaction(){
            const tx = {ops:[], error:null};
            const request = value => { const r = {result:value}; return r; };
            tx.objectStore = () => ({
              put(v, k){ tx.ops.push(['put', String(k), v]); return request(); },
              delete(k){ tx.ops.push(['delete', String(k)]); return request(); },
              getAllKeys(){ return request(Array.from(data.keys())); },
              getAll(){ return request(Array.from(data.values())); }
            });
            const finish = () => {
              if(api.failPuts && tx.ops.some(op => op[0] === 'put')){
                tx.error = new Error('transaction annulée (test)');
                if(tx.onabort) tx.onabort();
                return;
              }
              tx.ops.forEach(op => { if(op[0] === 'put') data.set(op[1], op[2]); else { data.delete(op[1]); api.deletes.push(op[1]); } });
              if(tx.oncomplete) tx.oncomplete();
            };
            // hold ne retient que les écritures d'images : une suppression lancée pendant ce temps serait visible.
            setTimeout(() => { if(api.hold && tx.ops.some(op => op[0] === 'put')) api.held.push(finish); else finish(); }, 1);
            return tx;
          }
        };
        if(req.onsuccess) req.onsuccess();
      }, 1);
      return req;
    }
  };
  return api;
}

async function boot(options){
  const o = options || {};
  const values = new Map(Object.entries(o.storage || {}));
  class Storage {
    getItem(key){ return values.has(String(key)) ? values.get(String(key)) : null; }
    setItem(key, value){
      if(o.quota && String(value).length > o.quota){ const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
      values.set(String(key), String(value));
    }
    get length(){ return values.size; }
    key(i){ return Array.from(values.keys())[i] ?? null; }
  }
  const idb = o.noIdb ? null : fakeIndexedDB(o.images);
  if(idb && o.failPuts) idb.failPuts = true;
  const document = { readyState:'complete', body:{appendChild(){}}, querySelectorAll:() => [], getElementById:() => null, createElement:() => ({}), addEventListener(){} };
  const window = { document, localStorage:new Storage(), Storage, indexedDB:idb || undefined, addEventListener(){} };
  const logs = [];
  const context = vm.createContext({
    window, console:{warn:(...a) => logs.push(a), error:(...a) => logs.push(a), log(){}},
    setTimeout:(fn, ms) => setTimeout(fn, ms >= 4000 ? 600 : (ms >= 1000 ? GC / 2 : ms)), clearTimeout, Promise, Date, Map, Set, JSON, Error, Event:class {}
  });
  new vm.Script(source, {filename:file}).runInContext(context);
  for(let i = 0; i < 200 && !window.NutriImageStore.ready; i++) await sleep(2);
  assert.equal(window.NutriImageStore.ready, true);
  return {
    store:window.NutriImageStore, ls:window.localStorage, idb, logs,
    raw:key => values.get(key) ?? null,      // texte réellement stocké, sans réinsertion des images
    orphans(){ let n = 0; [ING, REC].forEach(k => pure.refsIn(values.get(k)).forEach(x => { if(!idb.data.has(x)) n += 1; })); return n; }
  };
}

test('fonctions pures : stripText avec canRef, collectImages', () => {
  const text = list(img(1), img(2), '');
  const all = pure.stripText(ING, text);
  assert.equal(all.images.size, 2);
  assert.equal(all.inline.size, 0);
  const some = pure.stripText(ING, text, x => x === id(1));
  assert.deepEqual([...some.images.keys()], [id(1)]);
  assert.deepEqual([...some.inline.keys()], [id(2)]);
  assert.deepEqual(JSON.parse(some.text).map(x => x.thumb), [ref(1), img(2), '']);
  const none = pure.stripText(ING, text, () => false);
  assert.equal(none.text, text);
  assert.equal(none.inline.size, 2);
  assert.deepEqual(pure.collectImages({ingredients:[{thumb:' ' + img(1) + ' '}, {thumb:img(1)}], recipes:[{thumbDataUrl:img(2), rows:[{x:'texte'}]}], meta:null}), [img(1), img(2)]);
  assert.deepEqual(pure.collectImages('texte'), []);
});

test('écriture normale : image en clair tant que la transaction n’est pas terminée, référence ensuite', async () => {
  const app = await boot();
  app.idb.hold = true;
  app.ls.setItem(ING, list(img(1)));
  await sleep(10);
  assert.equal(app.raw(ING), list(img(1)), 'aucune référence avant confirmation');
  assert.equal(app.orphans(), 0);
  assert.equal(app.ls.getItem(ING), list(img(1)));
  app.idb.hold = false;
  app.idb.held.splice(0).forEach(fn => fn());
  await sleep(10);
  assert.equal(app.raw(ING), list(ref(1)));
  assert.equal(app.idb.data.get(id(1)), img(1));
  assert.equal(app.ls.getItem(ING), list(img(1)), 'la lecture rend toujours l’image complète');
  assert.equal(app.store.status().failed, false);
});

test('transaction annulée sur deux images différentes : zéro référence orpheline, ancienne bibliothèque intacte', async () => {
  const app = await boot({storage:{[ING]:list(ref(1))}, images:{[id(1)]:img(1)}});
  app.idb.failPuts = true;
  app.ls.setItem(ING, list(img(1), img(2)));
  app.ls.setItem(REC, JSON.stringify([{id:'r1', name:'R', thumbDataUrl:img(3)}]));
  await sleep(15);
  assert.equal(app.orphans(), 0);
  assert.equal(app.raw(ING), list(ref(1), img(2)), 'l’ancienne photo reste une référence, la nouvelle reste en clair');
  assert.equal(JSON.parse(app.raw(REC))[0].thumbDataUrl, img(3));
  assert.deepEqual([...app.idb.data.keys()], [id(1)]);
  assert.equal(app.ls.getItem(ING), list(img(1), img(2)));
  const st = app.store.status();
  assert.equal(st.failed, true);
  assert.equal(st.libraries[ING].inline, 1);
  assert.equal(st.libraries[REC].inline, 1);
  assert.equal(st.libraries[ING].orphans, 0);
  // Le nettoyage différé passe : il ne supprime rien de ce qui est référencé ni de ce qui vient d'échouer.
  await sleep(GC);
  assert.deepEqual([...app.idb.data.keys()], [id(1)]);
  assert.equal(app.raw(ING), list(ref(1), img(2)));
  // Panne levée : l'écriture suivante range les images et pose les références.
  app.idb.failPuts = false;
  app.ls.setItem(ING, list(img(1), img(2)));
  await sleep(15);
  assert.equal(app.raw(ING), list(ref(1), ref(2)));
  assert.equal(app.store.status().failed, false);
  assert.equal(app.orphans(), 0);
});

test('nettoyage différé : jamais pendant une écriture, puis seulement les images non référencées', async () => {
  const app = await boot({storage:{[ING]:list(ref(1), ref(2))}, images:{[id(1)]:img(1), [id(2)]:img(2)}});
  app.idb.hold = true;
  app.ls.setItem(ING, list(img(1), img(3)));          // retire la photo 2, ajoute la photo 3 (en attente)
  await sleep(GC * 2);
  assert.deepEqual(app.idb.deletes, [], 'aucune suppression tant qu’une transaction est en cours');
  app.idb.hold = false;
  app.idb.held.splice(0).forEach(fn => fn());
  await sleep(GC * 2);
  assert.deepEqual(app.idb.deletes, [id(2)]);
  assert.deepEqual([...app.idb.data.keys()].sort(), [id(1), id(3)].sort());
  assert.equal(app.raw(ING), list(ref(1), ref(3)));
});

test('prepare : confirme avant de rendre la main, réserve contre le nettoyage, rejette sans rien laisser', async () => {
  const app = await boot({storage:{[ING]:list(ref(1))}, images:{[id(1)]:img(1)}});
  const out = await app.store.prepare([img(2), img(2), img(1), 'texte']);
  assert.equal(out.active, true);
  assert.equal(out.stored, 2);
  assert.equal(app.idb.data.get(id(2)), img(2));
  app.ls.setItem(REC, '[]');                           // une écriture quelconque relance le nettoyage
  await sleep(GC * 2);
  assert.ok(app.idb.data.has(id(2)), 'image réservée, pas encore référencée : conservée');
  app.ls.setItem(ING, list(img(1), img(2)));
  assert.equal(app.raw(ING), list(ref(1), ref(2)), 'référence immédiate : l’image est déjà confirmée');
  app.ls.setItem(ING, list(img(1)));
  await sleep(GC * 2);
  assert.ok(!app.idb.data.has(id(2)), 'réservation levée une fois référencée : nettoyée quand elle ne sert plus');

  app.idb.failPuts = true;
  await assert.rejects(app.store.prepare([img(4), img(5)]));
  assert.ok(!app.idb.data.has(id(4)) && !app.idb.data.has(id(5)));
  assert.equal(app.store.status().failed, true);
  app.ls.setItem(ING, list(img(1), img(4)));
  assert.equal(app.raw(ING), list(ref(1), img(4)), 'une image non confirmée n’est jamais référencée');
  assert.equal(app.orphans(), 0);
});

test('démarrage : la reprise des images en clair peut échouer sans désactiver le module', async () => {
  const app = await boot({storage:{[ING]:list(ref(1), img(2))}, images:{[id(1)]:img(1)}, failPuts:true});
  assert.equal(app.store.isActive(), true);
  assert.equal(app.raw(ING), list(ref(1), img(2)));
  assert.equal(app.ls.getItem(ING), list(img(1), img(2)), 'les références existantes restent lisibles');
  assert.equal(app.store.status().failed, true);
  const ok = await boot({storage:{[ING]:list(ref(1), img(2))}, images:{[id(1)]:img(1)}});
  assert.equal(ok.raw(ING), list(ref(1), ref(2)));
  assert.equal(ok.idb.data.get(id(2)), img(2));
});

test('références sans image : comptées, jamais supprimées ni réécrites', async () => {
  const app = await boot({storage:{[ING]:list(ref(1), ref(9))}, images:{[id(1)]:img(1)}});
  assert.equal(app.store.status().libraries[ING].orphans, 1);
  assert.equal(app.ls.getItem(ING), list(img(1), ref(9)));
  await sleep(GC * 2);
  assert.equal(app.raw(ING), list(ref(1), ref(9)));
});

test('quota du stockage local : l’écriture est refusée comme avant, rien n’est lancé vers IndexedDB', async () => {
  const app = await boot({quota:200});
  assert.throws(() => app.ls.setItem(ING, list(img(1), img(2), img(3))), /quota/);
  await sleep(10);
  assert.equal(app.raw(ING), null);
  assert.equal(app.idb.data.size, 0);
});

test('repli sans IndexedDB : module inactif, texte écrit tel quel, prepare sans effet', async () => {
  const app = await boot({noIdb:true});
  assert.equal(app.store.isActive(), false);
  app.ls.setItem(ING, list(img(1)));
  assert.equal(app.raw(ING), list(img(1)));
  assert.equal(app.ls.getItem(ING), list(img(1)));
  assert.deepEqual({...(await app.store.prepare([img(2)]))}, {active:false, stored:0});
});

test('imports en lot : les photos sont confirmées avant l’écriture des bibliothèques', () => {
  const modal = fs.readFileSync(path.join(root, 'assets/js/core/02-modal-and-form-runtime.js'), 'utf8');
  const apply = modal.slice(modal.indexOf("byId('btnIngJsonApply')?.addEventListener('click', async"));
  const wait = apply.indexOf('await imageStore.prepare(imageStore.collectImages(validation.parsed))');
  assert.ok(wait > 0 && wait < apply.indexOf('NutriAppData.importAll('));
  assert.ok(apply.indexOf('return;', apply.indexOf('}catch(err){', wait)) < apply.indexOf('NutriAppData.importAll('), 'échec : retour avant toute écriture');
  const cards = fs.readFileSync(path.join(root, 'assets/js/features/shared/02-card-exchange.js'), 'utf8');
  // v19.4.0 : la séquence est dans applyPack, que l'ancien bouton et la fenêtre du Studio appellent tous deux.
  const apply2 = cards.slice(cards.indexOf('async function applyPack(pack, hooks){'), cards.indexOf('const SENDER_KEY'));
  const wait2 = apply2.indexOf('await imageStore.prepare(imageStore.collectImages(pack))');
  assert.ok(wait2 > 0 && wait2 < apply2.indexOf('importPack(pack'));
  assert.ok(apply2.indexOf('return {', apply2.indexOf('}catch(err){', wait2)) < apply2.indexOf('importPack(pack'), 'échec : retour avant toute écriture');
  assert.ok(apply2.indexOf('importBlockedMessage()') < wait2, 'bibliothèque illisible : refus avant les photos');
  const click = cards.slice(cards.indexOf('importBtn?.addEventListener("click", async'));
  assert.match(click.slice(0, 1600), /const result = await applyPack\(pack, \{/);
  assert.equal(/importPack\(/.test(click.slice(0, click.indexOf('// Point d\'entrée unique'))), false, 'le bouton n’importe plus lui-même');
});

test('garde-fous du module : plus de référence publiée avant confirmation', () => {
  const hook = source.slice(source.indexOf('proto.setItem = function'), source.indexOf('// Migration des données existantes'));
  assert.match(hook, /stripText\(key, String\(value\), id => cache\.has\(id\)\)/);
  assert.doesNotMatch(hook, /cache\.set\(/, 'le cache ne reçoit une image qu’à la fin de sa transaction');
  const store = source.slice(source.indexOf('function store(images)'), source.indexOf('function compact()'));
  assert.match(store, /tx\.then\(\(\) => \{ fresh\.forEach\(\(v, id\) => cache\.set\(id, v\)\); \}\)/);
  assert.doesNotMatch(source, /indexedDB\.deleteDatabase|\.clear\(\)/, 'jamais de purge');
});

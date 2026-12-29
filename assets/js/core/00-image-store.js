/* NutriApp v18 — stockage des images hors localStorage (IndexedDB).
 *
 * Pourquoi : localStorage est limité à ~5 Mo par origine ; les vignettes (data URL) en occupaient l'essentiel.
 * Principe (transparent pour le reste de l'app) :
 *   - À l'écriture des clés ingrédients / recettes, chaque image « data:image/… » est rangée dans IndexedDB
 *     (identifiant dérivé du contenu → une photo partagée par plusieurs fiches n'est stockée qu'une fois) et
 *     remplacée dans localStorage par une référence « nutriimg:<id> ».
 *   - v18.1.9 (constat D) : une référence n'est écrite que pour une image dont l'enregistrement dans IndexedDB
 *     est confirmé. Une image pas encore confirmée reste en clair dans localStorage ; elle est remplacée par
 *     sa référence quand la transaction se termine. Si la transaction échoue, elle reste en clair : rien n'est
 *     perdu, un avertissement s'affiche, et un nouvel essai a lieu à l'écriture ou au démarrage suivant.
 *     Les imports en lot appellent d'abord NutriImageStore.prepare(), qui attend la confirmation.
 *   - À la lecture, les références sont remplacées par les images (cache mémoire chargé au démarrage).
 *   - Les contrats de données, les exports (sauvegarde, paquets, archives) et les imports sont inchangés :
 *     ils voient toujours des data URL complètes.
 * Démarrage : les autres scripts sont déclarés en type="text/x-nutriapp" dans index.html ; ce module charge
 * d'abord les images (et migre les anciennes données), puis exécute ces scripts dans l'ordre. Les écouteurs
 * DOMContentLoaded / load posés pendant ce chargement sont rejoués après le dernier script, comme avant.
 * Repli : si IndexedDB est indisponible ou ne répond pas, l'app démarre comme avant (images dans localStorage).
 */
(function(root){
  'use strict';
  const PREFIX = 'nutriimg:';
  const MANAGED = {
    'nutriapp.ingredients.v2': ['thumb'],
    'nutriapp.recipes.v2': ['thumbDataUrl']
  };
  const DB_NAME = 'nutriapp-images';
  const DB_STORE = 'images';
  const BOOT_TIMEOUT_MS = 4000;

  /* ---------- fonctions pures (testées sous node) ---------- */
  function fnv(str, seed){
    let h = seed >>> 0;
    for(let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(36);
  }
  function imageId(dataUrl){
    const s = String(dataUrl);
    return 'i' + s.length.toString(36) + '_' + fnv(s, 2166136261) + fnv(s, 0x9747b28c);
  }
  const isImageData = (v) => typeof v === 'string' && v.slice(0, 11).toLowerCase() === 'data:image/';
  const isRef = (v) => typeof v === 'string' && v.indexOf(PREFIX) === 0;

  // Remplace les images par des références. Renvoie { text, images: Map(id → dataUrl), inline: Map(id → dataUrl) }.
  // v18.1.9 : avec canRef, seules les images pour lesquelles canRef(id) est vrai deviennent des références ;
  // les autres restent en clair dans le texte et sont renvoyées dans inline.
  function stripText(key, text, canRef){
    const fields = MANAGED[key];
    const images = new Map();
    const inline = new Map();
    if(!fields || typeof text !== 'string' || text.indexOf('data:image/') < 0) return { text, images, inline };
    let arr;
    try{ arr = JSON.parse(text); }catch(_){ return { text, images, inline }; }
    if(!Array.isArray(arr)) return { text, images, inline };
    let changed = false;
    for(const item of arr){
      if(!item || typeof item !== 'object') continue;
      for(const f of fields){
        if(isImageData(item[f])){
          const id = imageId(item[f]);
          if(canRef && !canRef(id)){ inline.set(id, item[f]); continue; }
          images.set(id, item[f]);
          item[f] = PREFIX + id;
          changed = true;
        }
      }
    }
    return { text: changed ? JSON.stringify(arr) : text, images, inline };
  }
  // Toutes les images « data:image/… » d'une valeur quelconque (sauvegarde, paquet de cartes), sans doublon.
  // Les chaînes sont comparées après trim(), comme le font les normalisations Ingrédient et Recette.
  function collectImages(value){
    const out = new Set();
    const seen = new Set();
    const walk = (v, depth) => {
      if(typeof v === 'string'){ const s = v.trim(); if(isImageData(s)) out.add(s); return; }
      if(!v || typeof v !== 'object' || depth > 12 || seen.has(v)) return;
      seen.add(v);
      (Array.isArray(v) ? v : Object.keys(v).map(k => v[k])).forEach(child => walk(child, depth + 1));
    };
    walk(value, 0);
    return Array.from(out);
  }
  // Remplace les références par les images connues (les références inconnues sont conservées telles quelles).
  function hydrateText(key, text, lookup){
    const fields = MANAGED[key];
    if(!fields || typeof text !== 'string' || text.indexOf(PREFIX) < 0) return text;
    let arr;
    try{ arr = JSON.parse(text); }catch(_){ return text; }
    if(!Array.isArray(arr)) return text;
    let changed = false;
    for(const item of arr){
      if(!item || typeof item !== 'object') continue;
      for(const f of fields){
        if(isRef(item[f])){
          const v = lookup(item[f].slice(PREFIX.length));
          if(v){ item[f] = v; changed = true; }
        }
      }
    }
    return changed ? JSON.stringify(arr) : text;
  }
  function refsIn(text){
    const out = new Set();
    if(typeof text !== 'string') return out;
    const re = /"nutriimg:([A-Za-z0-9_]+)"/g;
    let m;
    while((m = re.exec(text))) out.add(m[1]);
    return out;
  }

  // v18.1.8 (constat Y). Valeur stockée qui n'est pas un tableau JSON (clé absente ou chaîne vide exclues).
  // Ses références peuvent être perdues du texte : le nettoyage ne doit alors rien supprimer.
  function isUnreadable(text){
    if(text == null || text === '') return false;
    try{ return !Array.isArray(JSON.parse(text)); }catch(_){ return true; }
  }

  const pure = { PREFIX, MANAGED, imageId, stripText, hydrateText, refsIn, isUnreadable, collectImages };
  if(typeof module === 'object' && module.exports){ module.exports = pure; return; }

  /* ---------- navigateur ---------- */
  const doc = root.document;
  const ls = (() => { try{ return root.localStorage; }catch(_){ return null; } })();
  const proto = root.Storage && root.Storage.prototype;
  const origGet = proto && proto.getItem;
  const origSet = proto && proto.setItem;
  const cache = new Map();      // id → image CONFIRMÉE dans IndexedDB (lue au démarrage ou transaction terminée)
  const pending = new Map();    // id → promesse de la transaction en cours
  const reserved = new Map();   // id → échéance : image enregistrée d'avance (prepare), pas encore référencée
  const RESERVE_MS = 10 * 60 * 1000;
  let lastFailure = null;       // dernier échec d'écriture dans IndexedDB, effacé par la réussite suivante
  const memo = new Map();       // clé → { raw, full }
  let db = null;
  let active = false;
  let gcTimer = 0;

  function openDb(){
    return new Promise((resolve, reject) => {
      if(!root.indexedDB){ reject(new Error('IndexedDB indisponible')); return; }
      const req = root.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { const d = req.result; if(!d.objectStoreNames.contains(DB_STORE)) d.createObjectStore(DB_STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('ouverture IndexedDB impossible'));
      req.onblocked = () => reject(new Error('IndexedDB bloquée'));
    });
  }
  function txDone(tx){
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('transaction annulée'));
    });
  }
  function loadAll(){
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const store = tx.objectStore(DB_STORE);
      const keysReq = store.getAllKeys();
      const valsReq = store.getAll();
      tx.oncomplete = () => {
        const keys = keysReq.result || [], vals = valsReq.result || [];
        for(let i = 0; i < keys.length; i++) cache.set(String(keys[i]), vals[i]);
        resolve();
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('lecture annulée'));
    });
  }
  function putAll(images){
    if(!images.size) return Promise.resolve();
    const tx = db.transaction(DB_STORE, 'readwrite');
    const store = tx.objectStore(DB_STORE);
    images.forEach((v, k) => store.put(v, k));
    return txDone(tx);
  }
  function rawGet(key){ return origGet.call(ls, key); }

  function referencedIds(){
    const ids = new Set();
    Object.keys(MANAGED).forEach(k => refsIn(rawGet(k)).forEach(id => ids.add(id)));
    return ids;
  }
  // v18.1.9 (constat D). Enregistre des images et ne les déclare confirmées (cache) qu'à la fin de la
  // transaction. Une image déjà confirmée est ignorée, une image en cours d'écriture est attendue.
  function store(images){
    const waits = [];
    const fresh = new Map();
    images.forEach((v, id) => {
      if(cache.has(id)) return;
      if(pending.has(id)){ waits.push(pending.get(id)); return; }
      fresh.set(id, v);
    });
    if(fresh.size){
      let tx;
      try{ tx = putAll(fresh); }catch(e){ tx = Promise.reject(e); }
      const done = tx.then(() => { fresh.forEach((v, id) => cache.set(id, v)); });
      const release = () => { fresh.forEach((_, id) => { if(pending.get(id) === done) pending.delete(id); }); };
      fresh.forEach((_, id) => pending.set(id, done));
      done.then(release, release);
      waits.push(done);
    }
    return Promise.all(waits);
  }
  // Remplace par leur référence les images en clair désormais confirmées. Le texte ne peut que raccourcir.
  function compact(){
    Object.keys(MANAGED).forEach(key => {
      try{
        const raw = rawGet(key);
        if(!raw || raw.indexOf('data:image/') < 0) return;
        const { text, images } = stripText(key, raw, id => cache.has(id));
        if(!images.size || text === raw) return;
        origSet.call(ls, key, text);
        memo.delete(key);
      }catch(e){ console.warn('NutriApp images : remplacement par référence reporté.', e); }
    });
  }
  // Suite d'une écriture qui a laissé des images en clair : enregistrement, puis références ou avertissement.
  function settle(inline){
    store(inline).then(() => {
      lastFailure = null;
      compact();
    }, e => {
      lastFailure = e || new Error('transaction annulée');
      console.error('NutriApp images : enregistrement IndexedDB échoué, images conservées dans localStorage.', e);
    }).then(() => { renderNotices(); scheduleGc(); });
  }
  // Images enregistrées d'avance pour un import en lot. Résout quand toutes sont confirmées, rejette sinon.
  function prepare(values){
    if(!active) return Promise.resolve({ active:false, stored:0 });
    const images = new Map();
    (Array.isArray(values) ? values : []).forEach(v => { if(isImageData(v)) images.set(imageId(v), v); });
    const until = Date.now() + RESERVE_MS;
    images.forEach((_, id) => reserved.set(id, until));
    return store(images).then(() => ({ active:true, stored:images.size }), e => {
      images.forEach((_, id) => reserved.delete(id));
      lastFailure = e || new Error('transaction annulée');
      throw lastFailure;
    });
  }
  // État par bibliothèque : images restées en clair et références sans image confirmée.
  function status(){
    const out = { active, failed:!!lastFailure, pending:pending.size, libraries:{} };
    Object.keys(MANAGED).forEach(key => {
      let raw = null;
      try{ raw = rawGet(key); }catch(_){ }
      const inline = (active && raw) ? stripText(key, raw, id => cache.has(id)).inline.size : 0;
      let orphans = 0;
      if(active) refsIn(raw).forEach(id => { if(!cache.has(id)) orphans += 1; });
      out.libraries[key] = { inline, orphans };
    });
    return out;
  }
  // Avertissements visibles, sur la page de la bibliothèque concernée (même présentation que la v18.1.8).
  const NOTICE_ANCHOR = { 'nutriapp.ingredients.v2':['ingGrid', 'Ingrédients'], 'nutriapp.recipes.v2':['recipeList', 'Recettes'] };
  function renderNotices(){
    if(!doc || !active) return;
    const st = status();
    Object.keys(NOTICE_ANCHOR).forEach(key => {
      const [anchorId, label] = NOTICE_ANCHOR[key];
      const id = 'imageStoreNotice_' + anchorId;
      let node = doc.getElementById(id);
      const lib = st.libraries[key] || { inline:0, orphans:0 };
      const parts = [];
      if(st.failed && lib.inline){
        parts.push('Photos ' + label + ' : l’enregistrement séparé des images a échoué. ' + lib.inline + ' photo(s) restent enregistrées avec le texte de la bibliothèque. Rien n’est perdu, mais elles occupent la place limitée de ce navigateur. Nouvel essai au prochain enregistrement ou au prochain démarrage.');
      }
      if(lib.orphans){
        parts.push('Photos ' + label + ' : ' + lib.orphans + ' photo(s) référencée(s) sont introuvables dans ce navigateur. Remets ces photos ou restaure une sauvegarde qui les contient.');
      }
      if(!parts.length){ if(node) node.remove(); return; }
      const anchor = doc.getElementById(anchorId);
      if(!anchor || !anchor.parentNode) return;
      if(!node){
        node = doc.createElement('div');
        node.id = id;
        node.className = 'createHint storageNotice';
        node.setAttribute('role', 'alert');
        node.style.color = '#b3261e';
        node.style.fontWeight = '600';
        node.style.marginBottom = '12px';
      }
      node.textContent = parts.join(' ');
      anchor.parentNode.insertBefore(node, anchor);
    });
  }
  function scheduleGc(){
    if(gcTimer) clearTimeout(gcTimer);
    gcTimer = setTimeout(() => {
      gcTimer = 0;
      try{
        renderNotices();
        // Suspendu tant qu'une bibliothèque gérée est illisible ; reprend à l'écriture suivante.
        if(Object.keys(MANAGED).some(k => isUnreadable(rawGet(k)))) return;
        // v18.1.9 : jamais pendant une écriture d'images ; nouvel essai 2 s plus tard.
        if(pending.size){ scheduleGc(); return; }
        const now = Date.now();
        reserved.forEach((until, id) => { if(until <= now) reserved.delete(id); });
        const keep = referencedIds();
        const drop = [];
        cache.forEach((_, id) => { if(!keep.has(id) && !reserved.has(id)) drop.push(id); });
        if(!drop.length) return;
        const tx = db.transaction(DB_STORE, 'readwrite');
        const store = tx.objectStore(DB_STORE);
        drop.forEach(id => { store.delete(id); cache.delete(id); });
      }catch(e){ console.warn('NutriApp images : nettoyage non effectué.', e); }
    }, 2000);
  }

  function install(){
    proto.getItem = function(key){
      const raw = origGet.call(this, key);
      if(this !== ls || !active || raw == null || !MANAGED[key]) return raw;
      const m = memo.get(key);
      if(m && m.raw === raw) return m.full;
      const full = hydrateText(key, raw, id => cache.get(id));
      memo.set(key, { raw, full });
      return full;
    };
    proto.setItem = function(key, value){
      if(this !== ls || !active || !MANAGED[key]) return origSet.call(this, key, value);
      // v18.1.9 (constat D) : référence seulement pour une image confirmée ; les autres restent en clair
      // jusqu'à la fin de leur transaction (settle).
      const { text, images, inline } = stripText(key, String(value), id => cache.has(id));
      origSet.call(this, key, text);           // lève QuotaExceededError comme avant si besoin
      memo.delete(key);
      images.forEach((_, id) => reserved.delete(id));   // référencée : la réservation de prepare() a servi
      if(inline.size) settle(inline);
      scheduleGc();
    };
  }

  // Migration des données existantes : images rangées dans IndexedDB AVANT de réécrire localStorage.
  async function migrate(){
    for(const key of Object.keys(MANAGED)){
      const raw = rawGet(key);
      if(!raw || raw.indexOf('data:image/') < 0) continue;
      const { text, images } = stripText(key, raw);
      if(!images.size) continue;
      // v18.1.9 : un échec ici ne désactive plus le module (les références déjà en place doivent rester
      // lisibles). Les images de cette clé restent en clair, l'avertissement le dira.
      try{ await putAll(images); }
      catch(e){
        lastFailure = e || new Error('transaction annulée');
        console.error('NutriApp images : reprise des images en clair échouée, elles restent dans localStorage.', e);
        continue;
      }
      images.forEach((v, id) => cache.set(id, v));
      if(started) return;         // l'app a démarré sans ce module : ne pas réécrire ses données
      origSet.call(ls, key, text);
    }
  }

  function stats(){
    let lsChars = 0;
    try{ for(let i = 0; i < ls.length; i++){ const k = ls.key(i); lsChars += k.length + String(origGet.call(ls, k) || '').length; } }catch(_){}
    let imageChars = 0;
    cache.forEach(v => { imageChars += String(v).length; });
    return { active, lsChars, imageChars, imageCount: cache.size };
  }

  /* ---------- chargement différé des scripts de l'app ---------- */
  function runDeferredScripts(){
    const tags = Array.from(doc.querySelectorAll('script[type="text/x-nutriapp"]'));
    const dcl = [], load = [];
    const origDocAdd = doc.addEventListener;
    const origWinAdd = root.addEventListener;
    let loading = true;
    doc.addEventListener = function(type, fn, opts){
      if(loading && type === 'DOMContentLoaded'){ dcl.push(fn); return; }
      return origDocAdd.call(this, type, fn, opts);
    };
    root.addEventListener = function(type, fn, opts){
      if(loading && this === root && type === 'load'){ load.push(fn); return; }
      return origWinAdd.call(this, type, fn, opts);
    };
    const call = (fn, type, target) => { try{ typeof fn === 'function' ? fn.call(target, new Event(type)) : fn.handleEvent(new Event(type)); }catch(e){ console.error(e); } };
    const finish = () => {
      loading = false;
      doc.addEventListener = origDocAdd;
      root.addEventListener = origWinAdd;
      const fireDcl = () => { dcl.forEach(fn => call(fn, 'DOMContentLoaded', doc)); };
      const fireLoad = () => { load.forEach(fn => call(fn, 'load', root)); };
      const afterDcl = () => {
        fireDcl();
        if(doc.readyState === 'complete') fireLoad();
        else origWinAdd.call(root, 'load', fireLoad, { once:true });
      };
      if(doc.readyState === 'loading') origDocAdd.call(doc, 'DOMContentLoaded', afterDcl, { once:true });
      else afterDcl();
      root.NutriImageStore.ready = true;
    };
    let i = 0;
    const next = () => {
      if(i >= tags.length){ finish(); return; }
      const src = tags[i++].getAttribute('src');
      const s = doc.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = next;
      s.onerror = () => { console.error('NutriApp : script non chargé', src); next(); };
      doc.body.appendChild(s);
    };
    next();
  }

  root.NutriImageStore = { PREFIX, stats, isActive: () => active, ready: false, imageId, prepare, collectImages, status };

  let started = false;
  // Les balises type="text/x-nutriapp" sont après ce script : attendre la fin de l'analyse du HTML
  // avant de les chercher (sinon, si IndexedDB répond très vite, une partie des scripts serait ignorée).
  const start = () => {
    if(started) return;
    started = true;
    if(doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', runDeferredScripts, { once:true });
    else runDeferredScripts();
  };
  const timer = setTimeout(() => { console.warn('NutriApp images : IndexedDB ne répond pas, démarrage sans.'); start(); }, BOOT_TIMEOUT_MS);

  (async () => {
    if(!ls || !proto) throw new Error('localStorage indisponible');
    db = await openDb();
    await loadAll();
    await migrate();
    if(started) return;           // délai dépassé : on ne bascule pas en cours de route
    install();
    active = true;
    renderNotices();
    scheduleGc();
  })().catch(e => {
    console.warn('NutriApp images : stockage séparé inactif, images conservées dans localStorage.', e);
  }).finally(() => { clearTimeout(timer); start(); });
})(typeof window !== 'undefined' ? window : globalThis);

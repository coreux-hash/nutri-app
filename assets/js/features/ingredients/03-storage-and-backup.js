/* Phase 4.2 — Features / Ingredients / Storage + backup */
(function(){
  const ns = window.NutriIngredients = window.NutriIngredients || {};
  const normalizeCategory = function(input){
    return ns.domain && typeof ns.domain.normalizeCategory === 'function'
      ? ns.domain.normalizeCategory(input)
      : (window.normalizeCategory ? window.normalizeCategory(input) : { id:'', label:String(input||'') });
  };
  const ingGrid = (ns.ui && ns.ui.ingGrid) || el.ingGrid;
  const upsertCard = function(data){ return ns.ui && typeof ns.ui.upsertCard === 'function' ? ns.ui.upsertCard(data) : undefined; };
  const numOr0 = (ns.store && typeof ns.store.numOr0 === 'function')
    ? ns.store.numOr0
    : (window.numOr0 || function(v){ const n = parseFloat(String(v||'').replace(',', '.')); return Number.isFinite(n) ? n : 0; });
    // --- Persistence (localStorage) + Backup API ---
    const LS_KEYS = STORAGE_KEYS;
    // --- Phase 1 ter: storage facade (no UI change / no migration / no suppression) ---
    const NutriStorage = window.NutriStorage || (function(){
      function get(key){
        try{ return localStorage.getItem(key); }catch(_){ return null; }
      }
      // v18.1.8 (constat Y). Trois états de lecture pour les bibliothèques Ingrédients et Recettes,
      // même règle que readMenusState (02-menus-studio.js) : 'absent' (clé absente ou chaîne vide),
      // 'ok' (tableau JSON), 'unreadable' (lecture refusée, JSON invalide ou valeur non-tableau).
      // v18.1.11 (constat X) : la clé des menus rejoint le même verrou. Le studio garde sa propre
      // lecture (readMenusState), de règle identique ; il n'écrit pas par cette façade.
      const GUARDED_LIBRARIES = [
        { key:LS_KEYS.ingredients, label:'Ingrédients', noun:'les ingrédients', slug:'ingredients' },
        { key:LS_KEYS.recipes, label:'Recettes', noun:'les recettes', slug:'recettes' },
        { key:LS_KEYS.menus, label:'Menus', noun:'les menus', slug:'menus' }
      ];
      const isGuarded = key => GUARDED_LIBRARIES.some(lib => lib.key === key);
      function libraryState(key){
        let stored;
        try{ stored = localStorage.getItem(key); }catch(_){ return 'unreadable'; }
        if(stored == null || stored === '') return 'absent';
        try{ return Array.isArray(JSON.parse(stored)) ? 'ok' : 'unreadable'; }catch(_){ return 'unreadable'; }
      }
      // Bibliothèques illisibles, avec leur valeur brute (null si la lecture elle-même est refusée).
      function unreadableLibraries(){
        return GUARDED_LIBRARIES.filter(lib => libraryState(lib.key) === 'unreadable')
          .map(lib => Object.assign({}, lib, { raw:get(lib.key) }));
      }
      // v18.1.12 (constat W). Une liste lisible peut contenir des entrées non reconnues : tout ce qui n'est
      // pas un objet (null, texte, nombre, booléen) et les tableaux. Définition unique dans NutriAppState.
      // Tant qu'il en reste une, la bibliothèque est consultable mais n'est jamais réécrite.
      function isRejectedEntry(raw){
        const contracts = window.NutriAppState;
        if(contracts && typeof contracts.isRejectedEntry === 'function') return contracts.isRejectedEntry(raw);
        return !raw || typeof raw !== 'object' || Array.isArray(raw);
      }
      // Une seule lecture et une seule analyse de la valeur stockée : état, nombre d'entrées, entrées non reconnues.
      function inspect(key){
        let stored;
        try{ stored = localStorage.getItem(key); }catch(_){ return { state:'unreadable', total:0, rejected:0 }; }
        if(stored == null || stored === '') return { state:'absent', total:0, rejected:0 };
        try{
          const value = JSON.parse(stored);
          if(!Array.isArray(value)) return { state:'unreadable', total:0, rejected:0 };
          return { state:'ok', total:value.length, rejected:value.filter(isRejectedEntry).length };
        }catch(_){ return { state:'unreadable', total:0, rejected:0 }; }
      }
      function rejectedCount(key){ return inspect(key).rejected; }
      function isLocked(key){
        const info = inspect(key);
        return info.state === 'unreadable' || info.rejected > 0;
      }
      // Bibliothèques verrouillées, quelle qu'en soit la raison : 'unreadable' (valeur illisible) ou
      // 'rejected' (liste lisible avec au moins une entrée non reconnue). Valeur brute jointe.
      function lockedLibraries(){
        return GUARDED_LIBRARIES.map(lib => ({ lib, info:inspect(lib.key) }))
          .filter(item => item.info.state === 'unreadable' || item.info.rejected > 0)
          .map(item => Object.assign({}, item.lib, {
            raw:get(item.lib.key),
            reason:item.info.state === 'unreadable' ? 'unreadable' : 'rejected',
            rejected:item.info.rejected,
            total:item.info.total
          }));
      }
      function rejectedLibraries(){ return lockedLibraries().filter(lib => lib.reason === 'rejected'); }
      // Verrou unique : une valeur illisible n'est jamais réécrite ni supprimée ; depuis la v18.1.12, une liste
      // qui contient une entrée non reconnue non plus. Seule la restauration complète passe
      // { replaceUnreadable:true }, après copie de la valeur brute et confirmation.
      function set(key, value, opts){
        if(isGuarded(key) && !(opts && opts.replaceUnreadable === true) && isLocked(key)) return false;
        try{ localStorage.setItem(key, value); return true; }catch(_){ return false; }
      }
      function remove(key){
        if(isGuarded(key) && isLocked(key)) return false;
        try{ localStorage.removeItem(key); return true; }catch(_){ return false; }
      }
      function readJSON(key, fallback){
        try{
          const raw = get(key);
          if(!raw) return fallback;
          const val = JSON.parse(raw);
          return (val === null || val === undefined) ? fallback : val;
        }catch(_){ return fallback; }
      }
      function writeJSON(key, value){
        return set(key, JSON.stringify(value));
      }
      return { get, set, remove, readJSON, writeJSON, libraryState, unreadableLibraries, GUARDED_LIBRARIES,
        isRejectedEntry, rejectedCount, isLocked, lockedLibraries, rejectedLibraries };
    })();
    window.NutriStorage = NutriStorage;
    const unreadableLibraries = () => NutriStorage.unreadableLibraries();
    function unreadableSaveMessage(lib){
      return 'Enregistrement refusé : ' + lib.noun + ' stockés dans ce navigateur sont illisibles. Rien n’a été écrit et la valeur d’origine est conservée.';
    }
    function unreadableBlockMessage(action, libs){
      const names = libs.map(lib => lib.label).join(' et ');
      const subject = libs.length > 1
        ? 'les bibliothèques ' + names + ' stockées dans ce navigateur sont illisibles'
        : 'la bibliothèque ' + names + ' stockée dans ce navigateur est illisible';
      return action + ' : ' + subject + '. Rien n’a été écrit et la valeur d’origine est conservée. Pour en sortir : Échanges, sauvegarde complète, mode Remplacer.';
    }
    // v18.1.12 (constat W). Textes du verrou « entrées non reconnues ». Une valeur illisible, plus grave,
    // garde ses textes d'origine et passe avant : la même sortie (mode Remplacer) règle les deux.
    const lockedLibraries = () => NutriStorage.lockedLibraries();
    const REJECTED_EXIT = 'Pour en sortir : Échanges, sauvegarde complète, Export, puis mode Remplacer avec ce fichier.';
    function rejectedWord(count){
      return count > 1 ? count + ' entrées non reconnues' : '1 entrée non reconnue';
    }
    function rejectedSaveMessage(lib){
      return 'Enregistrement refusé : la bibliothèque ' + lib.label + ' contient ' + rejectedWord(lib.rejected)
        + '. Rien n’a été écrit et la valeur d’origine est conservée. ' + REJECTED_EXIT;
    }
    function lockBlockMessage(action, libs){
      const unreadable = libs.filter(lib => lib.reason !== 'rejected');
      if(unreadable.length) return unreadableBlockMessage(action, unreadable);
      const names = libs.map(lib => lib.label).join(' et ');
      const count = libs.reduce((sum, lib) => sum + lib.rejected, 0);
      const subject = libs.length > 1
        ? 'les bibliothèques ' + names + ' contiennent ' + rejectedWord(count)
        : 'la bibliothèque ' + names + ' contient ' + rejectedWord(count);
      return action + ' : ' + subject + '. Rien n’a été écrit et la valeur d’origine est conservée. ' + REJECTED_EXIT;
    }
    // v18.1.7 (constat B). Message de refus commun aux ingrédients et aux recettes,
    // même texte et même présentation que 02-menus-studio.js (v18.1.6). Placé entre
    // l'en-tête et le corps de la fenêtre : visible quelle que soit l'étape affichée.
    window.NutriStorageNotice = {
      message(library){
        // v18.1.8 : texte propre à la valeur illisible, aligné sur menuWriteErrorMessage.
        const lib = NutriStorage.GUARDED_LIBRARIES.find(item => item.label === library);
        if(lib && NutriStorage.libraryState(lib.key) === 'unreadable') return unreadableSaveMessage(lib);
        // v18.1.12 : texte propre aux entrées non reconnues.
        const locked = lib && lockedLibraries().find(item => item.key === lib.key);
        if(locked && locked.reason === 'rejected') return rejectedSaveMessage(locked);
        return 'Enregistrement impossible : le navigateur a refusé l’écriture. Rien n’a été modifié dans la bibliothèque ' + library + '.';
      },
      show(host, text, beforeSelector){
        if(!host) return;
        let node = host.__storageNotice;
        if(!node){
          node = host.__storageNotice = document.createElement('div');
          node.className = 'createHint storageNotice';
          node.setAttribute('role', 'alert');
          node.style.color = '#b3261e';
          node.style.fontWeight = '600';
        }
        const anchor = host.querySelector(beforeSelector || '.createBody');
        if(anchor && anchor.parentNode) anchor.parentNode.insertBefore(node, anchor);
        else host.appendChild(node);
        node.textContent = text;
        // Fenêtre plus haute que l'écran (conversion sur mobile) : amener le message dans la vue.
        try{ node.scrollIntoView({ block:'nearest' }); }catch(_){ }
      },
      clear(host){
        const node = host && host.__storageNotice;
        if(node){ node.remove(); host.__storageNotice = null; }
      }
    };
// --- Migration (v1 -> v2) : si la machine a des anciennes clés, on les copie vers v2 si v2 est vide
    
    // --- Normalisation ingrédient (compat anciennes bibliothèques / schémas) ---
    function normalizeIngredient(raw){
      if(NutriStorage.isRejectedEntry(raw)) return null;

      if(window.NutriAppState && typeof window.NutriAppState.normalizeIngredient === 'function'){
        const fallbackId = String(raw.id || raw._id || raw.uid || raw.key || ('ing_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6)));
        const catPicked = raw.categoryId ?? raw.category_id ?? raw.catId ?? raw.cat_id ?? raw.category ?? raw.cat ?? raw.ingCategory ?? raw.cmCategory ?? '';
        const catNorm = normalizeCategory(catPicked);
        return window.NutriAppState.normalizeIngredient({ ...raw, categoryId:catNorm.id, categoryLabel:raw.categoryLabel || catNorm.label || '—' }, { fallbackId, categoryLabel:catNorm.label || '—' });
      }

      // Support éventuel: valeurs stockées sous un sous-objet (ex: macros)
      const macros = (raw.macros && typeof raw.macros === 'object') ? raw.macros : null;

      // Helper: récupérer la première valeur définie (non-null/undefined)
      const pick = (...vals) => {
        for(const v of vals){
          if(v !== undefined && v !== null && v !== '') return v;
        }
        return undefined;
      };

      const id = String(pick(raw.id, raw._id, raw.uid, raw.key, ('ing_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6))));
      const name = String(pick(raw.name, raw.ingName, raw.cmName, raw.title, raw.nom, raw.label, 'Ingrédient')).trim();
      const catPicked = pick(raw.categoryId, raw.category_id, raw.catId, raw.cat_id, raw.category, raw.cat, raw.ingCategory, raw.cmCategory, raw.famille, raw.type, '');
      const catNorm = normalizeCategory(catPicked);

      // Valeurs numériques: on accepte plusieurs conventions (kcal/p/carbs/fat, Kcal/P/G/L, prot/gluc/lip, etc.)
      const kcalRaw  = pick(raw.kcal, raw.Kcal, raw.kcal100, raw.calories, raw.energy, raw.cmKcal, raw.ingKcal, macros?.kcal, macros?.Kcal);
      const protRaw  = pick(raw.p, raw.P, raw.prot, raw.protein, raw.proteines, raw.cmP, raw.ingProt, macros?.p, macros?.P, macros?.prot, raw.prot100, raw.protein100, raw.prot_100, raw.cmProt, raw.ingP);
      const carbRaw  = pick(raw.carbs, raw.c, raw.g, raw.G, raw.glucides, raw.gluc, raw.carb100, raw.carbs100, raw.carb_100, raw.cmCarbs, raw.ingCarb, macros?.carbs, macros?.g, macros?.G, raw.cmCarb, raw.cmG, raw.ingG);
      const fatRaw   = pick(raw.fat, raw.f, raw.l, raw.L, raw.lipides, raw.lip, raw.fat100, raw.fat_100, raw.cmFat, raw.ingFat, macros?.fat, macros?.l, macros?.L, raw.cmLip, raw.cmL, raw.ingL);

        const note = String(pick(raw.note, raw.notes, raw.source, raw.cmNote, raw.ingNote, raw.comment, raw.remarque) || '').trim();
        const thumb = String(pick(raw.thumb, raw.thumbnail, raw.vignette, raw.image, raw.img, raw.photo, raw.photoDataUrl, raw.dataUrl, raw.thumbDataUrl) || '').trim();

      const profileRaw = String(pick(raw.profile, raw.ingProfile, raw.cmProfile, 'solid')).trim().toLowerCase();
      const profile = (profileRaw === 'liquid') ? 'liquid' : 'solid';

      const allowedUnitsRaw = pick(raw.allowedUnits, raw.unitsAllowed, raw.units, raw.allowed_units, null);
      let allowedUnits = Array.isArray(allowedUnitsRaw) ? allowedUnitsRaw.map(v=>String(v).trim()).filter(Boolean) : [];
      if(!allowedUnits.includes('g')) allowedUnits.unshift('g');
      allowedUnits = Array.from(new Set(allowedUnits)).filter(u=>['g','piece','ml','tbsp','tsp'].includes(u));
      if(!allowedUnits.length) allowedUnits = ['g'];

      const conversionsRaw = (raw.conversions && typeof raw.conversions === 'object') ? raw.conversions : {};
      const conversions = {
        pieceWeightG: numOr0(pick(conversionsRaw.pieceWeightG, raw.pieceWeightG, raw.piece_weight_g)),
        mlWeightG: numOr0(pick(conversionsRaw.mlWeightG, raw.mlWeightG, raw.ml_weight_g)),
        tbspWeightG: numOr0(pick(conversionsRaw.tbspWeightG, raw.tbspWeightG, raw.tbsp_weight_g)),
        tspWeightG: numOr0(pick(conversionsRaw.tspWeightG, raw.tspWeightG, raw.tsp_weight_g)),
      };
      const defaultUnitRaw = String(pick(raw.defaultUnit, raw.default_unit, raw.unitDefault, 'g')).trim();
      const defaultUnit = allowedUnits.includes(defaultUnitRaw) ? defaultUnitRaw : allowedUnits[0];

      const out = {
        id,
        name,
        categoryId: catNorm.id,
        categoryLabel: catNorm.label || '—',
        profile,
        allowedUnits,
        defaultUnit,
        conversions,
        kcal: numOr0(kcalRaw),
        p: numOr0(protRaw),
        carbs: numOr0(carbRaw),
        fat: numOr0(fatRaw),
        thumb,
        note
      };

      if(raw.cookState === 'raw' || raw.cookState === 'cooked') out.cookState = raw.cookState; // v19.8.0
      ['sourceId','createdAt','updatedAt'].forEach(key=>{ if(raw[key] !== undefined) out[key] = raw[key]; });
      return out;
    }

function migrateIfNeeded(){
      try{
        const v2_ing = NutriStorage.get(STORAGE_KEYS.ingredients);
        const v1_ing = NutriStorage.get('nutriapp.ingredients.v1');
        // v18.1.8 : une v2 illisible (lecture refusée comprise) n'est jamais remplacée par la v1.
        if (NutriStorage.libraryState(STORAGE_KEYS.ingredients) !== 'unreadable' && (!v2_ing || v2_ing === '[]') && v1_ing && v1_ing !== '[]') {
          try{
            const arr = JSON.parse(v1_ing);
            if(Array.isArray(arr)){
              const norm = arr.map(normalizeIngredient).filter(Boolean);
              NutriStorage.writeJSON(STORAGE_KEYS.ingredients, norm);
            } else {
              NutriStorage.set(STORAGE_KEYS.ingredients, v1_ing);
            }
          }catch(_){
            NutriStorage.set(STORAGE_KEYS.ingredients, v1_ing);
          }
        }

        // La v1 reste une copie de secours, même si les images sont encore en cours
        // d’écriture dans IndexedDB. Une v2 vide peut résulter d’un effacement voulu.
        try{
          // NutriStorage.get renvoie null aussi en cas de refus de lecture.
          if(localStorage.getItem(STORAGE_KEYS.recipes) === null){
            const raw = localStorage.getItem('nutriapp.recipes.v1');
            if(raw !== null){
              const rows = JSON.parse(raw);
              if(!Array.isArray(rows)){
                console.warn('NutriApp : format recettes v1 inattendu, source conservée.');
              }else if(rows.length && !NutriStorage.set(STORAGE_KEYS.recipes, raw)){
                console.warn('NutriApp : écriture recettes v2 refusée, source v1 conservée.');
              }
            }
          }
        }catch(_){
          console.warn('NutriApp : lecture des recettes impossible, migration reportée.');
        }

        const v2_meals = NutriStorage.get(STORAGE_KEYS.meals);
        const v1_menus = NutriStorage.get('nutriapp.menus.v1');
        // v18.1.11 (constat X) : une v2 illisible (lecture refusée comprise) n'est jamais remplacée par la v1.
        if (NutriStorage.libraryState(STORAGE_KEYS.meals) !== 'unreadable' && (!v2_meals || v2_meals === '[]') && v1_menus && v1_menus !== '[]') NutriStorage.set(STORAGE_KEYS.meals, v1_menus);
      }catch(e){}
    }

    migrateIfNeeded();;


    function lsRead(key, fallback){
      try{
        const raw = NutriStorage.get(key);
        if(!raw) return fallback;
        const val = JSON.parse(raw);
        return (val === null || val === undefined) ? fallback : val;
      }catch(_){ return fallback; }
    }
      function lsWrite(key, value){
        return NutriStorage.writeJSON(key, value);
      }
      function nameKey(value){
        return String(value || '')
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, ' ');
      }
      function countDuplicateNameKeys(list){
        const counts = new Map();
        (Array.isArray(list) ? list : []).forEach(item=>{
          const key = nameKey(item && item.name);
          if(!key) return;
          counts.set(key, (counts.get(key) || 0) + 1);
        });
        return Array.from(counts.entries()).filter(([,count])=>count > 1).map(([key])=>key);
      }

      // Legacy ingredient cache (derived only). Canonical source is NutriStore / persisted storage.
    function syncLegacyIngredientCache(list){
      const next = Array.isArray(list) ? list.map(normalizeIngredient).filter(Boolean) : [];
      ING_STORE = next.slice();
      try{ window.ING_STORE = next.slice(); }catch(_){ }
      return ING_STORE;
    }
    function getIngredientStoreSnapshot(){
      const list = (window.NutriStore && typeof window.NutriStore.getIngredients === 'function')
        ? window.NutriStore.getIngredients()
        : lsRead(LS_KEYS.ingredients, []);
      return syncLegacyIngredientCache(list);
    }
    // Renvoie true seulement si l'écriture a eu lieu ; ING_STORE n'avance jamais seul.
    function setIngredientStoreSnapshot(list){
      const next = Array.isArray(list) ? list.map(normalizeIngredient).filter(Boolean) : [];
      const ok = (window.NutriStore && typeof window.NutriStore.setIngredients === 'function')
        ? window.NutriStore.setIngredients(next)
        : lsWrite(LS_KEYS.ingredients, next);
      if(!ok) return false;
      syncLegacyIngredientCache(next);
      return true;
    }
    function getRecipeStoreSnapshot(){
      if(window.NutriStore && typeof window.NutriStore.getRecipes === 'function') return window.NutriStore.getRecipes();
      return lsRead(LS_KEYS.recipes, []);
    }
    function setRecipeStoreSnapshot(list){
      const next = Array.isArray(list) ? list.map(r=>{
        try{ return (typeof window.normalizeRecipe === 'function') ? window.normalizeRecipe(r) : r; }
        catch(_){ return r; }
      }).filter(Boolean) : [];
      return (window.NutriStore && typeof window.NutriStore.setRecipes === 'function')
        ? window.NutriStore.setRecipes(next)
        : lsWrite(LS_KEYS.recipes, next);
    }

    let ING_STORE = [];
    syncLegacyIngredientCache(lsRead(LS_KEYS.ingredients, []));
    // écrase en v2 normalisé (évite NaN au rendu). v18.1.8 (constat Y) : jamais si la valeur est illisible.
    // v18.1.12 (constat W) : ni si elle contient une entrée non reconnue, que cette réécriture retirait sans rien dire.
    if(!NutriStorage.isLocked(LS_KEYS.ingredients)) lsWrite(LS_KEYS.ingredients, ING_STORE);

    // v18.1.8 : avertissement visible sur la page de chaque bibliothèque illisible. L'état vide ne suffit pas.
    function refreshLibraryWarnings(){
      if(typeof document === 'undefined') return;
      // v18.1.11 : même avertissement sur la page Menus, avant la grille de la bibliothèque.
      const anchors = { ingredients:'ingGrid', recettes:'recipeList', menus:'menusLibraryGrid' };
      NutriStorage.GUARDED_LIBRARIES.forEach(lib => {
        const id = 'libraryUnreadable_' + lib.slug;
        let node = document.getElementById(id);
        if(NutriStorage.libraryState(lib.key) !== 'unreadable'){ if(node) node.remove(); return; }
        const anchor = document.getElementById(anchors[lib.slug]);
        if(!anchor || !anchor.parentNode) return;
        if(!node){
          node = document.createElement('div');
          node.id = id;
          node.className = 'createHint storageNotice';
          node.setAttribute('role', 'alert');
          node.style.color = '#b3261e';
          node.style.fontWeight = '600';
          node.style.marginBottom = '12px';
        }
        node.textContent = 'Bibliothèque ' + lib.label + ' illisible : la valeur stockée dans ce navigateur n’est pas une liste valide. Ce n’est pas une bibliothèque vide. Rien n’est effacé, mais aucun enregistrement n’est possible ici. Pour en sortir : Échanges, sauvegarde complète, mode Remplacer.';
        anchor.parentNode.insertBefore(node, anchor);
      });
      // v18.1.12 (constat W) : liste lisible avec des entrées non reconnues. Même place, même style, autre texte.
      const rejected = NutriStorage.rejectedLibraries();
      NutriStorage.GUARDED_LIBRARIES.forEach(lib => {
        const id = 'libraryRejected_' + lib.slug;
        let node = document.getElementById(id);
        const found = rejected.find(item => item.key === lib.key);
        if(!found){ if(node) node.remove(); return; }
        const anchor = document.getElementById(anchors[lib.slug]);
        if(!anchor || !anchor.parentNode) return;
        if(!node){
          node = document.createElement('div');
          node.id = id;
          node.className = 'createHint storageNotice';
          node.setAttribute('role', 'alert');
          node.style.color = '#b3261e';
          node.style.fontWeight = '600';
          node.style.marginBottom = '12px';
        }
        const one = found.rejected === 1;
        node.textContent = 'Bibliothèque ' + lib.label + ' : ' + rejectedWord(found.rejected) + ' dans la valeur stockée, que l’application ne sait pas lire. '
          + 'Les autres fiches restent consultables. Rien n’est effacé, mais aucun enregistrement n’est possible ici tant qu’' + (one ? 'elle est présente' : 'elles sont présentes') + '. '
          + REJECTED_EXIT + ' ' + (one ? 'L’entrée sera d’abord copiée' : 'Les entrées seront d’abord copiées') + ' dans un fichier.';
        anchor.parentNode.insertBefore(node, anchor);
      });
    }
    if(typeof document !== 'undefined'){
      if(document.readyState === 'complete') setTimeout(refreshLibraryWarnings, 0);
      else document.addEventListener('DOMContentLoaded', refreshLibraryWarnings, { once:true });
    }


    // Render stored ingredients at load
    (function bootIngredients(){
      if(!ingGrid) return;
      const list = getIngredientStoreSnapshot().slice()
        .sort((a,b)=>String(a?.name||'').localeCompare(String(b?.name||''), 'fr'));
      for(let i=list.length-1;i>=0;i--){
        const it = list[i];
        if(it && it.id) upsertCard(it);
      }
      // First-paint filtered/empty-state render. It must run after every ingredient
      // store module is wired: called inline it executes before this module finishes
      // exposing the real ns.store snapshot (end of file), so the snapshot resolver in
      // 02-cards-filters-manual.js still self-delegates and the render throws (swallowed),
      // leaving the empty-state hidden on a fresh library and the count/library unrefreshed.
      // Defer one pass to DOMContentLoaded so it renders against the real store.
      var __ingFirstRender = function(){
        try{
          var api = window.NutriIngredients && window.NutriIngredients.ui;
          if(api && typeof api.applyIngredientFilters === 'function') api.applyIngredientFilters();
        }catch(_){ }
      };
      if(document.readyState === 'complete') setTimeout(__ingFirstRender, 0);
      else document.addEventListener('DOMContentLoaded', __ingFirstRender, { once:true });
    })();

    function upsertIngredientInStore(data){
      if(!data || !data.id) return false;
      const next = getIngredientStoreSnapshot().slice();
      const idx = next.findIndex(x => x && x.id === data.id);
      if(idx >= 0) next[idx] = normalizeIngredient(data);
      else next.push(normalizeIngredient(data));
      return setIngredientStoreSnapshot(next);
    }

      function uid(prefix){
        return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6);
      }
      function normalizeRecipeSafe(row){
        // v18.1.12 : window.normalizeRecipe fabrique une recette à partir de n'importe quoi ; pas d'une entrée non reconnue.
        if(NutriStorage.isRejectedEntry(row)) return null;
        try{
          return (typeof window.normalizeRecipe === 'function') ? window.normalizeRecipe(row) : row;
        }catch(_){
          return row;
        }
      }
      function normalizeMenuBackup(raw){
        if(NutriStorage.isRejectedEntry(raw)) return null;
        if(window.NutriAppState && typeof window.NutriAppState.normalizeMenu === 'function'){
          return window.NutriAppState.normalizeMenu(raw, { idFactory:uid, now:new Date().toISOString() });
        }
        const lines = [];
        const normalizeLine = (line, fallbackLane)=>{
          if(!line) return null;
          if(typeof line === 'string'){
            return { id:uid('line'), lane:fallbackLane || 'breakfast', kind:'note', sourceId:'', name:String(line), meta:'Import texte' };
          }
          const kindRaw = String(line.kind || line.type || line.sourceType || 'note').trim().toLowerCase();
          const kind = ['recipe','ingredient','note'].includes(kindRaw) ? kindRaw : (kindRaw === 'recette' ? 'recipe' : (kindRaw === 'ingrédient' ? 'ingredient' : 'note'));
          return {
            id:String(line.id || uid('line')),
            lane:String(line.lane || fallbackLane || 'breakfast'),
            kind,
            sourceId:String(line.sourceId || line.recipeId || line.ingredientId || ''),
            name:String(line.name || line.title || line.label || line.nameSnapshot || '').trim() || 'Sans titre',
            meta:String(line.meta || line.note || '').trim()
          };
        };
        if(Array.isArray(raw.lines)){
          raw.lines.forEach(line => {
            const normalized = normalizeLine(line, line && line.lane);
            if(normalized) lines.push(normalized);
          });
        }else{
          ['breakfast','lunch','dinner','snack'].forEach(lane=>{
            const bucket = (raw.lanes && raw.lanes[lane]) || raw[lane] || [];
            if(Array.isArray(bucket)){
              bucket.forEach(line=>{
                const normalized = normalizeLine(line, lane);
                if(normalized) lines.push(normalized);
              });
            }else if(typeof bucket === 'string' && bucket.trim()){
              bucket.split('|').map(s=>s.trim()).filter(Boolean).forEach(label=>{
                lines.push({ id:uid('line'), lane, kind:'note', sourceId:'', name:label, meta:'Import simple' });
              });
            }
          });
        }
        return {
          ...raw,
          id:String(raw.id || uid('menu')),
          title:String(raw.title || raw.name || raw.menuTitle || raw.mealName || 'Menu').trim() || 'Menu',
          category:String(raw.category || raw.menuCategory || raw.mealCategory || '').trim(),
          tags:Array.isArray(raw.tags) ? raw.tags.join(', ') : String(raw.tags || raw.menuTags || raw.mealTags || '').trim(),
          objective:String(raw.objective || raw.note || raw.menuNote || raw.mealNote || '').trim(),
          prep:String(raw.prep || raw.mealPrep || '').trim(),
          lines,
          createdAt:String(raw.createdAt || new Date().toISOString()),
          updatedAt:String(raw.updatedAt || new Date().toISOString()),
          origin:String(raw.origin || 'saved')
        };
      }
      function asArray(value){
        return Array.isArray(value) ? value : [];
      }
      function duplicateIds(list){
        const seen = new Set();
        const dup = new Set();
        asArray(list).forEach(item=>{
          const id = String(item && item.id || '').trim();
          if(!id) return;
          if(seen.has(id)) dup.add(id);
          seen.add(id);
        });
        return Array.from(dup);
      }
      function validateBackupPayload(payload){
        if(window.NutriAppState && typeof window.NutriAppState.validateBackupPayload === 'function'){
          return window.NutriAppState.validateBackupPayload(payload);
        }
        const report = {
          ok:false,
          schema:String(payload && payload.meta && payload.meta.schema || ''),
          counts:{ ingredients:0, recipes:0, menus:0 },
          errors:[],
          warnings:[],
          info:[]
        };
        if(!payload || typeof payload !== 'object'){
          report.errors.push('JSON invalide : la racine doit être un objet.');
          return report;
        }
        const allowedSchemas = ['', 'backup.v2', 'backup.v3'];
        if(payload.meta && payload.meta.schema && !allowedSchemas.includes(String(payload.meta.schema))){
          report.warnings.push('Schéma non standard pour une sauvegarde globale : ' + String(payload.meta.schema));
        }
        if(!Array.isArray(payload.ingredients)) report.warnings.push('Champ ingredients absent ou non-liste : il sera traité comme une liste vide.');
        if(!Array.isArray(payload.recipes)) report.warnings.push('Champ recipes absent ou non-liste : il sera traité comme une liste vide.');
        if(!Array.isArray(payload.menus)) report.warnings.push('Champ menus absent ou non-liste : il sera traité comme une liste vide.');
        const ingredients = asArray(payload.ingredients).map(normalizeIngredient).filter(Boolean);
        const recipes = asArray(payload.recipes).map(normalizeRecipeSafe).filter(Boolean);
        const menus = asArray(payload.menus).map(normalizeMenuBackup).filter(Boolean);
        report.counts = { ingredients:ingredients.length, recipes:recipes.length, menus:menus.length };
        const dupNames = countDuplicateNameKeys(ingredients);
        if(dupNames.length) report.errors.push('Ingrédients en double par nom : ' + dupNames.slice(0,5).join(', '));
        const dupIngIds = duplicateIds(ingredients);
        const dupRecipeIds = duplicateIds(recipes);
        const dupMenuIds = duplicateIds(menus);
        if(dupIngIds.length) report.errors.push('IDs ingrédients en double : ' + dupIngIds.slice(0,5).join(', '));
        if(dupRecipeIds.length) report.errors.push('IDs recettes en double : ' + dupRecipeIds.slice(0,5).join(', '));
        if(dupMenuIds.length) report.errors.push('IDs menus en double : ' + dupMenuIds.slice(0,5).join(', '));
        const importedIngredientIds = new Set(ingredients.map(x=>String(x && x.id || '')).filter(Boolean));
        const importedRecipeIds = new Set(recipes.map(x=>String(x && x.id || '')).filter(Boolean));
        let recipeMissingIngredients = 0;
        recipes.forEach(recipe=>{
          asArray(recipe && recipe.rows).forEach(row=>{
            const id = String(row && row.ingredientId || '').trim();
            if(id && !importedIngredientIds.has(id)) recipeMissingIngredients += 1;
          });
        });
        if(recipeMissingIngredients) report.warnings.push(recipeMissingIngredients + ' ligne(s) recette référencent un ingrédient non inclus dans la sauvegarde.');
        let menuMissingRecipes = 0;
        let menuMissingIngredients = 0;
        menus.forEach(menu=>{
          asArray(menu && menu.lines).forEach(line=>{
            const id = String(line && line.sourceId || '').trim();
            if(!id) return;
            if(line.kind === 'recipe' && !importedRecipeIds.has(id)) menuMissingRecipes += 1;
            if(line.kind === 'ingredient' && !importedIngredientIds.has(id)) menuMissingIngredients += 1;
          });
        });
        if(menuMissingRecipes) report.warnings.push(menuMissingRecipes + ' ligne(s) menu référencent une recette non incluse dans la sauvegarde.');
        if(menuMissingIngredients) report.warnings.push(menuMissingIngredients + ' ligne(s) menu référencent un ingrédient non inclus dans la sauvegarde.');
        if(!report.errors.length){
          report.ok = true;
          report.info.push('Structure compatible avec l’import global NutriApp.');
        }
        report.normalized = { ingredients, recipes, menus };
        return report;
      }
      function refreshAfterBackupImport(){
        // v17.6 — passe par le filtre ingrédients : reconstruit la grille ET met à jour
        // le compteur du hero (#ingCount), l'état vide et les filtres actifs.
        let refreshed = false;
        try{
          const applyIng = window.NutriIngredients?.ui?.applyIngredientFilters || window.NutriAppFilters?.applyIngredients;
          if(typeof applyIng === 'function'){ applyIng(); refreshed = true; }
        }catch(_){}
        if(!refreshed && ingGrid){
          ingGrid.innerHTML = '';
          const list = getIngredientStoreSnapshot().slice();
          for(let i=list.length-1;i>=0;i--){
            const it = list[i];
            if(it && it.id) upsertCard(it);
          }
        }
        try{
          if(window.refreshRecipesPage && typeof window.refreshRecipesPage === 'function') window.refreshRecipesPage();
        }catch(_){}
        try{
          if(window.NutriMenus && typeof window.NutriMenus.renderSavedMenuCards === 'function') window.NutriMenus.renderSavedMenuCards();
          if(window.NutriMenus && typeof window.NutriMenus.filterLibrary === 'function') window.NutriMenus.filterLibrary();
        }catch(_){}
      }

      // v18.1.8 : refus avant toute écriture si une bibliothèque est illisible (fusion, réception de cartes).
      // Seule la restauration complète transmet { replaceUnreadable:true }.
      // v18.1.11 : les menus comptent parmi ces bibliothèques ; aucune des trois clés n'est alors écrite.
      function commitStorageSnapshot(snapshot, opts){
        const replaceUnreadable = !!(opts && opts.replaceUnreadable === true);
        // v18.1.12 (constat W) : même refus si une bibliothèque contient une entrée non reconnue.
        const blocked = lockedLibraries();
        if(blocked.length && !replaceUnreadable){
          return { ok:false, error:lockBlockMessage('Import non appliqué', blocked), unreadable:blocked.map(lib => lib.label), locked:blocked.map(lib => ({ label:lib.label, reason:lib.reason, rejected:lib.rejected })) };
        }
        const storage = replaceUnreadable
          ? { get:NutriStorage.get, set:(key, value) => NutriStorage.set(key, value, { replaceUnreadable:true }), remove:NutriStorage.remove }
          : NutriStorage;
        const normalized = {
          ingredients:asArray(snapshot && snapshot.ingredients).map(normalizeIngredient).filter(Boolean),
          recipes:asArray(snapshot && snapshot.recipes).map(normalizeRecipeSafe).filter(Boolean),
          menus:asArray(snapshot && snapshot.menus).map(normalizeMenuBackup).filter(Boolean)
        };
        const entries = [[LS_KEYS.ingredients, normalized.ingredients], [LS_KEYS.recipes, normalized.recipes], [LS_KEYS.menus, normalized.menus]];
        const transaction = window.NutriAppState?.commitStorageTransaction
          ? window.NutriAppState.commitStorageTransaction(storage, entries)
          : { ok:false, error:'Transaction de stockage indisponible.' };
        if(!transaction.ok) return { ok:false, error:'Import non appliqué : le stockage local a été restauré.', cause:transaction.cause };
        syncLegacyIngredientCache(normalized.ingredients);
        try{
          window.ingredients = normalized.ingredients.slice();
          window.recipes = normalized.recipes.slice();
          window.NutriStore?.emit?.('ingredients:changed', normalized.ingredients.slice());
          window.NutriStore?.emit?.('recipes:changed', normalized.recipes.slice());
          window.NutriStore?.emit?.('menus:changed', normalized.menus.slice());
        }catch(_){ }
        refreshAfterBackupImport();
        try{ refreshLibraryWarnings(); }catch(_){ }
        return { ok:true, snapshot:normalized };
      }

      // v18.1.10 : domaine des catégories (chargé après ce module, donc résolu à l'appel).
      function categoryDomain(){
        const domain = window.CategoryDomain;
        return domain && typeof domain.planBackupImport === 'function' ? domain : null;
      }
      // v19.6.1 : catégories de menu créées (nom et couleur), bloc facultatif menuCategories.
      function menuCategoryDomain(){
        const domain = window.MenuCategoryDomain;
        return domain && typeof domain.planBackupImport === 'function' ? domain : null;
      }

      // expose minimal API for backup modal (global)
      window.NutriAppData = {
        // v18.1.8 : bibliothèques illisibles ({key,label,noun,slug,raw}) et rafraîchissement des avertissements.
        unreadableLibraries,
        refreshLibraryWarnings,
        // v18.1.11 : même texte que le refus de la transaction, pour un contrôle fait avant l'import.
        importBlockedMessage(){
          const blocked = lockedLibraries();
          return blocked.length ? lockBlockMessage('Import non appliqué', blocked) : '';
        },
        // v18.1.12 (constat W) : bibliothèques verrouillées ({key,label,noun,slug,raw,reason,rejected,total}),
        // illisibles ou porteuses d'entrées non reconnues. La fenêtre de sauvegarde s'en sert en mode Remplacer.
        lockedLibraries,
        rejectedLibraries(){ return NutriStorage.rejectedLibraries(); },
        // L'export reste permis avec des entrées non reconnues (c'est la sortie), mais elles n'y figurent jamais :
        // ce texte le dit à côté du fichier produit. Chaîne vide s'il n'y en a pas.
        exportNotice(){
          const libs = NutriStorage.rejectedLibraries();
          if(!libs.length) return '';
          return 'Attention : ' + libs.map(lib => rejectedWord(lib.rejected) + ' dans la bibliothèque ' + lib.label).join(', ')
            + '. Ce fichier ne contient que les fiches reconnues ; le reste demeure dans ce navigateur. Pour le retirer : mode Remplacer avec ce fichier, après la copie proposée.';
        },
        exportBlockedMessage(){
          const blocked = unreadableLibraries();
          return blocked.length ? unreadableBlockMessage('Export refusé', blocked).replace('Rien n’a été écrit et la valeur d’origine est conservée.', 'Une sauvegarde produite maintenant la présenterait comme vide.') : '';
        },
        exportAll(){
          // Une sauvegarde à 0 ingrédient, 0 recette ou 0 menu (v18.1.11) serait déclarée valide : refus explicite.
          const exportBlocked = this.exportBlockedMessage();
          if(exportBlocked){ const err = new Error(exportBlocked); err.code = 'NUTRIAPP_UNREADABLE'; throw err; }
          const ingredients = getIngredientStoreSnapshot();
          const recipes = getRecipeStoreSnapshot();
          const menus = asArray(lsRead(LS_KEYS.menus, [])).map(normalizeMenuBackup).filter(Boolean);
          // v18.1.10 (constat O) : bloc facultatif, nom et couleur des catégories personnalisées de recettes.
          const categoryBlock = categoryDomain() ? { recipeCategories:categoryDomain().exportBackupBlock() } : {};
          const menuCategoryBlock = menuCategoryDomain() ? { menuCategories:menuCategoryDomain().exportBackupBlock() } : {};
          return {
            meta:{
              app:'NutriApp',
              schema:'backup.v3',
              exportedAt: new Date().toISOString(),
              counts:{
                ingredients:Array.isArray(ingredients) ? ingredients.length : 0,
                recipes:Array.isArray(recipes) ? recipes.length : 0,
                menus:Array.isArray(menus) ? menus.length : 0
              },
              storageKeys:{
                ingredients:LS_KEYS.ingredients,
                recipes:LS_KEYS.recipes,
                menus:LS_KEYS.menus
              }
            },
            ingredients: Array.isArray(ingredients) ? ingredients : [],
            recipes: Array.isArray(recipes) ? recipes : [],
            menus: Array.isArray(menus) ? menus : [],
            ...categoryBlock,
            ...menuCategoryBlock
          };
        },

        validateAll(payload){
          const report = validateBackupPayload(payload);
          const { normalized, ...publicReport } = report;
          // v18.1.10 : dit exactement ce que le fichier transporte pour les catégories personnalisées.
          if(report.ok && categoryDomain()){
            const notes = categoryDomain().describeBackupBlock(payload, normalized && normalized.recipes);
            publicReport.warnings = (publicReport.warnings || []).concat(notes.warnings);
            publicReport.info = (publicReport.info || []).concat(notes.info);
          }
          if(report.ok && menuCategoryDomain()){
            const notes = menuCategoryDomain().describeBackupBlock(payload);
            publicReport.warnings = (publicReport.warnings || []).concat(notes.warnings);
            publicReport.info = (publicReport.info || []).concat(notes.info);
          }
          return publicReport;
        },

        commitStorageSnapshot,

      // Ingredients helpers (used by UI actions)
      getIngredients(){
        return getIngredientStoreSnapshot();
      },
      findIngredientById(id){
        if(!id) return null;
        return getIngredientStoreSnapshot().find(x=>x.id===id) || null;
      },
      // Même critère de référence que les paquets : un homonyme ne répare pas un ID.
      ingredientIds(){
        return new Set(getIngredientStoreSnapshot().map(item => String(item.id)));
      },
      missingRecipeRows(recipe, ids){
        const known = ids || this.ingredientIds();
        return asArray(recipe?.rows).filter(row =>
          row?.ingredientId ? !known.has(String(row.ingredientId)) : !!(row?.ingredientName || Number(row?.qty)));
      },
      deleteIngredientById(id){
        if(!id || window.NutriArchive?.computeUsage().has(String(id)) !== false) return false;
        const base = getIngredientStoreSnapshot();
        const next = base.filter(x=>x.id!==id);
        const changed = next.length < base.length;
        return changed && setIngredientStoreSnapshot(next);
      },
      // v17.2 — retrait groupé (archivage) : même chemin que deleteIngredientById, une seule écriture,
      // seule la clé ingrédients est réécrite (recettes et menus intacts).
      deleteIngredientsByIds(ids){
        const drop = new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean));
        const usage = window.NutriArchive?.computeUsage();
        if(!drop.size || !usage || [...drop].some(id => usage.has(id))) return { ok:false, removed:0 };
        const base = getIngredientStoreSnapshot();
        const next = base.filter(x=>!drop.has(String(x && x.id)));
        const removed = base.length - next.length;
        const ok = removed > 0 && setIngredientStoreSnapshot(next);
        return { ok, removed:ok ? removed : 0 };
      },

        importAll(payload, opts){
          const validation = validateBackupPayload(payload);
          if(!validation.ok){
            return {ok:false, error:validation.errors.join(' · ') || 'Sauvegarde invalide.', report:validation};
          }

          const mode = (opts && typeof opts === 'object' && opts.mode) ? String(opts.mode) : 'replace';
          // v18.1.8 : la fusion a besoin de la bibliothèque existante ; le remplacement d'une valeur
          // illisible exige l'option explicite, posée par la fenêtre de sauvegarde après copie brute.
          const replaceUnreadable = mode === 'replace' && !!(opts && opts.replaceUnreadable === true);
          // v18.1.12 (constat W) : les entrées non reconnues verrouillent de la même façon.
          const blockedLibraries = lockedLibraries();
          if(blockedLibraries.length && !replaceUnreadable){
            return { ok:false, error:lockBlockMessage(mode === 'merge' ? 'Fusion refusée' : 'Restauration non appliquée', blockedLibraries), unreadable:blockedLibraries.map(lib => lib.label), report:validation };
          }
          const incoming = validation.normalized.ingredients;
          // v18.1.10 : plan d'import des catégories, calculé sans écriture. Sans bloc dans le fichier,
          // le plan est inapplicable et la suite est identique à la v18.1.9.
          const categories = categoryDomain();
          const categoryPlan = categories
            ? categories.planBackupImport(categories.readBackupBlock(payload), mode, validation.normalized.recipes)
            : null;
          // v19.6.1 : même principe pour les catégories de menu ; sans bloc dans le fichier, rien ne change.
          const menuCategories = menuCategoryDomain();
          const menuCategoryPlan = menuCategories ? menuCategories.planBackupImport(menuCategories.readBackupBlock(payload), mode) : null;
          const incomingRecipes = categoryPlan && categoryPlan.remap.size
            ? validation.normalized.recipes.map(r => categoryPlan.remap.has(r.categoryId) ? { ...r, categoryId:categoryPlan.remap.get(r.categoryId) } : r)
            : validation.normalized.recipes;
          const incomingMenus = validation.normalized.menus;
          let nextIngredients = [];
          let nextRecipes = [];
          let nextMenus = [];
          const stats = {
            mode,
            ingredients:{ incoming:incoming.length, added:0, updated:0, final:0 },
            recipes:{ incoming:incomingRecipes.length, added:0, updated:0, final:0 },
            menus:{ incoming:incomingMenus.length, added:0, updated:0, final:0 }
          };

          if(mode === 'merge'){
            const base = getIngredientStoreSnapshot();
            const map = new Map();
            const nameToId = new Map();
            const ambiguous = new Set();
            const remap = new Map();

          if(Array.isArray(base)){
            for(const it of base){
              if(it && it.id){
                map.set(String(it.id), it);
                const k = nameKey(it.name);
                if(k && nameToId.has(k)) ambiguous.add(k);
                if(k) nameToId.set(k, String(it.id));
              }
            }
          }

          const targets = new Set();
          let conflicts = 0;
          for(const it of incoming){
            const k = nameKey(it.name);
            const id = String(it.id);
            const target = nameToId.get(k);
            if(ambiguous.has(k) || targets.has(target || id) || (target && target !== id && map.has(id))){
              return {ok:false, error:'Fusion annulée : nom et identifiant ambigus pour ' + it.name + '.'};
            }
            targets.add(target || id);
            if(target){
              conflicts++;
              remap.set(id, target);
            }
          }

          if(conflicts > 0){
            const ok = confirm(conflicts + ' ingrédient(s) importé(s) ont un nom déjà présent.\n\nOK = Mettre à jour l\'existant\nAnnuler = Annuler l\'import');
            if(!ok) return {ok:false, error:'Import annulé (noms déjà présents).'};
          }

          for(const it of incoming){
            const k = nameKey(it.name);

              if(k && nameToId.has(k)){
                const existingId = nameToId.get(k);
                const prev = map.get(existingId) || {};
                map.set(existingId, { ...prev, ...it, id: existingId });
                stats.ingredients.updated += 1;
                continue;
              }

              if(it.id){
                const id = String(it.id);
                if(map.has(id)) stats.ingredients.updated += 1;
                else stats.ingredients.added += 1;
                map.set(id, it);
                if(k && !nameToId.has(k)) nameToId.set(k, id);
              }else{
                const gen = 'ing_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6);
                it.id = gen;
                map.set(gen, it);
                if(k) nameToId.set(k, gen);
                stats.ingredients.added += 1;
              }
            }

            nextIngredients = Array.from(map.values()).map(normalizeIngredient).filter(Boolean);
            stats.ingredients.final = nextIngredients.length;

            const baseRecipes = getRecipeStoreSnapshot();
            const recipeMap = new Map();
            (Array.isArray(baseRecipes) ? baseRecipes : []).forEach(r=>{
              if(r && r.id) recipeMap.set(String(r.id), normalizeRecipeSafe(r));
            });
            incomingRecipes.forEach(r=>{
              if(!r) return;
              const rid = String(r.id || uid('r'));
              if(recipeMap.has(rid)) stats.recipes.updated += 1;
              else stats.recipes.added += 1;
              const rows = r.rows.map(row => remap.has(row.ingredientId)
                ? { ...row, ingredientId:remap.get(row.ingredientId) } : row);
              recipeMap.set(rid, { ...r, id:rid, rows });
            });
            nextRecipes = Array.from(recipeMap.values()).map(normalizeRecipeSafe);
            stats.recipes.final = nextRecipes.length;

            const baseMenus = lsRead(LS_KEYS.menus, []);
            const menuMap = new Map();
            (Array.isArray(baseMenus) ? baseMenus : []).forEach(m=>{
              if(m && m.id) menuMap.set(String(m.id), normalizeMenuBackup(m));
            });
            incomingMenus.forEach(m=>{
              if(!m) return;
              const mid = String(m.id || uid('menu'));
              if(menuMap.has(mid)) stats.menus.updated += 1;
              else stats.menus.added += 1;
              const lines = m.lines.map(line => line.kind === 'ingredient' && remap.has(line.sourceId)
                ? { ...line, sourceId:remap.get(line.sourceId) } : line);
              menuMap.set(mid, { ...m, id:mid, lines });
            });
            nextMenus = Array.from(menuMap.values()).map(normalizeMenuBackup).filter(Boolean);
            stats.menus.final = nextMenus.length;
          }
          else{
            nextIngredients = incoming.slice();
            nextRecipes = incomingRecipes.map(normalizeRecipeSafe);
            nextMenus = incomingMenus.map(normalizeMenuBackup).filter(Boolean);
            stats.ingredients.added = nextIngredients.length;
            stats.recipes.added = nextRecipes.length;
            stats.menus.added = nextMenus.length;
            stats.ingredients.final = nextIngredients.length;
            stats.recipes.final = nextRecipes.length;
            stats.menus.final = nextMenus.length;
          }

          // v18.1.10 : les catégories sont écrites d'abord (ajout ou mise à jour annoncée, jamais de retrait),
          // puis les trois bibliothèques. Si celles-ci échouent, les catégories reprennent leur valeur d'avant.
          const categoryWrite = categoryPlan ? categories.commitBackupPlan(categoryPlan) : null;
          if(categoryWrite && !categoryWrite.ok){
            return { ok:false, error:'Import non appliqué : les catégories personnalisées n’ont pas pu être enregistrées dans ce navigateur. Rien n’a été écrit.', report:validation };
          }
          const menuCategoryWrite = menuCategoryPlan ? menuCategories.commitBackupPlan(menuCategoryPlan) : null;
          if(menuCategoryWrite && !menuCategoryWrite.ok){
            const undone = categoryWrite ? categoryWrite.undo() : true;
            return { ok:false, error:'Import non appliqué : les catégories de menu n’ont pas pu être enregistrées dans ce navigateur.' + (undone ? ' Rien n’a été écrit.' : ' Les catégories personnalisées ajoutées par cet import n’ont pas pu être retirées.'), report:validation };
          }
          const commit = commitStorageSnapshot({ ingredients:nextIngredients, recipes:nextRecipes, menus:nextMenus }, { replaceUnreadable });
          if(!commit.ok){
            const undoneMenu = menuCategoryWrite ? menuCategoryWrite.undo() : true;
            const undone = (categoryWrite ? categoryWrite.undo() : true) && undoneMenu;
            return { ok:false, error:commit.error + (undone ? '' : ' Les catégories personnalisées ajoutées par cet import n’ont pas pu être retirées.'), report:validation };
          }
          const categoryNotes = categoryPlan ? categories.reportBackupPlan(categoryPlan) : { warnings:[], info:[] };
          const menuCategoryNotes = menuCategoryPlan ? menuCategories.reportBackupPlan(menuCategoryPlan) : { warnings:[], info:[] };
          if(categoryWrite && categoryWrite.written){
            try{ categories.announceCategories(); }catch(_){ }
          }

          return {
            ok:true,
            counts:{
              ingredients: incoming.length,
              recipes: incomingRecipes.length,
              menus: incomingMenus.length
            },
            report:{
              ok:true,
              warnings:validation.warnings.concat(categoryNotes.warnings, menuCategoryNotes.warnings),
              info:validation.info.concat(categoryNotes.info, menuCategoryNotes.info),
              stats,
              categories:categoryPlan ? {
                applied:categoryPlan.applicable, added:categoryPlan.added.length, overwritten:categoryPlan.overwritten.length,
                kept:categoryPlan.kept.length, remapped:categoryPlan.remapped.length, missing:categoryPlan.missing.map(m => m.id)
              } : null,
              menuCategories:menuCategoryPlan ? {
                applied:menuCategoryPlan.applicable, added:menuCategoryPlan.added.length, overwritten:menuCategoryPlan.overwritten.length, kept:menuCategoryPlan.kept.length
              } : null
            }
          };
        }
      };
  ns.store = Object.assign({}, ns.store || {}, {
    NutriStorage, normalizeIngredient, lsRead, lsWrite, syncLegacyIngredientCache, getIngredientStoreSnapshot, setIngredientStoreSnapshot, getRecipeStoreSnapshot, setRecipeStoreSnapshot, upsertIngredientInStore
  });
  try{ window.getIngredientStoreSnapshot = getIngredientStoreSnapshot; }catch(_){ }
  try{ window.setIngredientStoreSnapshot = setIngredientStoreSnapshot; }catch(_){ }
})();

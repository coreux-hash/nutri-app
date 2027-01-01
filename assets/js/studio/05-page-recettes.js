/* NutriApp v19.1.0 — Studio / page Recettes.
   Présentation : maquette v1.8 (01-rendu.js). Données et actions : application (stockage, totaux, catégories et
   couleurs, lignes mises à l'échelle, création, duplication, suppression, photo, conversion en ingrédient, partage,
   sélection « Suivi »). Aucune règle métier n'est écrite ici. */
(function(){
  'use strict';
  const S = window.NutriStudio, R = window.NutriStudioRender, AD = window.NutriStudioAdapt;
  const ns = window.NutriRecipes;
  if(!S || !R || !AD || !ns || !ns.store || !ns.actions) return;
  const { root, main, dlg, pack, say } = S;
  const $ = S.$;
  const actions = ns.actions;
  const totalsOf = (ns.domain && ns.domain.computeRecipeTotalsFromRows) || window.computeRecipeTotalsFromRows;
  if(typeof ns.store.getRuntimeRecipes !== 'function' || typeof totalsOf !== 'function' || typeof actions.describeRecipeRow !== 'function') return;

  const state = { layout:0, q:'', cat:'', sort:AD.DEFAULT_SORT };
  const flipped = new Set();
  let cards = [];
  let byId = new Map();
  let rowsById = new Map();
  let categories = [];
  let recordId = '';
  let recordBack = false; // v19.3.0 — fiche ouverte depuis la fiche d'un menu : son bouton du bas dit « Retour »
  let portion = 1;
  let returnTo = null; // fiche recette à rouvrir quand la fiche d'un ingrédient ouverte depuis une ligne se referme par « Retour »

  const shown = () => S.getActivePage() === 'recipes';
  const keyOf = id => 'r:' + id;
  const mine = key => String(key || '').startsWith('r:');
  const named = row => !!(String(row && row.ingredientId || '').trim() || String(row && row.ingredientName || '').trim());

  /* ----- lecture de l'application ----- */
  function build(){
    const source = (ns.store.getRuntimeRecipes() || []).filter(r => r && r.id);
    const domain = window.CategoryDomain || {};
    const data = window.NutriAppData || {};
    const knownIds = typeof data.ingredientIds === 'function' ? data.ingredientIds() : undefined;
    const selection = typeof actions.readSuiviExport === 'function' ? actions.readSuiviExport() : null;
    rowsById = new Map();
    cards = source.map(recipe => {
      const rows = (Array.isArray(recipe.rows) ? recipe.rows : []).filter(named);
      const catId = String(recipe.categoryId || recipe.category || recipe.cat || 'autre').trim() || 'autre';
      const missing = typeof data.missingRecipeRows === 'function' ? data.missingRecipeRows(recipe, knownIds) : [];
      const card = AD.toRecipeCard(recipe, {
        theme:typeof domain.getRecipeCategoryTheme === 'function' ? domain.getRecipeCategoryTheme(catId) : null,
        categoryLabel:(typeof domain.labelForCategoryId === 'function' ? domain.labelForCategoryId(catId) : '') || 'Autre',
        totals:totalsOf(Array.isArray(recipe.rows) ? recipe.rows : []),
        missing:missing.map(row => String(row.ingredientName || row.ingredientId || 'Ligne sans source')),
        suivi:selection === null || selection.includes(String(recipe.id))
      });
      // Verso : quantité pour une part, dans l'unité saisie (décision du propriétaire, 27 décembre 2026).
      card.lines = rows.map(row => actions.describeRecipeRow(row, 1 / card.parts));
      rowsById.set(card.id, rows);
      return card;
    });
    byId = new Map(cards.map(card => [card.id, card]));
    categories = AD.recipeCategoriesOf(cards);
    if(state.cat && state.cat !== AD.NO_PHOTO && !categories.some(c => c.key === state.cat)) state.cat = '';
    [...flipped].forEach(key => { if(!byId.has(key.slice(2))) flipped.delete(key); });
    [...pack].forEach(key => { if(mine(key) && !byId.has(key.slice(2))) pack.delete(key); });
    return source;
  }
  function catIndex(){
    if(state.cat === AD.NO_PHOTO) return categories.length + 1;
    const index = categories.findIndex(c => c.key === state.cat);
    return index < 0 ? 0 : index + 1;
  }

  /* ----- rendu ----- */
  function paintPage(){
    main.innerHTML = R.recipePage({ layout:state.layout, q:state.q, catIndex:catIndex(), sort:state.sort, categories, pick:!!S.packPicking, menuPick:S.menuPick && S.menuPickText ? S.menuPickText() : '' }, AD.SORTS);
    paintNotices();
  }
  function paintCategories(){
    const select = $('#group');
    if(select) select.innerHTML = R.opts(['Toutes catégories', ...categories.map(c => c.label), 'Sans photo'], catIndex());
  }
  function paintList(source){
    const visible = AD.filterSortRecipes(cards, state);
    const book = $('.book'), count = $('#found');
    if(count) count.textContent = R.recipeCountText(visible.length, cards.length);
    if(book){
      book.innerHTML = visible.map(card => R.tile(card, { flipped:flipped.has(keyOf(card.id)), inPack:pack.has(keyOf(card.id)), choose:S.menuPick ? S.menuPick.r.has(String(card.id)) : undefined })).join('')
        || (cards.length ? R.recipeEmptyFiltered() : R.recipeEmptyLibrary());
    }
    S.paintBar(); // v19.9.0
    return publish(source || cards, visible);
  }
  // Mêmes états publiés que l'ancienne liste (features/recipes/04-filter-list-view.js, renderRecipeList).
  function publish(source, visible){
    const raw = { query:state.q.trim().toLowerCase(), filter:state.cat || 'all', sort:state.sort === AD.DEFAULT_SORT ? 'name' : String(state.sort) };
    const appState = window.NutriAppState;
    const filterState = appState ? appState.getFilterState('recipes', raw) : { type:'recipes', active:!!(raw.query || raw.filter !== 'all'), criteria:raw };
    const libraryState = appState
      ? appState.getLibraryState('recipes', source, visible, filterState)
      : { totalCount:source.length, visibleCount:visible.length, storageEmpty:source.length === 0, filteredEmpty:source.length > 0 && visible.length === 0 };
    appState?.publishFilterState?.('recipes', filterState);
    appState?.publishLibraryState?.('recipes', libraryState);
    const countEl = document.getElementById('recipeCount');
    if(countEl){
      countEl.textContent = libraryState.visibleCount === libraryState.totalCount ? String(libraryState.totalCount) : libraryState.visibleCount + ' / ' + libraryState.totalCount;
      countEl.dataset.visibleCount = String(libraryState.visibleCount);
    }
    return libraryState;
  }
  function refreshRecord(){
    if(dlg.open && dlg.classList.contains('record') && recordId && S.recordOwner() === 'r'){
      if(byId.has(recordId)) openRecord(recordId); else S.closeDialog();
    }
  }
  function refresh(){
    const source = build();
    if(!shown()){ refreshRecord(); return publish(source, AD.filterSortRecipes(cards, state)); }
    if(!$('.book')) paintPage(); else paintCategories();
    S.paintTopbar();
    const result = paintList(source);
    refreshRecord();
    return result;
  }
  function repaint(){ build(); paintPage(); return paintList(); }
  function reset(){ state.q = ''; state.cat = ''; state.sort = AD.DEFAULT_SORT; }

  /* Avertissements de stockage : l'application les pose devant l'ancienne liste (#recipeList). On en reprend le texte. */
  const NOTICE_IDS = ['libraryUnreadable_recettes', 'libraryRejected_recettes', 'imageStoreNotice_recipeList'];
  function paintNotices(){
    const box = $('#notices');
    if(!box || !shown()) return;
    box.innerHTML = NOTICE_IDS.map(id => document.getElementById(id)).filter(node => node && node.textContent.trim())
      .map(node => '<div class="warn" role="alert">' + R.E(node.textContent) + '</div>').join('');
  }
  const legacyPage = document.getElementById('pageRecipes');
  if(legacyPage && typeof MutationObserver === 'function'){
    new MutationObserver(paintNotices).observe(legacyPage, { childList:true, subtree:true, characterData:true });
  }

  /* ----- carte ----- */
  function flipCard(key, on){
    S.flip(key, on, flipped, () => { const card = byId.get(key.slice(2)); return card ? R.recipeVerso(card) : ''; });
  }
  function showCard(id){
    flipped.add(keyOf(id));
    paintList();
    const node = S.cardNode(keyOf(id));
    S.bringCard(keyOf(id));
    node?.querySelector('.vbody')?.focus({ preventScroll:true });
  }

  /* v19.9.2, retour du propriétaire (1er janvier 2027) : enregistrer ne vide plus la recherche. Une carte modifiée revient au recto,
     prête à cocher. Si elle ne répond plus aux filtres, ils restent et la page le dit. Une carte neuve hors filtres les vide, pour être vue. */
  function reveal(id, edited){
    build();
    const seen = AD.filterSortRecipes(cards, state).some(card => String(card.id) === id), y = window.scrollY;
    if(!seen && !edited) reset();
    repaint();
    if(!byId.has(id)) return;
    if(!edited){ showCard(id); return; }
    flipped.delete(keyOf(id));
    paintList();
    if(!seen){ window.scrollTo(0, y); say('Enregistré. Cette carte ne répond plus à tes filtres.', 4000); return; }
    const node = S.cardNode(keyOf(id));
    S.bringCard(keyOf(id));
    (node?.querySelector('.pickbox input') || node?.querySelector('.front [data-a^="wflip"]'))?.focus({ preventScroll:true });
  }

  /* ----- fiche complète ----- */
  function linesFor(card){
    return (rowsById.get(card.id) || []).map(row => actions.describeRecipeRow(row, portion / card.parts));
  }
  function openRecord(id, focusAction){
    const card = byId.get(id);
    if(!card) return;
    if(recordId !== id) portion = 1;
    recordId = id;
    S.openDialog(R.recipeRecord(card, { portion, lines:linesFor(card), inPack:pack.has(keyOf(id)), back:recordBack }),
      { cls:'dialogwide record', owner:'r', cat:card.cat, deep:card.deep, onClose:() => { recordId = ''; portion = 1; recordBack = false; } });
    if(focusAction) dlg.querySelector('[data-a^="' + focusAction + '"]')?.focus();
  }
  function recordWarn(text){ const node = dlg.querySelector('.warn'); if(node) node.textContent = text || ''; }
  function paintServing(focusAction){
    const card = byId.get(recordId), box = dlg.querySelector('#serving');
    if(!card || !box) return;
    box.innerHTML = R.serving(card, { portion, lines:linesFor(card) });
    box.querySelector('[data-a="' + focusAction + '"]')?.focus();
  }
  // Ancienne fenêtre (partage, conversion) : fermer la fiche, ouvrir la fenêtre, rouvrir la fiche à la même quantité.
  function legacyFromRecord(overlayId, open, focusAction, failure){
    const id = recordId, amount = portion;
    const done = typeof open === 'function' && S.aroundLegacy(overlayId, () => open(id), () => {
      if(!shown() || !byId.has(id)) return;
      recordId = id;
      portion = amount;
      openRecord(id, focusAction);
    });
    if(!done) recordWarn(failure);
  }
  function reopen(id, amount, focusAction){
    build();
    if(!shown() || !byId.has(id)) return;
    recordId = id;
    portion = amount;
    openRecord(id, focusAction);
  }
  dlg.addEventListener('close', () => { returnTo = null; });

  /* ----- actions ----- */
  S.handlers.push({
    pre(event){
      const button = event.target.closest('button');
      // « Retour » dans la fiche d'un ingrédient ouverte depuis une ligne : on revient à la fiche de la recette.
      if(returnTo && button && button.dataset.a === 'zback'){
        const back = returnTo;
        returnTo = null;
        if(byId.has(back.id)){
          recordId = back.id;
          portion = back.portion;
          openRecord(back.id, 'zlink:i:' + back.ingredientId);
          return true;
        }
        return false;
      }
      const rear = event.target.closest('.face.back');
      if(rear && !button && mine(rear.closest('.flipcard').dataset.key)){ flipCard(rear.closest('.flipcard').dataset.key, false); return true; }
      return false;
    },
    action(a, button){
      const id = a.id, key = a.key;
      if(a.name === 'xview' || a.name === 'xclear'){ if(!shown()) return false; }
      else if(['zprint', 'zminus', 'zplus', 'zoriginal'].includes(a.name)){ if(!recordId || S.recordOwner() !== 'r') return false; }
      else if(a.name === 'zlink'){ if(!recordId || a.kind !== 'i' || S.recordOwner() !== 'r') return false; }
      else if(a.kind !== 'r') return false;
      switch(a.name){
        case 'wflip': flipCard(key, !flipped.has(key)); return true;
        case 'wedit': actions.openRecipeEditor(id); return true;
        case 'wcopy': {
          const before = new Set(byId.keys());
          if(actions.duplicateRecipe(id) !== true) return true;
          build();
          const created = [...byId.keys()].find(other => !before.has(other));
          say('Copie créée');
          if(created) reveal(created, false); else repaint();
          return true;
        }
        case 'wdel':
          if(actions.deleteRecipe(id) !== true) return true;
          flipped.delete(key);
          pack.delete(key);
          say('Carte supprimée');
          refresh();
          return true;
        case 'wpk':
          S.togglePack(key);
          paintList();
          S.cardNode(key)?.querySelector('.front .tools .icon')?.focus({ preventScroll:true });
          return true;
        case 'zfull': openRecord(id); return true;
        case 'zshare':
          S.togglePack(key);
          button.innerHTML = R.I('box') + (pack.has(key) ? 'Retirer du paquet' : 'Ajouter au paquet');
          paintList();
          return true;
        case 'zprint': window.print(); return true;
        case 'zminus': portion = AD.stepPortion(portion, -1); paintServing('zminus'); return true;
        case 'zplus': portion = AD.stepPortion(portion, 1); paintServing('zplus'); return true;
        case 'zoriginal': portion = AD.stepPortion(portion, 0); paintServing('zoriginal'); return true;
        case 'zlink': {
          const page = S.pages.ingredients;
          if(!page || typeof page.openRecord !== 'function') return true;
          const from = { id:recordId, portion, ingredientId:id };
          page.openRecord(id, true);
          // La fiche de la recette a été remplacée sans fermeture : on garde de quoi y revenir.
          returnTo = dlg.open ? from : null;
          recordId = '';
          return true;
        }
        // v19.2.0 — la photo se pose et se retire dans la fenêtre de la recette (maquette) ; la fiche revient ensuite.
        case 'zphoto': {
          if(!S.editor) return true;
          const amount = portion;
          S.closeDialog();
          S.editor.openRecipe(id, { focus:'#file', after:() => reopen(id, amount, 'zphoto') });
          return true;
        }
        // Conversion à la manière de la maquette : fenêtre de l'ingrédient préremplie par l'application.
        case 'zconvert': {
          const source = S.editor && typeof actions.recipeConversionDraft === 'function' ? actions.recipeConversionDraft(id) : null;
          if(!source){ recordWarn('Conversion impossible : poids exploitable manquant.'); return true; }
          const amount = portion;
          S.closeDialog();
          S.editor.openIngredient(source, { fresh:true, after:() => reopen(id, amount, 'zconvert') });
          return true;
        }
        case 'zshareold': {
          const open = window.NutriAppExchange && window.NutriAppExchange.openShareComposer;
          legacyFromRecord('exchangeShareOverlay', typeof open === 'function' ? rid => open('recipe', rid) : null, 'zshareold', 'Partage indisponible.');
          return true;
        }
        case 'zsuivi': {
          const card = byId.get(id);
          if(!card || typeof actions.writeSuiviExport !== 'function') return true;
          actions.writeSuiviExport(id, !card.suivi, cards.map(c => c.id));
          const selection = actions.readSuiviExport();
          cards.forEach(c => { c.suivi = selection === null || selection.includes(c.id); });
          button.textContent = R.suiviLabel(card);
          button.classList.toggle('on', card.suivi);
          button.setAttribute('aria-pressed', String(card.suivi));
          return true;
        }
        case 'zmodify': S.closeDialog(); actions.openRecipeEditor(id); return true;
        case 'xview': state.layout = Number(a.kind) ? 1 : 0; repaint(); root.querySelector('[data-a="xview:' + state.layout + '"]')?.focus(); return true;
        case 'xnew': {
          // Même effet que l'ancien bouton + (ui/recipes/02-safe-ui-modules.js) : éditeur vide.
          const editor = window.NutriApp && window.NutriApp.ui && window.NutriApp.ui.recipeEditor;
          if(editor && typeof editor.create === 'function') editor.create();
          else document.getElementById('btnOpenCreateRecipe')?.click();
          return true;
        }
        case 'xclear': reset(); repaint(); S.focusSearch(); return true;
      }
      return false;
    }
  });
  // v19.3.0 — la page Menus porte les mêmes identifiants (#find, #group, #booksort) : chaque page ne répond que pour elle.
  root.addEventListener('input', event => {
    if(shown() && event.target.id === 'find'){ state.q = event.target.value; paintList(); }
  });
  root.addEventListener('change', event => {
    const t = event.target;
    if(!shown()) return;
    if(t.id === 'group'){
      const index = Number(t.value);
      state.cat = index === 0 ? '' : (index === categories.length + 1 ? AD.NO_PHOTO : categories[index - 1].key);
      paintList();
    }else if(t.id === 'booksort'){ state.sort = Number(t.value); paintList(); }
  });
  root.addEventListener('keydown', event => {
    const vbody = event.target.closest?.('.vbody');
    if(vbody && (event.key === 'Enter' || event.key === ' ') && event.target === vbody && mine(vbody.closest('.flipcard').dataset.key)){
      event.preventDefault();
      flipCard(vbody.closest('.flipcard').dataset.key, false);
      return;
    }
    if(event.key === 'Escape' && !dlg.open){
      const node = event.target.closest?.('.flipcard.flipped');
      if(node && mine(node.dataset.key)) flipCard(node.dataset.key, false);
    }
  });

  /* ----- branchement ----- */
  S.resolvers.r = key => byId.get(String(key).slice(2)) || null;
  S.lists.r = () => cards; // v19.3.0 — bibliothèque de l'Atelier de menu
  S.packListeners.push(() => { if(shown()) paintList(); });
  ns.view = { active:true, refresh };
  // L'ancienne liste a pu être remplie avant l'enregistrement de la vue : elle n'est plus dessinée.
  const legacyList = document.getElementById('recipeList');
  if(legacyList) legacyList.innerHTML = '';
  S.registerPage('recipes', { show(){ repaint(); }, openRecord(id, back){ build(); if(!byId.has(id)) return; recordBack = !!back; openRecord(id); }, showCard(id, edited){ reveal(String(id), !!edited); } });
  refresh();
})();

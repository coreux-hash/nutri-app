/* NutriApp v19.0.0 — Studio / page Ingrédients.
   Présentation : maquette v1.8 (01-rendu.js). Données et actions : application (stockage, usages, couleurs de
   catégorie, création, duplication, suppression, photo, partage). Aucune règle métier n'est écrite ici. */
(function(){
  'use strict';
  const S = window.NutriStudio, R = window.NutriStudioRender, AD = window.NutriStudioAdapt;
  const ns = window.NutriIngredients;
  if(!S || !R || !AD || !ns || !ns.store || !ns.ui) return;
  const { root, main, dlg, pack, say } = S;
  const $ = S.$;
  const actions = ns.actions || {};

  const state = { layout:0, q:'', cat:'', sort:AD.DEFAULT_SORT, use:0 };
  const flipped = new Set();
  let cards = [];
  let byId = new Map();
  let categories = [];
  let painted = false;
  let recordId = '';
  let recordBack = false;

  const bridge = () => window.NutriRecipeLibraryBridge || null;
  const composing = () => { const b = bridge(); return !!(b && typeof b.isActive === 'function' && b.isActive()); };
  const picked = id => { const b = bridge(); return !!(b && typeof b.isIngredientSelected === 'function' && b.isIngredientSelected(id)); };
  const keyOf = id => 'i:' + id;

  /* ----- lecture de l'application ----- */
  function build(){
    const source = (ns.store.getIngredientStoreSnapshot() || []).filter(it => it && it.id);
    const usageIndex = ns.store.buildIngredientUsageIndex(ns.store.getRecipeStoreSnapshot());
    let links = null;
    try{ links = window.NutriArchive ? window.NutriArchive.computeUsage() : null; }catch(_){ links = null; }
    const labelById = (ns.domain && ns.domain.ING_CAT_LABEL_BY_ID) || {};
    const normalizeCategory = ns.domain && typeof ns.domain.normalizeCategory === 'function' ? ns.domain.normalizeCategory : null;
    const getCardTone = typeof ns.ui.getCardTone === 'function' ? ns.ui.getCardTone : () => AD.DEFAULT_TONE;
    cards = source.map(ing => {
      const catId = ing.categoryId || (normalizeCategory ? normalizeCategory(ing.categoryLabel || ing.category || '').id : '');
      const link = links ? links.get(String(ing.id)) : null;
      return AD.toCard(ing, {
        tone:getCardTone(catId),
        usage:ns.store.getIngredientUsageMeta(ing, usageIndex),
        menus:link && !link.unavailable ? link.menus : 0,
        categoryLabel:(catId ? labelById[catId] : ing.category) || '—'
      });
    });
    byId = new Map(cards.map(card => [card.id, card]));
    categories = AD.categoriesOf(cards);
    if(state.cat && state.cat !== AD.NO_PHOTO && !categories.some(c => c.key === state.cat)) state.cat = '';
    [...flipped].forEach(key => { if(!byId.has(key.slice(2))) flipped.delete(key); });
    [...pack].forEach(key => { if(key.startsWith('i:') && !byId.has(key.slice(2))) pack.delete(key); });
    return source;
  }
  function catIndex(){
    if(state.cat === AD.NO_PHOTO) return categories.length + 1;
    const index = categories.findIndex(c => c.key === state.cat);
    return index < 0 ? 0 : index + 1;
  }

  /* ----- rendu ----- */
  function paintPage(){
    main.innerHTML = R.page({ layout:state.layout, q:state.q, catIndex:catIndex(), sort:state.sort, use:state.use, categories, compose:composing(), pick:!!S.packPicking, menuPick:S.menuPick && S.menuPickText ? S.menuPickText() : '' }, AD.USAGE_CHOICES, AD.SORTS);
    painted = true;
    paintNotices();
  }
  function paintCategories(){
    const select = $('#cat');
    if(select) select.innerHTML = R.opts(['Toutes catégories', ...categories.map(c => c.label), 'Sans photo'], catIndex());
  }
  function paintList(source){
    const total = cards.length;
    const visible = AD.filterSort(cards, state);
    const compose = composing();
    const grid = $('#grid'), count = $('#num');
    if(count) count.textContent = R.countText(visible.length, total);
    if(grid){
      grid.classList.toggle('choosing', compose);
      grid.innerHTML = visible.map(card => R.card(card, {
        flipped:flipped.has(keyOf(card.id)), inPack:pack.has(keyOf(card.id)), compose, picked:compose && picked(card.id),
        choose:S.menuPick && !compose ? S.menuPick.i.has(String(card.id)) : undefined // v19.5.0 : choix pour un moment du menu
      })).join('') || (total ? R.emptyFiltered() : R.emptyLibrary());
      fitVersos();
    }
    S.paintBar(); // v19.9.0
    return publish(source || cards, visible);
  }
  // Mêmes états publiés que l'ancienne grille (02-cards-filters-manual.js, applyIngredientFilters).
  function publish(source, visible){
    const criteria = { q:state.q.trim(), cat:state.cat, usageStars:state.use ? String(state.use) : '' };
    const appState = window.NutriAppState;
    const filterState = appState ? appState.getFilterState('ingredients', criteria) : { type:'ingredients', active:AD.isFiltered(state), criteria };
    const libraryState = appState
      ? appState.getLibraryState('ingredients', source, visible, filterState)
      : { totalCount:source.length, visibleCount:visible.length, storageEmpty:source.length === 0, filteredEmpty:source.length > 0 && visible.length === 0 };
    appState?.publishFilterState?.('ingredients', filterState);
    appState?.publishLibraryState?.('ingredients', libraryState);
    const countEl = document.getElementById('ingCount');
    if(countEl){
      countEl.textContent = libraryState.visibleCount === libraryState.totalCount ? String(libraryState.totalCount) : libraryState.visibleCount + ' / ' + libraryState.totalCount;
      countEl.dataset.visibleCount = String(libraryState.visibleCount);
    }
    return libraryState;
  }
  const shown = () => S.getActivePage() === 'ingredients';
  function refreshRecord(){
    if(dlg.open && dlg.classList.contains('record') && recordId && S.recordOwner() === 'i'){
      if(byId.has(recordId)) openRecord(recordId, '', recordBack); else S.closeDialog();
    }
  }
  function refresh(){
    const source = build();
    // v19.1.0 — une autre page occupe l'écran : états publiés et fiche tenus à jour, rien n'est dessiné.
    if(!shown()){ refreshRecord(); return publish(source, AD.filterSort(cards, state)); }
    if(!painted || !$('#grid')) paintPage(); else paintCategories();
    S.paintTopbar();
    const result = paintList(source);
    refreshRecord();
    return result;
  }
  function repaint(){ build(); paintPage(); return paintList(); }
  function reset(){ state.q = ''; state.cat = ''; state.sort = AD.DEFAULT_SORT; state.use = 0; }

  /* Avertissements de stockage : l'application les pose devant l'ancienne grille (#ingGrid). On en reprend le texte. */
  const NOTICE_IDS = ['libraryUnreadable_ingredients', 'libraryRejected_ingredients', 'imageStoreNotice_ingGrid'];
  function paintNotices(){
    const box = $('#notices');
    if(!box) return;
    box.innerHTML = NOTICE_IDS.map(id => document.getElementById(id)).filter(node => node && node.textContent.trim())
      .map(node => '<div class="warn" role="alert">' + R.E(node.textContent) + '</div>').join('');
  }
  const legacyPage = document.getElementById('pageIngredients');
  if(legacyPage && typeof MutationObserver === 'function'){
    new MutationObserver(paintNotices).observe(legacyPage, { childList:true, subtree:true, characterData:true });
  }

  /* v19.0.3 — verso : la note prend 3 lignes au plus, moins si la place manque, et disparaît plutôt que de faire
     défiler le verso. Même règle dans qa/studio-amendements.js, appliquée à la maquette pendant la mesure. */
  function fitVerso(node){
    const body = node && node.querySelector('.back .vbody'), box = body && body.querySelector('.vnote'), text = box && box.querySelector('b');
    if(!text) return;
    let lines = 3;
    box.hidden = false;
    text.style.webkitLineClamp = String(lines);
    while(lines > 0 && body.scrollHeight - body.clientHeight > 1){
      lines -= 1;
      if(lines) text.style.webkitLineClamp = String(lines); else box.hidden = true;
    }
  }
  function fitVersos(){ root.querySelectorAll('.flipcard.flipped').forEach(fitVerso); }
  window.addEventListener('resize', fitVersos);

  /* ----- carte : retournement (maquette v1.5, flipCard) ----- */
  const cardNode = S.cardNode;
  const mine = key => String(key || '').startsWith('i:');
  function flipCard(key, on){
    S.flip(key, on, flipped, () => { const card = byId.get(key.slice(2)); return card ? R.verso(card) : ''; }, fitVerso);
  }
  function showCard(id){
    flipped.add(keyOf(id));
    paintList();
    const node = cardNode(keyOf(id));
    S.bringCard(keyOf(id));
    node?.querySelector('.vbody')?.focus({ preventScroll:true });
  }
  /* v19.9.2, retour du propriétaire (1er janvier 2027) : enregistrer ne vide plus la recherche. Une carte modifiée revient au recto,
     prête à cocher. Si elle ne répond plus aux filtres, ils restent et la page le dit. Une carte neuve hors filtres les vide, pour être vue. */
  function reveal(id, edited){
    build();
    const seen = AD.filterSort(cards, state).some(card => String(card.id) === id), y = window.scrollY;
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
  function syncPick(id){
    const node = cardNode(keyOf(id));
    const input = node && node.querySelector('[data-pick]');
    if(input) input.checked = picked(id);
  }

  /* ----- fiche complète ----- */
  function readLinks(key){
    const raw = localStorage.getItem(key);
    const list = raw === null ? [] : JSON.parse(raw);
    if(!Array.isArray(list)) throw new Error('Bibliothèque illisible');
    return list;
  }
  function usesOf(id){
    try{
      return AD.directUses(id, ns.store.getIngredientStoreSnapshot(), readLinks('nutriapp.recipes.v2'), readLinks('nutriapp.meals.v2'));
    }catch(_){ return null; }
  }
  // back : la fiche a été ouverte depuis une autre fiche (ligne d'une recette) ; son bouton du bas dit « Retour ».
  function openRecord(id, focusAction, back){
    const card = byId.get(id);
    if(!card) return;
    recordId = id;
    recordBack = !!back;
    S.openDialog(R.record(card, { uses:usesOf(id), inPack:pack.has(keyOf(id)), back:recordBack }), { cls:'dialogwide record', owner:'i', cat:card.cat, deep:card.deep, onClose:() => { recordId = ''; recordBack = false; } });
    if(focusAction) dlg.querySelector('[data-a^="' + focusAction + '"]')?.focus();
  }
  function recordWarn(text){ const node = dlg.querySelector('.warn'); if(node) node.textContent = text || ''; }
  // La fiche est dans la couche supérieure du navigateur : une ancienne fenêtre ne peut pas passer devant.
  // Décision du propriétaire (27 décembre 2026) : fermer la fiche, ouvrir le partage, rouvrir la fiche.
  function shareFromRecord(id){
    const open = window.NutriAppExchange && window.NutriAppExchange.openShareComposer;
    const page = S.getActivePage(), back = recordBack;
    const done = typeof open === 'function' && S.aroundLegacy('exchangeShareOverlay', () => open('ingredient', id),
      () => { if(S.getActivePage() === page && byId.has(id)) openRecord(id, 'zshareold', back); });
    if(!done) recordWarn('Partage indisponible.');
  }

  /* ----- actions ----- */
  S.handlers.push({
    pre(event){
      if(event.target.closest('.flipcard.rotating')) return true;
      // Mode de choix (retour du propriétaire, 28 décembre 2026) : la carte se retourne comme d'habitude, la case du recto coche.
      if(shown() && composing() && event.target.closest('.pickbox')) return true; // la case gère son propre changement
      const back = event.target.closest('.face.back');
      if(back && !event.target.closest('button') && mine(back.closest('.flipcard').dataset.key)){ flipCard(back.closest('.flipcard').dataset.key, false); return true; }
      return false;
    },
    action(a, button){
      const id = a.id, key = a.key;
      // v19.1.0 — chaque page ne traite que ses cartes : actions de page si la page est à l'écran, « Imprimer » si
      // la fiche ouverte est celle d'un ingrédient, le reste si la clé désigne un ingrédient.
      if(a.name === 'xview' || a.name === 'reset' || a.name === 'composeback'){ if(!shown()) return false; }
      else if(a.name === 'zprint'){ if(!recordId || S.recordOwner() !== 'i') return false; }
      else if(a.kind !== 'i') return false;
      // En mode de choix, les boutons du verso sont grisés : on ne modifie rien pendant qu'on choisit.
      if(shown() && composing() && ['wedit', 'wcopy', 'wdel', 'zfull'].includes(a.name)) return true;
      switch(a.name){
        case 'wflip': flipCard(key, !flipped.has(key)); return true;
        case 'wedit': actions.editIngredientById(id); return true;
        case 'wcopy': {
          const before = new Set(byId.keys());
          if(!actions.duplicateIngredientById(id)) return true;
          build();
          const created = [...byId.keys()].find(other => !before.has(other));
          say('Copie créée');
          if(created) reveal(created, false); else repaint();
          return true;
        }
        case 'wdel': {
          const card = byId.get(id);
          if(!actions.deleteIngredientById(id, card && card.name)) return true;
          flipped.delete(key);
          pack.delete(key);
          say('Carte supprimée');
          refresh();
          return true;
        }
        case 'zfull': openRecord(id); return true;
        case 'pack':
          S.togglePack(key);
          paintList();
          cardNode(key)?.querySelector('.front .tools .icon')?.focus({ preventScroll:true });
          return true;
        case 'zshare':
          S.togglePack(key);
          button.innerHTML = R.I('box') + (pack.has(key) ? 'Retirer du paquet' : 'Ajouter au paquet');
          paintList();
          return true;
        case 'zprint': window.print(); return true;
        // v19.2.0 — la photo se pose et se retire dans la fenêtre de l'ingrédient (maquette) ; la fiche revient ensuite.
        case 'zphoto': {
          const back = recordBack, page = S.getActivePage();
          if(!S.editor) return true;
          S.closeDialog();
          S.editor.openIngredient({ id }, { focus:'#file', after:() => { build(); if(S.getActivePage() === page && byId.has(id)) openRecord(id, 'zphoto', back); } });
          return true;
        }
        case 'zshareold': shareFromRecord(id); return true;
        case 'zmodify': S.closeDialog(); actions.editIngredientById(id); return true;
        case 'xview': state.layout = Number(a.kind) ? 1 : 0; repaint(); root.querySelector('[data-a="xview:' + state.layout + '"]')?.focus(); return true;
        case 'xnew':
          // Même effet que l'ancien bouton + (01-create-modal-and-categories.js) : ouvrir, mode manuel.
          if(S.editor) S.editor.openIngredient({});
          else if(typeof ns.ui.openCreateModal === 'function'){ ns.ui.openCreateModal(); ns.ui.setCreateMode?.('manual'); }
          return true;
        case 'reset': reset(); repaint(); S.focusSearch(); return true;
        // v19.2.1 — le choix a pu être lancé depuis la fenêtre de recette du Studio : c'est elle qui se rouvre.
        case 'composeback': if(S.editor && S.editor.isParked()) S.editor.resume(); else bridge()?.returnToRecipeModal(); return true;
      }
      return false;
    }
  });
  root.addEventListener('input', event => {
    if(event.target.id === 'query'){ state.q = event.target.value; paintList(); }
  });
  root.addEventListener('change', event => {
    const t = event.target;
    if(t.id === 'cat'){
      const index = Number(t.value);
      state.cat = index === 0 ? '' : (index === categories.length + 1 ? AD.NO_PHOTO : categories[index - 1].key);
      paintList();
    }else if(t.id === 'sort'){ state.sort = Number(t.value); paintList(); }
    else if(t.id === 'useChoice'){ state.use = Number(t.value); paintList(); }
    else if(t.dataset && t.dataset.pick !== undefined){
      const b = bridge();
      if(b && typeof b.setIngredientSelected === 'function') b.setIngredientSelected(t.dataset.pick, t.checked);
      syncPick(t.dataset.pick);
    }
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
  S.resolvers.i = key => byId.get(String(key).slice(2)) || null;
  S.lists.i = () => cards; // v19.3.0 — bibliothèque de l'Atelier de menu
  S.packListeners.push(() => { if(shown()) paintList(); });
  ns.view = { active:true, refresh };
  // L'ancienne grille a pu être remplie avant l'enregistrement de la vue : elle n'est plus dessinée.
  const legacyGrid = document.getElementById('ingGrid');
  if(legacyGrid) legacyGrid.innerHTML = '';
  S.registerPage('ingredients', { show(){ repaint(); }, openRecord(id, back){ build(); openRecord(id, '', back); },
    showCard(id, edited){ reveal(String(id), !!edited); } });
  refresh();
})();

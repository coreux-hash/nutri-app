/* NutriApp v19.3.0 — Studio / page Menus et Atelier.
   Présentation : maquette v1.8 (01-rendu.js). Données et actions : application (ui/menus/02-menus-studio.js : lecture
   du stockage, statut calculé, écriture, suppression, refus de stockage, export). Aucune règle métier n'est écrite ici.
   L'Atelier est une vue de la page Menus (décision du prompt, §5) : son brouillon vit en mémoire et rien n'est écrit
   avant « Enregistrer ». */
(function(){
  'use strict';
  const S = window.NutriStudio, R = window.NutriStudioRender, AD = window.NutriStudioAdapt;
  const NM = window.NutriMenus && window.NutriMenus.studio;
  if(!S || !R || !AD || !NM || typeof NM.persistMenu !== 'function') return;
  const { root, main, dlg, pack, say } = S;
  const $ = S.$;

  const state = { layout:0, q:'', filter:'', sort:0 };
  const flipped = new Set();
  let cards = [];
  let byId = new Map();
  let menus = new Map();
  let filters = [];
  let recordId = '';
  let returnTo = null;   // fiche du menu à rouvrir quand la fiche d'une recette ou d'un ingrédient se referme par « Retour »
  let bench = null;      // Atelier ouvert : { draft, origin, clean, lane, source, term, size, token, noteText, editing, open, fresh, bump }
  let pendingLeave = '';
  let dragKey = '';
  const models = (() => { try{ return NM.seeds(); }catch(_){ return []; } })();

  const shown = () => S.getActivePage() === 'menus';
  const keyOf = id => 'm:' + id;
  const mine = key => String(key || '').startsWith('m:');
  const mobile = matchMedia('(max-width:760px)');

  /* Panneau remontant du téléphone (maquette : dialog#tray). */
  const tray = document.createElement('dialog');
  tray.id = 'tray';
  tray.setAttribute('aria-label', 'Ajouter au menu');
  S.body.append(tray);
  window.NutriOverlayManager?.register({ id:'studioTray', element:() => tray, visible:element => element.open, close:element => element.close(), manageA11y:false });
  tray.addEventListener('close', () => {
    tray.innerHTML = '';
    if(bench){ bench.editing = -1; bench.noteText = ''; }
    window.NutriOverlayManager?.sync();
  });
  function closeTray(){ if(tray.open) tray.close(); }

  /* ----- lecture de l'application ----- */
  // Source d'une ligne liée : nom actuel, photo et teinte viennent des cartes déjà construites par les pages Recettes et Ingrédients.
  function resolve(line){
    if(line.kind === 'recipe'){
      const recipe = NM.findRecipe(line.sourceId);
      if(!recipe) return null;
      const card = S.cardByKey('r:' + recipe.id);
      // v19.4.7 : valeurs d'une part, lues sur la carte de recette (aucun calcul ici) ; absentes si un ingrédient de la recette manque.
      const nut = card && !(card.missing && card.missing.length) ? { kcal:card.kcal, p:card.p, carbs:card.carbs, fat:card.fat } : null;
      return { name:recipe.name, thumb:card ? card.thumb : '', absent:!NM.completeRecipe(line.sourceId), gone:false, nut };
    }
    const ingredient = NM.findIngredient(line.sourceId);
    if(!ingredient) return null;
    const card = S.cardByKey('i:' + ingredient.id);
    return { name:ingredient.name, thumb:card ? card.thumb : '', soft:card ? card.soft : '', absent:false, gone:false };
  }
  /* v19.6.1 : catégories de menu créées (nom et couleur), tenues par le domaine. Sans domaine, tout reste comme en v19.6.0. */
  const MC = () => (window.MenuCategoryDomain && typeof window.MenuCategoryDomain.colorOf === 'function') ? window.MenuCategoryDomain : null;
  const toneOf = category => { const domain = MC(); return domain ? domain.colorOf(category) : ''; };
  function build(){
    // Même ordre que l'ancienne bibliothèque (renderSavedMenuCards) : le plus récemment modifié d'abord.
    const list = (NM.read() || []).filter(menu => menu && menu.id).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    menus = new Map(list.map(menu => [String(menu.id), menu]));
    cards = list.map(menu => AD.toMenuCard(menu, { status:NM.status(menu), resolve, tone:toneOf(menu.category) }));
    byId = new Map(cards.map(card => [card.id, card]));
    filters = AD.menuFiltersOf(cards);
    if(state.filter && !filters.some(f => f.key === state.filter)) state.filter = '';
    [...flipped].forEach(key => { if(!byId.has(key.slice(2))) flipped.delete(key); });
    [...pack].forEach(key => { if(mine(key) && !byId.has(key.slice(2))) pack.delete(key); });
    return list;
  }
  const filterIndex = () => { const i = filters.findIndex(f => f.key === state.filter); return i < 0 ? 0 : i + 1; };

  /* ----- page ----- */
  function paintPage(){
    main.innerHTML = R.menuPage({ layout:state.layout, q:state.q, filterIndex:filterIndex(), sort:state.sort, filters, pick:!!S.packPicking }, AD.MENU_SORTS, models);
    // v19.9.0, décision du propriétaire (1er janvier 2027) : sur smartphone, l'inspiration passe sous la liste ; sans aucun menu, ouverte et au-dessus du message (v19.9.1).
    const ideas = $('.ideas');
    if(mobile.matches && ideas){ (cards.length ? $('.book') : $('.libbar')).after(ideas); ideas.open = !cards.length; }
    paintNotices();
  }
  function paintFilters(){
    const select = $('#group');
    if(select) select.innerHTML = R.opts(['Toutes catégories', ...filters.map(f => f.label)], filterIndex());
  }
  function paintList(source){
    const visible = AD.filterSortMenus(cards, state);
    const book = $('.book'), count = $('#found');
    if(count) count.textContent = R.menuCountText(visible.length, cards.length);
    if(book){
      book.innerHTML = visible.map(card => R.menuTile(card, { flipped:flipped.has(keyOf(card.id)), inPack:pack.has(keyOf(card.id)) })).join('')
        || (cards.length ? R.menuEmptyFiltered() : R.menuEmptyLibrary());
    }
    S.paintBar(); // v19.9.0
    return publish(source || [...menus.values()], visible);
  }
  // Mêmes états publiés que l'ancienne bibliothèque (ui/menus/02-menus-studio.js, filterLibrary).
  function publish(source, visible){
    const query = state.q.trim().toLowerCase();
    const raw = { query, modalQuery:'', category:state.filter.startsWith('c:') ? state.filter.slice(2).toLowerCase() : '', status:state.filter.startsWith('s:') ? state.filter.slice(2) : '', content:'' };
    const appState = window.NutriAppState;
    const filterState = appState ? appState.getFilterState('menus', raw) : { type:'menus', active:!!(raw.query || raw.category || raw.status), criteria:raw };
    const ids = new Set(visible.map(card => card.id));
    const libraryState = appState
      ? appState.getLibraryState('menus', source, source.filter(menu => ids.has(String(menu.id))), filterState)
      : { totalCount:source.length, visibleCount:visible.length, storageEmpty:source.length === 0, filteredEmpty:source.length > 0 && visible.length === 0 };
    appState?.publishFilterState?.('menus', filterState);
    appState?.publishLibraryState?.('menus', libraryState);
    const countEl = document.getElementById('menuCount');
    if(countEl){
      countEl.textContent = libraryState.visibleCount === libraryState.totalCount ? String(libraryState.totalCount) : libraryState.visibleCount + ' / ' + libraryState.totalCount;
      countEl.dataset.visibleCount = String(libraryState.visibleCount);
    }
    const emptyEl = document.getElementById('menusStorageEmpty');
    if(emptyEl) emptyEl.hidden = !libraryState.storageEmpty;
    return libraryState;
  }
  function refreshRecord(){
    if(dlg.open && dlg.classList.contains('record') && recordId && S.recordOwner() === 'm'){
      if(byId.has(recordId)) openRecord(recordId); else S.closeDialog();
    }
  }
  function refresh(){
    const source = build();
    if(!shown() || bench){
      if(shown() && bench){ paintLive(); paintSlots(); paintCatalog(); }
      refreshRecord();
      return publish(source, AD.filterSortMenus(cards, state));
    }
    if(!$('.book')) paintPage(); else paintFilters();
    S.paintTopbar();
    const result = paintList(source);
    refreshRecord();
    return result;
  }
  function repaint(){ const source = build(); paintPage(); return paintList(source); }
  function reset(){ state.q = ''; state.filter = ''; state.sort = 0; }

  /* Avertissements de stockage : l'application les pose devant l'ancienne grille (#menusLibraryGrid). On en reprend le texte. */
  const NOTICE_IDS = ['libraryUnreadable_menus', 'libraryRejected_menus'];
  function paintNotices(){
    const box = $('#notices');
    if(!box || !shown() || bench) return;
    box.innerHTML = NOTICE_IDS.map(id => document.getElementById(id)).filter(node => node && node.textContent.trim())
      .map(node => '<div class="warn" role="alert">' + R.E(node.textContent) + '</div>').join('');
  }
  const legacyPage = document.getElementById('pageMenus');
  if(legacyPage && typeof MutationObserver === 'function'){
    new MutationObserver(paintNotices).observe(legacyPage, { childList:true, subtree:false });
    const grid = document.getElementById('menusLibraryGrid');
    if(grid && grid.parentNode) new MutationObserver(paintNotices).observe(grid.parentNode, { childList:true, characterData:true, subtree:true });
  }

  /* ----- carte ----- */
  function flipCard(key, on){
    S.flip(key, on, flipped, () => { const card = byId.get(key.slice(2)); return card ? R.menuVerso(card) : ''; });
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
    const seen = AD.filterSortMenus(cards, state).some(card => String(card.id) === id), y = window.scrollY;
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
  function openRecord(id, focusAction){
    const card = byId.get(id);
    if(!card) return;
    recordId = id;
    S.openDialog(R.menuRecord(card, { inPack:pack.has(keyOf(id)) }), { cls:'dialogwide record', owner:'m', cat:card.cat, deep:card.deep, onClose:() => { recordId = ''; } });
    if(focusAction) dlg.querySelector('[data-a^="' + focusAction + '"]')?.focus();
  }
  function recordWarn(text){ const node = dlg.querySelector('.warn'); if(node) node.textContent = text || ''; }
  function notice(title, text){
    S.openDialog('<div class="between"><h2 id="heading">' + R.E(title) + '</h2>' + R.B('close', R.I('close'), 'icon', 'Fermer') + '</div><p>' + R.E(text) + '</p>' + R.B('close', 'Fermer', 'primary full'), { cls:'' });
  }
  // Une recette ou un ingrédient a pu être modifié depuis une fiche ouverte par « Voir » : à la fermeture de la fenêtre, les cartes
  // sont relues, et redessinées seulement si quelque chose a changé (nom, photo, statut), pour ne pas déplacer le focus sans raison.
  const signature = () => JSON.stringify(cards.map(c => [c.id, c.name, c.status, c.covers, c.rows.map(r => r.name)]));
  dlg.addEventListener('close', () => {
    returnTo = null;
    pendingLeave = '';
    if(!shown() || bench) return;
    const before = signature();
    build();
    if(signature() !== before){ paintFilters(); paintList(); }
  });

  /* ----- Atelier ----- */
  const laneKey = () => AD.MENU_LANES[bench.lane];
  const dirty = () => !!bench && (AD.menuDraftKey(bench.draft) !== bench.clean || !!String(bench.noteText || '').trim());
  function draftCard(){
    const d = bench.draft;
    const card = AD.toMenuCard({ id:'', title:d.title, category:d.category, tags:d.tags, objective:d.objective, prep:d.prep, lines:d.lines }, { status:NM.status({ lines:d.lines }), resolve, tone:toneOf(d.category) });
    card.title = d.title.trim();
    card.name = card.title || 'Menu sans titre'; // v19.5.0 : la carte vivante est la carte de menu, qui affiche name
    return card;
  }
  function openBench(draft, origin, touched){
    S.closeDialog();
    closeTray();
    bench = { draft, origin:origin || '', clean:touched ? '' : AD.menuDraftKey(draft), newcat:null, lane:0, source:'r', term:'', size:AD.CATALOG_PAGE, token:'', noteText:'', editing:-1, open:-1, fresh:-1, bump:false };
    paintBench(true);
  }
  // Liste de la catégorie : les cinq d'origine, les catégories créées, puis celle du menu si elle n'est dans aucune des deux.
  function fieldsModel(){
    const d = bench.draft, domain = MC();
    const made = domain ? domain.list().map(c => c.label).sort((a, b) => a.localeCompare(b, 'fr')) : [];
    const known = [...AD.MENU_CATEGORIES, ...made];
    const found = domain && d.category ? domain.find(d.category) : null;
    return { draft:d, categories:!d.category || known.includes(d.category) ? known : [...known, d.category], newcat:bench.newcat, customCategory:found ? found.label : '' };
  }
  function paintFields(focus){
    const node = $('#bench details .fields');
    if(!node) return;
    node.innerHTML = R.benchFields(fieldsModel());
    if(focus) $(focus)?.focus({ preventScroll:true });
  }
  function addMenuCategory(){
    const domain = MC(), form = bench.newcat;
    if(!domain || !form) return;
    const made = domain.create(form.name, form.color);
    if(made.error){
      benchWarn(made.error === 'empty' ? 'Indique le nom de la nouvelle catégorie.' : made.error === 'long' ? 'Nom trop long : ' + domain.MAX_LABEL + ' caractères au plus.'
        : 'Catégorie non créée : ce navigateur a refusé l’écriture.');
      $('#mcatname')?.focus({ preventScroll:true });
      return;
    }
    bench.draft.category = made.label;
    bench.newcat = null;
    paintFields('#bench [data-f="category"]');
    paintLive();
    benchWarn(made.exists ? 'Cette catégorie existe déjà : elle est sélectionnée.' : '');
  }
  function deleteMenuCategory(){
    const domain = MC(), found = domain && domain.find(bench.draft.category);
    if(!found) return;
    if(!confirm('Supprimer la catégorie « ' + found.label + ' » ?\n\nLes menus qui la portent gardent ce nom, avec la teinte neutre.')) return;
    if(!domain.remove(found.label)){ benchWarn('Suppression refusée : ce navigateur a refusé l’écriture.'); return; }
    paintFields('#bench [data-f="category"]');
    paintLive();
    benchWarn('');
  }
  function paintBench(focusName){
    const d = bench.draft;
    main.innerHTML = R.workshop(Object.assign({ isNew:!bench.origin }, fieldsModel()));
    S.paintTopbar();
    window.scrollTo(0, 0);
    if(focusName) $('#bench [data-f="title"]')?.focus({ preventScroll:true });
    bench.open = -1;
    paintLive();
    paintSlots();
    if(!mobile.matches) paintPanel();
  }
  function paintLive(){
    const host = $('#livecard');
    if(!host || !bench) return;
    host.innerHTML = R.liveCard(draftCard(), bench.bump, mobile.matches);
    bench.bump = false;
  }
  function paintSlots(){
    const host = $('#lanes');
    if(!host || !bench) return;
    const keep = root.activeElement && root.activeElement.dataset ? root.activeElement.dataset.a : '';
    host.innerHTML = R.slots(draftCard().rows, { lane:bench.lane, open:bench.open, fresh:bench.fresh });
    bench.fresh = -1;
    if(keep) [...main.querySelectorAll('[data-a]')].find(node => node.dataset.a === keep)?.focus();
  }
  function paintPanel(){
    if(!bench) return;
    const inTray = mobile.matches, host = inTray ? tray : $('#sidebox');
    if(!host) return;
    const count = kind => bench.draft.lines.filter(line => line.kind === kind).length;
    host.innerHTML = R.sourcePanel({ tray:inTray, lane:bench.lane, note:bench.source === 'n', noteText:bench.noteText, editing:bench.editing >= 0, counts:{ r:count('recipe'), i:count('ingredient') } });
    if(inTray && !tray.open){ tray.showModal(); window.NutriOverlayManager?.sync(); }
    paintCatalog();
  }
  function sourceItems(){
    const list = S.lists[bench.source];
    return (typeof list === 'function' ? list() : []).map(card => ({ k:bench.source, id:card.id, name:card.name, label:card.categoryLabel, tags:card.tags || '', thumb:card.thumb, soft:card.soft }));
  }
  function paintCatalog(){
    const target = root.querySelector('#choices');
    if(!target || !bench || bench.source === 'n') return;
    let pos = target.scrollTop;
    const keep = root.activeElement && root.activeElement.dataset ? root.activeElement.dataset.a : '';
    const token = bench.source + '|' + AD.norm(bench.term).trim();
    if(bench.token !== token){ bench.token = token; bench.size = AD.CATALOG_PAGE; pos = 0; }
    const found = AD.menuCatalog(sourceItems(), bench.term, bench.size);
    const kind = bench.source === 'r' ? 'recipe' : 'ingredient';
    const count = root.querySelector('#foundSource');
    if(count) count.textContent = found.shown.length + ' sur ' + found.total;
    target.innerHTML = R.catalog(found.shown.map(x => Object.assign({}, x, { times:AD.timesInLane(bench.draft, laneKey(), kind, x.id) })), found.total - found.shown.length);
    target.scrollTop = pos;
    if(keep) [...target.querySelectorAll('[data-a]')].find(node => node.dataset.a === keep)?.focus();
  }
  function benchWarn(text){ const node = $('#bench .warn'); if(node) node.textContent = text || ''; }
  function feedback(text){ const node = root.querySelector('#feedback'); if(node) node.textContent = text; else benchWarn(text); }
  function update(){
    paintSlots();
    paintLive();
    paintPanelIfOpen(); // v19.5.0 : compteurs du bloc « Ajouter au menu »
    benchWarn('');
  }

  /* ----- v19.5.0 — choix des cartes d'un moment sur les pages Recettes et Ingrédients -----
     Décisions du propriétaire (28 décembre 2026) : une carte cochée est ajoutée une fois au moment ; la décocher la retire ;
     un doublon se fait par « Dupliquer » dans l'Atelier. Le brouillon reste en mémoire pendant l'aller-retour. */
  const PICK_KIND = { r:'recipe', i:'ingredient' };
  function startPick(k){
    if(!bench || !PICK_KIND[k]) return;
    const lane = laneKey();
    const ids = kind => new Set(bench.draft.lines.filter(line => line.lane === lane && line.kind === kind && line.sourceId).map(line => String(line.sourceId)));
    S.menuPick = { lane:bench.lane, title:bench.draft.title.trim() || 'Menu sans titre', r:ids('recipe'), i:ids('ingredient') };
    closeTray();
    window.NutriAppNav?.navigate(k === 'r' ? 'recipes' : 'ingredients');
    window.scrollTo(0, 0);
  }
  S.menuPickText = () => {
    const p = S.menuPick;
    if(!p) return '';
    const n = p.r.size + p.i.size;
    return 'Choix pour « ' + AD.MENU_LANE_LABELS[p.lane] + ' » du menu « ' + p.title + ' » · ' + R.plural(p.r.size, 'recette') + ' et ' + R.plural(p.i.size, 'ingrédient') + (n > 1 ? ' cochés' : ' coché');
  };
  // Au retour sur la page Menus : le moment reçoit les cartes cochées et perd celles qui ont été décochées.
  function applyPick(){
    const p = S.menuPick;
    S.menuPick = null;
    if(!p || !bench) return '';
    const lane = AD.MENU_LANES[p.lane], d = bench.draft;
    let added = 0, removed = 0;
    Object.keys(PICK_KIND).forEach(k => {
      const kind = PICK_KIND[k];
      const here = d.lines.filter(line => line.lane === lane && line.kind === kind && line.sourceId);
      const present = new Set(here.map(line => String(line.sourceId)));
      here.filter(line => !p[k].has(String(line.sourceId))).forEach(line => { if(AD.removeDraftLine(d, line.id)) removed += 1; });
      p[k].forEach(id => {
        if(present.has(id)) return;
        const source = k === 'r' ? NM.findRecipe(id) : NM.findIngredient(id);
        if(!source) return;
        AD.addDraftLine(d, { id:NM.newLineId(), lane, kind, sourceId:String(source.id), name:String(source.name || ''), meta:'' });
        added += 1;
      });
    });
    bench.lane = p.lane; bench.editing = -1; bench.open = -1; bench.source = 'r';
    if(added) bench.bump = true;
    if(!added && !removed) return '';
    const parts = [];
    if(added) parts.push(R.plural(added, 'ligne') + (added > 1 ? ' ajoutées' : ' ajoutée'));
    if(removed) parts.push(R.plural(removed, 'ligne') + (removed > 1 ? ' retirées' : ' retirée'));
    return AD.MENU_LANE_LABELS[p.lane] + ' · ' + parts.join(', ') + '.';
  }
  function addSource(k, id, lane){
    const kind = k === 'r' ? 'recipe' : 'ingredient';
    const source = k === 'r' ? NM.findRecipe(id) : NM.findIngredient(id);
    if(!source) return;
    bench.lane = lane;
    // Même ligne que l'application (addSourceById) : la méta est écrite à l'enregistrement.
    const index = AD.addDraftLine(bench.draft, { id:NM.newLineId(), lane:laneKey(), kind, sourceId:String(source.id), name:String(source.name || ''), meta:'' });
    afterAdd(index);
  }
  function afterAdd(index){
    bench.open = -1;
    bench.fresh = index;
    bench.bump = true;
    update();
    const aim = root.querySelector('#aim');
    if(aim) aim.value = String(bench.lane);
    const lane = laneKey();
    feedback('Ajouté · ' + AD.MENU_LANE_LABELS[bench.lane] + ' · ' + R.plural(bench.draft.lines.filter(line => line.lane === lane).length, 'ligne'));
  }
  function moveLine(index, lane){
    const line = bench.draft.lines[index];
    if(!line || !AD.moveDraftLine(bench.draft, line.id, AD.MENU_LANES[lane])) return false;
    bench.lane = lane;
    bench.open = -1;
    bench.fresh = index;
    bench.bump = true;
    update();
    const aim = root.querySelector('#aim');
    if(aim) aim.value = String(lane);
    return true;
  }
  function commit(){
    const refusal = AD.checkMenu(bench.draft);
    if(refusal){ benchWarn(refusal); $('#bench [data-f="title"]')?.focus(); return; }
    const saved = NM.persistMenu(AD.menuSnapshot(bench.draft, NM.describeLine), bench.origin);
    if(!saved || saved.error){ benchWarn(((saved && saved.error) || NM.writeErrorMessage()) + ' Ta saisie est conservée dans l’Atelier.'); return; }
    const edited = !!bench.origin;
    bench = null;
    closeTray();
    say('Menu enregistré');
    reveal(String(saved.id), edited);
  }
  function quitBench(){
    bench = null;
    closeTray();
  }
  // Quitter l'Atelier vers une page (target) ; avec des modifications, la fenêtre « Abandonner les modifications ? » passe devant.
  function leave(target){
    if(!bench) return true;
    if(dirty()){
      closeTray();
      S.openDialog(R.leaveWindow(), { cls:'' });
      pendingLeave = target;
      return false;
    }
    quitBench();
    if(target === 'menus') repaint();
    return true;
  }
  S.leaveGuards.push(target => (shown() && bench && !S.menuPick ? leave(target) : true)); // v19.5.0 : l'aller-retour du choix des cartes ne quitte pas l'Atelier
  mobile.addEventListener('change', () => {
    if(!bench && shown()) repaint();
    if(!bench || !shown()) return;
    closeTray();
    const side = $('#sidebox');
    if(side) side.innerHTML = '';
    paintLive(); // v19.5.0 : carte de Collection ou carte Compact selon la largeur
    if(!mobile.matches) paintPanel();
  });

  /* ----- actions de l'Atelier : placées devant celles des pages, elles ne répondent que si l'Atelier est à l'écran ----- */
  const BENCH_ACTIONS = new Set(['wmore', 'wto', 'wdup', 'wdrop', 'weditnote', 'wnote', 'wchoose', 'wsrc', 'wlib', 'wadd', 'wdone', 'wwipe', 'wsave', 'wexit', 'zmore', 'wcatplus', 'wcatclose', 'wcatadd', 'wmcatdel']);
  S.handlers.unshift({
    // v19.5.0 : pendant le choix pour un moment, un clic sur la case ne retourne pas la carte.
    pre(event){ return !!(S.menuPick && event.target.closest?.('.pickbox')); },
    action(a){
      if(a.name === 'menuback'){
        if(!S.menuPick) return false;
        S.closeDialog();
        window.NutriAppNav?.navigate('menus');
        window.scrollTo(0, 0);
        return true;
      }
      if(a.name === 'wstay'){ if(!pendingLeave) return false; S.closeDialog(); return true; }
      if(a.name === 'wleave'){
        if(!pendingLeave) return false;
        const target = pendingLeave;
        S.closeDialog();
        quitBench();
        if(target === 'menus') repaint();
        else{ window.NutriAppNav?.navigate(target); window.scrollTo(0, 0); }
        return true;
      }
      if(!bench || !shown() || !BENCH_ACTIONS.has(a.name)) return false;
      const d = bench.draft, i = Number(a.kind);
      switch(a.name){
        case 'wmore':
          bench.open = bench.open === i ? -1 : i;
          paintSlots();
          main.querySelector('[data-a="wmore:' + i + '"]')?.focus();
          return true;
        case 'wto': {
          const lane = Number(a.id);
          if(moveLine(i, lane)){ main.querySelector('[data-a="wmore:' + i + '"]')?.focus(); benchWarn('Déplacé · ' + AD.MENU_LANE_LABELS[lane]); }
          return true;
        }
        case 'wdup':
          if(d.lines[i] && AD.duplicateDraftLine(d, d.lines[i].id, NM.newLineId())){
            if(bench.editing > i) bench.editing += 1;
            bench.open = -1; bench.fresh = i + 1; bench.bump = true;
            update();
            benchWarn('Ligne dupliquée.');
          }
          return true;
        case 'wdrop':
          if(d.lines[i] && AD.removeDraftLine(d, d.lines[i].id)){
            bench.open = -1;
            if(bench.editing === i){ bench.editing = -1; bench.noteText = ''; paintPanelIfOpen(); }
            else if(bench.editing > i) bench.editing -= 1;
            update();
          }
          return true;
        case 'weditnote': {
          const line = d.lines[i];
          if(!line) return true;
          bench.lane = Math.max(0, AD.MENU_LANES.indexOf(line.lane));
          bench.source = 'n'; bench.editing = i; bench.noteText = String(line.name || ''); bench.open = -1;
          paintSlots();
          paintPanel();
          root.querySelector('#notepad')?.focus();
          return true;
        }
        case 'wnote': {
          const text = String(bench.noteText || '').trim();
          if(!text){ feedback('Écris une note.'); return true; }
          const label = AD.MENU_LANE_LABELS[bench.lane];
          if(bench.editing < 0){
            // Même méta que l'application pour une note ajoutée dans l'éditeur.
            const index = AD.addDraftLine(d, { id:NM.newLineId(), lane:laneKey(), kind:'note', sourceId:'', name:text, meta:'Note libre de composition' });
            bench.noteText = ''; bench.source = 'r';
            afterAdd(index);
          }else{
            const line = d.lines[bench.editing];
            if(line){ AD.setDraftNote(d, line.id, text); AD.moveDraftLine(d, line.id, laneKey()); }
            bench.noteText = ''; bench.editing = -1; bench.source = 'r';
            update();
          }
          paintPanel();
          feedback('Note enregistrée · ' + label);
          return true;
        }
        case 'wchoose':
          bench.lane = Math.min(3, Math.max(0, i || 0)); bench.editing = -1; bench.noteText = ''; bench.open = -1;
          paintSlots();
          paintPanel();
          return true;
        case 'wlib': startPick(a.kind); return true;
        case 'wcatplus': bench.newcat = bench.newcat || { name:'', color:'#9D8DB7' }; paintFields('#mcatname'); return true;
        case 'wcatclose': bench.newcat = null; paintFields('#bench [data-a="wcatplus"]'); benchWarn(''); return true;
        case 'wcatadd': addMenuCategory(); return true;
        case 'wmcatdel': deleteMenuCategory(); return true;
        case 'wsrc':
          if(!['r', 'i', 'n'].includes(a.kind)) return true;
          bench.source = a.kind; bench.term = ''; bench.editing = -1; bench.noteText = '';
          paintPanel();
          return true;
        case 'wadd': addSource(a.kind, a.id, bench.lane); return true;
        case 'zmore': {
          const old = bench.size;
          bench.size += AD.CATALOG_PAGE;
          paintCatalog();
          root.querySelectorAll('#choices .hit')[old]?.focus({ preventScroll:true });
          return true;
        }
        case 'wdone': closeTray(); return true;
        case 'wwipe': {
          // Même effet et même question que « Vider » dans l'application (emptyEditor) : tous les champs et toutes les lignes.
          const occupied = d.title || d.category || d.tags || d.objective || d.prep || d.lines.length;
          if(!occupied) return true;
          if(!window.confirm('Vider la composition ? Les modifications non enregistrées seront perdues.')) return true;
          const emptied = AD.menuDraft(null, false);
          emptied.id = d.id;
          bench.draft = emptied;
          bench.editing = -1; bench.noteText = ''; bench.term = '';
          paintBench(true);
          return true;
        }
        case 'wsave': commit(); return true;
        case 'wexit': leave('menus'); return true;
      }
      return false;
    }
  });
  function paintPanelIfOpen(){ if(!mobile.matches || tray.open) paintPanel(); }

  /* ----- actions de la page ----- */
  S.handlers.push({
    pre(event){
      const button = event.target.closest('button');
      // « Retour » dans la fiche d'une recette ou d'un ingrédient ouverte depuis une ligne du menu : on revient à la fiche du menu.
      if(returnTo && button && button.dataset.a === 'zback'){
        const back = returnTo;
        returnTo = null;
        build();
        if(byId.has(back.id)){ openRecord(back.id, 'zlink:' + back.link); return true; }
        return false;
      }
      const rear = event.target.closest('.face.back');
      if(rear && !button && mine(rear.closest('.flipcard').dataset.key)){ flipCard(rear.closest('.flipcard').dataset.key, false); return true; }
      return false;
    },
    action(a, button){
      const id = a.id, key = a.key;
      if(a.name === 'xview' || a.name === 'xclear'){ if(!shown() || bench) return false; }
      else if(a.name === 'zprint' || a.name === 'zlink'){ if(!recordId || S.recordOwner() !== 'm') return false; }
      else if(a.name === 'zidea'){ if(!shown() || bench) return false; }
      else if(a.kind !== 'm') return false;
      switch(a.name){
        case 'wflip': flipCard(key, !flipped.has(key)); return true;
        case 'wedit': if(menus.has(id)) openBench(AD.menuDraft(menus.get(id), false), id, false); return true;
        // Comme l'application (loadMenuIntoEditor, mode « duplicate ») : l'Atelier s'ouvre sur une copie non enregistrée.
        case 'wcopy': if(menus.has(id)) openBench(AD.menuDraft(menus.get(id), true), '', true); return true;
        case 'wdel': {
          if(!window.confirm('Supprimer ce menu de la bibliothèque ?')) return true;
          const result = NM.removeMenu(id);
          if(result && result.error){ notice('Suppression refusée', result.error); return true; }
          if(result !== true) return true;
          flipped.delete(key);
          pack.delete(key);
          say('Carte supprimée');
          refresh();
          return true;
        }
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
        // Décision du propriétaire (28 décembre 2026) : impression du navigateur, comme la fiche d'une recette.
        case 'zprint': window.print(); return true;
        case 'zlink': {
          const page = a.kind === 'r' ? S.pages.recipes : a.kind === 'i' ? S.pages.ingredients : null;
          if(!page || typeof page.openRecord !== 'function') return true;
          const from = { id:recordId, link:key };
          page.openRecord(id, true);
          // La fiche du menu a été remplacée sans fermeture : on garde de quoi y revenir.
          if(dlg.open && S.recordOwner() !== 'm'){ returnTo = from; recordId = ''; }
          return true;
        }
        case 'zshareold': {
          const open = window.NutriAppExchange && window.NutriAppExchange.openShareComposer;
          const done = typeof open === 'function' && S.aroundLegacy('exchangeShareOverlay', () => open('menu', id), () => { build(); if(shown() && !bench && byId.has(id)) openRecord(id, 'zshareold'); });
          if(!done) recordWarn('Partage indisponible.');
          return true;
        }
        case 'zexport': {
          const download = window.NutriAppExchange && window.NutriAppExchange.downloadCardPack;
          if(typeof download === 'function') download('menu', id); else recordWarn('Export indisponible.');
          return true;
        }
        case 'zlegacy': if(menus.has(id)) NM.downloadLegacy(menus.get(id)); return true;
        case 'zmodify': if(menus.has(id)) openBench(AD.menuDraft(menus.get(id), false), id, false); return true;
        case 'zidea': {
          const seed = models[Number(a.kind)];
          if(seed) openBench(AD.seedDraft(seed, NM.newLineId), '', true);
          return true;
        }
        case 'xview': state.layout = Number(a.kind) ? 1 : 0; repaint(); root.querySelector('[data-a="xview:' + state.layout + '"]')?.focus(); return true;
        case 'xnew': openBench(AD.menuDraft(null, false), '', false); return true;
        case 'xclear': reset(); repaint(); S.focusSearch(); return true;
      }
      return false;
    }
  });
  root.addEventListener('input', event => {
    const t = event.target;
    if(bench && shown()){
      if(t.id === 'mcatname' || t.id === 'mcatcolor'){ if(bench.newcat) bench.newcat[t.id === 'mcatname' ? 'name' : 'color'] = t.value; return; }
      if(t.dataset && t.dataset.f && t.closest('#bench')){
        bench.draft[t.dataset.f] = t.value;
        if(['title', 'category', 'objective'].includes(t.dataset.f)) paintLive(); // v19.6.0 : la carte vivante montre aussi la catégorie (et sa teinte) et l'objectif
        benchWarn('');
        return;
      }
      if(t.id === 'seek'){ bench.term = t.value; paintCatalog(); return; }
      if(t.id === 'notepad'){ bench.noteText = t.value; return; }
    }
    if(t.id === 'find' && shown() && !bench){ state.q = t.value; paintList(); }
  });
  root.addEventListener('change', event => {
    const t = event.target;
    // v19.5.0 : case cochée ou décochée sur la page Recettes ou Ingrédients, pendant le choix pour un moment.
    if(S.menuPick && t.dataset && t.dataset.mpick){
      const k = t.dataset.mpick.charAt(0), id = t.dataset.mpick.slice(2), set = S.menuPick[k];
      if(set){ if(t.checked) set.add(id); else set.delete(id); }
      const info = root.querySelector('#pickinfo');
      if(info) info.textContent = S.menuPickText();
      return;
    }
    if(bench && shown()){
      if(t.id === 'aim'){ bench.lane = Number(t.value) || 0; paintSlots(); paintCatalog(); return; }
      if(t.id === 'mcatname' || t.id === 'mcatcolor') return;
      if(t.dataset && t.dataset.f && t.closest('#bench')){
        bench.draft[t.dataset.f] = t.value;
        if(t.dataset.f === 'category') paintFields('#bench [data-f="category"]'); // v19.6.1 : le lien de suppression suit la catégorie choisie
        return;
      }
      return;
    }
    if(!shown()) return;
    if(t.id === 'group'){
      const index = Number(t.value);
      state.filter = index === 0 ? '' : filters[index - 1].key;
      paintList();
    }else if(t.id === 'booksort'){ state.sort = Number(t.value); paintList(); }
  });
  root.addEventListener('keydown', event => {
    if(event.key === 'Enter' && event.target.id === 'mcatname' && bench && shown()){ event.preventDefault(); addMenuCategory(); return; }
    const vbody = event.target.closest?.('.vbody');
    if(vbody && (event.key === 'Enter' || event.key === ' ') && event.target === vbody && mine(vbody.closest('.flipcard').dataset.key)){
      event.preventDefault();
      flipCard(vbody.closest('.flipcard').dataset.key, false);
      return;
    }
    if(event.key === 'Escape' && !dlg.open && !tray.open){
      const node = event.target.closest?.('.flipcard.flipped');
      if(node && mine(node.dataset.key)) flipCard(node.dataset.key, false);
    }
  });
  /* Glisser-déposer (maquette) : une carte de la bibliothèque ou une ligne, vers un moment. */
  root.addEventListener('dragstart', event => {
    if(!bench) return;
    dragKey = event.target.closest?.('[data-drag]')?.dataset.drag || '';
    if(dragKey && event.dataTransfer) event.dataTransfer.setData('text/plain', dragKey);
  });
  root.addEventListener('dragover', event => {
    const slot = event.target.closest?.('.slot');
    if(slot && dragKey){ event.preventDefault(); slot.classList.add('over'); }
  });
  root.addEventListener('dragleave', event => event.target.closest?.('.slot')?.classList.remove('over'));
  root.addEventListener('drop', event => {
    const slot = event.target.closest?.('.slot');
    if(!slot || !dragKey || !bench) return;
    event.preventDefault();
    const parts = dragKey.split(':'), lane = Number(slot.dataset.slot);
    if(parts[0] === 'row') moveLine(Number(parts[1]), lane); else addSource(parts[0], parts.slice(1).join(':'), lane);
    dragKey = '';
  });
  root.addEventListener('dragend', () => { dragKey = ''; root.querySelectorAll('.over').forEach(node => node.classList.remove('over')); });

  /* ----- branchement ----- */
  S.resolvers.m = key => byId.get(String(key).slice(2)) || null;
  S.lists.m = () => cards; // v19.4.0 — « Choisir les cartes » de la page Échanges
  S.packListeners.push(() => { if(shown() && !bench) paintList(); });
  window.NutriMenus.view = { active:true, refresh };
  // L'ancienne grille a pu recevoir les menus avant l'enregistrement de la vue : ils ne sont plus dessinés.
  document.querySelectorAll('#menusLibraryGrid .menuLibraryCard[data-menu-kind="saved"]').forEach(node => node.remove());
  S.registerPage('menus', {
    // Un brouillon en cours survit à un aller-retour par l'historique du navigateur : l'Atelier revient tel quel.
    show(){
      if(!bench){ S.menuPick = null; repaint(); return; }
      build();
      const done = applyPick(); // v19.5.0 : retour du choix des cartes
      paintBench(false);
      if(done) benchWarn(done);
    },
    showCard(id, edited){ if(!bench) reveal(String(id), !!edited); },
    openBench(id){ build(); if(menus.has(id)) openBench(AD.menuDraft(menus.get(id), false), id, false); },
    isComposing:() => !!bench
  });
  refresh();
})();

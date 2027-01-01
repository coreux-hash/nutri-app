/* NutriApp v19.0.0, revu v19.1.0 (retournement et paquet communs aux pages) — Studio / coque.
   Barre du haut, onglets et fenêtres de la maquette v1.8, dans un arbre d'ombre : aucune ancienne feuille de
   style n'y entre (étape 0 du 27 décembre 2026, écart mesuré 0 px). La navigation reste pilotée par
   NAV_REGISTRY et NutriAppNav ; les fenêtres de la maquette se déclarent au gestionnaire central. */
(function(){
  'use strict';
  const R = window.NutriStudioRender;
  const REG = window.NAV_REGISTRY || {};

  class NutriStudioHost extends HTMLElement{
    constructor(){ super(); this.lastInner = null; }
    // Hors de l'arbre d'ombre, la cible d'un clic est cet élément : le gestionnaire central lui rend le
    // focus quand une ancienne fenêtre se ferme. On le transmet au dernier bouton réellement cliqué.
    focus(options){
      const target = this.lastInner;
      if(target && target.isConnected) target.focus(options);
      else super.focus(options);
    }
  }
  if(!customElements.get('nutri-studio')) customElements.define('nutri-studio', NutriStudioHost);
  const host = document.getElementById('studioHost');
  if(!host || !R) return;

  const root = host.attachShadow({ mode:'open' });
  const sheets = ['assets/css/studio/maquette-v1.8.css?v=19.0.0', 'assets/css/studio/amendements-maquette.css?v=19.6.6', 'assets/css/studio/ajouts.css?v=19.9.1'].map(href => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    return link;
  });
  const body = document.createElement('div');
  body.className = 'nbody fun';
  body.style.visibility = 'hidden';
  body.innerHTML = '<header><nav class="wrap" id="nav"></nav></header><main class="wrap" id="main"></main>'
    + '<dialog id="dlg" aria-labelledby="heading"></dialog><div role="status" id="toast"></div>';
  root.append(...sheets, body);
  const ready = Promise.all(sheets.map(link => new Promise(resolve => { link.onload = link.onerror = resolve; })))
    .then(() => { body.style.visibility = ''; return true; });

  const $ = selector => root.querySelector(selector);
  const nav = $('#nav'), main = $('#main'), dlg = $('#dlg'), toast = $('#toast');
  const tabs = Object.values(REG).filter(entry => entry.status === 'active' && entry.pageId).map(entry => ({ key:entry.key, label:entry.label }));
  const pack = new Set();
  const handlers = [];
  const resolvers = {};
  const packListeners = [];
  const guards = [];
  const leaveGuards = []; // v19.3.0 — l'Atelier de menu demande confirmation avant un changement de page s'il porte des modifications
  const lists = {};
  const pages = {};
  let activeKey = (window.NutriAppNav && window.NutriAppNav.getActivePage()) || 'ingredients';
  let timer = 0;
  let onDialogClose = null;
  // v19.3.0 — page à qui appartient la fiche ouverte ('i', 'r', 'm') : une fiche en remplace une autre sans fermeture
  // (menu → recette → ingrédient), et chaque page ne doit répondre que pour la sienne.
  let recordOwner = '';

  function paintTopbar(){ nav.innerHTML = R.topbar(tabs, activeKey, pack.size); }
  function say(text, delay){
    clearTimeout(timer);
    toast.textContent = text;
    timer = setTimeout(() => { toast.textContent = ''; }, delay || 1700);
  }
  function parse(value){
    const parts = String(value || '').split(':');
    return { name:parts[0], kind:parts[1] || '', id:parts.slice(2).join(':'), key:parts.slice(1).join(':') };
  }
  let shownKey = '';
  function syncPage(key){
    // La pile de fenêtres passe par l'historique : fermer une fenêtre republie la page en cours.
    // Sans changement de page, on ne redessine rien (le bouton qui doit reprendre le focus resterait sans page).
    if(key === shownKey) return;
    setSearching(false);
    shownKey = key;
    activeKey = key;
    host.dataset.page = key;
    main.hidden = !pages[key];
    paintTopbar();
    if(pages[key] && typeof pages[key].show === 'function') pages[key].show();
  }

  /* Fenêtres de la maquette : un seul <dialog>, ouvert par showModal() comme dans la maquette. */
  function openDialog(html, options){
    const o = options || {};
    dlg.className = o.cls || '';
    dlg.removeAttribute('style');
    if(o.cat) dlg.style.setProperty('--cat', o.cat);
    if(o.deep) dlg.style.setProperty('--deep', o.deep);
    dlg.innerHTML = html;
    onDialogClose = o.onClose || null;
    recordOwner = o.owner || '';
    if(!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    const inside = dlg.querySelector('.inside');
    if(inside) inside.scrollTop = 0;
    window.NutriOverlayManager?.sync();
  }
  // L'événement « close » arrive après coup. Une fenêtre fermée ici puis rouverte aussitôt (fiche -> fenêtre de création)
  // recevrait la fin de la précédente : la suite de la fermeture est donc faite tout de suite, une seule fois.
  function finishClose(){
    const callback = onDialogClose;
    onDialogClose = null;
    recordOwner = '';
    if(callback) callback();
  }
  function closeDialog(){
    if(!dlg.open) return;
    dlg.close();
    finishClose();
  }
  dlg.addEventListener('close', () => {
    window.NutriOverlayManager?.sync();
    if(!dlg.open) finishClose();   // fermeture par Échap ou par le gestionnaire central
  });
  window.NutriOverlayManager?.register({
    id:'studioDialog', element:() => dlg, visible:element => element.open,
    // v19.2.0 — une fenêtre de création aux modifications non enregistrées demande confirmation avant de se fermer.
    close:element => { if(guards.some(guard => guard() === false)) return; element.close(); }, manageA11y:false
  });

  function togglePack(key){
    if(pack.has(key)){ pack.delete(key); say('Carte retirée'); }
    else{ pack.add(key); say('Carte ajoutée au paquet'); }
    paintTopbar();
  }
  function openPack(){
    const cards = [...pack].map(key => api.cardByKey(key)).filter(Boolean);
    openDialog(R.packWindow(cards, typeof api.packInfo === 'function' ? api.packInfo() : {}), { cls:'' });
  }

  /* v19.1.0 — carte : retournement (maquette v1.5, flipCard), commun aux pages. set : clés retournées de la page ;
     back : fonction qui rend le verso ; after : ajustement après retournement. */
  function cardNode(key){ return [...root.querySelectorAll('.flipcard')].find(node => node.dataset.key === key) || null; }
  // Fermer une fenêtre rend son entrée d'historique un peu plus tard, et le navigateur remet alors la page où elle était :
  // la carte est donc replacée à l'écran une seconde fois, après ce retour.
  function bringCard(key){
    const place = () => cardNode(key)?.scrollIntoView({ block:'center' });
    place();
    if(history.state?.nutriDepth) window.addEventListener('popstate', () => requestAnimationFrame(() => { if(!dlg.open) place(); }), { once:true });
  }
  function flip(key, on, set, back, after){
    const node = cardNode(key);
    if(on) set.add(key); else set.delete(key);
    if(!node) return;
    const front = node.querySelector('.front'), rear = node.querySelector('.back');
    if(on && !rear.innerHTML){ const html = back(); if(html) rear.innerHTML = html; }
    node.classList.toggle('flipped', on);
    if(on && after) after(node);
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      node.classList.add('rotating');
      clearTimeout(node.endFlip);
      node.endFlip = setTimeout(() => node.classList.remove('rotating'), 460);
    }
    front.toggleAttribute('inert', on);
    rear.toggleAttribute('inert', !on);
    (on ? rear.querySelector('.vbody') : front.querySelector('button[data-a^="wflip"]'))?.focus({ preventScroll:true });
  }
  // Une ancienne fenêtre ne peut pas passer devant la fiche (couche supérieure du navigateur). Décision du propriétaire,
  // 27 décembre 2026 : fermer la fiche, ouvrir l'ancienne fenêtre, rouvrir la fiche quand elle se referme.
  function aroundLegacy(overlayId, open, reopen){
    const overlay = document.getElementById(overlayId);
    if(!overlay || typeof open !== 'function') return false;
    closeDialog();
    open();
    if(overlay.classList.contains('hidden')){ reopen(); return true; }
    const watch = new MutationObserver(() => {
      if(!overlay.classList.contains('hidden')) return;
      watch.disconnect();
      reopen();
    });
    watch.observe(overlay, { attributes:true, attributeFilter:['class'] });
    return true;
  }

  /* ----- v19.9.0 : bandeau des bibliothèques sur smartphone (rendu : libraryBar) -----
     La recherche est un panneau sous le bandeau, avec les mêmes cellules. Les pages gardent leur état et leurs règles :
     retirer un filtre remet la cellule à zéro et émet l'événement habituel. Échap et le bouton Retour passent par la pile centrale. */
  const phone = matchMedia('(max-width:760px)');
  let searching = false;
  const bar = () => main.querySelector('.libbar');
  const barCells = () => [...main.querySelectorAll('.libbar #query, .libbar #find, .libbar #cat, .libbar #group, .libbar #useChoice')];
  const cellOn = cell => cell.tagName === 'SELECT' ? cell.selectedIndex > 0 : cell.value.trim() !== '';
  function emptyCell(cell){
    if(!cell || !cellOn(cell)) return;
    if(cell.tagName === 'SELECT') cell.selectedIndex = 0; else cell.value = '';
    cell.dispatchEvent(new Event(cell.tagName === 'SELECT' ? 'change' : 'input', { bubbles:true }));
  }
  function measureBar(){
    const header = body.querySelector('header'), top = parseFloat(getComputedStyle(header).top) || 0;
    body.style.setProperty('--navh', Math.max(0, header.offsetHeight + top) + 'px');
  }
  // Appelé par chaque page après sa liste.
  function paintBar(){
    const box = bar();
    if(!box) return;
    measureBar();
    const active = barCells().filter(cellOn), lens = box.querySelector('.loupe'), count = box.querySelector('.meta b').textContent;
    box.classList.toggle('cherche', searching);
    lens.classList.toggle('actif', active.length > 0);
    lens.setAttribute('aria-expanded', String(searching));
    box.querySelector('.puces').innerHTML = R.barChips(active.map(cell => ({ id:cell.id, label:cell.tagName === 'SELECT' ? cell.selectedOptions[0].textContent : '« ' + cell.value.trim() + ' »' })));
    box.querySelector('[data-a="libclose"]').textContent = 'Voir ' + count.replace(/ sur .*/, '');
    // La liste raccourcit pendant la recherche : revenir à son début, bandeau collé sous les onglets.
    if(searching && phone.matches){
      const start = -(parseFloat(getComputedStyle(body.querySelector('header')).top) || 0);
      if(window.scrollY > start) window.scrollTo(0, start);
    }
  }
  function setSearching(on){
    on = !!on && !!bar() && phone.matches;
    if(on === searching) return;
    searching = on;
    paintBar();
    const field = main.querySelector('.libbar input[type="search"]');
    if(on && field){ field.placeholder = 'Nom…'; field.focus({ preventScroll:true }); } // demi-rangée : l'invite longue serait coupée
    window.NutriOverlayManager?.sync();
  }
  // Panneau fermé, la cellule est masquée : le curseur va sur la loupe.
  function focusSearch(){
    const field = main.querySelector('.libbar input[type="search"]');
    (field?.getClientRects().length ? field : main.querySelector('.loupe'))?.focus({ preventScroll:phone.matches });
  }
  window.NutriOverlayManager?.register({
    id:'librarySearch', element:() => host, visible:() => searching, lockScroll:false, manageA11y:false,
    close:() => { setSearching(false); main.querySelector('.loupe')?.focus({ preventScroll:true }); }
  });
  phone.addEventListener('change', () => { setSearching(false); paintBar(); });
  window.addEventListener('resize', measureBar);
  root.addEventListener('click', event => {
    if(!searching || event.target.closest?.('.libbar .common, .loupe, .puces')) return;
    // Fermer rend son entrée d'historique, ce qui n'est pas immédiat : l'action touchée est rejouée juste après,
    // sinon ce retour en arrière annulerait un changement de page.
    const button = event.target.closest?.('button, a, summary'), level = history.state?.nutriDepth || 0;
    setSearching(false);
    if(!button || !level) return;
    event.preventDefault(); event.stopPropagation();
    window.addEventListener('popstate', () => setTimeout(() => button.click()), { once:true });
  }, true);
  root.addEventListener('keydown', event => {
    if(searching && event.key === 'Enter' && event.target.matches?.('.libbar input[type="search"]')) setSearching(false);
  });

  root.addEventListener('click', event => {
    const inner = event.composedPath()[0];
    host.lastInner = inner?.closest?.('button, a, input, select, [tabindex]') || host.lastInner;
  }, true);
  root.addEventListener('click', event => {
    for(const handler of handlers){ if(handler.pre && handler.pre(event) === true) return; }
    const button = event.target.closest?.('[data-a]');
    if(!button) return;
    const a = parse(button.dataset.a);
    switch(a.name){
      case 'xzone':
        if(leaveGuards.some(guard => guard(a.kind) === false)) return;
        if(window.NutriAppNav) window.NutriAppNav.navigate(a.kind);
        window.scrollTo(0, 0);
        return;
      case 'parcel': openPack(); return;
      case 'libsearch': setSearching(!searching); return;
      case 'libclose': setSearching(false); return;
      case 'libclear': barCells().forEach(emptyCell); return;
      case 'libdrop': emptyCell(root.getElementById(a.kind)); main.querySelector('.loupe')?.focus({ preventScroll:true }); return;
      case 'close': case 'xcancel': case 'zback': closeDialog(); return;
      case 'zremove': togglePack(a.key); packListeners.forEach(listener => listener(a.key)); openPack(); return;
      // v19.4.1 : « Retour Échanges », affiché sur les pages de la bibliothèque pendant le choix des cartes du paquet.
      case 'packback':
      case 'zexchange':
        closeDialog();
        if(activeKey !== 'system' && leaveGuards.some(guard => guard('system') === false)) return;
        if(window.NutriAppNav) window.NutriAppNav.navigate('system');
        window.scrollTo(0, 0);
        return;
    }
    for(const handler of handlers){ if(handler.action && handler.action(a, button, event) === true) return; }
  });

  /* ----- v19.6.2 : curseurs de couleur (rendu : colorWell et colorTuner) -----
     Le champ caché garde la couleur et émet « input », comme le faisait le nuancier du navigateur : les pages n'ont rien à savoir. */
  const AD = window.NutriStudioAdapt;
  const tune = (box, key) => box.querySelector('[data-tune="' + key + '"]');
  function paintTuner(box, color){
    const h = Number(tune(box, 'h').value), s = Number(tune(box, 's').value), v = Number(tune(box, 'v').value);
    box.style.setProperty('--s0', AD.hsvToHex(h, 0, v));
    box.style.setProperty('--s1', AD.hsvToHex(h, 100, v));
    box.style.setProperty('--v1', AD.hsvToHex(h, s, 100));
    root.querySelector('[data-well="' + box.dataset.for + '"] span').style.background = color;
  }
  function loadTuner(box, color){
    const c = AD.hexToHsv(color);
    ['h', 's', 'v'].forEach(key => { tune(box, key).value = c[key]; });
    paintTuner(box, color);
  }
  root.addEventListener('click', event => {
    const well = event.target.closest?.('[data-well]');
    if(!well) return;
    const box = root.getElementById(well.dataset.well + 'tuner'), color = root.getElementById(well.dataset.well).value.toUpperCase();
    box.hidden = !box.hidden;
    well.setAttribute('aria-expanded', String(!box.hidden));
    if(box.hidden) return;
    tune(box, 'hex').value = color;
    loadTuner(box, color);
    box.scrollIntoView({ block:'nearest' });
    tune(box, 'h').focus({ preventScroll:true });
  });
  root.addEventListener('input', event => {
    const key = event.target.dataset?.tune, box = key && event.target.closest('.tuner');
    if(!box) return;
    let color;
    if(key === 'hex'){
      const typed = event.target.value.trim().replace(/^#?/, '#').toUpperCase();
      if(!/^#[0-9A-F]{6}$/.test(typed)) return;   // saisie en cours : la dernière couleur valable reste
      color = typed;
      loadTuner(box, color);
    }else{
      color = AD.hsvToHex(Number(tune(box, 'h').value), Number(tune(box, 's').value), Number(tune(box, 'v').value));
      tune(box, 'hex').value = color;
      paintTuner(box, color);
    }
    const field = root.getElementById(box.dataset.for);
    field.value = color;
    field.dispatchEvent(new Event('input', { bubbles:true }));
  });

  window.addEventListener('nutriapp:navigationchange', event => {
    const key = event.detail && event.detail.key;
    if(key) syncPage(key);
  });

  const api = window.NutriStudio = {
    host, root, main, dlg, pack, ready, $, say, parse, paintTopbar, openDialog, closeDialog, togglePack, paintBar, focusSearch, handlers, pages,
    packPicking:false, getActivePage:() => activeKey, recordOwner:() => recordOwner, resolvers, packListeners, guards, leaveGuards, lists, body, editor:null, cardNode, bringCard, flip, aroundLegacy,
    // Carte du paquet : chaque page déclare comment retrouver les siennes (resolvers.i, resolvers.r).
    cardByKey(key){ const find = resolvers[String(key).split(':')[0]]; return find ? find(key) : null; },
    registerPage(key, page){ pages[key] = page; if(key === activeKey){ shownKey = ''; syncPage(key); } }
  };
  syncPage(activeKey);
})();

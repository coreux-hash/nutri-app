/* NutriApp v19.4.1 — Studio / page Échanges, Paquet et réception d'un paquet.
   v19.4.1 : les cartes se choisissent dans la bibliothèque (colis des cartes, bouton « Retour Échanges ») et se déposent
   en vignettes dans « Mon paquet ». La liste propre à la page a quitté l'écran.
   v19.4.2 : une petite croix retire la vignette, après confirmation dans la vignette ; plus de carte « mise de côté ».
   Présentation : maquette v1.8 pour « Choisir les cartes », « Mon paquet » et la visionneuse ; la maquette ne dessine ni
   l'import ni la sauvegarde, dessinés ici avec ses composants. Données et règles : application
   (features/shared/02-card-exchange.js : dépendances, export exchange.v1, validation, aperçu, import en copie).
   Aucune règle d'échange n'est écrite ici, et rien n'est lu ni écrit dans le stockage. */
(function(){
  'use strict';
  const S = window.NutriStudio, R = window.NutriStudioRender, AD = window.NutriStudioAdapt;
  const X = window.NutriAppExchange;
  if(!S || !R || !AD || !X || typeof X.applyPack !== 'function' || typeof X.exportCardPack !== 'function') return;
  const { root, main, dlg, pack, say } = S;
  const $ = S.$;

  const state = { type:'i', q:'', cat:'' };
  let asking = ''; // clé de la vignette qui demande « Retirer du paquet ? »
  const PAGE_OF = { i:'ingredients', r:'recipes', m:'menus' };
  const meta = { title:'', sender:X.readSender(), message:'', open:false };
  let status = '';
  let incoming = null; // paquet en cours de réception : { step, text, source, value, report, refusal, status, busy, done, cards, view }

  const shown = () => S.getActivePage() === 'system';
  const today = () => new Date().toISOString().slice(0, 10);
  const items = () => { const list = S.lists[state.type]; return typeof list === 'function' ? list() : []; };
  const chosen = () => [...pack].map(key => S.cardByKey(key)).filter(Boolean);
  // Taille lisible, comme l'export par sélection de l'application (formatSize).
  function sizeText(chars){
    if(chars >= 1024 * 1024) return (chars / (1024 * 1024)).toFixed(1).replace('.', ',') + ' Mo';
    return Math.max(1, Math.round(chars / 1024)) + ' Ko';
  }

  /* ----- ce que l'application met dans le paquet ----- */
  // Nom d'une source absente : l'application ne garde que son identifiant et d'où elle vient (« menu:id », « recipe:id »).
  function missingName(entry){
    const id = String(entry.id || ''), from = String(entry.source || '');
    try{
      if(from.startsWith('menu:')){
        const menu = (window.NutriMenus.studio.read() || []).find(m => String(m.id) === from.slice(5));
        const line = menu && (menu.lines || []).find(l => String(l.sourceId || '') === id);
        if(line && line.name) return String(line.name);
      }
      if(from.startsWith('recipe:')){
        const recipe = (window.NutriRecipes.store.getRuntimeRecipes() || []).find(r => String(r.id) === from.slice(7));
        const row = recipe && (recipe.rows || []).find(r => String(r.ingredientId || '') === id);
        if(row && (row.ingredientName || row.name)) return String(row.ingredientName || row.name);
      }
    }catch(_){ /* nom indisponible : l'identifiant suffit */ }
    return X.typeLabel(entry.type) + ' ' + id;
  }
  function packInfo(){
    if(!pack.size) return { linked:[], missing:[] };
    const resolved = X.resolveDependencies(AD.packSelection(pack));
    const linked = AD.packLinked(resolved.ids, pack).map(key => { const card = S.cardByKey(key); return card ? card.name : key; });
    const missing = [...new Set((resolved.missing || []).map(missingName))];
    return { linked, missing };
  }
  S.packInfo = packInfo;
  function autoTitle(){ return AD.packAutoTitle(chosen().map(card => card.name), AD.packCounts(pack), today()); }
  function buildPack(){
    return X.exportCardPack(AD.packSelection(pack), {
      title:meta.title.trim() || autoTitle(),
      createdBy:meta.sender.trim(),
      message:meta.message.trim() || AD.PACK_DEFAULT_MESSAGE
    });
  }
  function summaryText(info){
    if(!pack.size) return '';
    const built = buildPack();
    let size = 0;
    try{ size = JSON.stringify(built).length; }catch(_){ size = 0; }
    return AD.packSummary(built.meta.counts, info.linked.length, sizeText(size), info.missing.length);
  }

  /* ----- page ----- */
  function paintPage(){
    main.innerHTML = R.exchangePage({ counts:AD.packCounts(pack) });
    S.paintTopbar();
    paintPanel();
  }
  function paintList(){
    const host = $('#sendlist');
    if(!host) return;
    const all = items(), visible = AD.exchangeItems(all, state);
    const keep = root.activeElement && root.activeElement.dataset ? root.activeElement.dataset.a : '', pos = host.scrollTop;
    host.innerHTML = R.exchangeList(visible, key => pack.has(key));
    host.scrollTop = pos;
    const count = $('#sendfound');
    if(count) count.textContent = visible.length + ' sur ' + all.length;
    if(keep) [...host.querySelectorAll('[data-a]')].find(node => node.dataset.a === keep)?.focus({ preventScroll:true });
    return visible;
  }
  function paintPanel(){
    const host = $('#sendpanel');
    if(!host) return;
    const info = packInfo();
    if(asking && !pack.has(asking)) asking = '';
    const keep = root.activeElement && root.activeElement.dataset ? root.activeElement.dataset.a : '';
    const picks = $('#picklib');
    if(picks) picks.innerHTML = R.exchangePick(AD.packCounts(pack));
    host.innerHTML = R.exchangePanel({ cards:chosen(), asking, linked:info.linked, missing:info.missing, meta, autoTitle:autoTitle(), summary:summaryText(info), status });
    if(keep) [...main.querySelectorAll('[data-a]')].find(node => node.dataset.a === keep)?.focus({ preventScroll:true });
  }
  function setStatus(text){
    status = text || '';
    const node = $('#packstatus');
    if(node && status) node.textContent = status;
  }
  function packChanged(){
    status = '';
    if(!shown()) return;
    paintList();
    paintPanel();
  }

  /* ----- réception ----- */
  function paintIncoming(){
    if(!incoming) return;
    const html = incoming.view >= 0 && incoming.cards
      ? R.packetWindow(incoming.cards[incoming.view], { index:incoming.view, total:incoming.cards.length })
      : R.importWindow(incoming);
    S.openDialog(html, { cls:'', onClose:() => { incoming = null; } });
  }
  function receive(text, source){
    const parsed = AD.parsePackText(text);
    incoming = { step:'paste', text:String(text || ''), source:source || '', value:null, report:null, refusal:null, status:'', busy:false, done:'', cards:null, view:-1 };
    if(!parsed.ok){ incoming.status = parsed.error; return paintIncoming(); }
    const refusal = AD.packRefusal(parsed.value);
    if(refusal){ incoming.refusal = refusal; incoming.status = refusal.status; return paintIncoming(); }
    incoming.value = parsed.value;
    incoming.report = AD.importReport(X.buildImportPreview(parsed.value), X.typeLabel);
    incoming.step = 'preview';
    // Textes de l'application (fenêtre « Recevoir des cartes »).
    incoming.status = incoming.report.ok ? 'Paquet valide. Rien ne sera écrasé : les cartes sont ajoutées en copie.' : 'Paquet refusé : ' + incoming.report.errors.join(' · ');
    paintIncoming();
  }
  function toBackup(text, source){
    S.closeDialog();
    const ui = window.NutriBackupUI;
    if(ui && typeof ui.receiveText === 'function') ui.receiveText(text, source || '');
  }
  async function applyIncoming(){
    if(!incoming || incoming.busy || !incoming.report || !incoming.report.ok) return;
    const current = incoming;
    current.busy = true;
    current.status = '';
    paintIncoming();
    const result = await X.applyPack(current.value, { onPhotos(){ current.status = 'Enregistrement des photos…'; if(incoming === current) paintIncoming(); } });
    current.busy = false;
    if(incoming !== current){ if(shown()) paintPage(); return; }
    if(!result || !result.ok){ current.status = (result && result.error) || 'Import refusé.'; return paintIncoming(); }
    const c = result.counts || {};
    current.step = 'done';
    current.done = 'Cartes ajoutées : ' + (c.ingredients || 0) + ' ingrédient(s), ' + (c.recipes || 0) + ' recette(s), ' + (c.menus || 0) + ' menu(s).';
    paintIncoming();
    if(shown()){ paintList(); paintPanel(); }
  }
  // v19.6.3 : un paquet de cartes chargé par erreur dans la sauvegarde s'ouvre dans cette fenêtre, plus dans l'ancienne « Recevoir des cartes ».
  window.NutriExchangeUI = Object.assign({}, window.NutriExchangeUI || {}, { receiveText:receive });
  // Une ancienne fenêtre de l'application (sauvegarde, archivage) s'ouvre telle quelle ; à sa fermeture, la page est relue.
  function legacy(overlayId, buttonId){
    const button = document.getElementById(buttonId);
    const done = button && S.aroundLegacy(overlayId, () => button.click(), () => { if(shown()) paintPage(); });
    if(!done){ const node = $('#receivestatus'); if(node) node.textContent = 'Fenêtre indisponible.'; }
  }

  const ACTIONS = new Set(['wpick', 'wunsend', 'wunsendyes', 'wunsendno', 'wsendtype', 'wsend', 'wsendall', 'wseal', 'wcopypack', 'wimportfile', 'wimportpaste', 'wimportcheck', 'wimportview',
    'wimportapply', 'wprevious', 'wnext', 'wviewdone', 'wtobackup', 'wbackup', 'warchive']);
  S.handlers.unshift({
    action(a){
      if(!ACTIONS.has(a.name)) return false;
      const inWindow = ['wimportcheck', 'wimportview', 'wimportapply', 'wprevious', 'wnext', 'wviewdone', 'wtobackup'].includes(a.name);
      if(inWindow ? !incoming : !shown()) return false;
      switch(a.name){
        case 'wsendtype':
          if(!['i', 'r', 'm'].includes(a.kind)) return true;
          state.type = a.kind; state.q = ''; state.cat = '';
          paintPage();
          $('[data-a="wsendtype:' + a.kind + '"]')?.focus();
          return true;
        case 'wpick':
          if(!PAGE_OF[a.kind]) return true;
          S.packPicking = true;
          if(window.NutriAppNav) window.NutriAppNav.navigate(PAGE_OF[a.kind]);
          window.scrollTo(0, 0);
          return true;
        case 'wunsend':
          if(!pack.has(a.key)) return true;
          asking = a.key;
          paintPanel();
          $('[data-a="wunsendno:' + a.key + '"]')?.focus({ preventScroll:true });
          return true;
        case 'wunsendno':
          asking = '';
          paintPanel();
          $('[data-a="wunsend:' + a.key + '"]')?.focus({ preventScroll:true });
          return true;
        case 'wunsendyes':
          asking = '';
          if(pack.has(a.key)) S.togglePack(a.key);
          packChanged();
          ($('#sendpanel .shelf .mark') || $('#picklib button'))?.focus({ preventScroll:true });
          return true;
        case 'wsend':
          S.togglePack(a.key);
          packChanged();
          return true;
        case 'wsendall': {
          const fresh = AD.exchangeItems(items(), state).map(card => R.keyOf(card)).filter(key => !pack.has(key));
          fresh.forEach(key => pack.add(key));
          S.paintTopbar();
          say(fresh.length ? R.plural(fresh.length, 'carte') + (fresh.length > 1 ? ' ajoutées' : ' ajoutée') + ' au paquet' : 'Toutes ces cartes sont déjà dans le paquet');
          packChanged();
          return true;
        }
        case 'wseal': {
          if(!pack.size) return true;
          const built = buildPack();
          // Même contrôle que l'export par sélection de l'application avant tout téléchargement.
          const validator = window.NutriAppState && window.NutriAppState.validateExchangePack;
          const report = typeof validator === 'function' ? validator(built) : { ok:true, errors:[] };
          if(!report.ok){ setStatus('Paquet non conforme, rien n’a été téléchargé : ' + (report.errors || []).join(' · ')); return true; }
          X.writeSender(meta.sender);
          const name = AD.packFileName(X.slug(meta.title), today(), built.meta.counts);
          X.downloadJSON(built, name);
          setStatus('Paquet téléchargé : « ' + name + ' ». Rien n’a été modifié dans ta bibliothèque.');
          return true;
        }
        case 'wcopypack':
          if(!pack.size) return true;
          X.writeSender(meta.sender);
          X.copyText(JSON.stringify(buildPack(), null, 2)).then(ok => setStatus(ok ? 'JSON du paquet copié.' : 'Copie impossible. Utilise le téléchargement.'));
          return true;
        case 'wimportfile': { const node = $('#receivestatus'); if(node) node.textContent = ''; $('#packfile')?.click(); return true; }
        case 'wimportpaste':
          incoming = { step:'paste', text:'', source:'', value:null, report:null, refusal:null, status:'', busy:false, done:'', cards:null, view:-1 };
          paintIncoming();
          dlg.querySelector('#packtext')?.focus();
          return true;
        case 'wimportcheck': receive(incoming.text, ''); return true;
        case 'wimportview':
          incoming.cards = AD.packCards(incoming.value);
          incoming.view = incoming.cards.length ? 0 : -1;
          paintIncoming();
          return true;
        case 'wprevious': if(incoming.view > 0){ incoming.view -= 1; paintIncoming(); dlg.querySelector('[data-a="wprevious"], [data-a="wnext"]')?.focus(); } return true;
        case 'wnext': if(incoming.cards && incoming.view < incoming.cards.length - 1){ incoming.view += 1; paintIncoming(); dlg.querySelector('[data-a="wnext"], .row [data-a="wviewdone"]')?.focus(); } return true;
        case 'wviewdone': incoming.view = -1; paintIncoming(); dlg.querySelector('[data-a="wimportview"]')?.focus(); return true;
        case 'wimportapply': applyIncoming(); return true;
        case 'wtobackup': toBackup(incoming.text, incoming.source); return true;
        case 'wbackup': legacy('backupOverlay', 'btnOpenBackup'); return true;
        case 'warchive': legacy('archiveOverlay', 'btnOpenArchive'); return true;
      }
      return false;
    }
  });
  root.addEventListener('input', event => {
    const t = event.target;
    if(t.id === 'packtext' && incoming){ incoming.text = t.value; incoming.refusal = null; return; }
    if(!shown()) return;
    if(t.id === 'sendquery'){ state.q = t.value; paintList(); return; }
    if(t.dataset && t.dataset.p && t.dataset.p in meta){
      meta[t.dataset.p] = t.value;
      // Seule la synthèse change : le panneau n'est pas redessiné, pour garder la saisie et le focus.
      const node = $('#packsummary');
      if(node) node.textContent = summaryText(packInfo());
    }
  });
  root.addEventListener('change', event => {
    const t = event.target;
    if(!shown()) return;
    if(t.id === 'sendcat'){ state.cat = t.value; paintList(); return; }
    if(t.id === 'packfile'){
      const file = t.files && t.files[0], out = $('#receivestatus');
      if(!file) return;
      file.text().then(text => {
        let value;
        try{ value = JSON.parse(text); }
        catch(_){ if(out) out.textContent = '« ' + file.name + ' » n’est pas un JSON lisible.'; return; }
        // Routage de l'application : paquet de cartes ou sauvegarde complète (detectImportKind).
        const detect = window.NutriExchangeUI && window.NutriExchangeUI.detectImportKind;
        if(typeof detect === 'function' && detect(value) === 'backup') toBackup(text, file.name);
        else receive(text, file.name);
      }).catch(() => { if(out) out.textContent = 'Lecture du fichier impossible.'; })
        .finally(() => { try{ t.value = ''; }catch(_){ /* champ en lecture seule */ } });
    }
  });
  root.addEventListener('toggle', event => {
    if(event.target.classList && event.target.classList.contains('packmeta')) meta.open = event.target.open;
  }, true);

  S.packListeners.push(() => { if(shown()) packChanged(); });
  S.registerPage('system', { show(){ status = ''; asking = ''; S.packPicking = false; paintPage(); } });
})();

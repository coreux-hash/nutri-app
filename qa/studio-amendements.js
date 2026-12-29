/* Amendements du propriétaire appliqués à la MAQUETTE pendant la mesure (qa/studio-compare.py).
   Même balisage et même règle d'ajustement que l'application (01-rendu.js : verso ; 04-page-ingredients.js : fitVerso). */
(function(){
  const base = verso;
  verso = function(k, i){
    const h = base(k, i), note = k === 'i' ? String(db[k][i].note || '').trim() : '';
    if(!note) return h;
    return h.replace('</div><div class="editbar">', '<div class="vnote"><span>Note</span><b>' + E(note) + '</b></div></div><div class="editbar">');
  };
  /* v19.3.1 — carte de menu allégée : au recto, ni statut, ni nombre de recettes, ni pastilles des moments ; au verso, le nombre
     de recettes rejoint le statut et le nombre de moments sous le nom. */
  const baseTile = tile;
  tile = function(x, i, m){
    const h = baseTile(x, i, m);
    return m ? h.replace(/<span class="between"><span class="tag st st-[a-z]+">[^<]*<\/span><small>[^<]*<\/small><\/span>/, '').replace(/<span class="lanes">(<span>[^<]*<\/span>)*<\/span>/, '') : h;
  };
  const versoWithNote = verso;
  verso = function(k, i){
    const h = versoWithNote(k, i);
    if(k !== 'm') return h;
    const n = db[k][i].rows.filter(r => r[1] === 'r').length;
    return h.replace(/(<div class="brief">[^<·]*) · /, '$1 · ' + plural(n, 'recette') + ' · ');
  };
  // Même règle que fitVerso (assets/js/studio/04-page-ingredients.js) : 3 lignes au plus, moins si la place manque.
  window.__fitVersos = function(){
    document.querySelectorAll('.flipcard.flipped').forEach(node => {
      const body = node.querySelector('.back .vbody'), box = body && body.querySelector('.vnote'), text = box && box.querySelector('b');
      if(!text) return;
      let lines = 3;
      box.hidden = false;
      text.style.webkitLineClamp = String(lines);
      while(lines > 0 && body.scrollHeight - body.clientHeight > 1){
        lines -= 1;
        if(lines) text.style.webkitLineClamp = String(lines); else box.hidden = true;
      }
    });
  };
  /* v19.2.1 — fenêtres de création, amendements du propriétaire (27 décembre 2026) : pas de bouton « Retirer la photo »
     (une croix sur la photo le remplace, hors flux) ; le champ « Nouvelle catégorie » n'est plus à côté de la liste
     (il apparaît sous elle quand « Autre » est choisi). */
  const baseDraw = draw;
  draw = function(){
    const out = baseDraw.apply(this, arguments);
    // v19.2.3 : plus de recherche ni de liste dans la fenêtre de recette ; cadre vide commun pour la photo.
    document.querySelectorAll('dialog.editor [data-a="xclearphoto"], dialog.editor .newcat, dialog.editor #picker').forEach(node => node.remove());
    const none = document.querySelector('dialog.editor #preview .pic.missing');
    if(none) none.outerHTML = '<span class="cover blank">' + I('leaf') + 'Sans photo</span>';
    const empty = document.querySelector('dialog.editor #rows > p');
    if(empty) empty.textContent = 'Aucun ingrédient pour l’instant. Choisis dans la bibliothèque ou colle des lignes.';
    return out;
  };
  /* v19.3.0 — Atelier de menu : la catégorie est la liste de l'application (Quotidien, Sport, Batch, Famille, Léger),
     pas un champ libre. Une catégorie hors liste déjà portée par le menu reste proposée. */
  const baseWorkshop = workshop;
  workshop = function(){
    const out = baseWorkshop.apply(this, arguments);
    const input = document.querySelector('#bench [data-f="category"]');
    if(input && input.tagName === 'INPUT'){
      const list = ['Quotidien', 'Sport', 'Batch', 'Famille', 'Léger'], current = draft.category || '';
      const all = [''].concat(list, current && !list.includes(current) ? [current] : []);
      input.outerHTML = '<select data-f="category">' + all.map(c => '<option value="' + E(c) + '"' + (c === current ? ' selected' : '') + '>' + E(c || 'Choisir') + '</option>').join('') + '</select>';
    }
    return out;
  };
  /* v19.4.0 — page Échanges. La maquette est une démonstration (« Simuler la réception », « Aucun fichier envoyé ») ;
     décisions du propriétaire du 28 décembre 2026 : le bouton télécharge le vrai paquet, et les textes de simulation
     laissent la place à ceux de l'application. Aucune géométrie n'est touchée ici. */
  const baseDeps = deps;
  deps = function(){
    return baseDeps.apply(this, arguments).replace('Références nécessaires en plus de la sélection. Simulation uniquement.', 'Elles voyagent avec le paquet : un menu emporte ses recettes, une recette ses ingrédients.');
  };
  const baseBundle = bundle;
  bundle = function(){
    const out = baseBundle.apply(this, arguments), panel = document.querySelector('#sendpanel');
    if(!panel) return out;
    panel.querySelectorAll(':scope > p').forEach(node => {
      if(node.textContent.startsWith('Découvre')) node.remove();
      else if(node.classList.contains('help')) node.textContent = 'Fichier exchange.v1 · Rien n’est modifié dans ta bibliothèque.';
    });
    const seal = panel.querySelector('[data-a="wseal"]');
    if(seal && seal.lastChild) seal.lastChild.textContent = 'Télécharger le paquet';
    return out;
  };
  const baseExchange = exchange;
  exchange = function(){
    const out = baseExchange.apply(this, arguments);
    const eyebrow = document.querySelector('main .eyebrow'), foot = document.querySelector('main footer');
    if(eyebrow) eyebrow.textContent = 'Paquets et sauvegardes';
    if(foot) foot.textContent = '';
    return out;
  };
})();

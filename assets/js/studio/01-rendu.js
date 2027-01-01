/* NutriApp v19.0.0 — Studio / rendu.
   Fonctions de rendu de la maquette NutriApp_Studio_v1.8.html, dans leur version finale (couches v1.0 à v1.8
   résolues), pour la coque et la page Ingrédients. Le balisage est celui de la maquette ; seules changent
   l'origine des données (modèle de carte de 02-adaptation.js au lieu du tableau de démonstration) et la clé
   des actions (identifiant de l'ingrédient au lieu de son rang).
   Fonctions pures : modèle -> chaîne HTML. Testé sous Node (pass23). */
(function(root, factory){
  const api = factory();
  if(typeof module === 'object' && module.exports) module.exports = api;
  if(root) root.NutriStudioRender = api;
})(typeof window !== 'undefined' ? window : null, function(){
  'use strict';

  const paths = {
    Collection:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    Compact:'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1',
    Atelier:'M2 12h20q-1 9-10 9T2 12ZM6 9Q6 6 10 5M14 9l6-7',
    box:'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M8 4l9 5v4',
    search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
    plus:'M12 4v16M4 12h16', minus:'M4 12h16', close:'M5 5l14 14M19 5L5 19', yes:'M3 12l6 6L21 5',
    leaf:'M4 19Q1 3 21 3Q22 20 4 19ZM3 22L15 10', back:'M21 12H3M11 4l-8 8 8 8'
  };
  const I = k => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[k] + '"/></svg>';
  const E = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const B = (a, t, c = '', l = '') => '<button data-a="' + E(a) + '" class="' + c + '" ' + (l ? 'aria-label="' + E(l) + '" title="' + E(l) + '"' : '') + '>' + t + '</button>';
  const action = (a, t, c = '', l = '') => B('x' + a, t, c, l);
  const A = (cmd, label, cls = '', alt = '') => B('w' + cmd, label, cls, alt);
  const fmt = v => Number(v).toLocaleString('fr-BE', { maximumFractionDigits:2 });
  // Arrondi d'affichage seulement : kcal entier, macros à une décimale.
  const nf = (v, j = 0) => Number(v).toLocaleString('fr-BE', { maximumFractionDigits:j ? 1 : 0 });
  const plural = (v, t) => v + ' ' + t + (v > 1 ? 's' : '');
  const keys = ['kcal', 'p', 'carbs', 'fat'];
  const modes = ['Collection', 'Compact'];
  const keyOf = card => (card.kind || 'i') + ':' + card.id;
  const tone = card => ' style="--tone:' + card.soft + '"';

  function opts(a, v){ return a.map((t, i) => '<option value="' + i + '" ' + (i === v ? 'selected' : '') + '>' + E(t) + '</option>').join(''); }
  function pic(x){ return x.thumb ? '<span class="pic"><img loading="lazy" alt="" src="' + x.thumb + '"></span>' : '<span class="pic missing">' + I('leaf') + '<span>Sans photo</span></span>'; }
  function stats(x){ return '<span class="stats">' + keys.map((k, j) => '<b class="stat"><strong>' + nf(x[k], j) + '</strong><span>' + ['kcal', 'P · g', 'G · g', 'L · g'][j] + '</span></b>').join('') + '</span>'; }
  function vline(a, b){ return '<div class="vline"><span>' + a + '</span><b>' + b + '</b></div>'; }

  // Jauge d'usage : trois segments, règle de l'application (usageStarsFromRate).
  function usageLabel(m){ return 'Usage recettes : ' + m.stars + '/3 · ' + fmt(Math.round(m.rate * 10) / 10) + ' % (' + m.used + '/' + m.total + ')'; }
  function pips(m){ return '<span class="use" role="img" title="' + usageLabel(m) + '" aria-label="' + usageLabel(m) + '">' + [0, 1, 2].map(j => '<i' + (j < m.stars ? ' class="on"' : '') + '></i>').join('') + '</span>'; }

  /* ----- coque ----- */
  function topbar(tabs, activeKey, packSize){
    return '<div class="logo"><svg viewBox="0 0 40 40"><rect x="3" y="6" width="23" height="29" rx="6" fill="#9dce99" transform="rotate(-12 14 20)"/><rect x="12" y="4" width="23" height="30" rx="6" transform="rotate(10 22 17)" fill="#ffda74"/><path d="M17 25Q14 12 30 11Q30 25 17 25M15 28l9-10" stroke="#154432" stroke-width="2" fill="none"/></svg>NutriApp</div><div class="tabs">'
      + tabs.map(tab => action('zone:' + tab.key, E(tab.label), tab.key === activeKey ? 'active' : '')).join('')
      + '</div>' + B('parcel', I('box') + 'Paquet <span class="count">' + packSize + '</span>', 'gold');
  }

  /* ----- page Ingrédients ----- */
  /* state : { layout:0|1, q, catIndex, sort, use, categories:[{key,label}], compose:Boolean } */
  const HEADS = { i:['Mes ingrédients', 'Ingrédient'], r:['Mes recettes', 'Recette'], m:['Mes menus', 'Menu'] };
  function sharedHead(state){
    const kind = state.kind || 'i';
    return '<div class="inghead"><div class="switch" role="group" aria-label="Affichage">'
      + [0, 1].map(i => action('view:' + i, '<span class="vi" aria-hidden="true">' + I(modes[i]) + '</span><span class="vt">' + modes[i] + '</span>', state.layout === i ? 'active' : '').replace('<button', '<button aria-pressed="' + (state.layout === i) + '"')).join('')
      + '</div>'
      + (state.compose ? B('composeback', I('back') + 'Retour recette', 'gold', 'Revenir à la recette avec les ingrédients cochés') : '')
      // v19.4.1 : choix des cartes du paquet dans la bibliothèque (le colis de chaque carte), puis retour à Échanges.
      + (state.pick && !state.compose ? B('packback', I('back') + 'Retour Échanges', 'gold', 'Revenir à Échanges avec les cartes choisies') : '')
      + action('new:' + kind, I('plus') + '<span>' + HEADS[kind][1] + '</span>', 'primary')
      + '</div><div class="between heading libtitle"><div><div class="eyebrow">Bibliothèque</div><h1>' + HEADS[kind][0] + '</h1></div></div>'
      // v19.5.0 : choix des cartes d'un moment du menu, depuis l'Atelier (cases à cocher), puis retour à l'Atelier.
      + (state.menuPick ? '<div class="pickbar"><b id="pickinfo" role="status">' + E(state.menuPick) + '</b>'
        + B('menuback', I('back') + 'Retour à l’Atelier', 'gold', 'Revenir à l’Atelier avec les cartes cochées') + '</div>' : '');
  }
  /* v19.9.0, décisions du propriétaire (1er janvier 2027), smartphone seulement (760 px et moins, voir ajouts.css) :
     titre, nombre, affichage et loupe dans un bandeau fixe ; les cellules de recherche s'ouvrent sous lui, par deux ;
     « + » flottant. Au-dessus de 760 px, .libbar ne compte pas (display:contents) et rien ne change. */
  const barFoot = () => '<div class="barfoot">' + B('libclear', 'Effacer') + B('libclose', 'Voir', 'primary') + '</div>';
  const libraryBar = html => '<div class="libbar">' + html + B('libsearch', I('search'), 'loupe', 'Rechercher et filtrer') + '<div class="puces"></div></div>';
  // list : [{ id, label }], filtres actifs, retirables un par un.
  const barChips = list => list.map(x => B('libdrop:' + x.id, '<span>' + E(x.label) + '</span>' + I('close'), '', 'Retirer le filtre ' + x.label)).join('');
  function controls(state, usageChoices, sorts){
    const filters = ['Toutes catégories', ...state.categories.map(c => c.label), 'Sans photo'];
    return '<div class="bar common"><div class="searchrow"><label class="search">' + I('search')
      + '<input type="search" aria-label="Recherche" id="query" placeholder="Rechercher un ingrédient…" value="' + E(state.q) + '"></label></div>'
      + '<select aria-label="Catégorie et filtres" id="cat">' + opts(filters, state.catIndex) + '</select>'
      + '<select id="sort" aria-label="Tri">' + opts(sorts, state.sort) + '</select>'
      + '<select id="useChoice" aria-label="Usage culinaire" title="Usage dans les recettes">' + opts(usageChoices, state.use) + '</select>' + barFoot() + '</div>';
  }
  function page(state, usageChoices, sorts){
    return libraryBar(sharedHead(state) + controls(state, usageChoices, sorts)
      + '<div class="between meta"><b id="num"></b><span>Pour 100 g · P / G / L en g</span></div>')
      + '<div id="notices"></div>'
      + '<div class="grid ' + (state.layout ? 'compact' : '') + '" id="grid"></div><footer></footer>';
  }
  function countText(shown, total){ return plural(shown, 'ingrédient') + (shown < total ? ' sur ' + total : ''); }
  function emptyFiltered(){ return '<div class="empty">Aucun ingrédient trouvé.' + B('reset', 'Effacer les filtres') + '</div>'; }
  function emptyLibrary(){ return '<div class="empty">Aucun ingrédient enregistré. Utilise « + » pour créer la première carte.</div>'; }

  /* ----- carte recto / verso ----- */
  function tools(x, inPack){
    return '<div class="tools"><button class="catcell" tabindex="-1" data-a="wflip:' + E(keyOf(x)) + '" aria-label="Catégorie ' + E(x.categoryLabel) + '. Retourner la carte.">' + E(x.categoryLabel) + '</button>'
      + B('pack:' + keyOf(x), I(inPack ? 'yes' : 'box'), 'icon ' + (inPack ? 'on' : ''), inPack ? 'Retirer du paquet' : 'Ajouter au paquet') + '</div>';
  }
  function verso(x){
    const key = keyOf(x), c = x.convs.map(u => ['1 ' + u.short, fmt(u.grams) + ' g']), m = x.usage, nm = x.menus;
    const body = '<div class="vbody" role="button" tabindex="0" aria-label="Retour au recto de ' + E(x.name) + '"><h3>' + E(x.name) + '</h3>'
      + '<div class="compactSummary"><span>' + E(x.profileLabel) + ' · ' + E(x.unitLabel) + (nm ? ' · ' + plural(nm, 'menu') : '') + '</span>'
      + '<span class="vuse">Recettes ' + pips(m) + (m.total ? m.used + '/' + m.total : '—') + '</span></div>'
      + '<div class="vlines">' + vline('Profil', E(x.profileLabel)) + vline('Unité par défaut', E(x.unitLabel))
      + c.slice(0, 2).map(([t, v]) => vline(t, v)).join('')
      + vline('Recettes', m.total ? '<span class="vuse">' + pips(m) + m.used + '/' + m.total + '</span>' : '—') + '</div>'
      + ((c.length > 2 || nm) ? '<div class="more">' + [c.length > 2 ? '+ ' + plural(c.length - 2, 'conversion') : '', nm ? plural(nm, 'menu') : ''].filter(Boolean).join(' · ') + '</div>' : '')
      // v19.0.3, amendement du propriétaire : début de la note au verso (3 lignes, réglé par amendements-maquette.css).
      + (x.note ? '<div class="vnote"><span>Note</span><b>' + E(x.note) + '</b></div>' : '')
      + '</div>';
    return body + '<div class="editbar">' + A('edit:' + key, 'Modifier', 'primary') + A('copy:' + key, 'Copier', 'duplicate') + '</div>'
      + '<div class="footbar">' + A('del:' + key, I('close'), 'erase', 'Supprimer ' + x.name)
      + B('zfull:' + key, I('leaf') + 'Fiche <span aria-hidden="true">›</span>', 'vfiche', 'Ouvrir la fiche complète de ' + x.name) + '</div>';
  }
  function wrap(x, front, backCls, flipped, back){
    const key = keyOf(x);
    return '<div style="--cat:' + x.cat + ';--deep:' + x.deep + '" class="flipcard' + (flipped ? ' flipped' : '') + '" data-key="' + E(key) + '"><div class="flipper">'
      + front.replace('class="', 'class="face front ').replace('>', (flipped ? ' inert' : '') + '>')
      + '<div class="' + backCls + ' face back" style="--tone:' + x.soft + '"' + (flipped ? '' : ' inert') + '>' + (flipped ? (back || verso)(x) : '') + '</div></div></div>';
  }
  /* v19.5.0 — case à cocher d'une carte pendant le choix pour un moment du menu. choose : true, false, ou absent (pas de case). */
  function menuPick(x, choose){
    return choose === undefined ? '' : '<label class="pickbox"><input type="checkbox" data-mpick="' + E(keyOf(x)) + '"' + (choose ? ' checked' : '')
      + ' aria-label="Choisir ' + E(x.name) + ' pour le menu"></label>';
  }
  /* o : { flipped, inPack, compose, picked, choose }. v19.0.2 : le nom tient sur une ligne (amendements-maquette.css) ; l'info-bulle le donne en entier. */
  function card(x, o){
    const s = o || {}, key = E(keyOf(x));
    // Hors maquette, décision du propriétaire : case à cocher visible seulement pendant le choix d'ingrédients pour une recette.
    const pick = s.compose ? '<label class="pickbox"><input type="checkbox" data-pick="' + E(x.id) + '"' + (s.picked ? ' checked' : '') + ' aria-label="Choisir ' + E(x.name) + ' pour la recette"></label>' : menuPick(x, s.choose);
    return wrap(x, '<article class="card" data-a="wflip:' + key + '"' + tone(x) + '><button class="look" data-a="wflip:' + key + '" aria-label="Retourner la carte ' + E(x.name) + '">'
      + pic(x) + '<span class="info"><span class="name" title="' + E(x.name) + '">' + E(x.name) + '</span></span>' + stats(x) + '</button>' + tools(x, !!s.inPack) + pick + '</article>', 'card', !!s.flipped);
  }

  /* ===== v19.1.0 — page Recettes (maquette : library, books, tile, cover, verso, full, serving) ===== */
  function cover(x){
    return x.thumb ? '<span class="cover"><span class="dish user" style="background-image:url(' + x.thumb + ')"></span></span>'
      : '<span class="cover blank">' + I('Atelier') + 'Sans photo</span>';
  }
  /* state : { layout, q, catIndex, sort, categories:[{key,label}] } */
  function recipeControls(state, sorts){
    const filters = ['Toutes catégories', ...state.categories.map(c => c.label), 'Sans photo'];
    return '<div class="bar common"><div class="searchrow"><label class="search">' + I('search')
      + '<input type="search" aria-label="Recherche" id="find" placeholder="Rechercher une recette…" value="' + E(state.q) + '"></label></div>'
      + '<select aria-label="Catégorie et filtres" id="group">' + opts(filters, state.catIndex) + '</select>'
      + '<select id="booksort" aria-label="Tri">' + opts(sorts, state.sort) + '</select>' + barFoot() + '</div>';
  }
  function recipePage(state, sorts){
    return libraryBar(sharedHead(Object.assign({}, state, { kind:'r' })) + recipeControls(state, sorts)
      + '<div class="between meta"><b id="found"></b><span>Par part · P / G / L en g</span></div>')
      + '<div id="notices"></div>'
      + '<div class="book ' + (state.layout ? 'dense ' : '') + '"></div><footer></footer>';
  }
  function recipeCountText(shown, total){ return plural(shown, 'recette') + (shown < total ? ' sur ' + total : ''); }
  function recipeEmptyFiltered(){ return '<div class="empty">Aucun résultat.' + action('clear', 'Effacer les filtres') + '</div>'; }
  function recipeEmptyLibrary(){ return '<div class="empty">Aucune recette enregistrée. Utilise « + » pour créer la première carte.</div>'; }
  // Hors maquette, repris de l'application : une recette dont un ingrédient manque n'affiche pas de valeurs.
  function recipeStats(x){
    // Retour du propriétaire (28 décembre 2026) : mention discrète, en italique, avec ce qu'elle veut dire.
    return x.missing.length ? '<span class="stats absent"><em>Source absente</em><small>Valeurs nutritionnelles absentes : complète ta recette.</small></span>' : stats(x);
  }
  function names(a, n){ return a.length ? E(a.slice(0, n).join(', ')) + (a.length > n ? ' +' + (a.length - n) : '') : ''; }
  function recipeBrief(x){ return plural(x.parts, 'part') + ' · ' + plural(x.count, 'ingrédient'); }
  /* x.lines : une entrée par ligne de la recette, quantité pour une part, dans l'unité saisie (décision du propriétaire). */
  function recipeVerso(x){
    const key = keyOf(x);
    const extra = x.lines.slice(0, 4).map(l => '<div><span>' + E(l.name) + '</span><b>' + E(l.text) + '</b></div>').join('')
      + (x.lines.length > 4 ? '<small>+ ' + (x.lines.length - 4) + ' autres ingrédients</small>' : '');
    return '<div class="vbody" role="button" tabindex="0" aria-label="Retour au recto de ' + E(x.name) + '"><h3>' + E(x.name) + '</h3>'
      + '<div class="brief">' + E(recipeBrief(x)) + '</div><p>' + names(x.lines.map(l => l.name), 3) + '</p><div class="summaryLines">' + extra + '</div></div>'
      + '<div class="editbar">' + A('edit:' + key, 'Modifier', 'primary') + A('copy:' + key, 'Copier', 'duplicate') + '</div>'
      + '<div class="footbar">' + A('del:' + key, I('close'), 'erase', 'Supprimer ' + x.name)
      + B('zfull:' + key, I('leaf') + 'Fiche <span aria-hidden="true">›</span>', 'vfiche', 'Ouvrir la fiche complète de ' + x.name) + '</div>';
  }
  /* o : { flipped, inPack }. Amendement du propriétaire : le nom tient sur une ligne ; l'info-bulle le donne en entier. */
  function tile(x, o){
    const s = o || {}, key = E(keyOf(x)), pk = !!s.inPack;
    const h = '<div class="tile" data-a="wflip:' + key + '">' + cover(x) + '<span class="content"><strong title="' + E(x.name) + '">' + E(x.name) + '</strong>'
      + '<small>' + [plural(x.parts, 'part'), plural(x.count, 'ingrédient'), E(x.prepTime)].filter(Boolean).join(' · ') + '</small>' + recipeStats(x)
      + '<span class="tools"><button class="catcell" style="--tone:' + x.soft + '" data-a="wflip:' + key + '" aria-label="' + E((x.categoryLabel || 'Sans catégorie') + '. Retourner la carte ' + x.name) + '">' + E(x.categoryLabel || 'Recette') + '</button>'
      + A('pk:' + keyOf(x), I(pk ? 'yes' : 'box'), 'icon ' + (pk ? 'on' : ''), pk ? 'Retirer du paquet' : 'Ajouter au paquet') + '</span></span>' + menuPick(x, s.choose) + '</div>';
    return wrap(x, h, 'tile', !!s.flipped, recipeVerso);
  }
  /* o : { portion, lines:[{ingredientId,name,thumb,text}] } — quantités pour « portion » parts. */
  function serving(x, o){
    const portion = o.portion;
    const scaled = { kcal:x.kcal * portion, p:x.p * portion, carbs:x.carbs * portion, fat:x.fat * portion };
    const head = '<div class="between"><b>Quantités pour ' + fmt(portion) + (portion > 1 ? ' parts' : ' part') + '</b><div class="row">'
      + B('zminus', '−', 'icon', 'Retirer une demi-part') + B('zoriginal', 'Initial') + B('zplus', '+', 'icon', 'Ajouter une demi-part') + '</div></div>';
    const values = x.missing.length
      // Hors maquette, repris de l'application (fiche recette, v18.1.13).
      ? '<p class="absent" role="status">Source absente — ' + E(x.missing.join(', ')) + '. Totaux et conversion indisponibles. Dans Modifier, sélectionne les ingrédients manquants.</p>'
      : stats(scaled) + '<small>Énergie et macros pour la quantité choisie · recette d’origine inchangée</small>'
        // Hors maquette : totaux de la recette, donnés par la fiche de la v18.1.13.
        + '<small class="whole">Recette entière · ' + plural(x.parts, 'part') + ' · ' + nf(x.total.kcal) + ' kcal · P ' + nf(x.total.p, 1) + ' g · G ' + nf(x.total.carbs, 1) + ' g · L ' + nf(x.total.fat, 1) + ' g</small>';
    return head + values
      + o.lines.map(l => '<div class="line">' + pic(l) + (l.ingredientId ? B('zlink:i:' + l.ingredientId, E(l.name), 'grow bare') : '<b class="grow">' + E(l.name) + '</b>') + '<b>' + E(l.text) + '</b></div>').join('')
      + (x.cookedWeight ? '<p>Poids cuit estimé · ' + fmt(x.cookedWeight * portion / x.parts) + ' g</p>' : '');
  }
  /* o : { portion, lines, inPack } */
  function recipeRecord(x, o){
    const s = o || {}, key = keyOf(x);
    const details = cover(x) + '<h2>' + E(x.name) + '</h2><p>' + E([x.categoryLabel, x.tags, x.prepTime].filter(Boolean).join(' · ')) + '</p>'
      + '<div id="serving">' + serving(x, s) + '</div>'
      + (x.prep ? '<h3>Préparation</h3><p>' + E(x.prep) + '</p>' : '');
    const buttons = B('zshare:' + key, I('box') + (s.inPack ? 'Retirer du paquet' : 'Ajouter au paquet'), '') + B('zprint', 'Imprimer') + B('zphoto:' + key, 'Photo')
      + (x.missing.length ? '' : B('zconvert:' + key, 'En ingrédient'))
      // Hors maquette, décisions du propriétaire : case « Suivi » de la v18 placée ici, partage gardé jusqu'à la v19.4.0.
      + suiviButton(x);
    return frame('Fiche complète', details + '<div class="extra">' + buttons + '</div>', B('zback', s.back ? 'Retour' : 'Fermer') + B('zmodify:' + key, 'Modifier', 'primary'));
  }
  function suiviLabel(x){ return 'Suivi calories : ' + (x.suivi ? 'proposée' : 'non proposée'); }
  function suiviButton(x){
    return B('zsuivi:' + keyOf(x), suiviLabel(x), 'suivi' + (x.suivi ? ' on' : ''), 'Proposer cette recette dans Suivi calories').replace('<button', '<button aria-pressed="' + !!x.suivi + '"');
  }

  /* ===== v19.2.0 — fenêtres de création (maquette : frame, draw, field, photoField, unitsStep, prefillUI, picker, hits, rows, rsummary) ===== */
  const STEPS = { i:['Identité', 'Unités', 'Macros'], r:['Identité', 'Ingrédients', 'Préparation'] };
  const MACRO_LABELS = ['Calories (kcal)', 'Protéines (g)', 'Glucides (g)', 'Lipides (g)'];
  const FIELD_LABELS = { name:'Nom', categoryId:'Catégorie', kcal:'Calories (kcal)', p:'Protéines (g)', carbs:'Glucides (g)', fat:'Lipides (g)' };
  const UNIT_ROWS = [['ml', 'Millilitre'], ['piece', 'Pièce'], ['tbsp', 'C. à soupe'], ['tsp', 'C. à café']];
  const ULAB = { g:'g', ml:'ml', piece:'pièce', tbsp:'c. à s.', tsp:'c. à c.' };
  /* type : 'text' | 'number' | 'area' | [{value,label}] (liste). */
  function field(draft, k, label, wide, type, ph){
    const t = type || 'text', v = E(draft[k] == null ? '' : draft[k]);
    const control = t === 'area' ? '<textarea data-f="' + k + '" placeholder="' + E(ph || '') + '">' + v + '</textarea>'
      : Array.isArray(t) ? '<select data-f="' + k + '">' + t.map(o => '<option value="' + E(o.value) + '" ' + (String(draft[k]) === String(o.value) ? 'selected' : '') + '>' + E(o.label) + '</option>').join('') + '</select>'
      : '<input data-f="' + k + '" type="' + t + '" placeholder="' + E(ph || '') + '" value="' + v + '" ' + (t === 'number' ? 'min="0" step="any" inputmode="decimal"' : '') + '>';
    return '<label class="' + (wide ? 'wide' : '') + '">' + label + control + '</label>';
  }
  // Amendement du propriétaire (27 décembre 2026) : pas de bouton « Retirer la photo » ; une petite croix dans le coin de la photo.
  // Retour du propriétaire (28 décembre 2026) : sans photo, la fenêtre de l'ingrédient montre le même cadre vide que celle
  // de la recette ; il annonce où la photo viendra se placer.
  function photoBlank(icon){ return '<span class="cover blank">' + I(icon) + 'Sans photo</span>'; }
  function photoPreview(preview, has){
    return preview + (has ? action('clearphoto', I('close'), 'photox', 'Retirer la photo') : '');
  }
  function photoField(preview, has){
    return '<div class="wide"><div id="preview">' + photoPreview(preview, has) + '</div><label>Photo facultative<input id="file" type="file" accept="image/png,image/jpeg,image/webp"></label></div>';
  }
  function unitsStep(draft, enabled){
    const liquid = draft.profile === 'liquid';
    return '<div class="fields">' + field(draft, 'profile', 'Profil', false, [{ value:'solid', label:'Solide' }, { value:'liquid', label:'Liquide' }])
      + '<label>Unité par défaut<select data-f="defaultUnit">' + ['g', ...enabled].map(u => '<option value="' + u + '" ' + (draft.defaultUnit === u ? 'selected' : '') + '>' + ULAB[u] + '</option>').join('') + '</select></label></div>'
      + '<p class="help">Le gramme est toujours disponible : c’est la référence du calcul. Coche les autres unités utiles et indique leur poids réel.</p>'
      + '<div class="unitgrid">' + UNIT_ROWS.map(([u, t]) => {
        const on = enabled.includes(u), lock = u === 'ml' && !liquid;
        return '<div class="unitbox ' + (on ? 'on' : '') + (lock ? ' off' : '') + '"><label class="chk"><input type="checkbox" data-unit="' + u + '" ' + (on ? 'checked ' : '') + (lock ? 'disabled' : '') + '>' + t + '</label>'
          + (lock ? '<small>Réservé au profil liquide.</small>' : on ? '<label>Poids en g<input data-w="' + u + '" type="number" min="0" step="any" inputmode="decimal" value="' + E(draft.units[u].weight) + '"></label>' : '') + '</div>';
      }).join('') + '</div>';
  }
  /* pre : { mode:''|'paste'|'scan', text, vals, photo, prop:{rows,note}|null, items:[…]|null, error, status } ; o : { kind, applied, replaced, labels } */
  function prefill(pre, o){
    const ing = o.kind === 'i';
    let h = '<div class="prefill"><b>Préremplir</b>' + A('pre:paste', ing ? 'Coller une ligne' : 'Coller des lignes', '', '').replace('<button', '<button aria-pressed="' + (pre.mode === 'paste') + '"')
      + A('pre:scan', 'Scanner').replace('<button', '<button aria-pressed="' + (pre.mode === 'scan') + '"') + '</div>';
    if(ing && o.applied) h += '<div class="undo" role="status"><span><b>Préremplissage appliqué.</b> '
      + (o.replaced ? (o.replaced > 1 ? o.replaced + ' champs remplacés, signalés' : '1 champ remplacé, signalé') + ' en orange. ' : '')
      + 'Rien n’est enregistré tant que tu ne valides pas.</span>' + A('preundo', 'Annuler le préremplissage') + '</div>';
    if(!pre.mode) return h;
    h += '<div class="prepanel">';
    if(pre.mode === 'scan') h += '<label>Photo de l’étiquette ou de la recette<input id="prefile" type="file" accept="image/*" capture="environment"></label>'
      + (pre.photo ? '<img alt="Photo choisie" src="' + pre.photo + '">' : '')
      // Texte propre à l'application : la maquette ne reconnaît rien, l'application lit la photo.
      + '<small>' + E(pre.status || 'La lecture de la photo demande une connexion. Vérifie toujours les valeurs proposées.') + '</small>';
    if(ing && pre.mode === 'scan') h += '<div class="row4">' + keys.map((k, j) => '<label>' + ['kcal', 'P · g', 'G · g', 'L · g'][j] + '<input data-pv="' + k + '" inputmode="decimal" value="' + E(pre.vals[k]) + '"></label>').join('') + '</div>';
    else h += '<label>' + (ing ? 'Ligne à importer' : 'Lignes à importer') + '<textarea id="pretext" placeholder="' + (ing ? 'nom; kcal:x; p:x; g:x; l:x; cat:optionnel' : '200 g farine&#10;2 oeufs&#10;miel: 10 g') + '">' + E(pre.text) + '</textarea></label>'
      + (ing ? '<small>Format : <code>nom; kcal:x; p:x; g:x; l:x; cat:optionnel</code></small>' : '<small>Une ligne par ingrédient. Les lignes reconnues sont ajoutées, jamais remplacées.</small>');
    h += '<div class="rowb">' + (pre.mode === 'paste' ? A('pretpl', 'Insérer un modèle') : '') + A('preview', 'Voir avant', 'primary') + A('pre:', 'Fermer', 'bare') + '</div>'
      + (pre.error ? '<span class="flag bad" role="alert" style="white-space:normal">' + E(pre.error) + '</span>' : '');
    if(ing && pre.prop) h += '<div class="propose"><div class="pr"><span>Champ</span><span>Actuel</span><span>Proposé</span><span></span></div>'
      + pre.prop.rows.map(r => '<div class="pr"><b>' + FIELD_LABELS[r.f] + '</b><span>' + (r.cur === '' ? '—' : E(r.curLabel == null ? r.cur : r.curLabel)) + '</span><b>' + E(r.label == null ? (typeof r.v === 'number' ? fmt(r.v) : r.v) : r.label) + '</b>'
        + '<span class="flag ' + r.state + '">' + ({ new:'Nouveau', rep:'Remplace', same:'Identique' })[r.state] + '</span></div>').join('') + '</div>'
      + (pre.prop.note ? '<small>' + E(pre.prop.note) + '</small>' : '')
      + '<div class="rowb">' + A('preapply', pre.prop.rows.some(r => r.state === 'rep') ? 'Appliquer et remplacer ' + plural(pre.prop.rows.filter(r => r.state === 'rep').length, 'champ') : 'Préremplir la fiche', 'primary') + '</div>';
    if(!ing && pre.items) h += '<div class="propose"><div class="pr"><span>Ligne</span><span>Ingrédient trouvé</span><span>Quantité</span><span></span></div>'
      + pre.items.map(t => '<div class="pr"><span>' + E(t.raw) + '</span><b>' + (t.name ? E(t.name) : '—') + '</b><span>' + E(t.ok ? t.qtyText : t.why) + '</span>'
        + '<span class="flag ' + (t.ok ? 'new' : 'bad') + '">' + (t.ok ? 'Ajoutable' : 'À compléter') + '</span></div>').join('') + '</div>'
      + '<div class="rowb">' + (pre.items.some(t => t.ok) ? A('preadd', 'Ajouter ' + plural(pre.items.filter(t => t.ok).length, 'ligne'), 'primary') : '') + '</div>';
    return h + '</div>';
  }
  function picker(total){
    return '<p><input type="search" id="lookup" aria-label="Rechercher" placeholder="Rechercher parmi ' + total + ' ingrédients…"></p><div class="hits"></div>';
  }
  /* list : [{id,name,thumb}] (20 au plus). */
  function hits(list){
    return list.map(x => action('include:' + x.id, pic(x) + '<span class="grow">' + E(x.name) + '</span>' + I('plus'), 'hit')).join('')
      || '<small>Aucun autre résultat. Vérifie les éléments ajoutés.</small>';
  }
  /* list : [{ name, categoryLabel, thumb, qty, unit, units:[…], grams, fresh, absent, swap }]. */
  function editorRows(list){
    return list.map((r, i) => '<div class="line rline">' + pic(r) + '<div class="grow"><small>'
      // Hors maquette, décision du propriétaire : une ligne dont l'ingrédient manque est signalée et se remplace.
      + (r.absent ? '<span class="flag bad">Source absente</span>' : E(r.categoryLabel) + (r.cookLabel ? ' <em class="cook"><i>·</i> ' + E(r.cookLabel) + '</em>' : '')) + (r.fresh ? ' · <span class="flag new">Ajoutée</span>' : '') + '</small><br><b>' + E(r.name) + '</b>'
      + '<span class="eq" id="eq' + i + '">' + (r.unit !== 'g' && r.grams > 0 ? '= ' + fmt(r.grams) + ' g' : '') + '</span></div>'
      + (r.absent ? A('swap:' + i, 'Remplacer') : '')
      + action('rm:' + i, I('close'), 'icon bare', 'Retirer ' + r.name)
      + '<div class="qty"><input type="number" inputmode="decimal" min="0.01" step="any" max="99999" aria-label="Quantité de ' + E(r.name) + '" data-q="' + i + '" value="' + E(r.qty) + '">'
      + '<select aria-label="Unité de ' + E(r.name) + '" data-u="' + i + '">' + r.units.map(u => '<option value="' + u + '" ' + (r.unit === u ? 'selected' : '') + '>' + ULAB[u] + '</option>').join('') + '</select></div></div>').join('')
      || '<p>Aucun ingrédient pour l’instant. Choisis dans la bibliothèque ou colle des lignes.</p>';
  }
  /* t : { parts, perPart:{kcal,p,carbs,fat}, totalKcal, weight, cooked:Boolean, per100:{…} } — valeurs calculées par l'application. */
  function editorSummary(t){
    return '<div class="total"><b>Par part · ' + plural(t.parts, 'part') + '</b>' + stats(t.perPart) + '<small>Recette entière · ' + nf(t.totalKcal) + ' kcal · ' + fmt(t.weight) + ' g' + (t.cooked ? ' après cuisson' : '') + '</small></div>'
      + '<div class="review base100"><b>Base pour 100 g</b>' + stats(t.per100) + '</div>';
  }
  /* v19.6.2, décision du propriétaire (29 décembre 2026) : le nuancier d'Android ouvre d'abord huit couleurs toutes faites, et une
     page web ne peut pas le régler. Le carré ouvre donc les curseurs de NutriApp, sous la rangée (comportement : 03-coque.js).
     La couleur reste portée par un champ, au même identifiant qu'avant. */
  function colorWell(id, color){
    return '<input id="' + id + '" type="hidden" value="' + E(color) + '"><button type="button" class="colorwell" data-well="' + id + '" aria-expanded="false" aria-controls="' + id + 'tuner"'
      + ' aria-label="Régler la couleur de la nouvelle catégorie" title="Régler la couleur de la nouvelle catégorie"><span style="background:' + E(color) + '"></span></button>';
  }
  function colorTuner(id){
    const range = (key, label, max) => '<label>' + label + '<input type="range" data-tune="' + key + '" min="0" max="' + max + '" step="1"></label>';
    return '<div class="tuner" id="' + id + 'tuner" data-for="' + id + '" role="group" aria-label="Réglage de la couleur" hidden>'
      + range('h', 'Teinte', 360) + range('s', 'Saturation', 100) + range('v', 'Valeur', 100)
      + '<label class="hexline">Code couleur<input type="text" data-tune="hex" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false"></label></div>';
  }
  /* o : { kind, step, editing, draft, enabled, categories:[{value,label}], preview, pre, preOptions, total, customCategory, color } */
  function editorBody(o){
    const d = o.draft;
    if(o.kind === 'i'){
      if(o.step === 0) return prefill(o.pre, o.preOptions) + '<div class="fields">' + field(d, 'name', 'Nom *', true) + field(d, 'categoryId', 'Catégorie', true, o.categories) + photoField(o.preview, !!d.thumb) + '</div>';
      if(o.step === 1) return unitsStep(d, o.enabled);
      // v19.8.0, décision du propriétaire (1er janvier 2027) : cru ou cuit, facultatif, là où se saisissent les valeurs. Deux cases sur une ligne, une seule à la fois.
      return '<h3>Valeurs pour 100 g</h3><div class="fields">'
        + (d.profile === 'liquid' ? '' : '<div class="wide cookline" role="group" aria-label="Produit cru ou cuit, facultatif">' + [['raw', 'Cru'], ['cooked', 'Cuit']].map(c => '<label><input type="checkbox" data-ck="' + c[0] + '"' + (o.cookState === c[0] ? ' checked' : '') + '>' + c[1] + '</label>').join('') + '</div>'
          + '<small class="wide hint">Pèse l’ingrédient dans le même état que ces valeurs.</small>')
        + keys.map((k, i) => field(d, k, MACRO_LABELS[i] + ' *', false, 'number')).join('') + field(d, 'note', 'Note ou source', true, 'area') + '</div>';
    }
    if(o.step === 0) return '<div class="fields">' + field(d, 'name', 'Nom *', true) + field(d, 'categoryId', 'Catégorie', false, o.categories)
      /* Amendement du propriétaire (27 décembre 2026), repris de la v18 : le champ « Nouvelle catégorie » et sa palette
         n'apparaissent que si « Autre » est choisi. Suppression d'une catégorie personnalisée : hors maquette. */
      + (d.categoryId === 'autre' ? '<div class="wide catnew"><label>Nouvelle catégorie<input id="newcat" placeholder="Ex. Batch cooking"></label>'
        + colorWell('newcatcolor', o.color || '#D7A27E') + A('newcat', 'Ajouter') + colorTuner('newcatcolor')
        + '</div>' : '')
      + (o.customCategory ? '<div class="wide catdel">' + A('delcat', 'Supprimer la catégorie « ' + E(o.customCategory) + ' »', 'bare') + '</div>' : '')
      + field(d, 'tags', 'Mots-clés', true) + field(d, 'parts', 'Nombre de parts *', false, 'number') + field(d, 'prepTime', 'Durée', false, 'text', '20 min')
      + photoField(o.preview, !!d.thumb) + '</div>';
    // v19.6.4, décision du propriétaire (31 décembre 2026) : ordre d'une recette — nom, ingrédients, préparation. Le poids cuit se connaît à la fin.
    // Décisions du propriétaire (27 et 28 décembre 2026) : le choix se fait par la page Ingrédients, comme en v18 ;
    // la recherche et la liste de la maquette sont retirées de l'écran (picker et hits restent dans ce fichier).
    if(o.step === 1) return prefill(o.pre, o.preOptions) + '<div class="libbtn">' + A('library', I('Collection') + 'Choisir dans la bibliothèque', 'primary') + '<small>Coche les ingrédients sur la page, puis reviens à la recette.</small></div>'
      + '<div id="rows"></div><div id="summary"></div>';
    return '<div class="fields">' + field(d, 'prep', 'Préparation', true, 'area', 'Étapes, ordre, cuisson, astuces…')
      // Hors maquette, décision du propriétaire : le scan de la préparation de l'application.
      + '<div class="wide scanprep">' + A('scanprep', 'Scanner la préparation') + '<small id="scanstatus">' + E(o.scanStatus || 'La lecture de la photo demande une connexion.') + '</small><input id="prepfile" type="file" accept="image/*" capture="environment" hidden></div>'
      + field(d, 'cookedWeight', 'Poids total cuit en g (facultatif)', true, 'number')
      + '<small class="wide hint">Utile si le plat réduit (confiture, compote, sauce) : pèse-le fini, sans le récipient. Change les valeurs pour 100 g, pas celles par part.</small></div>';
  }
  function editorFrame(o){
    const title = (o.editing ? 'Modifier' : 'Créer') + (o.kind === 'r' ? ' une recette' : ' un ingrédient');
    const steps = '<div class="steps">' + STEPS[o.kind].map((t, i) => action('step:' + i, (i + 1) + ' · ' + t, i === o.step ? 'active' : '')).join('') + '</div>';
    const foot = action(o.step ? 'prevstep' : 'cancel', o.step ? 'Retour' : 'Annuler') + action(o.step === 2 ? 'save' : 'nextstep', o.step === 2 ? 'Enregistrer' : 'Continuer', 'primary');
    return '<div class="cap"><h2 id="heading">' + E(title) + '</h2>' + action('cancel', I('close'), 'icon', 'Fermer') + '</div>' + steps
      + '<div class="inside">' + editorBody(o) + '</div><div role="alert" class="warn"></div><div class="base">' + foot + '</div>';
  }

  /* ===== v19.3.0 — page Menus et Atelier (maquette : library, inspirations, tile, verso, full, workshop, paintSlots, panelSource, catalog, paintCard) ===== */
  const LANES = ['Matin', 'Midi', 'Soir', 'Snack'];
  const STAMPS = [['#ffedbc', 'leaf'], ['#ffe1d1', 'Atelier'], ['#dee7fe', 'Compact'], ['#e1efc9', 'Collection']];
  const KIND_LABEL = { r:'Recette', i:'Ingrédient', n:'Note' };
  function mosaic(x){
    return x.covers && x.covers.length ? '<span class="cover"><span class="mosaic">' + x.covers.map(thumb => cover({ thumb })).join('') + '</span></span>'
      : '<span class="cover blank">' + I('Compact') + 'Menu sans visuel</span>';
  }
  function moments(x){ return '<span class="lanes">' + LANES.map((l, j) => x.lanes[j] ? '<span>' + l + '</span>' : '').join('') + '</span>'; }
  /* models : [{ title, category }] */
  function inspirations(models){
    return '<details class="ideas"><summary>Trouver l’inspiration</summary><p>Utilise un modèle pour démarrer. Les suggestions sont des notes à remplacer par tes cartes.</p><div>'
      + models.map((m, i) => B('zidea:' + i, '<span class="tag">' + E(m.category) + '</span>' + E(m.title) + I('plus'))).join('') + '</div></details>';
  }
  /* state : { layout, q, filterIndex, sort, filters:[{key,label}] } */
  function menuControls(state, sorts){
    return '<div class="bar common"><div class="searchrow"><label class="search">' + I('search')
      + '<input type="search" aria-label="Recherche" id="find" placeholder="Rechercher un menu…" value="' + E(state.q) + '"></label></div>'
      + '<select aria-label="Catégorie et filtres" id="group">' + opts(['Toutes catégories', ...state.filters.map(f => f.label)], state.filterIndex) + '</select>'
      + '<select id="booksort" aria-label="Tri">' + opts(sorts, state.sort) + '</select>' + barFoot() + '</div>';
  }
  function menuPage(state, sorts, models){
    return libraryBar(sharedHead(Object.assign({}, state, { kind:'m' })) + inspirations(models || []) + menuControls(state, sorts)
      + '<div class="between meta"><b id="found"></b><span>Composition par moment de la journée</span></div>')
      + '<div id="notices"></div>'
      + '<div class="book ' + (state.layout ? 'dense ' : '') + 'menus"></div><footer></footer>';
  }
  function menuCountText(shown, total){ return plural(shown, 'menu') + (shown < total ? ' sur ' + total : ''); }
  function menuEmptyFiltered(){ return '<div class="empty">Aucun résultat.' + action('clear', 'Effacer les filtres') + '</div>'; }
  function menuEmptyLibrary(){ return '<div class="empty">Aucun menu enregistré. Utilise « + » pour composer le premier.</div>'; }
  function menuVerso(x){
    const key = keyOf(x);
    return '<div class="vbody" role="button" tabindex="0" aria-label="Retour au recto de ' + E(x.name) + '"><h3>' + E(x.name) + '</h3>'
      + '<div class="brief">' + x.statusLabel + ' · ' + plural(x.recipeCount, 'recette') + ' · ' + plural(x.moments, 'moment') + '</div><p>' + LANES.filter((_, j) => x.lanes[j]).join(' · ') + '</p>'
      + '<div class="summaryLines">' + LANES.map((l, j) => '<div><b>' + l + '</b><span>' + (E(x.rows.filter(r => r.lane === j).map(r => r.name).join(', ')) || '—') + '</span></div>').join('') + '</div></div>'
      // v19.4.7 : les deux rangées de boutons sont réunies dans .vbar, pour que la vue Compact les aligne sur une seule (amendements-maquette.css).
      + '<div class="vbar"><div class="editbar">' + A('edit:' + key, 'Modifier', 'primary') + A('copy:' + key, 'Copier', 'duplicate') + '</div>'
      + '<div class="footbar">' + A('del:' + key, I('close'), 'erase', 'Supprimer ' + x.name)
      + B('zfull:' + key, I('leaf') + 'Fiche <span aria-hidden="true">›</span>', 'vfiche', 'Ouvrir la fiche complète de ' + x.name) + '</div></div>';
  }
  /* v19.4.7 — total du menu au recto : mention (seulement si des lignes ne sont pas comptées), puis les quatre cases de la carte de recette. */
  function menuTotal(x){
    const t = x.total || { counted:0, lines:0 };
    if(!t.counted) return '<small class="tcount"></small><span class="stats absent"><em>Pas de total</em><small>' + (t.lines ? 'Aucune recette à compter dans ce menu.' : 'Menu vide.') + '</small></span>';
    const partial = t.counted < t.lines;
    return '<small class="tcount">' + (partial ? t.counted + (t.counted > 1 ? ' lignes sur ' : ' ligne sur ') + t.lines + (t.counted > 1 ? ' comptées' : ' comptée') + ' · 1 part par recette' : '') + '</small>'
      + stats(t).replace('class="stats"', 'class="stats' + (partial ? ' partial' : '') + '"');
  }
  /* o : { flipped, inPack }. Le nom tient sur une ligne (amendement du 27 décembre 2026) ; l'info-bulle le donne en entier. */
  function menuTile(x, o){
    const s = o || {}, key = E(keyOf(x)), pk = !!s.inPack;
    // Amendement du propriétaire (28 décembre 2026, v19.3.1) : le recto ne porte plus le statut, le nombre de recettes ni les
    // pastilles des moments ; ils se lisent au verso, sous le nom. La carte est moins haute.
    const h = '<div class="tile" data-a="wflip:' + key + '">' + mosaic(x) + '<span class="content">'
      + '<strong title="' + E(x.name) + '">' + E(x.name) + '</strong><small>' + E(x.objective) + '</small>' + menuTotal(x)
      + '<span class="tools"><button class="catcell" style="--tone:' + x.soft + '" data-a="wflip:' + key + '" aria-label="' + E((x.category || 'Sans catégorie') + '. Retourner la carte ' + x.name) + '">' + E(x.category || 'Menu') + '</button>'
      + A('pk:' + keyOf(x), I(pk ? 'yes' : 'box'), 'icon ' + (pk ? 'on' : ''), pk ? 'Retirer du paquet' : 'Ajouter au paquet') + '</span></span></div>';
    return wrap(x, h, 'tile', !!s.flipped, menuVerso);
  }
  /* o : { inPack } */
  function menuRecord(x, o){
    const s = o || {}, key = keyOf(x);
    const details = mosaic(x) + '<h2>' + E(x.name) + '</h2><p>' + E([x.category, x.tags, x.objective].filter(Boolean).join(' · ')) + '</p>'
      + '<span class="tag st-' + x.status + '">' + x.statusLabel + '</span>'
      + LANES.map((l, j) => '<h3>' + l + '</h3>' + (x.rows.filter(r => r.lane === j).map(r => '<div class="line"><b class="grow">' + E(r.name) + '</b>'
        + (r.k === 'n' || r.gone || !r.sourceId ? '' : B('zlink:' + r.k + ':' + r.sourceId, 'Voir')) + '</div>').join('') || '<p>Non renseigné</p>')).join('')
      + (x.prep ? '<h3>Organisation</h3><p>' + E(x.prep) + '</p>' : '');
    // v19.4.0, décision du propriétaire : « Partager la carte », « Exporter le paquet JSON » et « menu.v1 » quittent la fiche ;
    // le colis mène au Paquet, puis à la page Échanges.
    const buttons = B('zshare:' + key, I('box') + (s.inPack ? 'Retirer du paquet' : 'Ajouter au paquet'), '') + B('zprint', 'Imprimer');
    return frame('Fiche complète', details + '<div class="extra">' + buttons + '</div>', B('zback', 'Fermer') + B('zmodify:' + key, 'Ouvrir l’Atelier', 'primary'));
  }

  /* ----- Atelier ----- */
  /* o : { isNew, draft:{ title, category, tags, objective, prep }, categories:[libellés] } */
  /* v19.6.1, décisions du propriétaire (28 et 29 décembre 2026) : un « + » à côté de la liste ouvre une ligne
     Nom · couleur · Ajouter · × ; le carré de couleur ouvre les curseurs (v19.6.2). Une catégorie créée se supprime ici.
     o : { draft, categories:[String], newcat:{ name, color }|null, customCategory:String } */
  function benchFields(o){
    const d = o.draft, cats = [{ value:'', label:'Choisir' }].concat(o.categories.map(c => ({ value:c, label:c })));
    return field(d, 'category', 'Catégorie', false, cats) + A('catplus', I('plus'), 'catplus', 'Nouvelle catégorie') + field(d, 'tags', 'Mots-clés')
      + field(d, 'objective', 'Objectif', true) + field(d, 'prep', 'Organisation', true, 'area')
      + (o.newcat ? '<div class="catline"><label>Nouvelle catégorie<input id="mcatname" maxlength="40" placeholder="Ex. Semaine chargée" value="' + E(o.newcat.name || '') + '"></label>'
        + colorWell('mcatcolor', o.newcat.color) + A('catadd', 'Ajouter', 'primary') + A('catclose', I('close'), 'bare', 'Fermer la nouvelle catégorie') + colorTuner('mcatcolor') + '</div>' : '')
      + (o.customCategory ? '<div class="catdel">' + A('mcatdel', 'Supprimer la catégorie « ' + E(o.customCategory) + ' »', 'bare') + '</div>' : '');
  }
  function workshop(o){
    const d = o.draft;
    return '<section id="bench" class="studio"><div class="cap"><div><small>' + (o.isNew ? 'Nouveau menu' : 'Modifier le menu') + '</small><h2 id="studioHeading">Atelier de menu</h2></div>'
      + A('exit', I('back') + ' Mes menus', 'bare') + '</div>'
      // v19.5.0 : la carte vivante (carte de Collection) et le bloc « Ajouter au menu » à gauche ; nom, détails et moments à droite.
      + '<div class="board"><section class="panel"><div class="benchside"><div id="livecard"></div><div id="sidebox" class="addblock"></div></div><div class="benchmain">'
      + '<div class="titlefield">' + field(d, 'title', 'Nom du menu', true, 'text', 'Ex. Dimanche en famille') + '</div>'
      + '<details' + (o.open ? ' open' : '') + '><summary>Catégorie, objectif et organisation</summary><div class="fields">' + benchFields(o) + '</div></details><div id="lanes" class="quad"></div></div></section></div>'
      + '<div class="warn" role="status"></div><div class="base">' + A('wipe', 'Vider', 'bare', 'Vider la composition') + A('save', 'Enregistrer', 'primary') + '</div></section>';
  }
  /* v19.5.0, décision du propriétaire : la carte vivante est le recto de la carte de menu — Collection sur ordinateur, Compact
     sur téléphone (compact). Elle ne se retourne pas et ne porte aucune action : inerte. x : carte du brouillon (toMenuCard). */
  function liveCard(x, bump, compact){
    return '<div class="book menus livebook' + (compact ? ' dense' : '') + (bump ? ' bump' : '') + '" inert>'
      + menuTile(x, {}).replace(/ data-a="[^"]*"/g, '') + '</div>';
  }
  /* Vignette d'une ligne ou d'un choix. x : { k, thumb, soft } */
  function mini(x){
    if(x.k === 'n') return I('Compact');
    return x.k === 'i' ? '<div class="mini"' + (x.soft ? ' style="--tone:' + x.soft + '"' : '') + '>' + pic(x) + '</div>' : '<div class="mini">' + cover(x) + '</div>';
  }
  /* rows : lignes d'affichage, dans l'ordre du brouillon (l'index sert d'adresse aux actions) ; o : { lane, open, fresh } */
  function slots(rows, o){
    return LANES.map((l, j) => {
      const items = rows.map((r, i) => {
        if(r.lane !== j) return '';
        const nm = E(r.name), open = o.open === i;
        return '<div class="item' + (o.fresh === i ? ' new' : '') + '" draggable="true" data-drag="row:' + i + '">' + mini(r) + '<div class="grow"><b>' + nm + '</b><small>' + KIND_LABEL[r.k] + '</small></div>'
          + '<button class="more" data-a="wmore:' + i + '" aria-expanded="' + open + '" aria-label="Actions · ' + nm + '" title="Actions">⋯</button>'
          + (open ? '<div class="rowmenu" role="group" aria-label="Actions sur ' + nm + '">' + LANES.map((t, k) => k === j ? '' : A('to:' + i + ':' + k, '→ ' + t)).join('')
            + (r.k === 'n' ? A('editnote:' + i, 'Éditer') : '') + A('dup:' + i, 'Dupliquer') + A('drop:' + i, 'Retirer', 'danger') + '</div>' : '') + '</div>';
      }).join('');
      return '<section class="slot ' + (o.lane === j ? 'focused' : '') + '" data-slot="' + j + '"><div class="slotHead"><b><span class="stamp" style="--stamp:' + STAMPS[j][0] + '">' + I(STAMPS[j][1]) + '</span>' + l
        + ' <span class="counter">· ' + rows.filter(r => r.lane === j).length + '</span></b>' + A('choose:' + j, I('plus'), 'icon', 'Ajouter · ' + l) + '</div>'
        + items + '</section>'; // v19.5.0 : un seul bouton d'ajout par moment, le « + » de l'en-tête
    }).join('');
  }
  /* v19.5.0 — bloc « Ajouter au menu », à la place de la bibliothèque : le moment visé, puis les boutons de la page Échanges qui
     mènent aux pages Recettes et Ingrédients (cases à cocher), et la note libre.
     o : { tray, lane, note:Boolean, noteText, editing, counts:{ r, i } } */
  function sourcePanel(o){
    const c = o.counts || {};
    const lib = (k, label) => A('lib:' + k, I('Collection') + '<span class="grow">' + label + '</span>' + (c[k] ? '<b>' + c[k] + '</b>' : ''), 'primary', 'Choisir des ' + label.toLowerCase() + ' dans la bibliothèque');
    const content = '<div class="between"><h3>Ajouter au menu</h3>' + (o.tray ? A('done', 'Fermer', 'bare') : '') + '</div>'
      + '<label>Au moment<select id="aim">' + opts(LANES, o.lane) + '</select></label>'
      + (o.note
        ? '<label>Note libre<textarea id="notepad" placeholder="Une idée ou une consigne…">' + E(o.noteText || '') + '</textarea></label>'
          + '<div class="picklib">' + A('note', o.editing ? 'Valider la note' : 'Ajouter la note', 'primary') + A('src:r', 'Annuler', 'plain') + '</div>'
        : '<div class="picklib">' + lib('r', 'Recettes') + lib('i', 'Ingrédients') + A('src:n', '<span class="grow">Note libre</span>', 'plain') + '</div>')
      + '<small role="status" id="feedback">' + (o.note ? 'La note s’ajoute au moment choisi.' : 'Coche les cartes sur leur page, puis reviens à l’Atelier.') + '</small>';
    return o.tray ? '<section class="sourcePanel addblock">' + content + '</section>' : content;
  }
  /* shown : [{ k, id, name, label, thumb, soft, times }] ; rest : cartes non encore affichées. */
  function catalog(shown, rest){
    return (shown.map(x => '<button class="hit " draggable="true" data-drag="' + E(x.k + ':' + x.id) + '" data-a="wadd:' + E(x.k + ':' + x.id) + '">' + mini(x)
      + '<div class="grow">' + E(x.name) + '<small>' + E(x.label || 'Menu') + '</small></div>' + (x.times ? '<span class="times">×' + x.times + '</span>' : '') + I('plus') + '</button>').join('') || '<p>Aucun résultat</p>')
      + (rest > 0 ? B('zmore', 'Afficher davantage · ' + Math.min(24, rest), 'full') : '');
  }
  // Fenêtre de confirmation à la sortie de l'Atelier (hors maquette : celle-ci passe par une boîte du navigateur).
  function leaveWindow(){
    return '<div class="between"><h2 id="heading">Abandonner les modifications ?</h2>' + B('wstay', I('close'), 'icon', 'Fermer') + '</div>'
      + '<p>Le menu en cours n’est pas enregistré. Si tu quittes l’Atelier, ses modifications sont perdues.</p>'
      + '<div class="row">' + A('stay', 'Continuer') + A('leave', 'Abandonner', 'gold') + '</div>';
  }
  function editorConfirm(){ return action('stay', 'Continuer la saisie') + action('discard', 'Abandonner', 'gold'); }

  /* ----- fenêtres ----- */
  function frame(title, body, foot){
    return '<div class="cap"><h2 id="heading">' + E(title) + '</h2>' + action('cancel', I('close'), 'icon', 'Fermer') + '</div>'
      + '<div class="inside">' + body + '</div><div role="alert" class="warn"></div><div class="base">' + foot + '</div>';
  }
  /* uses : { recipes:[noms], menus:[noms] } ou null si les liens ne peuvent pas être lus. */
  function record(x, o){
    const s = o || {}, key = keyOf(x);
    const names = s.uses ? [...s.uses.recipes, ...s.uses.menus].join(' · ') || 'Aucune' : 'Liens impossibles à vérifier';
    const details = '<div class="portrait"' + tone(x) + '>' + pic(x) + '</div><h2>' + E(x.name) + '</h2><p>' + E(x.categoryLabel) + ' · ' + E(x.profileLabel) + '</p>'
      + '<b>Pour 100 g</b>' + stats(x) + vline('Unité par défaut', E(x.unitLabel))
      + x.convs.map(u => vline(u.long, fmt(u.grams) + ' g')).join('')
      + '<h3>Utilisations directes</h3><p>' + E(names) + '</p>'
      + (x.note ? '<h3>Note et source</h3><p>' + E(x.note) + '</p>' : '');
    // « Photo » ouvre la fenêtre de l'ingrédient sur le champ photo (maquette). v19.4.0 : « Partager la carte » quitte la fiche.
    const buttons = B('zshare:' + key, I('box') + (s.inPack ? 'Retirer du paquet' : 'Ajouter au paquet'), '') + B('zprint', 'Imprimer') + B('zphoto:' + key, 'Photo');
    return frame('Fiche complète', details + '<div class="extra">' + buttons + '</div>',
      B('zback', s.back ? 'Retour' : 'Fermer') + B('zmodify:' + key, 'Modifier', 'primary'));
  }
  /* ===== v19.4.0 — Paquet, page Échanges et réception (maquette : quick, exchange, catalog(true), bundle, deps, reveal) ===== */
  const TYPE_LABEL = { i:'ingrédient', r:'recette', m:'menu' };
  const PACKET_TONE = { i:'#c8edaa', r:'#ffcab2', m:'#c2d8ff' };
  function packMini(x){
    return x.kind === 'm' ? '<div class="mini">' + mosaic(x) + '</div>' : x.kind === 'r' ? '<div class="mini">' + cover(x) + '</div>' : '<div class="mini"' + tone(x) + '>' + pic(x) + '</div>';
  }
  /* Cartes liées et sources absentes, calculées par l'application (resolveDependencies). linked, missing : noms. */
  function deps(linked, missing){
    return (linked && linked.length ? '<details><summary>Cartes liées · ' + linked.length + '</summary><p>' + linked.map(E).join(' · ') + '</p>'
        + '<small>Elles voyagent avec le paquet : un menu emporte ses recettes, une recette ses ingrédients.</small></details>' : '')
      + (missing && missing.length ? '<p>Source absente · ' + E(missing.join(', ')) + '</p>' : '');
  }
  /* o : { linked, missing } */
  function packWindow(cards, o){
    const s = o || {};
    const body = cards.length
      ? '<div class="qlist">' + cards.map(x => '<div class="item">' + packMini(x) + '<b class="grow">' + E(x.name) + '</b>' + B('zremove:' + keyOf(x), I('close'), 'icon', 'Retirer ' + x.name) + '</div>').join('') + '</div>' + deps(s.linked, s.missing)
      : '<p>Ton paquet est vide. Utilise le colis sur une carte pour l’ajouter.</p>';
    return '<div class="between"><h2 id="heading">Mon paquet</h2>' + B('close', I('close'), 'icon', 'Fermer') + '</div>' + body
      + B('zexchange', 'Ouvrir Échanges', 'primary full');
  }
  /* v19.4.1 (retour du propriétaire, 28 décembre 2026) : la page ne redessine plus une bibliothèque. Les cartes se choisissent
     sur leur page, comme les ingrédients d'une recette, et reviennent en vignettes dans « Mon paquet ».
     o : { counts:{ i, r, m } } — cartes du paquet par bibliothèque. */
  const PICK_LABEL = { i:'Ingrédients', r:'Recettes', m:'Menus' };
  function exchangePick(counts){
    const c = counts || {};
    return ['i', 'r', 'm'].map(k => A('pick:' + k, I('Collection') + '<span class="grow">' + PICK_LABEL[k] + '</span>' + (c[k] ? '<b>' + c[k] + '</b>' : ''), 'primary',
      'Choisir des ' + PICK_LABEL[k].toLowerCase() + ' dans la bibliothèque')).join('');
  }
  function exchangePage(o){
    return '<div class="heading between"><div><div class="eyebrow">Paquets et sauvegardes</div><h1>Échanges</h1></div></div>'
      + '<div class="exchange"><section><h2>Choisir les cartes</h2>'
      + '<p class="pickhelp">Choisis dans la bibliothèque : touche le colis des cartes sur leur page, puis reviens à Échanges.</p>'
      + '<div class="picklib" id="picklib">' + exchangePick(o && o.counts) + '</div></section><section class="send" id="sendpanel"></section></div>'
      // Hors maquette : fonctions de l'application que la maquette ne dessine pas.
      + '<div class="exchange more"><section class="receive"><h2>Recevoir un paquet</h2>'
      + '<p>Paquet de cartes ou sauvegarde complète : NutriApp reconnaît le fichier et ouvre la bonne fenêtre. Rien n’est écrasé sans ton accord.</p>'
      + '<div class="row">' + A('importfile', 'Importer un fichier', 'primary') + A('importpaste', 'Coller un paquet') + '</div>'
      + '<input id="packfile" type="file" accept=".json,application/json" hidden><p class="help" role="status" id="receivestatus"></p></section>'
      + '<section class="keep"><h2>Sauvegarde et archivage</h2>'
      + '<p>Télécharge ou restaure toute la bibliothèque en un seul fichier, ou sors des ingrédients peu utilisés pour gagner de la place.</p>'
      + '<div class="row">' + A('backup', 'Sauvegarde complète') + A('archive', 'Archiver des ingrédients') + '</div></section></div><footer></footer>';
  }
  function sendCategories(o){
    return ['<option value=""' + (o.cat ? '' : ' selected') + '>Toutes catégories</option>']
      .concat((o.categories || []).map(c => '<option value="' + E(c) + '"' + (o.cat === c ? ' selected' : '') + '>' + E(c) + '</option>')).join('');
  }
  /* items : cartes ; inPack(key) */
  function exchangeList(items, inPack){
    return items.map(x => {
      const key = keyOf(x), on = inPack(key);
      return '<button class="hit ' + (on ? 'on' : '') + '" aria-pressed="' + on + '" data-a="wsend:' + E(key) + '">' + packMini(x)
        + '<div class="grow">' + E(x.name) + '<small>' + E(x.categoryLabel || 'Menu') + '</small></div>' + I(on ? 'yes' : 'plus') + '</button>';
    }).join('') || '<p>Aucun résultat</p>';
  }
  /* Vignette du paquet (v19.4.2, retour du propriétaire) : une petite croix la retire, après une confirmation dans la vignette.
     asking : la vignette demande « Retirer du paquet ? ». */
  function vignette(x, asking){
    const key = E(keyOf(x));
    // v19.4.4 : la question prend la place du contenu ; deux cases ✔ / ✘, de la taille d'une valeur nutritionnelle (56 x 54 px), sans texte.
    if(asking) return '<div class="vig on ask" title="' + E(x.name) + '"><span class="grow"><b>Retirer ?</b><small>' + E(x.name) + '</small></span><span class="askrow">'
      + '<button data-a="wunsendyes:' + key + '" aria-label="' + E('Oui, retirer ' + x.name + ' du paquet') + '">' + I('yes') + '</button>'
      + '<button data-a="wunsendno:' + key + '" aria-label="' + E('Non, garder ' + x.name) + '">' + I('close') + '</button></span></div>';
    return '<div class="vig on" title="' + E(x.name) + '">' + packMini(x) + '<span class="grow"><b>' + E(x.name) + '</b><small>' + TYPE_LABEL[x.kind || 'i'] + '</small></span>'
      + '<button data-a="wunsend:' + key + '" class="mark" aria-label="' + E('Retirer ' + x.name + ' du paquet') + '">' + I('plus') + '</button></div>';
  }
  /* o : { cards, asking (clé de la vignette qui demande confirmation), linked, missing, meta:{ title, sender, message, open }, autoTitle, summary, status } */
  function exchangePanel(o){
    const m = o.meta || {};
    return '<div class="between"><h2>Mon paquet</h2><b>' + plural(o.cards.length, 'carte') + '</b></div>'
      + (o.cards.length
        ? '<div class="shelf">' + o.cards.map(x => vignette(x, o.asking === keyOf(x))).join('') + '</div>'
        : '<p>Ton paquet est vide. Choisis des cartes dans la bibliothèque : elles se déposent ici.</p>')
      + (o.cards.length
          // Hors maquette, repris de « Partager la carte » : nom du paquet, expéditeur, message.
        ? '<details class="packmeta"' + (m.open ? ' open' : '') + '><summary>Nom et message</summary><div class="fields">'
          + '<label class="wide">Nom du paquet<input data-p="title" value="' + E(m.title) + '" placeholder="' + E(o.autoTitle) + '"></label>'
          + '<label class="wide">Expéditeur<input data-p="sender" value="' + E(m.sender) + '" placeholder="Ton prénom, par exemple"></label>'
          + '<label class="wide">Message<textarea data-p="message" placeholder="Un mot pour la personne qui reçoit le paquet">' + E(m.message) + '</textarea></label></div></details>'
          + '<p id="packsummary">' + E(o.summary) + '</p>'
          + A('seal', I('box') + 'Télécharger le paquet', 'gold full') + A('copypack', 'Copier JSON', 'full')
        : '')
      + '<p class="help" role="status" id="packstatus">' + E(o.status || 'Fichier exchange.v1 · Rien n’est modifié dans ta bibliothèque.') + '</p>' + deps(o.linked, o.missing);
  }
  /* Visionneuse d'un paquet reçu (maquette : reveal). x : carte ; o : { index, total } */
  function packetWindow(x, o){
    const what = x.kind === 'i' ? '<b>Ingrédient · 100 g</b>' + stats(x)
      : x.kind === 'r' ? '<b>Recette · ' + plural(x.parts, 'part') + ' · ' + plural(x.count, 'ingrédient') + '</b>'
      : '<b>Menu</b>' + moments(x);
    return '<div class="between"><h2 id="heading">Carte ' + (o.index + 1) + ' sur ' + o.total + '</h2>' + B('wviewdone', I('close'), 'icon', 'Fermer') + '</div>'
      + '<div class="packet" style="--tone:' + PACKET_TONE[x.kind] + '">' + (x.kind === 'i' ? pic(x) : x.kind === 'r' ? cover(x) : mosaic(x)) + '<h2>' + E(x.name) + '</h2>' + what + '</div>'
      + '<div class="row">' + (o.index ? A('previous', I('back'), 'icon', 'Précédente') : '')
      + (o.index + 1 === o.total ? B('wviewdone', 'Retour au paquet reçu', 'primary grow') : A('next', 'Suivante', 'primary grow')) + '</div>';
  }
  const notice = (cls, title, rows) => rows && rows.length ? '<div class="notice ' + cls + '"><b>' + title + '</b><ul>' + rows.map(r => '<li>' + E(r) + '</li>').join('') + '</ul></div>' : '';
  /* Fenêtre « Recevoir un paquet » (hors maquette, composants de la maquette).
     o : { step:'paste'|'preview'|'done', text, source, report, refusal, status, busy, done } */
  function importWindow(o){
    const head = '<div class="between"><h2 id="heading">Recevoir un paquet</h2>' + B('close', I('close'), 'icon', 'Fermer') + '</div>';
    if(o.step === 'done'){
      return head + '<div class="notice ok"><b>Import terminé</b><p>' + E(o.done) + '</p><p>Les cartes reçues ont été ajoutées comme copies locales. Les cartes existantes n’ont pas été écrasées.</p></div>'
        + B('close', 'Terminer', 'primary full');
    }
    if(o.step === 'paste'){
      return head + '<label class="wide">Texte du paquet<textarea id="packtext" placeholder="Colle ici le texte du paquet reçu…">' + E(o.text || '') + '</textarea></label>'
        + '<p class="warn" role="status">' + E(o.status || '') + '</p>'
        + (o.refusal ? '<div class="notice warnbox"><p>' + E(o.refusal.help) + '</p>' + (o.refusal.kind === 'backup' ? A('tobackup', 'Ouvrir dans la sauvegarde') : '') + '</div>' : '')
        + A('importcheck', 'Vérifier le paquet', 'primary full');
    }
    const r = o.report;
    return head + '<div class="received"><small>Paquet reçu' + (o.source ? ' · ' + E(o.source) : '') + '</small><b>' + E(r.title) + '</b>'
      + (r.createdBy ? '<span>De la part de ' + E(r.createdBy) + '</span>' : '') + (r.message ? '<p>' + E(r.message) + '</p>' : '')
      + '<span class="chips">' + r.words.map(w => '<span>' + w + '</span>').join('') + '</span></div>'
      + notice('bad', 'Bloquant', r.errors) + notice('warnbox', 'À contrôler', r.warnings)
      + notice('', 'Conflits de noms', r.conflicts) + notice('warnbox', 'Dépendances signalées absentes', r.missing)
      + '<p class="' + (r.ok ? 'say' : 'warn') + '" role="status">' + E(o.status || '') + '</p>'
      + (r.count ? A('importview', 'Voir les cartes · ' + r.count, 'full') : '')
      + '<button data-a="wimportapply" class="primary full"' + (r.ok && !o.busy ? '' : ' disabled') + '>Ajouter à ma bibliothèque' + (r.ok ? ' · ' + plural(r.count, 'carte') : '') + '</button>';
  }

  return { I, E, B, A, action, fmt, nf, plural, opts, pic, stats, vline, usageLabel, pips, topbar, sharedHead, barChips, controls, page,
    countText, emptyFiltered, emptyLibrary, tools, verso, wrap, card, frame, record, packWindow, keyOf,
    cover, field, photoField, photoPreview, photoBlank, unitsStep, prefill, picker, hits, editorRows, editorSummary, editorBody, editorFrame, editorConfirm, STEPS, FIELD_LABELS, ULAB,
    recipeControls, recipePage, recipeCountText, recipeEmptyFiltered, recipeEmptyLibrary, recipeVerso, tile, serving, recipeRecord, suiviLabel,
    deps, packMini, exchangePage, exchangePick, vignette, sendCategories, exchangeList, exchangePanel, packetWindow, importWindow,
    mosaic, moments, inspirations, menuControls, menuPage, menuCountText, menuEmptyFiltered, menuEmptyLibrary, menuVerso, menuTile, menuRecord,
    workshop, benchFields, liveCard, mini, slots, sourcePanel, catalog, leaveWindow, LANES };
});

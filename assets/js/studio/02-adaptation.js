/* NutriApp v19.0.0 — Studio / couche d'adaptation.
   Objet de l'application (contrat Ingrédient) -> champs attendus par le rendu de la maquette v1.8.
   Aucune écriture, aucun calcul nutritionnel : lecture et mise en forme seulement. Testé sous Node (pass22). */
(function(root, factory){
  const api = factory();
  if(typeof module === 'object' && module.exports) module.exports = api;
  if(root) root.NutriStudioAdapt = api;
})(typeof window !== 'undefined' ? window : null, function(){
  'use strict';

  // Maquette v1.8, couche v1.6 : unité, champ de conversion du contrat, libellé long, libellé court.
  const UNITS = [
    ['ml', 'mlWeightG', 'Millilitre', 'ml'],
    ['piece', 'pieceWeightG', 'Pièce', 'pièce'],
    ['tbsp', 'tbspWeightG', 'C. à soupe', 'c. à s.'],
    ['tsp', 'tspWeightG', 'C. à café', 'c. à c.']
  ];
  const UNIT_LABEL = Object.assign({ g:'g' }, Object.fromEntries(UNITS.map(u => [u[0], u[3]])));
  const DEFAULT_TONE = { main:'#B3A276', deep:'#85754F' };
  const NO_PHOTO = '__nophoto';
  const USAGE_CHOICES = ['Usage culinaire · Tous', 'Jamais utilisé', 'Utilisé en recette', 'Utilisé · moins de 2 %',
    '1 segment · 2 à moins de 8 %', '2 segments · 8 à moins de 20 %', '3 segments · 20 % et plus'];
  const SORTS = ['Ordre initial', 'Nom A → Z', 'Protéines ↓', 'Calories ↑'];
  const DEFAULT_SORT = 1; // décision du propriétaire, 27 décembre 2026

  // Maquette : norm()
  function norm(value){
    return String(value == null ? '' : value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('œ', 'oe');
  }
  function num(value){
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }
  function readableNote(value){
    const text = value == null ? '' : String(value).trim();
    return /^(?:undefined|null)$/i.test(text) ? '' : text;
  }
  // Maquette v1.8 : mixW(couleur, part) — mélange avec le crème #fffdf6.
  function mixWithCream(hex, part){
    const cream = [255, 253, 246];
    return '#' + [1, 3, 5].map((j, k) => Math.round(parseInt(hex.substr(j, 2), 16) * part + cream[k] * (1 - part)).toString(16).padStart(2, '0')).join('');
  }
  function validHex(value){ return /^#[0-9a-fA-F]{6}$/.test(String(value || '')); }

  /* ctx : { tone:{main,deep}, usage:{totalRecipes,usedInRecipes,rate,stars}, menus:Number, categoryLabel:String } */
  /* v19.8.0, décision du propriétaire (1er janvier 2027) : cru ou cuit, dit par le nom (« Carotte, crue », « Croissant (cuit) »)
     ou choisi dans la fiche (cookState). Le choix l'emporte. Les deux mots dans le nom, « mi-cuit » ou un liquide : rien. */
  const COOK_LABEL = { raw:'cru', cooked:'cuit' };
  function cookStateFromName(name){
    const t = String(name || ''), has = w => new RegExp('(^|[^\\p{L}-])' + w + 'e?s?(?![\\p{L}-])', 'iu').test(t);
    const raw = has('cru'), cooked = has('cuit');
    return raw === cooked ? '' : raw ? 'raw' : 'cooked';
  }
  function cookStateOf(ing){
    const x = ing || {};
    if(x.profile === 'liquid') return '';
    return COOK_LABEL[x.cookState] ? x.cookState : cookStateFromName(x.name);
  }
  // Brouillon : tant que rien n'est choisi (null), la liste montre ce que dit le nom.
  const draftCookState = draft => draft.cookState == null ? cookStateFromName(draft.name) : draft.cookState;
  function toCard(ing, ctx){
    const c = ctx || {};
    const source = ing && typeof ing === 'object' ? ing : {};
    const tone = c.tone && validHex(c.tone.main) && validHex(c.tone.deep) ? c.tone : DEFAULT_TONE;
    const thumb = (typeof source.thumb === 'string' ? source.thumb : '').trim();
    const allowed = Array.isArray(source.allowedUnits) ? source.allowedUnits : ['g'];
    const conversions = source.conversions && typeof source.conversions === 'object' ? source.conversions : {};
    const usage = c.usage || {};
    const defaultUnit = String(source.defaultUnit || 'g');
    const categoryId = String(source.categoryId || '');
    const categoryLabel = String(source.categoryLabel || c.categoryLabel || '—') || '—';
    return {
      id: String(source.id || ''),
      name: String(source.name || ''),
      categoryId,
      categoryLabel,
      catKey: categoryId || ('label:' + categoryLabel),
      kcal: num(source.kcal), p: num(source.p), carbs: num(source.carbs), fat: num(source.fat),
      thumb: thumb.startsWith('data:image') ? thumb : '',
      profileLabel: String(source.profile || 'solid') === 'liquid' ? 'Liquide' : ('Solide ' + (COOK_LABEL[cookStateOf(source)] || '')).trim(),
      unitLabel: UNIT_LABEL[defaultUnit] || defaultUnit || 'g',
      // Une conversion n'est montrée que si l'unité est autorisée et son poids renseigné.
      convs: UNITS.filter(([unit, field]) => allowed.includes(unit) && num(conversions[field]) > 0)
        .map(([unit, field, long, short]) => ({ unit, long, short, grams:num(conversions[field]) })),
      cat: tone.main,
      deep: tone.deep,
      soft: mixWithCream(tone.main, .26),
      usage: {
        used: num(usage.usedInRecipes), total: num(usage.totalRecipes), rate: num(usage.rate),
        stars: Math.max(0, Math.min(3, Math.round(num(usage.stars))))
      },
      menus: num(c.menus),
      note: readableNote(source.note)
    };
  }

  // Maquette v1.7 : matchesUsage()
  function matchesUsage(card, choice){
    if(!choice) return true;
    const m = card.usage;
    if(choice === 1) return m.used === 0;
    if(choice === 2) return m.used > 0;
    if(choice === 3) return m.used > 0 && m.stars === 0;
    return m.stars === choice - 3;
  }
  // Maquette v1.5 : list() — chaque mot cherché dans le nom ou la catégorie.
  function matchesQuery(card, query){
    const hay = norm(card.name + ' ' + card.categoryLabel);
    return norm(query).trim().split(/\s+/).every(token => hay.includes(token));
  }
  /* criteria : { q:String, cat:'' | catKey | NO_PHOTO, sort:0..3, use:0..6 } */
  function filterSort(cards, criteria){
    const c = Object.assign({ q:'', cat:'', sort:DEFAULT_SORT, use:0 }, criteria || {});
    const out = (Array.isArray(cards) ? cards : []).filter(card =>
      matchesUsage(card, c.use)
      && (c.cat === '' || (c.cat === NO_PHOTO ? !card.thumb : card.catKey === c.cat))
      && matchesQuery(card, c.q));
    if(c.sort === 1) out.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    else if(c.sort === 2) out.sort((a, b) => b.p - a.p);
    else if(c.sort === 3) out.sort((a, b) => a.kcal - b.kcal);
    return out;
  }
  function isFiltered(criteria){
    const c = criteria || {};
    return !!(String(c.q || '').trim() || c.cat || c.use);
  }
  // Catégories présentes dans la bibliothèque, par ordre alphabétique.
  function categoriesOf(cards){
    const seen = new Map();
    (Array.isArray(cards) ? cards : []).forEach(card => { if(!seen.has(card.catKey)) seen.set(card.catKey, card.categoryLabel); });
    return Array.from(seen, ([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }

  /* Noms des recettes et des menus qui emploient l'ingrédient en lien direct.
     Même règle de rattachement que NutriArchive.computeUsage (features/shared/03-archive-to-file.js) :
     identifiant de la ligne s'il existe dans la bibliothèque, sinon nom de la ligne, casse ignorée. */
  function directUses(ingredientId, ingredients, recipes, menus){
    const id = String(ingredientId || '');
    const byId = new Set();
    const byName = new Map();
    (Array.isArray(ingredients) ? ingredients : []).forEach(item => {
      if(!item) return;
      byId.add(String(item.id));
      const key = String(item.name || '').trim().toLowerCase();
      if(key && !byName.has(key)) byName.set(key, String(item.id));
    });
    const recipeNames = [];
    (Array.isArray(recipes) ? recipes : []).forEach(recipe => {
      const rows = recipe && Array.isArray(recipe.rows) ? recipe.rows : [];
      const hit = rows.some(row => {
        const ref = String(row && row.ingredientId || '');
        const target = byId.has(ref) ? ref : byName.get(String(row && row.ingredientName || '').trim().toLowerCase());
        return target === id;
      });
      if(hit) recipeNames.push(String(recipe.name || 'Recette'));
    });
    const menuNames = [];
    (Array.isArray(menus) ? menus : []).forEach(menu => {
      const lines = menu && Array.isArray(menu.lines) ? menu.lines : [];
      if(lines.some(line => line && line.kind === 'ingredient' && String(line.sourceId || '') === id)){
        menuNames.push(String(menu.title || menu.name || 'Menu'));
      }
    });
    return { recipes:recipeNames, menus:menuNames };
  }

  /* ===== v19.1.0 — Recettes =====
     Objet de l'application (contrat Recette) -> champs du rendu de la maquette. Les totaux, la couleur, le libellé de
     catégorie, les lignes lisibles et l'état « source absente » sont calculés par l'application et passés dans ctx. */
  const RECIPE_SOFT = '#ffdfca'; // maquette : teinte fixe du dos et de la case catégorie des recettes
  // Même règle que l'ancienne liste (features/recipes/04-filter-list-view.js) : un nombre seul est en minutes.
  function prepLabel(value){
    const text = String(value == null ? '' : value).trim();
    return text ? (/^\d+(?:[.,]\d+)?$/.test(text) ? text + ' min' : text) : '';
  }
  /* ctx : { theme:{main,deep}, categoryLabel, totals:{totK,totP,totG,totL}, missing:[noms], lines:[{name,text}], suivi } */
  function toRecipeCard(recipe, ctx){
    const c = ctx || {}, r = recipe || {};
    const rows = Array.isArray(r.rows) ? r.rows : [];
    // Même règle que l'ancienne liste : parts >= 1 ; une ligne compte si elle porte un identifiant ou un nom.
    const rawParts = Number.isFinite(Number(r.parts)) ? Number(r.parts) : (Number.isFinite(Number(r.portions)) ? Number(r.portions) : 1);
    const parts = Math.max(1, rawParts);
    const count = rows.filter(row => String(row && row.ingredientId || '').trim() || String(row && row.ingredientName || '').trim()).length;
    const t = c.totals || {};
    const theme = c.theme && c.theme.main ? c.theme : DEFAULT_TONE;
    const thumb = typeof r.thumbDataUrl === 'string' && /^data:image\//i.test(r.thumbDataUrl) ? r.thumbDataUrl : '';
    // Même règle que l'ancienne liste : sans catégorie, la recette est rangée dans « autre ».
    const categoryId = String(r.categoryId || r.category || r.cat || 'autre').trim() || 'autre';
    const categoryLabel = String(c.categoryLabel || '').trim();
    const missing = Array.isArray(c.missing) ? c.missing : [];
    return {
      kind:'r', id:String(r.id || ''), name:String(r.name || 'Recette'), categoryId, categoryLabel, catKey:categoryId,
      tags:readableNote(r.tags), prepTime:prepLabel(r.prepTime), prep:readableNote(r.prep),
      parts, count, cookedWeight:num(r.cookedWeight), thumb,
      kcal:num(t.totK) / parts, p:num(t.totP) / parts, carbs:num(t.totG) / parts, fat:num(t.totL) / parts,
      total:{ kcal:num(t.totK), p:num(t.totP), carbs:num(t.totG), fat:num(t.totL) },
      cat:theme.main, deep:theme.deep, soft:RECIPE_SOFT,
      missing, lines:Array.isArray(c.lines) ? c.lines : [], suivi:c.suivi !== false
    };
  }
  // Maquette (books) : le texte cherché doit figurer tel quel dans « nom catégorie étiquettes ».
  function matchesRecipeQuery(card, query){
    return norm([card.name, card.categoryLabel, card.tags].join(' ')).includes(norm(String(query || '').trim()));
  }
  // Maquette (books) : 0 ordre initial, 1 nom, 2 protéines par part décroissantes, 3 calories par part croissantes.
  function filterSortRecipes(cards, state){
    const s = state || {};
    const list = cards.filter(card => (!s.cat || (s.cat === NO_PHOTO ? !card.thumb : card.catKey === s.cat)) && matchesRecipeQuery(card, s.q));
    if(s.sort === 1) list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    else if(s.sort === 2) list.sort((a, b) => b.p - a.p);
    else if(s.sort === 3) list.sort((a, b) => a.kcal - b.kcal);
    return list;
  }
  function recipeCategoriesOf(cards){
    const seen = new Map();
    cards.forEach(card => { if(card.categoryLabel && !seen.has(card.catKey)) seen.set(card.catKey, card.categoryLabel); });
    return [...seen].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }
  // Maquette : réglage par demi-part, de 0,5 à 999.
  function stepPortion(current, direction){
    if(!direction) return 1;
    return Math.max(.5, Math.min(999, num(current) + (direction > 0 ? .5 : -.5)));
  }

  /* ===== v19.2.0 — fenêtres de création =====
     Brouillon de saisie (ce que montrent les champs) <-> objets attendus par les règles d'enregistrement de l'application
     (persistIngredient, RecipeEditor.build). Aucune écriture, aucun calcul nutritionnel. */
  const MACROS = ['kcal', 'p', 'carbs', 'fat'];
  const text = value => (value == null ? '' : String(value));
  // Nombre saisi (virgule ou point) ; NaN si vide ou illisible. Maquette : num().
  function parseNumber(value){
    const t = text(value).trim().replace(',', '.');
    return t === '' ? NaN : Number(t);
  }
  /* Ingrédient (contrat) -> brouillon. Une unité est cochée si elle est permise ; son poids est celui du contrat. */
  function ingredientDraft(ing){
    const x = ing || {}, conv = x.conversions || {};
    const allowed = Array.isArray(x.allowedUnits) ? x.allowedUnits : ['g'];
    const units = {};
    UNITS.forEach(([unit, field]) => { units[unit] = { on:allowed.includes(unit), weight:num(conv[field]) > 0 ? text(conv[field]) : '' }; });
    const draft = {
      id:text(x.id), name:text(x.name), categoryId:text(x.categoryId), thumb:typeof x.thumb === 'string' && /^data:image\//i.test(x.thumb) ? x.thumb : '',
      profile:x.profile === 'liquid' ? 'liquid' : 'solid', defaultUnit:allowed.includes(x.defaultUnit) ? x.defaultUnit : 'g', units, note:readableNote(x.note), cookState:COOK_LABEL[x.cookState] ? x.cookState : null
    };
    MACROS.forEach(k => { draft[k] = x[k] == null || x[k] === '' ? '' : text(x[k]); });
    return draft;
  }
  // Unités cochées, dans l'ordre de la maquette ; le millilitre ne vaut que pour un liquide.
  function enabledUnits(draft){
    return UNITS.map(u => u[0]).filter(unit => draft.units[unit] && draft.units[unit].on && (unit !== 'ml' || draft.profile === 'liquid'));
  }
  /* Brouillon -> objet au format de readManual() (features/ingredients/02-cards-filters-manual.js). L'identifiant est
     fourni par l'appelant. Un poids n'est transmis que pour une unité cochée. */
  function ingredientRaw(draft, id, categoryLabel){
    const on = enabledUnits(draft), allowedUnits = ['g', ...on], conversions = {};
    UNITS.forEach(([unit, field]) => { const w = parseNumber(draft.units[unit].weight); conversions[field] = on.includes(unit) && w > 0 ? w : 0; });
    const value = k => { const n = parseNumber(draft[k]); return Number.isFinite(n) ? n : 0; };
    return {
      id:text(id), name:text(draft.name).trim() || 'Ingrédient', categoryId:text(draft.categoryId), categoryLabel:categoryLabel || '—',
      profile:draft.profile === 'liquid' ? 'liquid' : 'solid', allowedUnits, defaultUnit:allowedUnits.includes(draft.defaultUnit) ? draft.defaultUnit : 'g',
      conversions, kcal:value('kcal'), p:value('p'), carbs:value('carbs'), fat:value('fat'), note:text(draft.note).trim(), thumb:text(draft.thumb),
      // '' efface un ancien choix. Un état que le nom dit déjà n'est pas écrit : la fiche garde sa forme.
      cookState:draft.profile !== 'liquid' && COOK_LABEL[draft.cookState] && draft.cookState !== cookStateFromName(draft.name) ? draft.cookState : ''
    };
  }
  // Contrôles de saisie de la maquette (valid). Rend le message, ou '' si l'étape est bonne.
  function checkIngredient(draft, stage){
    if(stage === 1){
      if(draft.profile !== 'liquid' && draft.units.ml.on && text(draft.units.ml.weight).trim() !== '') return 'Le millilitre est réservé au profil liquide.';
      if(enabledUnits(draft).some(unit => !(parseNumber(draft.units[unit].weight) > 0))) return 'Indique un poids positif pour chaque unité cochée.';
    }
    if(stage === 2 && MACROS.some(k => { const n = parseNumber(draft[k]); return !Number.isFinite(n) || n < 0; })){
      return 'Complète les quatre valeurs nutritionnelles avec des nombres positifs ou nuls.';
    }
    return '';
  }
  /* Recette (contrat) -> brouillon. Une ligne garde ce que l'application a enregistré. */
  function recipeDraft(recipe){
    const r = recipe || {};
    return {
      id:text(r.id), name:r.id ? text(r.name) : '', categoryId:text(r.categoryId || 'autre'), tags:readableNote(r.tags),
      parts:r.id ? text(r.parts) : '2', prepTime:text(r.prepTime), cookedWeight:num(r.cookedWeight) > 0 ? text(r.cookedWeight) : '',
      thumb:typeof r.thumbDataUrl === 'string' && /^data:image\//i.test(r.thumbDataUrl) ? r.thumbDataUrl : '', prep:readableNote(r.prep),
      rows:(Array.isArray(r.rows) ? r.rows : []).filter(row => row && (text(row.ingredientId).trim() || text(row.ingredientName).trim())).map(row => ({
        ingredientId:text(row.ingredientId), ingredientName:text(row.ingredientName), categoryId:text(row.categoryId),
        qty:num(row.qty), unit:UNIT_LABEL[row.unit] ? row.unit : 'g', sourceIngredientId:text(row.sourceIngredientId)
      }))
    };
  }
  function recipeFields(draft, name){
    return { name:name == null ? text(draft.name).trim() : name, categoryId:draft.categoryId || 'autre', tags:text(draft.tags), parts:text(draft.parts),
      cookedWeight:text(draft.cookedWeight), prepTime:text(draft.prepTime), prep:text(draft.prep) };
  }
  function recipeBaseRows(draft){
    return draft.rows.map(row => Object.assign({ categoryId:row.categoryId, ingredientId:row.ingredientId, ingredientName:row.ingredientName, qty:row.qty, unit:row.unit },
      row.sourceIngredientId ? { sourceIngredientId:row.sourceIngredientId } : {}));
  }
  // Maquette (valid), avec la décision du propriétaire : nom obligatoire, doublons acceptés (voir uniqueName).
  function checkRecipe(draft, stage){
    if(stage === 0){
      if(!text(draft.name).trim()) return 'Indique un nom.';
      const parts = parseNumber(draft.parts);
      if(!Number.isInteger(parts) || parts < 1 || parts > 999) return 'Indique un nombre entier de parts entre 1 et 999.';
    }
    // v19.6.4 — étapes : 0 identité, 1 ingrédients, 2 préparation et poids cuit.
    if(stage === 1){
      if(!draft.rows.length) return 'Ajoute au moins une ligne.';
      if(draft.rows.some(row => !(row.qty > 0 && row.qty <= 99999))) return 'Vérifie les quantités : chaque ligne doit avoir une quantité entre 0,01 et 99 999.';
    }
    if(stage === 2){
      const cooked = text(draft.cookedWeight).trim() === '' ? 0 : parseNumber(draft.cookedWeight);
      if(!(cooked >= 0)) return 'Le poids cuit doit être positif.';
    }
    return '';
  }
  /* Décision du propriétaire (27 décembre 2026) : une recette peut porter le nom d'une autre ; elle reçoit alors un
     numéro entre parenthèses, « Nom (2) », « Nom (3) »… others : noms des autres recettes. */
  function uniqueName(name, others){
    const base = text(name).trim(), taken = new Set((others || []).map(n => norm(text(n).trim())));
    if(!taken.has(norm(base))) return base;
    let n = 2;
    while(taken.has(norm(base + ' (' + n + ')'))) n += 1;
    return base + ' (' + n + ')';
  }
  /* Maquette (propose) : comparaison champ par champ entre la fiche et les valeurs proposées.
     cur : valeurs affichées ; vals : valeurs proposées ; fresh : champs à considérer comme vides (catégorie par défaut). */
  function proposal(cur, vals, fresh){
    return Object.entries(vals).map(([f, v]) => {
      const c = cur[f], empty = c === '' || c == null || !!(fresh && fresh[f]);
      const same = !empty && (MACROS.includes(f) ? parseNumber(c) === Number(v) : text(c) === text(v));
      return { f, cur:empty ? '' : c, v, state:empty ? 'new' : same ? 'same' : 'rep' };
    });
  }
  // Maquette (qless / qmore) : pas de 10 en grammes (plancher 1), de 1 sinon (plancher 0,5).
  function stepQuantity(qty, unit, direction){
    const step = unit === 'g' ? 10 : 1;
    return Math.max(step === 10 ? 1 : .5, Math.round((num(qty) + (direction > 0 ? step : -step)) * 100) / 100);
  }

  /* ===== v19.3.0 — page Menus et Atelier (maquette : tile, verso, full, mstatus, kpis, moments, mosaic, workshop, catalog) =====
     Le menu de l'application porte : id, title, category, tags, objective, prep, lines[{ id, lane, kind, sourceId, name, meta }].
     Le statut est celui de l'application (getMenuStatus), jamais stocké ; seuls les libellés viennent de la maquette. */
  const MENU_TONE = { main:'#5187C9', deep:'#395f8d', soft:'#dae6fc' }; // maquette : MENU18, dk(MENU18), teinte de la carte
  /* v19.6.0, décision du propriétaire (28 décembre 2026) : une teinte par catégorie de menu, à la place du bleu unique.
     Clé : nom de la catégorie passé par norm(). Une catégorie hors de cette liste, ou l'absence de catégorie, prend MENU_NEUTRAL.
     La teinte claire suit la règle des ingrédients : mixWithCream(couleur, .26). */
  const MENU_TONES = {
    quotidien:{ main:'#5187C9', deep:'#395F8D' }, sport:{ main:'#D36F45', deep:'#9A4728' }, batch:{ main:'#4E8B43', deep:'#34652E' },
    famille:{ main:'#DDB545', deep:'#A77F17' }, leger:{ main:'#9D8DB7', deep:'#705F89' }
  };
  const MENU_NEUTRAL = { main:'#B3A276', deep:'#85754F' };
  function menuTone(category){
    const key = norm(String(category == null ? '' : category).trim());
    const t = Object.prototype.hasOwnProperty.call(MENU_TONES, key) ? MENU_TONES[key] : MENU_NEUTRAL;
    return { main:t.main, deep:t.deep, soft:mixWithCream(t.main, .26) };
  }
  /* v19.6.1 : teinte d'une catégorie créée, à partir de la couleur choisie au nuancier.
     La case de catégorie porte un texte foncé (#14261d) sur un mélange à 50 % de la couleur et du crème (maquette) :
     une couleur trop sombre y serait illisible. Elle est alors éclaircie par pas de 15 % de blanc jusqu'à un contraste
     de 4,5 ; la couleur enregistrée n'est pas modifiée. Ton foncé : couleur × 0,70, règle des catégories de recette. */
  function luminance(hex){
    return [1, 3, 5].map(j => { const v = parseInt(hex.substr(j, 2), 16) / 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); })
      .reduce((sum, v, k) => sum + v * [.2126, .7152, .0722][k], 0);
  }
  function contrast(a, b){ const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
  function scale(hex, part, toward){
    return '#' + [1, 3, 5].map(j => Math.round(parseInt(hex.substr(j, 2), 16) * part + toward * (1 - part)).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function menuToneFrom(color){
    if(!validHex(color)) return menuTone('');
    let main = '#' + String(color).slice(1).toUpperCase();
    for(let i = 0; i < 12 && contrast('#14261d', mixWithCream(main, .5)) < 4.5; i += 1) main = scale(main, .85, 255);
    return { main, deep:scale(main, .70, 0), soft:mixWithCream(main, .26) };
  }
  /* v19.6.2 : sélecteur de couleur de NutriApp, curseurs Teinte (0-360), Saturation et Valeur (0-100). */
  function hexToHsv(hex){
    const [r, g, b] = [1, 3, 5].map(j => parseInt((validHex(hex) ? String(hex) : '#000000').substr(j, 2), 16) / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h:Math.round(h * 60) % 360, s:max === 0 ? 0 : Math.round(d / max * 100), v:Math.round(max * 100) };
  }
  function hsvToHex(h, s, v){
    const S = s / 100, V = v / 100;
    const at = n => { const k = (n + h / 60) % 6; return Math.round((V - V * S * Math.max(0, Math.min(k, 4 - k, 1))) * 255); };
    return '#' + [5, 3, 1].map(n => at(n).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  const MENU_LANES = ['breakfast', 'lunch', 'dinner', 'snack'];
  const MENU_LANE_LABELS = ['Matin', 'Midi', 'Soir', 'Snack'];
  const MENU_STATUS = { draft:'Brouillon', complete:'Composé', incomplete:'À composer', missing:'Source absente' };
  const MENU_STATUS_FILTERS = ['draft', 'incomplete', 'missing'];
  const MENU_SORTS = ['Ordre initial', 'Nom A → Z', 'Nom Z → A', 'Nb de recettes ↓'];
  const MENU_CATEGORIES = ['Quotidien', 'Sport', 'Batch', 'Famille', 'Léger']; // liste de l'application (index.html, #mealCategory)
  const MENU_KIND = { recipe:'r', ingredient:'i', note:'n' };
  const MENU_KIND_LABEL = { r:'Recette', i:'Ingrédient', n:'Note' };
  const CATALOG_PAGE = 24; // maquette : pageSize

  /* Lignes d'un menu -> lignes d'affichage. resolve(line) -> { name, thumb, soft, absent, gone } pour une ligne liée, ou null.
     absent : source supprimée, ou recette dont un ingrédient manque (maquette : broken) ; gone : la source elle-même n'existe plus.
     Décision du propriétaire (28 décembre 2026) : la même carte peut figurer plusieurs fois dans un moment ; à partir de la
     deuxième, le nom affiché reçoit « (2) », « (3) »… Rien n'est stocké. */
  function menuRows(lines, resolve){
    const seen = new Map();
    return (Array.isArray(lines) ? lines : []).filter(Boolean).map(line => {
      const k = MENU_KIND[line.kind] || 'n';
      const sourceId = k === 'n' ? '' : String(line.sourceId || '');
      const found = sourceId && typeof resolve === 'function' ? resolve(line) : null;
      const base = String((found && found.name) || line.name || '').trim() || (k === 'n' ? 'Note' : 'Carte');
      const lane = MENU_LANES.indexOf(String(line.lane || ''));
      const dupKey = lane + '|' + k + '|' + (sourceId || norm(base));
      const rank = (seen.get(dupKey) || 0) + 1;
      seen.set(dupKey, rank);
      const absent = !!(sourceId && (!found || found.absent));
      return { id:String(line.id || ''), lane, k, sourceId, base, rank, absent, gone:!!(sourceId && (!found || found.gone)),
        thumb:(found && found.thumb) || '', soft:(found && found.soft) || '',
        nut:(k === 'r' && found && !absent && found.nut) ? found.nut : null,
        name:base + (rank > 1 ? ' (' + rank + ')' : '') + (absent ? ' · source absente' : '') };
    });
  }
  /* v19.4.7, décision du propriétaire (28 décembre 2026) : total du menu = une part de chaque recette liée ; une recette présente
     deux fois compte deux fois. Ingrédients seuls, notes, sources absentes : non comptés (une ligne de menu n'a pas de quantité).
     counted : lignes comptées ; lines : toutes les lignes. Affichage seulement, rien n'est stocké. */
  function menuTotal(rows){
    const t = { kcal:0, p:0, carbs:0, fat:0, counted:0, lines:rows.length };
    rows.forEach(r => {
      if(!r.nut) return;
      t.counted += 1;
      ['kcal', 'p', 'carbs', 'fat'].forEach(k => { t[k] += Number(r.nut[k]) || 0; });
    });
    return t;
  }
  function menuKpis(rows){
    const count = k => rows.filter(r => r.k === k).length;
    return [[new Set(rows.filter(r => r.lane >= 0).map(r => r.lane)).size, 'Repas'], [count('r'), 'Recettes'], [count('i'), 'Ingréd.'], [count('n'), 'Notes']];
  }
  // Maquette : mosaic — photos des recettes liées, sans doublon, trois au plus ; une recette à source absente n'y figure pas.
  function menuCovers(rows){
    const ids = new Set(), out = [];
    rows.forEach(r => {
      if(r.k !== 'r' || r.absent || !r.thumb || ids.has(r.sourceId)) return;
      ids.add(r.sourceId);
      out.push(r.thumb);
    });
    return out.slice(0, 3);
  }
  /* ctx : { status, resolve }. */
  function toMenuCard(menu, ctx){
    const c = ctx || {}, m = menu || {};
    const rows = menuRows(m.lines, c.resolve);
    const status = MENU_STATUS[c.status] ? c.status : 'draft';
    const lanes = MENU_LANES.map((_, j) => rows.some(r => r.lane === j));
    const category = String(m.category || '').trim();
    const tint = validHex(c.tone) && !Object.prototype.hasOwnProperty.call(MENU_TONES, norm(category)) ? menuToneFrom(c.tone) : menuTone(category); // c.tone : couleur d'une catégorie créée
    return {
      kind:'m', id:String(m.id || ''), name:String(m.title || '').trim() || 'Menu',
      cat:tint.main, deep:tint.deep, soft:tint.soft,
      category, categoryLabel:category, tags:String(m.tags || '').trim(), objective:String(m.objective || '').trim(), prep:String(m.prep || '').trim(),
      status, statusLabel:MENU_STATUS[status], rows, lanes, moments:lanes.filter(Boolean).length,
      recipeCount:rows.filter(r => r.k === 'r').length, covers:menuCovers(rows), kpis:menuKpis(rows), total:menuTotal(rows),
      // Recherche de l'application (menuSearchText) : titre, catégorie, mots-clés, objectif, organisation, lignes.
      search:norm([m.title, m.category, m.tags, m.objective, m.prep, ...(Array.isArray(m.lines) ? m.lines : []).map(l => (l && l.name || '') + ' ' + (l && l.meta || ''))].join(' '))
    };
  }
  // Filtres : catégories de l'application, puis celles déjà stockées hors liste, puis trois statuts (décision du 28 décembre 2026).
  function menuFiltersOf(cards){
    const extra = [...new Set(cards.map(c => c.category).filter(c => c && !MENU_CATEGORIES.includes(c)))].sort((a, b) => a.localeCompare(b, 'fr'));
    return [...MENU_CATEGORIES, ...extra].map(label => ({ key:'c:' + label, label }))
      .concat(MENU_STATUS_FILTERS.map(st => ({ key:'s:' + st, label:MENU_STATUS[st] })));
  }
  /* state : { q, filter:'' | 'c:<catégorie>' | 's:<statut>', sort:0..3 }. Ordre initial : celui reçu (le plus récent d'abord). */
  function filterSortMenus(cards, state){
    const st = state || {}, q = norm(String(st.q || '').trim()), f = String(st.filter || '');
    const out = cards.filter(c => {
      if(f.startsWith('c:') && c.category !== f.slice(2)) return false;
      if(f.startsWith('s:') && c.status !== f.slice(2)) return false;
      return !q || c.search.includes(q);
    });
    const by = Number(st.sort) || 0;
    if(by === 1 || by === 2) out.sort((a, b) => (by === 1 ? 1 : -1) * a.name.localeCompare(b.name, 'fr'));
    else if(by === 3) out.sort((a, b) => b.recipeCount - a.recipeCount);
    return out;
  }

  /* ----- Atelier : brouillon en mémoire. Les lignes gardent tous leurs champs ; rien n'est écrit avant « Enregistrer ». ----- */
  function menuDraft(menu, copy){
    const m = menu || {};
    return {
      id:copy ? '' : String(m.id || ''),
      title:String(m.title || '') + (copy ? ' (copie)' : ''), // même suffixe que l'application (loadMenuIntoEditor)
      category:String(m.category || ''), tags:String(m.tags || ''), objective:String(m.objective || ''), prep:String(m.prep || ''),
      lines:(Array.isArray(m.lines) ? m.lines : []).filter(Boolean).map(line => Object.assign({}, line))
    };
  }
  // Modèle d'inspiration : les suggestions deviennent des notes à remplacer (texte de la maquette), jamais de faux liens.
  function seedDraft(seed, newId){
    const d = menuDraft(seed, false);
    d.id = '';
    d.lines = d.lines.map(line => ({ id:newId(), lane:line.lane, kind:'note', sourceId:'', name:String(line.name || '').trim(), meta:'Note libre' })).filter(line => line.name);
    return d;
  }
  const lineIndex = (draft, id) => draft.lines.findIndex(line => String(line.id) === String(id));
  function addDraftLine(draft, line){ draft.lines.push(Object.assign({ meta:'' }, line)); return draft.lines.length - 1; }
  function moveDraftLine(draft, id, lane){
    const i = lineIndex(draft, id);
    if(i < 0 || !MENU_LANES.includes(lane)) return false;
    draft.lines[i].lane = lane;
    return true;
  }
  function duplicateDraftLine(draft, id, newId){
    const i = lineIndex(draft, id);
    if(i < 0) return '';
    const copy = Object.assign({}, draft.lines[i], { id:newId });
    draft.lines.splice(i + 1, 0, copy);
    return copy.id;
  }
  function removeDraftLine(draft, id){
    const i = lineIndex(draft, id);
    if(i < 0) return false;
    draft.lines.splice(i, 1);
    return true;
  }
  function setDraftNote(draft, id, text){
    const i = lineIndex(draft, id), value = String(text || '').trim();
    if(i < 0 || draft.lines[i].kind !== 'note' || !value) return false;
    draft.lines[i].name = value;
    return true;
  }
  // Même refus que l'application (saveDraft) : ni nom ni ligne.
  function checkMenu(draft){
    return String(draft.title || '').trim() || draft.lines.length ? '' : 'Rien à enregistrer. Donne un nom ou ajoute au moins une ligne liée.';
  }
  /* Ce que l'application enregistre (getEditorSnapshot) : champs taillés, lignes passées par describe (nom et méta rafraîchis
     depuis la bibliothèque, comme l'ancien éditeur). */
  function menuSnapshot(draft, describe){
    return {
      title:String(draft.title || '').trim(), category:String(draft.category || ''), tags:String(draft.tags || '').trim(),
      objective:String(draft.objective || '').trim(), prep:String(draft.prep || '').trim(),
      lines:draft.lines.map(line => {
        const d = typeof describe === 'function' ? describe(line) : line;
        // Les autres champs d'une ligne (sourceOriginalId, dates : champs facultatifs du contrat) suivent, ce que l'ancien éditeur ne faisait pas.
        const out = Object.assign({}, line, { id:String(d.id || line.id), lane:String(d.lane || line.lane), kind:String(d.kind || line.kind), sourceId:String(d.sourceId || ''), name:String(d.name || line.name || ''), meta:String(d.meta || '') });
        delete out.linked;
        return out;
      })
    };
  }
  const menuDraftKey = draft => JSON.stringify([draft.title, draft.category, draft.tags, draft.objective, draft.prep, draft.lines.map(l => [l.id, l.lane, l.kind, l.sourceId, l.name])]);
  /* Bibliothèque de l'Atelier (maquette : catalog). items : [{ id, name, label, tags }] ; rend { shown, total }. */
  function menuCatalog(items, query, size){
    const q = norm(String(query || '')).trim();
    const all = items.filter(x => norm([x.name, x.label, x.tags].join(' ')).includes(q));
    return { shown:all.slice(0, Math.max(CATALOG_PAGE, Number(size) || 0)), total:all.length };
  }
  function timesInLane(draft, lane, kind, sourceId){
    return draft.lines.filter(l => l.lane === lane && l.kind === kind && String(l.sourceId || '') === String(sourceId)).length;
  }

  /* ===== v19.4.0 — page Échanges, Paquet et réception (maquette : exchange, bundle, deps, reveal, quick) =====
     Le Paquet du Studio est un ensemble de clés « i:id », « r:id », « m:id ». L'application parle de { type, id }
     (resolveDependencies, exportCardPack). Aucune règle d'échange n'est écrite ici. */
  const PACK_TYPE = { i:'ingredient', r:'recipe', m:'menu' };
  const PACK_KIND = { ingredient:'i', recipe:'r', menu:'m' };
  const PACK_TYPE_LABEL = { i:'ingrédient', r:'recette', m:'menu' }; // maquette : types
  const PACK_TONE = { i:'#c8edaa', r:'#ffcab2', m:'#c2d8ff' };       // maquette : reveal
  const PACK_DEFAULT_MESSAGE = 'Paquet NutriApp. Import : Échanges → Importer un fichier.'; // texte de l'application (04-export-selection.js)
  const kindOfKey = key => String(key || '').slice(0, 1);
  const idOfKey = key => String(key || '').slice(2);
  function packSelection(keys){
    return [...keys].filter(key => PACK_TYPE[kindOfKey(key)] && idOfKey(key)).map(key => ({ type:PACK_TYPE[kindOfKey(key)], id:idOfKey(key) }));
  }
  function packCounts(keys){
    const out = { i:0, r:0, m:0 };
    [...keys].forEach(key => { if(kindOfKey(key) in out) out[kindOfKey(key)] += 1; });
    return out;
  }
  const many = (n, word) => n + ' ' + word + (n > 1 ? 's' : '');
  const countWords = c => [c.m ? many(c.m, 'menu') : '', c.r ? many(c.r, 'recette') : '', c.i ? many(c.i, 'ingrédient') : ''].filter(Boolean);
  /* Nom proposé : celui de la carte s'il n'y en a qu'une (comme « Partager la carte ») ; sinon le nom daté de l'export
     par sélection de l'application, menus compris. */
  function packAutoTitle(names, counts, day){
    if(names.length === 1 && String(names[0] || '').trim()) return String(names[0]).trim();
    return 'Paquet NutriApp ' + day + ' — ' + (countWords(counts).join(' + ') || 'vide');
  }
  // Nom de fichier de l'export par sélection (nutriapp-paquet-…-Nr-Ni.json), avec « Nm » quand le paquet emporte des menus.
  function packFileName(customSlug, day, total){
    return 'nutriapp-paquet-' + (customSlug ? customSlug + '-' : '') + day + '-' + (total.menus ? total.menus + 'm-' : '') + (total.recipes || 0) + 'r-' + (total.ingredients || 0) + 'i.json';
  }
  /* Cartes liées : ce que l'application ajoute à la sélection (resolveDependencies().ids). Rend des clés du Studio. */
  function packLinked(ids, keys){
    const chosen = new Set(keys), out = [];
    [['m', ids && ids.menus], ['r', ids && ids.recipes], ['i', ids && ids.ingredients]].forEach(([k, list]) => {
      (Array.isArray(list) ? list : []).forEach(id => { const key = k + ':' + id; if(!chosen.has(key)) out.push(key); });
    });
    return out;
  }
  /* Phrase de synthèse, sur le modèle de l'export par sélection. total : pack.meta.counts ; linked : nombre de cartes liées. */
  function packSummary(total, linked, sizeText, missing){
    const words = countWords({ m:total.menus || 0, r:total.recipes || 0, i:total.ingredients || 0 });
    const list = words.length > 1 ? words.slice(0, -1).join(', ') + ' et ' + words[words.length - 1] : (words[0] || 'aucune carte');
    return 'Le paquet contiendra ' + list + (linked ? ' (dont ' + many(linked, 'carte') + ' ' + (linked > 1 ? 'liées' : 'liée') + ')' : '') + ' · ≈ ' + sizeText + '.'
      + (missing ? ' Attention : ' + many(missing, 'source') + ' ' + (missing > 1 ? 'introuvables' : 'introuvable') + ' dans l’app, non ' + (missing > 1 ? 'incluses' : 'incluse') + '.' : '');
  }
  /* Liste « Choisir les cartes ». items : cartes d'une bibliothèque ; state : { q, cat }. */
  function exchangeCategories(items){
    return [...new Set(items.map(x => String(x.categoryLabel || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  }
  function exchangeItems(items, state){
    const st = state || {}, q = norm(String(st.q || '')).trim(), cat = String(st.cat || '');
    return items.filter(x => (!cat || String(x.categoryLabel || '') === cat) && (!q || norm([x.name, x.categoryLabel, x.tags].join(' ')).includes(q)));
  }
  /* Texte reçu -> { ok, value } ou { ok:false, error } ; textes de l'application (fenêtre « Recevoir des cartes »). */
  function parsePackText(text){
    const raw = String(text || '').trim();
    if(!raw) return { ok:false, error:'Zone JSON vide.' };
    try{ return { ok:true, value:JSON.parse(raw) }; }catch(_){ return { ok:false, error:'JSON invalide.' }; }
  }
  // Deux fichiers que l'application reconnaît et refuse ici, avec ses messages.
  function packRefusal(value){
    const schema = String(value && value.meta && value.meta.schema || '');
    if(schema === 'menu.v1') return { kind:'menu.v1', status:'Ce JSON menu.v1 ne contient pas toutes les dépendances nécessaires.',
      help:'Dans la bibliothèque d’origine, ouvre la fiche du menu puis ajoute-le au paquet et télécharge-le depuis Échanges. Importe ensuite ce paquet exchange.v1.' };
    if(/^backup\./.test(schema)) return { kind:'backup', status:'Ce fichier est une sauvegarde complète (' + schema + '), pas un paquet de cartes.',
      help:'Une sauvegarde complète se restaure dans la sauvegarde technique.' };
    return null;
  }
  /* Aperçu de l'application (buildImportPreview) -> champs d'affichage. typeLabel : fonction de l'application. */
  function importReport(preview, typeLabel){
    const p = preview || {}, rep = p.report || {}, label = typeof typeLabel === 'function' ? typeLabel : (t => t);
    const counts = p.counts || {};
    const total = { menus:Number(counts.menus) || 0, recipes:Number(counts.recipes) || 0, ingredients:Number(counts.ingredients) || 0 };
    return {
      ok:!!p.ok, title:String(p.title || 'Pack NutriApp'), createdBy:String(p.createdBy || ''), message:String(p.message || ''),
      total, count:total.menus + total.recipes + total.ingredients, words:countWords({ m:total.menus, r:total.recipes, i:total.ingredients }),
      errors:(Array.isArray(rep.errors) ? rep.errors : []).map(String), warnings:(Array.isArray(rep.warnings) ? rep.warnings : []).map(String),
      conflicts:(Array.isArray(p.conflicts) ? p.conflicts : []).map(c => label(c.type) + ' ' + String(c.name || '') + ' → copie créée'),
      missing:(Array.isArray(p.missing) ? p.missing : []).map(m => label(m.type) + ' ' + String(m.id || ''))
    };
  }
  /* Cartes d'un paquet reçu, pour la visionneuse : menus, puis recettes, puis ingrédients. Les sources d'un menu sont
     cherchées dans le paquet lui-même. Les valeurs d'une recette ne sont pas calculées ici (elles dépendent du moteur et
     de la bibliothèque) : la visionneuse en montre le nombre de parts et d'ingrédients. */
  function packCards(pack){
    const payload = pack && pack.payload && typeof pack.payload === 'object' ? pack.payload : {};
    const list = v => (Array.isArray(v) ? v : []).filter(x => x && typeof x === 'object');
    const ingredients = list(payload.ingredients), recipes = list(payload.recipes), menus = list(payload.menus);
    const iById = new Map(ingredients.map(x => [String(x.id), x])), rById = new Map(recipes.map(x => [String(x.id), x]));
    const iCards = ingredients.map(x => Object.assign(toCard(x, { categoryLabel:String(x.category || '') }), { kind:'i' }));
    const rCards = recipes.map(x => Object.assign(toRecipeCard(x, {}), { kind:'r', received:true }));
    const rThumb = new Map(rCards.map(c => [c.id, c.thumb]));
    const resolve = line => {
      const id = String(line.sourceId || '');
      if(line.kind === 'recipe'){ const r = rById.get(id); return r ? { name:String(r.name || ''), thumb:rThumb.get(id) || '', absent:false, gone:false } : null; }
      const g = iById.get(id);
      return g ? { name:String(g.name || ''), thumb:'', absent:false, gone:false } : null;
    };
    const mCards = menus.map(x => toMenuCard(x, { status:'', resolve }));
    return [...mCards, ...rCards, ...iCards];
  }

  return { UNITS, UNIT_LABEL, DEFAULT_TONE, NO_PHOTO, USAGE_CHOICES, SORTS, DEFAULT_SORT,
    norm, mixWithCream, toCard, matchesUsage, matchesQuery, filterSort, isFiltered, categoriesOf, directUses,
    RECIPE_SOFT, prepLabel, toRecipeCard, matchesRecipeQuery, filterSortRecipes, recipeCategoriesOf, stepPortion,
    MACROS, parseNumber, ingredientDraft, COOK_LABEL, cookStateFromName, cookStateOf, draftCookState, enabledUnits, ingredientRaw, checkIngredient, recipeDraft, recipeFields, recipeBaseRows,
    checkRecipe, uniqueName, proposal, stepQuantity,
    MENU_TONE, MENU_TONES, MENU_NEUTRAL, menuTone, menuToneFrom, hexToHsv, hsvToHex, MENU_LANES, MENU_LANE_LABELS, MENU_STATUS, MENU_SORTS, MENU_CATEGORIES, MENU_KIND, MENU_KIND_LABEL, CATALOG_PAGE,
    menuRows, menuKpis, menuCovers, toMenuCard, menuFiltersOf, filterSortMenus, menuDraft, seedDraft, addDraftLine, moveDraftLine,
    duplicateDraftLine, removeDraftLine, setDraftNote, checkMenu, menuSnapshot, menuDraftKey, menuCatalog, timesInLane,
    PACK_TYPE, PACK_KIND, PACK_TYPE_LABEL, PACK_TONE, PACK_DEFAULT_MESSAGE, packSelection, packCounts, packAutoTitle, packFileName, packLinked,
    packSummary, exchangeCategories, exchangeItems, parsePackText, packRefusal, importReport, packCards };
});

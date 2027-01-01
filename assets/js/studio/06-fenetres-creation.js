/* NutriApp v19.2.0 — Studio / fenêtres de création (ingrédient, recette) et conversion d'une recette en ingrédient.
   Présentation et parcours : maquette v1.8 (trois étapes, préremplissage, confirmation avant d'abandonner).
   Enregistrement, résolution des lignes, totaux, analyse des lignes collées, lecture d'une photo, catégories :
   application. Cette fenêtre tient un brouillon ; elle n'écrit rien elle-même. */
(function(){
  'use strict';
  const S = window.NutriStudio, R = window.NutriStudioRender, AD = window.NutriStudioAdapt;
  const NI = window.NutriIngredients, NR = window.NutriRecipes;
  if(!S || !R || !AD || !NI || !NR || !NI.actions || !NR.actions) return;
  if(typeof NI.actions.persistIngredient !== 'function' || !window.RecipeEditor || typeof window.RecipeEditor.build !== 'function') return;
  const { root, dlg, say } = S;
  const $ = selector => dlg.querySelector(selector);
  const RE = window.RecipeEditor;
  const totalsOf = (NR.domain && NR.domain.computeRecipeTotalsFromRows) || window.computeRecipeTotalsFromRows;

  let kind = '';          // '' : aucune fenêtre de création ouverte ; 'i' ou 'r'
  let draft = null;
  let origin = '';        // identifiant en modification, '' en création
  let step = 0;
  let dirty = false;
  let busy = false;
  let pre = null;         // préremplissage
  let marks = {};         // champs préremplis : 'new' ou 'rep'
  let snap = null;        // valeurs d'avant préremplissage
  let touched = new Set();
  let fresh = new Set();  // lignes ajoutées par préremplissage
  let swap = -1;          // ligne « source absente » en cours de remplacement
  let scanStatus = '';
  let newColor = '#D7A27E';
  let parked = null;      // fenêtre de recette mise de côté pendant le choix d'ingrédients sur la page
  let after = null;       // à faire quand la fenêtre se ferme (retour à une fiche)
  let savedId = '';

  const open = () => kind !== '' && dlg.open;
  function resetPre(){
    if(pre && pre.photo) URL.revokeObjectURL(pre.photo);
    pre = { mode:'', text:'', vals:{ kcal:'', p:'', carbs:'', fat:'' }, photo:'', prop:null, items:null, error:'', status:'', name:'' };
    marks = {}; snap = null; touched = new Set(); fresh = new Set(); swap = -1; scanStatus = '';
  }

  /* ----- lecture de l'application ----- */
  const ingredients = () => (NI.store.getIngredientStoreSnapshot() || []).filter(it => it && it.id);
  const ingredientLabels = () => (NI.domain && NI.domain.ING_CAT_LABEL_BY_ID) || {};
  function ingredientCategories(){
    const labels = ingredientLabels();
    return [{ value:'', label:'Catégorie' }, ...Object.keys(labels).map(id => ({ value:id, label:labels[id] })).sort((a, b) => a.label.localeCompare(b.label, 'fr'))];
  }
  function recipeCategories(){
    const domain = window.CategoryDomain;
    const list = (domain ? domain.getRecipeCategories() : []).filter(c => c && c.id).map(c => ({ value:c.id, label:c.label }));
    list.sort((a, b) => a.label.localeCompare(b.label, 'fr'));
    // Même libellé que l'ancien éditeur pour une catégorie qui n'existe plus sur cet appareil.
    if(draft && draft.categoryId && !list.some(c => c.value === draft.categoryId)) list.push({ value:draft.categoryId, label:'Catégorie indisponible (' + draft.categoryId + ')' });
    return list;
  }
  function customCategoryLabel(){
    const domain = window.CategoryDomain;
    const custom = domain ? domain.getCustomRecipeCategories().find(c => c.id === draft.categoryId) : null;
    return custom ? custom.label : '';
  }
  function describe(row){ return NR.actions.describeRecipeRow({ ingredientId:row.ingredientId, ingredientName:row.ingredientName, qty:row.qty, unit:row.unit }, 1); }
  function rowView(row, index){
    const byId = new Map(ingredients().map(it => [String(it.id), it]));
    const d = describe(row), ing = d.ingredientId ? byId.get(d.ingredientId) : null;
    const labels = ingredientLabels();
    return {
      name:ing ? ing.name : (row.ingredientName || '—'), categoryLabel:ing ? (labels[ing.categoryId] || '—') : '', cookLabel:ing && !AD.cookStateFromName(ing.name) ? AD.COOK_LABEL[AD.cookStateOf(ing)] || '' : '', thumb:ing && typeof ing.thumb === 'string' && /^data:image\//i.test(ing.thumb) ? ing.thumb : '',
      qty:row.qty || '', unit:row.unit, units:ing ? ['g', ...(Array.isArray(ing.allowedUnits) ? ing.allowedUnits : []).filter(u => u !== 'g' && R.ULAB[u])] : [row.unit === 'g' ? 'g' : row.unit, ...(row.unit === 'g' ? [] : ['g'])],
      grams:d.grams, fresh:fresh.has(row), absent:!ing, swap:swap === index
    };
  }
  // Totaux de la recette en cours : construction et calculs de l'application, sans écriture.
  function summaryOf(){
    const previous = RE.editId;
    RE.editId = origin || null;
    let recipe;
    try{ recipe = RE.build(AD.recipeFields(draft), AD.recipeBaseRows(draft)); } finally { RE.editId = previous; }
    const t = totalsOf(recipe.rows);
    const parts = Math.max(1, recipe.parts || 1);
    const cooked = recipe.cookedWeight > 0;
    const p = NR.actions.conversionPreview(recipe, cooked ? 'final' : 'rows', '');
    return { parts, perPart:{ kcal:t.totK / parts, p:t.totP / parts, carbs:t.totG / parts, fat:t.totL / parts }, totalKcal:t.totK, weight:p.usedWeight, cooked,
      per100:{ kcal:p.kcal100, p:p.p100, carbs:p.c100, fat:p.f100 } };
  }

  /* ----- rendu ----- */
  const rawPreview = () => kind === 'r' ? R.cover(draft) : (draft.thumb ? R.pic(draft) : R.photoBlank('leaf'));
  function preview(){ return R.photoPreview(rawPreview(), !!draft.thumb); }
  const palette = () => (window.CategoryDomain && typeof window.CategoryDomain.getRecipeCategoryPalette === 'function') ? window.CategoryDomain.getRecipeCategoryPalette() : [];
  function draw(focus){
    const replaced = Object.values(marks).filter(v => v === 'rep').length;
    const html = R.editorFrame({
      kind, step, editing:!!origin, draft, enabled:kind === 'i' ? AD.enabledUnits(draft) : [], cookState:kind === 'i' ? AD.draftCookState(draft) : '',
      categories:kind === 'i' ? ingredientCategories() : recipeCategories(), preview:rawPreview(), pre,
      preOptions:{ kind, applied:!!snap, replaced }, total:kind === 'r' ? ingredients().length : 0,
      customCategory:kind === 'r' ? customCategoryLabel() : '', color:newColor, palette:kind === 'r' ? palette() : [], scanStatus
    });
    S.openDialog(html, { cls:'editor', onClose:closed });
    if($('#rows')){ paintRows(); }
    decorate();
    if(focus) $(focus)?.focus();
  }
  // Maquette (decorate) : un champ prérempli porte une étiquette.
  function decorate(){
    dlg.querySelectorAll('[data-f]').forEach(el => {
      const mark = marks[el.dataset.f], label = el.closest('label');
      if(!mark || !label) return;
      label.classList.add('marked', mark === 'rep' ? 'repl' : 'pref');
      label.insertAdjacentHTML('beforeend', '<em class="flag ' + mark + '">' + (mark === 'rep' ? 'Remplacé par le préremplissage' : 'Prérempli') + '</em>');
    });
  }
  function paintHits(){
    const box = $('.hits'), input = $('#lookup');
    if(!box || !input) return;
    const txt = AD.norm(input.value.trim()), used = new Set(draft.rows.map(r => r.ingredientId).filter(Boolean));
    box.innerHTML = R.hits(ingredients().filter(it => AD.norm(it.name).includes(txt) && !used.has(String(it.id))).slice(0, 20)
      .map(it => ({ id:String(it.id), name:it.name, thumb:typeof it.thumb === 'string' && /^data:image\//i.test(it.thumb) ? it.thumb : '' })));
  }
  function paintRows(){
    const box = $('#rows');
    if(!box) return;
    box.innerHTML = R.editorRows(draft.rows.map(rowView));
    paintSummary();
    paintHits();
  }
  function paintSummary(){ const box = $('#summary'); if(box) box.innerHTML = R.editorSummary(summaryOf()); }
  function warn(message){ const node = $('.warn'); if(node) node.textContent = message || ''; return false; }

  /* ----- étapes (maquette : valid, check) ----- */
  function valid(stage){
    if(busy) return warn('Photo en cours de chargement.');
    const message = kind === 'i' ? AD.checkIngredient(draft, stage) : AD.checkRecipe(draft, stage);
    return message ? warn(message) : true;
  }
  function check(to){
    for(let j = 0; j < to; j++){
      if(!valid(j)){
        if(step !== j){ step = j; draw(); valid(j); }
        return false;
      }
    }
    return true;
  }

  /* ----- ouverture et fermeture ----- */
  function begin(k){
    if(parked){ parked = null; window.NutriRecipeLibraryBridge?.clear?.(); }   // une autre fenêtre s'ouvre : le choix en cours est abandonné
    kind = k; step = 0; dirty = false; busy = false; savedId = ''; resetPre();
  }
  /* source : ingrédient à modifier (avec id), ou valeurs de départ d'un nouvel ingrédient ; options : { fresh, focus, after } */
  function openIngredient(source, options){
    const o = options || {}, src = source || {};
    const existing = src.id && !o.fresh ? ingredients().find(it => String(it.id) === String(src.id)) : null;
    begin('i');
    origin = existing ? String(existing.id) : '';
    draft = AD.ingredientDraft(existing || src);
    if(!existing && src.id) draft.id = String(src.id);
    dirty = !!o.fresh;
    after = o.after || null;
    draw(o.focus || '[data-f="name"]');
  }
  function openRecipe(id, options){
    const o = options || {};
    const existing = id ? (NR.store.getRuntimeRecipes() || []).find(r => String(r.id) === String(id)) : null;
    begin('r');
    origin = existing ? String(existing.id) : '';
    draft = AD.recipeDraft(existing);
    after = o.after || null;
    draw(o.focus || '[data-f="name"]');
  }
  function closed(){
    if(parked && parked.leaving){ parked.leaving = false; kind = ''; return; }   // mise de côté : rien n'est remis à zéro
    const done = after, id = savedId, was = kind;
    kind = ''; draft = null; after = null; savedId = '';
    resetPre();
    if(done) done(id, was);
  }
  // Maquette (cancel) : avec des modifications, le bas de la fenêtre demande confirmation.
  function cancel(){
    if(dirty && !$('.confirm')){
      const foot = $('.base');
      foot.classList.add('confirm');
      foot.innerHTML = R.editorConfirm();
      warn('Abandonner les modifications ?');
      foot.querySelector('button')?.focus();
      return;
    }
    if($('.confirm')){ draw(); return; }
    S.closeDialog();
  }
  // Fermeture demandée par le gestionnaire central ou par Échap : même question.
  S.guards.push(() => {
    if(!open()) return true;
    if(dirty && !$('.confirm')){ cancel(); return false; }
    return true;
  });

  /* ----- choix des ingrédients sur la page Ingrédients (système de la v18, décision du propriétaire du 27 décembre 2026) -----
     La fenêtre est mise de côté avec son brouillon ; la page passe en mode de choix (cases à cocher de l'application) ;
     « Retour recette » rouvre la fenêtre et ajoute les ingrédients cochés. */
  function toLibrary(){
    const bridge = window.NutriRecipeLibraryBridge;
    if(!bridge || typeof bridge.begin !== 'function' || !window.NutriAppNav) return warn('Bibliothèque indisponible.');
    parked = { draft, origin, dirty, fresh, after, marks, swap, leaving:true };
    bridge.begin();
    S.closeDialog();
    window.NutriAppNav.navigate('ingredients');
    S.pages.ingredients?.show?.();
    window.scrollTo(0, 0);
    S.root.querySelector('[data-a="composeback"]')?.focus();
  }
  function resume(){
    const bridge = window.NutriRecipeLibraryBridge, state = parked;
    if(!state) return false;
    const ids = bridge && typeof bridge.take === 'function' ? bridge.take() : [];
    parked = null;
    window.NutriAppNav?.navigate('recipes');
    kind = 'r'; step = 1; busy = false; savedId = ''; resetPre();
    draft = state.draft; origin = state.origin; dirty = state.dirty; fresh = state.fresh; after = state.after;
    const used = new Set(draft.rows.map(r => r.ingredientId).filter(Boolean)), byId = new Map(ingredients().map(it => [String(it.id), it]));
    let added = 0, replaced = false;
    ids.forEach(id => {
      const ing = byId.get(id);
      if(!ing || used.has(id)) return;
      // « Remplacer » : le premier ingrédient coché prend la place de la ligne à source absente et garde sa quantité.
      if(!replaced && state.swap >= 0 && draft.rows[state.swap]){
        draft.rows[state.swap] = { ingredientId:id, ingredientName:ing.name, categoryId:String(ing.categoryId || ''), qty:draft.rows[state.swap].qty, unit:'g', sourceIngredientId:'' };
        replaced = true; used.add(id); dirty = true;
        return;
      }
      // Comme en v18 : unité par défaut de l'ingrédient, quantité à saisir.
      const unit = Array.isArray(ing.allowedUnits) && ing.allowedUnits.includes(ing.defaultUnit) && R.ULAB[ing.defaultUnit] ? ing.defaultUnit : 'g';
      const row = { ingredientId:id, ingredientName:ing.name, categoryId:String(ing.categoryId || ''), qty:0, unit, sourceIngredientId:'' };
      fresh.add(row); draft.rows.push(row); used.add(id); added += 1;
    });
    if(added) dirty = true;
    draw();
    if(added){ say(R.plural(added, 'ingrédient') + ' ajouté' + (added > 1 ? 's' : '') + ' : indique les quantités'); $('#rows .rline:last-child [data-q]')?.scrollIntoView({ block:'nearest' }); }
    return true;
  }

  /* ----- enregistrement : règles de l'application ----- */
  function save(){
    if(!check(3)) return;
    if(kind === 'i') return saveIngredient();
    return saveRecipe();
  }
  function saveIngredient(){
    const id = origin || draft.id || NI.actions.newIngredientId();
    const raw = AD.ingredientRaw(draft, id, ingredientLabels()[draft.categoryId]);
    const saved = NI.actions.persistIngredient(raw, origin || null);
    if(!saved) return;                       // nom déjà pris : l'utilisateur a renoncé, la fenêtre reste ouverte
    if(saved.error) return warn(saved.error);
    savedId = String(saved.id);
    // La fermeture remet la fenêtre à zéro : on retient avant ce qu'il faut pour la suite.
    const page = S.pages.ingredients, shownId = savedId, standalone = !after, edited = !!origin;
    S.closeDialog();
    say('Ingrédient enregistré');
    if(standalone && S.getActivePage() === 'ingredients' && page && typeof page.showCard === 'function') page.showCard(shownId, edited);
  }
  function saveRecipe(){
    const others = (NR.store.getRuntimeRecipes() || []).filter(r => r && String(r.id) !== origin).map(r => r.name);
    const typed = String(draft.name).trim(), name = AD.uniqueName(typed, others);
    const previous = RE.editId;
    RE.editId = origin || null;
    let result;
    try{
      const recipe = RE.build(AD.recipeFields(draft, name), AD.recipeBaseRows(draft));
      recipe.thumbDataUrl = draft.thumb || '';
      result = RE.save(recipe);
      if(result === true) savedId = String(recipe.id);
    } finally { RE.editId = previous; }
    if(result && result.error) return warn(result.error);
    if(result !== true) return;              // lignes non résolues : l'utilisateur a renoncé
    const page = S.pages.recipes, shownId = savedId, standalone = !after, edited = !!origin;
    S.closeDialog();
    say(name !== typed ? 'Recette enregistrée sous « ' + name + ' »' : 'Recette enregistrée');
    if(standalone && S.getActivePage() === 'recipes' && page && typeof page.showCard === 'function') page.showCard(shownId, edited);
  }

  /* ----- photo : réduite jusqu'à tenir sous la limite de l'application (décision du propriétaire, 27 décembre 2026) ----- */
  const PHOTO_MAX = 94 * 1024;
  const bytesOf = url => Math.ceil((url.length - url.indexOf(',') - 1) * 3 / 4);
  async function shrink(file){
    const image = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    let url = '';
    try{
      for(const side of [720, 600, 480, 360, 240, 160]){
        const scale = Math.min(1, side / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        for(const quality of [.81, .7, .58, .45]){
          url = canvas.toDataURL('image/webp', quality);
          if(!/^data:image\/webp/.test(url)) url = canvas.toDataURL('image/jpeg', quality);
          if(bytesOf(url) <= PHOTO_MAX) return url;
        }
      }
    } finally { image.close(); }
    return bytesOf(url) <= PHOTO_MAX ? url : '';
  }
  async function takePhoto(input){
    const file = input.files && input.files[0];
    if(!file) return;
    const active = draft;
    busy = true;
    try{
      const url = await shrink(file);
      if(active !== draft) return;
      if(!url){ warn('Photo illisible. Essaie une autre image.'); return; }
      draft.thumb = url; dirty = true;
      const box = $('#preview'); if(box) box.innerHTML = preview();
      warn('');
    }catch(_){
      if(active === draft) warn('Photo illisible. Essaie une autre image.');
    }finally{ busy = false; }
  }

  /* ----- lecture d'une photo (scan) : outil de l'application ----- */
  async function readPhoto(file, onStatus){
    const ocr = window.ocrRecognizeFileToText;
    if(typeof ocr !== 'function') return null;
    const raw = await ocr(file, onStatus);
    if(raw == null) return null;
    return typeof window.normalizeOcrText === 'function' ? window.normalizeOcrText(raw) : String(raw).trim();
  }
  async function scan(input){
    const file = input.files && input.files[0];
    if(!file) return;
    const active = draft;
    if(pre.photo) URL.revokeObjectURL(pre.photo);
    pre.photo = URL.createObjectURL(file); pre.prop = null; pre.items = null; pre.error = ''; pre.status = 'Lecture de la photo en cours…';
    draw('#prefile');
    try{
      const text = await readPhoto(file, message => { pre.status = String(message || ''); const node = $('.prepanel small'); if(node) node.textContent = pre.status; });
      if(active !== draft) return;
      if(!text){ pre.status = ''; pre.error = 'Aucun texte reconnu. Essaie une photo plus nette, ou saisis les valeurs.'; draw(); return; }
      if(kind === 'i'){
        const parsed = window.parseIngredientOcrText(text);
        AD.MACROS.forEach(k => { pre.vals[k] = Number.isFinite(parsed[k]) ? String(parsed[k]) : ''; });
        pre.name = parsed.name || '';
      }else pre.text = text;
      pre.status = 'Lecture terminée. Vérifie les valeurs avant de continuer.';
      draw(kind === 'i' ? '[data-pv="kcal"]' : '#pretext');
    }catch(_){
      if(active !== draft) return;
      pre.status = ''; pre.error = 'Lecture impossible. Vérifie la connexion, ou saisis les valeurs.';
      draw();
    }
  }
  async function scanPrep(input){
    const file = input.files && input.files[0];
    if(!file) return;
    const active = draft, status = message => { scanStatus = String(message || ''); const node = $('#scanstatus'); if(node) node.textContent = scanStatus; };
    status('Lecture de la photo en cours…');
    try{
      const text = await readPhoto(file, status);
      if(active !== draft) return;
      if(!text) return status('Aucun texte reconnu. Essaie une photo plus nette.');
      if(draft.prep.trim() && !confirm('Remplacer la préparation actuelle par le texte lu sur la photo ?')) return status('Préparation conservée.');
      draft.prep = text; dirty = true; scanStatus = 'Lecture terminée. Relis le texte.';
      if(step === 2) draw('[data-f="prep"]');
    }catch(_){ if(active === draft) status('Lecture impossible. Vérifie la connexion.'); }
  }

  /* ----- préremplissage (maquette : wpreview, wpreapply, wpreundo, wpreadd) ----- */
  function previewIngredient(){
    let vals = null, note = '';
    if(pre.mode === 'paste'){
      const result = window.parseQuickImportText(pre.text);       // analyseur de l'application
      if(!String(pre.text).trim()){ pre.error = 'Colle une ligne.'; return; }
      if(result.errors.length){ pre.error = result.errors[0].message; return; }
      const item = result.items[0];
      vals = { name:item.name, kcal:item.kcal, p:item.p, carbs:item.carbs, fat:item.fat };
      if(item.categoryId && item.categoryKnown !== false) vals.categoryId = item.categoryId;
      else if(item.categoryRaw) note = 'Catégorie « ' + item.categoryRaw + ' » inconnue : la catégorie actuelle est conservée.';
    }else{
      vals = {};
      if(pre.name) vals.name = pre.name;
      for(const k of AD.MACROS){
        if(String(pre.vals[k]).trim() === '') continue;
        const n = AD.parseNumber(pre.vals[k]);
        if(!Number.isFinite(n) || n < 0){ pre.error = 'Valeur illisible : ' + R.FIELD_LABELS[k] + '.'; return; }
        vals[k] = n;
      }
      if(!Object.keys(vals).length){ pre.error = 'Indique au moins une valeur lue sur l’étiquette.'; return; }
    }
    const labels = ingredientLabels();
    const rows = AD.proposal(draft, vals, { categoryId:!origin && !touched.has('categoryId') });
    rows.forEach(r => { if(r.f === 'categoryId'){ r.label = labels[r.v] || r.v; r.curLabel = labels[r.cur] || r.cur; } });
    pre.prop = { rows, note };
  }
  function previewRecipe(){
    const lines = String(pre.text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if(!lines.length){ pre.error = 'Colle au moins une ligne.'; return; }
    const used = new Set(draft.rows.map(r => r.ingredientId).filter(Boolean));
    pre.items = lines.map(raw => {
      const parsed = (window.parseRecipeQuickImportText(raw) || [])[0];           // analyseur de l'application
      const found = parsed ? window.resolveIngredientReferenceByText(parsed.label || '', {}) : null;   // recherche de l'application
      const id = found && found.ingredientId ? String(found.ingredientId) : '';
      const qty = parsed && parsed.qtyG !== '' && Number.isFinite(Number(parsed.qtyG)) ? Number(parsed.qtyG) : 0;
      const item = { raw, id, name:id ? (found.ingredientName || parsed.label) : '', qty, ok:false, why:'', qtyText:qty > 0 ? R.fmt(qty) + ' g' : 'Quantité à compléter' };
      if(!id) item.why = 'Aucun ingrédient correspondant';
      else if(used.has(id)) item.why = 'Déjà dans la recette';
      else{ item.ok = true; used.add(id); }
      return item;
    });
  }
  function applyIngredient(){
    const changes = pre.prop.rows.filter(r => r.state !== 'same');
    if(!snap) snap = { v:Object.fromEntries(Object.keys(R.FIELD_LABELS).map(f => [f, draft[f]])), d:dirty };
    changes.forEach(r => { draft[r.f] = typeof r.v === 'number' ? String(r.v) : r.v; marks[r.f] = r.state === 'rep' ? 'rep' : 'new'; });
    dirty = true; pre.mode = ''; pre.prop = null;
    draw('[data-a="wpreundo"]');
  }
  function addLines(){
    const ok = pre.items.filter(t => t.ok), left = pre.items.filter(t => !t.ok);
    ok.forEach(t => { const row = { ingredientId:t.id, ingredientName:t.name, categoryId:'', qty:t.qty, unit:'g', sourceIngredientId:'' }; fresh.add(row); draft.rows.push(row); });
    pre.text = left.map(t => t.raw).join('\n'); pre.items = null; pre.mode = left.length ? pre.mode : '';
    pre.error = left.length ? R.plural(left.length, 'ligne') + ' à compléter : cherche l’ingrédient dans la bibliothèque.' : '';
    dirty = true;
    draw();
    say(R.plural(ok.length, 'ligne') + ' ajoutée' + (ok.length > 1 ? 's' : ''));
  }

  /* ----- catégories de recette : règles de l'application ----- */
  function addCategory(){
    const input = $('#newcat'), label = input ? input.value.trim() : '';
    if(!label){ warn('Indique le nom de la nouvelle catégorie.'); input?.focus(); return; }
    const made = window.CategoryDomain.createRecipeCategory(label, newColor);
    if(!made) return warn('Catégorie non créée.');
    draft.categoryId = made.id; dirty = true; touched.add('categoryId');
    window.naNotifyRecipeCategoriesChanged?.();
    draw('[data-f="categoryId"]');
    warn(made.exists ? 'Cette catégorie existe déjà : elle est sélectionnée.' : '');
  }
  function deleteCategory(){
    const id = draft.categoryId, label = customCategoryLabel();
    if(!label) return;
    // Même question que l'ancien éditeur (features/recipes/02-recipe-editor-init.js).
    if(!confirm('Supprimer la catégorie “' + label + '” ?\n\nToutes vos recettes seront déplacées dans la catégorie “Autre”.')) return;
    if(!window.CategoryDomain.deleteRecipeCategory(id)) return warn(window.NutriStorageNotice ? window.NutriStorageNotice.message('Recettes') : 'Suppression refusée.');
    draft.categoryId = 'autre'; dirty = true;
    window.naNotifyRecipeCategoriesChanged?.();
    NR.view?.refresh?.();
    draw('[data-f="categoryId"]');
  }

  /* ----- actions ----- */
  S.handlers.unshift({
    pre(event){
      if(!open()) return false;
      const button = event.target.closest('button');
      // « Fermer » et « Annuler » : la coque fermerait la fenêtre sans demander.
      if(button && button.dataset.a === 'xcancel'){ cancel(); return true; }
      return false;
    },
    action(a){
      if(!open()) return false;
      const index = Number(a.key);
      switch(a.name){
        case 'xstep': { const to = Number(a.key); if(to <= step || check(to)){ step = to; draw('.steps .active'); } return true; }
        case 'xnextstep': if(check(step + 1)){ step += 1; draw(); } return true;
        case 'xprevstep': step -= 1; draw(); return true;
        case 'xsave': save(); return true;
        case 'xstay': draw(); return true;
        case 'xdiscard': dirty = false; S.closeDialog(); return true;
        case 'xclearphoto': draft.thumb = ''; dirty = true; $('#preview').innerHTML = preview(); $('#file').value = ''; $('#file').focus(); return true;
        case 'wlibrary': swap = -1; toLibrary(); return true;
        case 'wnewcat': addCategory(); return true;
        case 'wdelcat': deleteCategory(); return true;
        case 'wscanprep': $('#prepfile')?.click(); return true;
        case 'xrm': draft.rows.splice(index, 1); if(swap === index) swap = -1; dirty = true; paintRows(); warn(''); return true;
        case 'wswap': swap = index; toLibrary(); return true;
        case 'xinclude': {
          const ing = ingredients().find(it => String(it.id) === a.key);
          if(!ing) return true;
          const row = { ingredientId:String(ing.id), ingredientName:ing.name, categoryId:String(ing.categoryId || ''), qty:100, unit:'g', sourceIngredientId:'' };
          if(swap >= 0 && draft.rows[swap]){ row.qty = draft.rows[swap].qty || 100; draft.rows[swap] = row; swap = -1; }
          else draft.rows.push(row);
          dirty = true; $('#lookup').value = ''; paintRows(); warn(''); $('#lookup').focus();
          return true;
        }
        // Retour du propriétaire : recliquer sur le mode ouvert le referme.
        case 'wpre': pre.mode = a.key === pre.mode ? '' : a.key; pre.prop = null; pre.items = null; pre.error = ''; draw(pre.mode ? (pre.mode === 'scan' ? '#prefile' : '#pretext') : '[data-a="wpre:' + (a.key || 'paste') + '"]'); return true;
        case 'wpretpl':
          pre.text = kind === 'i' ? 'Comté affiné (exemple fictif); kcal:400; p:26; g:0; l:33; cat:fromages' : '300 g riz basmati\n140 g avocat\n30 g citron';
          pre.prop = null; pre.items = null; pre.error = ''; draw('#pretext'); return true;
        case 'wpreview':
          pre.error = ''; pre.prop = null; pre.items = null;
          if(kind === 'i') previewIngredient(); else previewRecipe();
          draw();
          $('[data-a="wpreapply"],[data-a="wpreadd"],.flag.bad')?.scrollIntoView({ block:'nearest' });
          $('[data-a="wpreapply"],[data-a="wpreadd"]')?.focus();
          return true;
        case 'wpreapply': applyIngredient(); return true;
        case 'wpreundo': Object.assign(draft, snap.v); dirty = snap.d; snap = null; marks = {}; draw('[data-a="wpre:paste"]'); return true;
        case 'wpreadd': addLines(); return true;
      }
      return false;
    }
  });
  root.addEventListener('input', event => {
    if(!open()) return;
    const t = event.target;
    if(t.id === 'newcatcolor'){ newColor = t.value; return; } // v19.6.1 : nuancier du navigateur
    if(t.dataset.f !== undefined){
      draft[t.dataset.f] = t.value; dirty = true; touched.add(t.dataset.f); delete marks[t.dataset.f];
      if($('.warn').textContent && !$('.confirm')) warn('');
    }else if(t.dataset.w !== undefined){ draft.units[t.dataset.w].weight = t.value; dirty = true; }
    else if(t.dataset.q !== undefined){
      const row = draft.rows[Number(t.dataset.q)], n = AD.parseNumber(t.value);
      row.qty = Number.isFinite(n) && n > 0 ? n : 0; dirty = true;
      const view = rowView(row, Number(t.dataset.q)), eq = $('#eq' + t.dataset.q);
      if(eq) eq.textContent = view.unit !== 'g' && view.grams > 0 ? '= ' + R.fmt(view.grams) + ' g' : '';
      paintSummary();
    }
    else if(t.dataset.pv !== undefined) pre.vals[t.dataset.pv] = t.value;
    else if(t.id === 'pretext') pre.text = t.value;
    else if(t.id === 'lookup') paintHits();
  });
  root.addEventListener('change', event => {
    if(!open()) return;
    const t = event.target;
    if(t.id === 'file'){ takePhoto(t); return; }
    if(t.id === 'prefile'){ scan(t); return; }
    if(t.id === 'prepfile'){ scanPrep(t); return; }
    if(t.dataset.unit !== undefined){
      draft.units[t.dataset.unit].on = t.checked; dirty = true;
      if(!AD.enabledUnits(draft).includes(draft.defaultUnit)) draft.defaultUnit = 'g';
      draw('[data-unit="' + t.dataset.unit + '"]');
      if(t.checked) $('[data-w="' + t.dataset.unit + '"]')?.focus();
      return;
    }
    if(t.dataset.u !== undefined){ draft.rows[Number(t.dataset.u)].unit = t.value; dirty = true; paintRows(); $('[data-u="' + t.dataset.u + '"]')?.focus(); return; }
    // Changer de profil ou de catégorie de recette change ce que montre l'étape.
    // v19.8.0 — cru ou cuit : cocher l'un décoche l'autre, décocher ne laisse rien.
    if(t.dataset.ck !== undefined){
      draft.cookState = t.checked ? t.dataset.ck : ''; dirty = true;
      dlg.querySelectorAll('[data-ck]').forEach(box => { box.checked = box.dataset.ck === draft.cookState; });
      return;
    }
    if(t.dataset.f === 'profile'){
      if(draft.profile !== 'liquid' && draft.defaultUnit === 'ml') draft.defaultUnit = 'g';
      draw('[data-f="profile"]');
    }else if(t.dataset.f === 'categoryId' && kind === 'r') draw('[data-f="categoryId"]');
  });
  dlg.addEventListener('cancel', event => {
    if(open() && dirty && !$('.confirm')){ event.preventDefault(); cancel(); }
  });

  /* ----- branchement : les ouvertures de l'application passent par cette fenêtre ----- */
  const api = { active:true, openIngredient, openRecipe, isOpen:open, isParked:() => !!parked, resume };
  S.editor = api;
  NI.editor = { active:true, open(source){ openIngredient(source && source.id ? source : (source || {})); } };
  NR.editor = { active:true, open(id){ openRecipe(id || ''); } };
})();

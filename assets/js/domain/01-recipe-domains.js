/* Phase 4.1 — Domain / Ingredient + Recipe + Category */
(function(){
/* =========================
   Data (prototype)
   - catégories ingrédients (héritées clean_v3)
   - catégories recettes + custom (héritées v3_5_4)
========================= */
window.ING_CATEGORY_ITEMS = window.ING_CATEGORY_ITEMS || [
  { id: "cereales_feculents", label: "Céréales & féculents" },
  { id: "legumes", label: "Légumes" },
  { id: "fruits", label: "Fruits" },
  { id: "viandes_volailles", label: "Viande & volaille" },
  { id: "charcuterie_salaisons", label: "Charcuterie & salaisons" },
  { id: "poissons", label: "Poisson" },
  { id: "fruits_de_mer", label: "Fruits de mer" },
  { id: "oeufs", label: "Œufs" },
  { id: "proteines_vegetales", label: "Protéines végétales" },
  { id: "fromages", label: "Fromages" },
  { id: "produits_laitiers", label: "Produits laitiers" },
  { id: "matieres_grasses", label: "Matières grasses" },
  { id: "fruits_coque_graines", label: "Fruits à coque & graines" },
  { id: "sucrants", label: "Sucrants" },
  { id: "tartinables_confitures", label: "Tartinables & confitures" },
  { id: "aides_techniques", label: "Aides techniques (levure, gélifiants…)" },
  { id: "epices_aromes", label: "Épices, herbes & arômes" },
  { id: "condiments_sauces", label: "Condiments, sauces & vinaigres" },
  { id: "liquides_boissons", label: "Liquides & boissons" },
  { id: "autre", label: "Autres / divers" }
];

/* U1 — ADN couleur unifié : couleurs de base calées sur la palette canonique (mains ingrédient).
   Catégories communes = teinte ingrédient exacte ; catégories propres recette = même hue, saturée. */
const RECIPE_CATEGORIES = [
  { id: "",               label: "(non classée)", color: "#B3A276" }, // = ingr. autre
  { id: "petit_dej",      label: "Petit Déj", color: "#DDB545" },      // = ingr. cereales_feculents
  { id: "patisseries",    label: "Pâtisseries / Desserts", color: "#C57F54" }, // même hue chaude, saturée
  { id: "soupes",         label: "Soupes", color: "#5187C9" },         // même bleu, saturé
  { id: "bases",          label: "Bases de préparations", color: "#3E8C7A" }, // v19.6.0 : vert d'eau, décision du 29 décembre 2026
  { id: "batch_cooking",  label: "Batch cooking", color: "#4E8B43" },  // = ingr. legumes
  { id: "snacks",         label: "Snacks / Collations", color: "#C6963A" }, // même or, saturé
  { id: "autre",          label: "Autre", color: "#B3A276" }           // = ingr. autre (exact)
];

/* U3 — nuancier du sélecteur de catégorie custom aligné sur l'ADN (teintes canoniques saturées) */
const RECIPE_CATEGORY_COLOR_PALETTE = [
  "#B3A276","#DDB545","#C89737","#4E8B43","#A3A93A","#528347",
  "#3EA2C7","#54A7C4","#D36F45","#D3642B","#B93B27","#9D8DB7"
];

const STORAGE = { ingredients: "nutriapp.ingredients.v2", recipes: "nutriapp.recipes.v2", recipeCatsCustom: "nutriapp_recipeCatsCustom_v1", menuCatsCustom: "nutriapp_menuCatsCustom_v1" };

function slugifyId(label){
  return String(label||"").toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g,"")
    .replace(/[^a-z0-9]+/g,"_")
    .replace(/^_+|_+$/g,"")
    .slice(0,40) || "cat";
}

const IngredientDomain = (function(){
  function normalize(raw){ return normalizeIngredient(raw); }
  function getById(id, list){
    const sid = String(id || "");
    const source = Array.isArray(list) ? list : ((window.NutriStore && typeof window.NutriStore.getIngredients === 'function') ? window.NutriStore.getIngredients() : []);
    return source.find(i => String(i && i.id) === sid) || null;
  }
  return { normalizeIngredient: normalize, getIngredientById: getById };
})();

const RecipeDomain = (function(){
  function normalize(raw){ return normalizeRecipe(raw); }
  function computeTotals(rows){ return computeRecipeTotalsFromRows(rows); }
  function validate(recipe){
    const r = normalize(recipe || {});
    const errors = [];
    if(!String(r.name || '').trim()) errors.push('name');
    if(!Array.isArray(r.rows)) errors.push('rows');
    return { valid: errors.length === 0, errors, recipe: r };
  }
  function duplicateRecipe(recipe){
    const src = normalize(recipe || {});
    return normalize({
      ...src,
      id: `r_${Math.random().toString(36).slice(2,10)}${Date.now().toString(36)}`,
      name: src.name ? `${src.name} (copie)` : 'Copie',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  }
  return { normalizeRecipe: normalize, computeRecipeTotalsFromRows: computeTotals, validateRecipe: validate, duplicateRecipe };
})();

const CategoryDomain = (function(){
  const customKey = STORAGE.recipeCatsCustom;
  function normalizeHexColor(input, fallback=''){
    const raw = String(input || '').trim();
    if(!raw) return fallback;
    const hex = raw.replace(/[^#0-9a-fA-F]/g, '');
    const m3 = /^#?([0-9a-fA-F]{3})$/.exec(hex);
    if(m3){
      return '#' + m3[1].split('').map(ch => ch + ch).join('').toUpperCase();
    }
    const m6 = /^#?([0-9a-fA-F]{6})$/.exec(hex);
    if(m6) return '#' + m6[1].toUpperCase();
    return fallback;
  }
  function hexToRgb(hex){
    const h = normalizeHexColor(hex, '#A99A73').slice(1);
    return { r: parseInt(h.slice(0,2),16), g: parseInt(h.slice(2,4),16), b: parseInt(h.slice(4,6),16) };
  }
  function rgbToHex(r,g,b){
    const clamp = (n)=>Math.max(0, Math.min(255, Math.round(Number(n)||0)));
    return '#' + [clamp(r), clamp(g), clamp(b)].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
  }
  function mixHex(a,b,ratio){
    const ra = hexToRgb(a), rb = hexToRgb(b), t = Math.max(0, Math.min(1, Number(ratio)||0));
    return rgbToHex(ra.r + (rb.r-ra.r)*t, ra.g + (rb.g-ra.g)*t, ra.b + (rb.b-ra.b)*t);
  }
  function themeFromColor(main){
    const m = normalizeHexColor(main, '#A99A73');
    return {
      main: m,
      deep: mixHex(m, '#000000', .30), /* U2 — deep = main x0.70, aligné sur le ratio ingrédient */
      soft: mixHex(m, '#FFFFFF', .48),
      faint: `rgba(${hexToRgb(m).r},${hexToRgb(m).g},${hexToRgb(m).b},.14)`
    };
  }
  function sanitize(list){
    return (Array.isArray(list) ? list : [])
      .filter(x => x && typeof x.id === 'string' && typeof x.label === 'string')
      .map(x => ({ id: String(x.id).trim(), label: String(x.label).trim(), color: normalizeHexColor(x.color, '#D7A27E') }))
      .filter(x => x.id && x.label && x.id !== 'autre' && !RECIPE_CATEGORIES.some(base => base.id === x.id));
  }
  function loadCustom(){
    try{ return sanitize(NutriStorage.readJSON(customKey, [])); }catch(e){ return []; }
  }
  function saveCustom(list){
    const clean = sanitize(list);
    try{ NutriStorage.writeJSON(customKey, clean); }catch(e){}
    try{ window.NutriStore && typeof window.NutriStore.emit === 'function' && window.NutriStore.emit('categories:changed', clean.map(c => ({...c}))); }catch(_){ }
    return clean;
  }
  /* v18.1.10 (constat O) — portabilité des catégories personnalisées dans backup.v3.
     Bloc facultatif à la racine de la sauvegarde : recipeCategories:[{id,label,color}].
     Règle décidée : en fusion la catégorie locale est conservée et un homonyme d'identifiant
     différent réaffecte les recettes entrantes à l'identifiant local ; en restauration le fichier
     l'emporte sur un même identifiant. Une catégorie locale absente du fichier n'est jamais retirée. */
  const BACKUP_BLOCK = 'recipeCategories';
  function labelKey(label){
    return String(label || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
  }
  // État de la valeur stockée : 'absent', 'ok' ou 'unreadable' (même règle que NutriStorage.libraryState).
  function customState(){
    let raw;
    try{ raw = NutriStorage.get(customKey); }catch(_){ return { state:'unreadable', raw:null }; }
    if(raw == null || raw === '') return { state:'absent', raw:raw == null ? null : raw };
    try{ return { state:Array.isArray(JSON.parse(raw)) ? 'ok' : 'unreadable', raw }; }catch(_){ return { state:'unreadable', raw }; }
  }
  // Lecture du bloc d'une sauvegarde. present:false = fichier antérieur à la v18.1.10.
  function readBackupBlock(payload){
    const out = { present:false, malformed:false, list:[], rejected:0 };
    if(!payload || typeof payload !== 'object' || !Object.prototype.hasOwnProperty.call(payload, BACKUP_BLOCK)) return out;
    out.present = true;
    const raw = payload[BACKUP_BLOCK];
    if(!Array.isArray(raw)){ out.malformed = true; return out; }
    const seen = new Set();
    sanitize(raw).forEach(c => { if(!seen.has(c.id)){ seen.add(c.id); out.list.push(c); } });
    out.rejected = raw.length - out.list.length;
    return out;
  }
  // Plan d'import, sans écriture. mode : 'merge' ou 'replace'. recipes : recettes entrantes.
  function planBackupImport(block, mode, recipes){
    const local = getCustomCategories();
    const merge = mode === 'merge';
    const plan = { mode:merge ? 'merge' : 'replace', applicable:false, changed:false, next:local.map(c => ({...c})), remap:new Map(),
      added:[], overwritten:[], kept:[], remapped:[], homonyms:[], missing:[], localUnreadable:false };
    const incoming = block && block.present && !block.malformed ? block.list : null;
    if(incoming){
      if(customState().state === 'unreadable'){ plan.localUnreadable = true; }
      else{
        plan.applicable = true;
        const next = plan.next;
        incoming.forEach(c => {
          const idx = next.findIndex(x => x.id === c.id);
          if(idx >= 0){
            const cur = next[idx];
            if(cur.label === c.label && cur.color === c.color) return;
            const diff = { id:c.id, local:{ label:cur.label, color:cur.color }, file:{ label:c.label, color:c.color } };
            if(merge){ plan.kept.push(diff); return; }
            next[idx] = { ...c };
            plan.overwritten.push(diff);
            plan.changed = true;
            return;
          }
          const twins = local.filter(x => labelKey(x.label) === labelKey(c.label));
          if(merge && twins.length === 1){
            plan.remap.set(c.id, twins[0].id);
            plan.remapped.push({ from:c.id, to:twins[0].id, label:twins[0].label, fileColor:c.color, localColor:twins[0].color });
            return;
          }
          if(twins.length) plan.homonyms.push({ id:c.id, label:c.label, localIds:twins.map(x => x.id) });
          next.push({ ...c });
          plan.added.push({ ...c });
          plan.changed = true;
        });
      }
    }
    const known = new Set(RECIPE_CATEGORIES.map(c => c.id).concat(plan.next.map(c => c.id)));
    const missing = new Map();
    (Array.isArray(recipes) ? recipes : []).forEach(r => {
      let id = String((r && r.categoryId) || '').trim();
      if(plan.remap.has(id)) id = plan.remap.get(id);
      if(!id || known.has(id)) return;
      missing.set(id, (missing.get(id) || 0) + 1);
    });
    plan.missing = [...missing.entries()].map(([id, count]) => ({ id, count }));
    return plan;
  }
  // Écriture vérifiée de la liste d'un plan. Renvoie { ok, undo } ; undo remet la valeur d'avant.
  function commitBackupPlan(plan){
    if(!plan || !plan.applicable || !plan.changed) return { ok:true, written:false, undo(){ return true; } };
    const before = customState();
    if(before.state === 'unreadable') return { ok:false, written:false, undo(){ return true; } };
    const clean = sanitize(plan.next);
    let ok = false;
    try{ ok = NutriStorage.writeJSON(customKey, clean) === true; }catch(_){ ok = false; }
    return { ok, written:ok, undo(){
      if(!ok) return true;
      try{ return before.raw == null ? NutriStorage.remove(customKey) : NutriStorage.set(customKey, before.raw); }catch(_){ return false; }
    } };
  }
  function announceCategories(){
    const clean = loadCustom();
    try{ window.NutriStore && typeof window.NutriStore.emit === 'function' && window.NutriStore.emit('categories:changed', clean.map(c => ({...c}))); }catch(_){ }
  }
  const quote = list => list.map(x => '« ' + x + ' »').join(', ');
  const shortList = (list, max) => list.slice(0, max || 5).concat(list.length > (max || 5) ? ['…'] : []);
  // Messages avant import : dit ce que le fichier transporte et ce que chaque mode fera.
  function describeBackupBlock(payload, recipes){
    const block = readBackupBlock(payload);
    const out = { warnings:[], info:[] };
    const list = Array.isArray(recipes) ? recipes : [];
    if(!block.present){
      if(list.some(r => String(r && r.categoryId).startsWith('user_'))){
        out.warnings.push('Catégories personnalisées : ce fichier ne contient pas leur nom ni leur couleur (sauvegarde antérieure à la v18.1.10). Seuls les identifiants sont transférés ; noms et couleurs dépendent de cet appareil.');
      }
      return out;
    }
    if(block.malformed){
      out.warnings.push('Catégories personnalisées : le bloc recipeCategories de ce fichier n’est pas une liste. Il sera ignoré ; seuls les identifiants sont transférés.');
      return out;
    }
    const merge = planBackupImport(block, 'merge', list);
    const replace = planBackupImport(block, 'replace', list);
    out.info.push('Catégories personnalisées : ' + block.list.length + ' dans ce fichier, avec nom et couleur.');
    if(block.rejected) out.warnings.push('Catégories personnalisées : ' + block.rejected + ' entrée(s) du bloc ignorée(s) (sans identifiant, sans nom, en double ou identique à une catégorie de base).');
    if(merge.localUnreadable){
      out.warnings.push('Catégories personnalisées : celles de cet appareil sont illisibles. Le bloc du fichier ne sera pas appliqué et la valeur locale ne sera pas touchée.');
      return out;
    }
    if(merge.kept.length){
      out.warnings.push('Catégories personnalisées déjà présentes ici avec un autre nom ou une autre couleur (' + quote(shortList(merge.kept.map(k => k.local.label))) + ') : ' + merge.kept.length + '. Remplacer applique le nom et la couleur du fichier ; Fusionner conserve ceux de cet appareil.');
    }
    if(merge.remapped.length){
      out.warnings.push('Catégories personnalisées dont le nom existe déjà ici sous un autre identifiant (' + quote(shortList(merge.remapped.map(k => k.label))) + ') : ' + merge.remapped.length + '. Fusionner rattache les recettes importées à la catégorie de cet appareil ; Remplacer ajoute celle du fichier à côté.');
    }
    if(merge.homonyms.length){
      out.warnings.push('Catégories personnalisées : ' + quote(shortList(merge.homonyms.map(k => k.label))) + ' correspond à plusieurs catégories de cet appareil. Elle sera ajoutée telle quelle, sans rattachement.');
    }
    if(replace.missing.length){
      const n = replace.missing.reduce((sum, m) => sum + m.count, 0);
      out.warnings.push('Catégories personnalisées : ' + n + ' recette(s) utilisent une catégorie absente du fichier et de cet appareil (' + shortList(replace.missing.map(m => m.id)).join(', ') + '). L’identifiant est conservé, sans nom ni couleur.');
    }
    return out;
  }
  // Messages après import : ce qui a réellement été fait.
  function reportBackupPlan(plan){
    const out = { warnings:[], info:[] };
    if(!plan) return out;
    if(plan.localUnreadable){
      out.warnings.push('Catégories personnalisées : celles de cet appareil sont illisibles. Le bloc du fichier n’a pas été appliqué.');
    }
    if(plan.applicable){
      if(plan.added.length) out.info.push('Catégories personnalisées : ' + plan.added.length + ' ajoutée(s) (' + quote(shortList(plan.added.map(c => c.label))) + ').');
      if(plan.overwritten.length) out.warnings.push('Catégories personnalisées mises au nom et à la couleur du fichier : ' + plan.overwritten.length + ' (' + shortList(plan.overwritten.map(k => '« ' + k.local.label + ' » → « ' + k.file.label + ' »')).join(', ') + ').');
      if(plan.kept.length) out.warnings.push('Catégories personnalisées : ' + plan.kept.length + ' conservée(s) telle(s) que sur cet appareil ; le fichier proposait un autre nom ou une autre couleur (' + quote(shortList(plan.kept.map(k => k.local.label))) + ').');
      if(plan.remapped.length) out.warnings.push('Catégories personnalisées : recettes importées rattachées à la catégorie locale de même nom (' + quote(shortList(plan.remapped.map(k => k.label))) + ').');
      if(plan.homonyms.length) out.warnings.push('Catégories personnalisées : ' + quote(shortList(plan.homonyms.map(k => k.label))) + ' existe maintenant en plusieurs exemplaires de même nom.');
      if(!plan.changed && !plan.kept.length && !plan.remapped.length) out.info.push('Catégories personnalisées : déjà identiques sur cet appareil.');
    }
    if(plan.missing.length){
      const n = plan.missing.reduce((sum, m) => sum + m.count, 0);
      out.warnings.push('Catégories personnalisées : ' + n + ' recette(s) gardent un identifiant sans nom ni couleur (' + shortList(plan.missing.map(m => m.id)).join(', ') + ').');
    }
    return out;
  }
  function getBaseCategories(){ return RECIPE_CATEGORIES.map(c => ({...c})); }
  function getCustomCategories(){ return loadCustom().map(c => ({...c})); }
  function getRecipeCategories(){ return getBaseCategories().concat(getCustomCategories()); }
  function getRecipeCategoryById(id){
    const sid = String(id || '');
    return getRecipeCategories().find(c => c.id === sid) || null;
  }
  function getRecipeCategoryColor(id){
    return normalizeHexColor(getRecipeCategoryById(id)?.color, '#B3A276'); /* U1b — fallback = autre canonique */
  }
  function getRecipeCategoryTheme(id){
    return themeFromColor(getRecipeCategoryColor(id));
  }
  function isValidRecipeCategory(id){ return getRecipeCategories().some(c => c.id === String(id || '')); }
  function labelForRecipeCategoryId(id){
    const sid = String(id || '');
    return (getRecipeCategoryById(sid) || {}).label || sid || '';
  }
  function labelForCategoryId(id){ return labelForRecipeCategoryId(id); }
  function createRecipeCategory(label, color){
    const cleanLabel = String(label || '').trim();
    const cleanColor = normalizeHexColor(color, '#D7A27E');
    if(!cleanLabel) return null;
    const id = 'user_' + slugifyId(cleanLabel);
    const existing = getRecipeCategories().find(c => c.id === id);
    if(existing) return { ...existing, created: false, exists: true };
    const next = saveCustom(getCustomCategories().concat({ id, label: cleanLabel, color: cleanColor }));
    const created = next.find(c => c.id === id) || { id, label: cleanLabel, color: cleanColor };
    return { ...created, created: true, exists: false };
  }
  function renameRecipeCategory(id, nextLabel){
    const sid = String(id || '');
    const label = String(nextLabel || '').trim();
    if(!sid || !label) return false;
    const custom = getCustomCategories();
    const idx = custom.findIndex(c => c.id === sid);
    if(idx < 0) return false;
    custom[idx] = { ...custom[idx], label };
    saveCustom(custom);
    return true;
  }
  function deleteRecipeCategory(id){
    const sid = String(id || '');
    const custom = getCustomCategories();
    const idx = custom.findIndex(c => c.id === sid);
    if(idx < 0) return false;
    const recipes = (window.NutriStore && typeof window.NutriStore.getRecipes === 'function') ? window.NutriStore.getRecipes() : [];
    const migrated = Array.isArray(recipes) ? recipes.map(r => {
      const nr = normalizeRecipe(r || {});
      if(String(nr.categoryId || '') !== sid) return nr;
      return { ...nr, categoryId: 'autre', updatedAt: Date.now() };
    }) : [];
    if(window.NutriStore && typeof window.NutriStore.setRecipes === 'function' && !window.NutriStore.setRecipes(migrated)) return false;
    custom.splice(idx,1);
    saveCustom(custom);
    return true;
  }
  function getRecipeCategoriesForFilter(recipes){
    const map = new Map();
    for(const c of getRecipeCategories()){
      if(!c || !c.id || !c.label) continue;
      if(c.id === 'autre') continue;
      map.set(c.id, c.label);
    }
    const list = Array.isArray(recipes) ? recipes : ((window.NutriStore && typeof window.NutriStore.getRecipes === 'function') ? window.NutriStore.getRecipes() : []);
    for(const r of list){
      const id = String((r && (r.categoryId || r.category || r.cat)) || '').trim();
      if(!id || id === 'autre' || map.has(id)) continue;
      map.set(id, labelForCategoryId(id) || id);
    }
    return [...map.entries()].map(([id,label]) => ({ id, label }))
      .sort((a,b)=> String(a.label).localeCompare(String(b.label), 'fr'));
  }
  return {
    loadRecipeCatsCustom: loadCustom,
    saveRecipeCatsCustom: saveCustom,
    getRecipeCategories,
    getAllRecipeCategories: getRecipeCategories,
    getCustomRecipeCategories: getCustomCategories,
    getRecipeCategoryById,
    getRecipeCategoryColor,
    getRecipeCategoryTheme,
    getRecipeCategoryPalette: ()=>RECIPE_CATEGORY_COLOR_PALETTE.slice(),
    normalizeRecipeCategoryColor: normalizeHexColor,
    isValidRecipeCategory,
    labelForCategoryId,
    createRecipeCategory,
    deleteRecipeCategory,
    renameRecipeCategory,
    getRecipeCategoriesForFilter,
    // v18.1.10 — bloc recipeCategories de backup.v3
    BACKUP_BLOCK,
    exportBackupBlock: getCustomCategories,
    readBackupBlock,
    planBackupImport,
    commitBackupPlan,
    describeBackupBlock,
    reportBackupPlan,
    announceCategories,
  };
})();

window.IngredientDomain = IngredientDomain;
window.RecipeDomain = RecipeDomain;
window.CategoryDomain = CategoryDomain;

/* v19.6.1 — catégories de menu créées par le propriétaire (décisions du 29 décembre 2026).
   Un menu porte sa catégorie comme un texte (contrat inchangé). Cette liste ajoute seulement, pour les catégories créées,
   un nom et une couleur : [{ label, color }]. Les cinq catégories d'origine n'y figurent jamais.
   Sauvegarde : bloc facultatif menuCategories à la racine de backup.v3, mêmes règles que recipeCategories —
   en fusion la couleur locale est conservée, en restauration le fichier l'emporte ; une catégorie locale absente
   du fichier n'est jamais retirée. Les paquets de cartes ne transportent que le nom. */
const MenuCategoryDomain = (function(){
  const KEY = STORAGE.menuCatsCustom;
  const BASE = ['Quotidien', 'Sport', 'Batch', 'Famille', 'Léger'];
  const BACKUP_BLOCK = 'menuCategories';
  const MAX_LABEL = 40;
  const NEUTRAL = '#B3A276';
  const hex = (value, fallback) => CategoryDomain.normalizeRecipeCategoryColor(value, fallback);
  function keyOf(label){
    return String(label == null ? '' : label).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
  }
  const BASE_KEYS = BASE.map(keyOf);
  function sanitize(list){
    const seen = new Set();
    return (Array.isArray(list) ? list : [])
      .filter(x => x && typeof x.label === 'string')
      .map(x => ({ label:x.label.trim().replace(/\s+/g, ' '), color:hex(x.color, NEUTRAL) }))
      .filter(x => {
        const k = keyOf(x.label);
        if(!k || x.label.length > MAX_LABEL || BASE_KEYS.includes(k) || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
  }
  // État de la valeur stockée : 'absent', 'ok' ou 'unreadable'.
  function state(){
    let raw;
    try{ raw = NutriStorage.get(KEY); }catch(_){ return { state:'unreadable', raw:null }; }
    if(raw == null || raw === '') return { state:'absent', raw:raw == null ? null : raw };
    try{ return { state:Array.isArray(JSON.parse(raw)) ? 'ok' : 'unreadable', raw }; }catch(_){ return { state:'unreadable', raw }; }
  }
  function load(){
    try{ return sanitize(NutriStorage.readJSON(KEY, [])); }catch(_){ return []; }
  }
  function write(list){
    if(state().state === 'unreadable') return false;
    try{ return NutriStorage.writeJSON(KEY, sanitize(list)) === true; }catch(_){ return false; }
  }
  function list(){ return load().map(c => ({ ...c })); }
  function find(label){
    const k = keyOf(label);
    return k ? (load().find(c => keyOf(c.label) === k) || null) : null;
  }
  function colorOf(label){ const c = find(label); return c ? c.color : ''; }
  function baseLabel(label){ const i = BASE_KEYS.indexOf(keyOf(label)); return i < 0 ? '' : BASE[i]; }
  // Renvoie { label, color, created, exists } ; { error:'empty'|'long'|'storage' } si la création est refusée.
  function create(label, color){
    const clean = String(label == null ? '' : label).trim().replace(/\s+/g, ' ');
    if(!clean) return { error:'empty' };
    if(clean.length > MAX_LABEL) return { error:'long' };
    const base = baseLabel(clean);
    if(base) return { label:base, color:'', created:false, exists:true, base:true };
    const found = find(clean);
    if(found) return { ...found, created:false, exists:true };
    const item = { label:clean, color:hex(color, NEUTRAL) };
    if(!write(load().concat(item))) return { error:'storage' };
    return { ...item, created:true, exists:false };
  }
  // Retire la catégorie de la liste. Les menus qui portent ce nom ne sont pas modifiés.
  function remove(label){
    const k = keyOf(label), cur = load();
    if(!cur.some(c => keyOf(c.label) === k)) return false;
    return write(cur.filter(c => keyOf(c.label) !== k));
  }
  function readBackupBlock(payload){
    const out = { present:false, malformed:false, list:[], rejected:0 };
    if(!payload || typeof payload !== 'object' || !Object.prototype.hasOwnProperty.call(payload, BACKUP_BLOCK)) return out;
    out.present = true;
    const raw = payload[BACKUP_BLOCK];
    if(!Array.isArray(raw)){ out.malformed = true; return out; }
    out.list = sanitize(raw);
    out.rejected = raw.length - out.list.length;
    return out;
  }
  // Plan d'import, sans écriture. mode : 'merge' ou 'replace'.
  function planBackupImport(block, mode){
    const merge = mode === 'merge', local = list();
    const plan = { mode:merge ? 'merge' : 'replace', applicable:false, changed:false, next:local.map(c => ({ ...c })), added:[], overwritten:[], kept:[], localUnreadable:false };
    const incoming = block && block.present && !block.malformed ? block.list : null;
    if(!incoming) return plan;
    if(state().state === 'unreadable'){ plan.localUnreadable = true; return plan; }
    plan.applicable = true;
    incoming.forEach(c => {
      const idx = plan.next.findIndex(x => keyOf(x.label) === keyOf(c.label));
      if(idx < 0){ plan.next.push({ ...c }); plan.added.push({ ...c }); plan.changed = true; return; }
      const cur = plan.next[idx];
      if(cur.label === c.label && cur.color === c.color) return;
      const diff = { local:{ ...cur }, file:{ ...c } };
      if(merge){ plan.kept.push(diff); return; }
      plan.next[idx] = { ...c };
      plan.overwritten.push(diff);
      plan.changed = true;
    });
    return plan;
  }
  // Écriture vérifiée de la liste d'un plan. Renvoie { ok, written, undo } ; undo remet la valeur d'avant.
  function commitBackupPlan(plan){
    if(!plan || !plan.applicable || !plan.changed) return { ok:true, written:false, undo(){ return true; } };
    const before = state();
    if(before.state === 'unreadable') return { ok:false, written:false, undo(){ return true; } };
    let ok = false;
    try{ ok = NutriStorage.writeJSON(KEY, sanitize(plan.next)) === true; }catch(_){ ok = false; }
    return { ok, written:ok, undo(){
      if(!ok) return true;
      try{ return before.raw == null ? NutriStorage.remove(KEY) : NutriStorage.set(KEY, before.raw); }catch(_){ return false; }
    } };
  }
  const quote = items => items.map(x => '« ' + x + ' »').join(', ');
  const shortList = (items, max) => items.slice(0, max || 5).concat(items.length > (max || 5) ? ['…'] : []);
  // Messages avant import : ce que le fichier transporte et ce que chaque mode fera.
  function describeBackupBlock(payload){
    const block = readBackupBlock(payload), out = { warnings:[], info:[] };
    if(!block.present) return out;
    if(block.malformed){
      out.warnings.push('Catégories de menu : le bloc menuCategories de ce fichier n’est pas une liste. Il sera ignoré ; les menus gardent le nom de leur catégorie.');
      return out;
    }
    out.info.push('Catégories de menu : ' + block.list.length + ' dans ce fichier, avec nom et couleur.');
    if(block.rejected) out.warnings.push('Catégories de menu : ' + block.rejected + ' entrée(s) du bloc ignorée(s) (sans nom, nom trop long, en double ou identique à une catégorie d’origine).');
    const merge = planBackupImport(block, 'merge');
    if(merge.localUnreadable){
      out.warnings.push('Catégories de menu : celles de cet appareil sont illisibles. Le bloc du fichier ne sera pas appliqué et la valeur locale ne sera pas touchée.');
      return out;
    }
    if(merge.kept.length){
      out.warnings.push('Catégories de menu déjà présentes ici avec une autre couleur (' + quote(shortList(merge.kept.map(k => k.local.label))) + ') : ' + merge.kept.length + '. Remplacer applique la couleur du fichier ; Fusionner garde celle de cet appareil.');
    }
    return out;
  }
  // Messages après import : ce qui a réellement été fait.
  function reportBackupPlan(plan){
    const out = { warnings:[], info:[] };
    if(!plan) return out;
    if(plan.localUnreadable) out.warnings.push('Catégories de menu : celles de cet appareil sont illisibles. Le bloc du fichier n’a pas été appliqué.');
    if(!plan.applicable) return out;
    if(plan.added.length) out.info.push('Catégories de menu : ' + plan.added.length + ' ajoutée(s) (' + quote(shortList(plan.added.map(c => c.label))) + ').');
    if(plan.overwritten.length) out.warnings.push('Catégories de menu mises à la couleur du fichier : ' + plan.overwritten.length + ' (' + quote(shortList(plan.overwritten.map(k => k.file.label))) + ').');
    if(plan.kept.length) out.warnings.push('Catégories de menu : ' + plan.kept.length + ' conservée(s) telle(s) que sur cet appareil ; le fichier proposait une autre couleur (' + quote(shortList(plan.kept.map(k => k.local.label))) + ').');
    if(!plan.changed && !plan.kept.length) out.info.push('Catégories de menu : déjà identiques sur cet appareil.');
    return out;
  }
  return {
    BASE:BASE.slice(), MAX_LABEL, STORAGE_KEY:KEY, BACKUP_BLOCK, keyOf, list, find, colorOf, create, remove,
    exportBackupBlock:list, readBackupBlock, planBackupImport, commitBackupPlan, describeBackupBlock, reportBackupPlan
  };
})();
window.MenuCategoryDomain = MenuCategoryDomain;

function loadRecipeCatsCustom(){ return CategoryDomain.loadRecipeCatsCustom(); }
function saveRecipeCatsCustom(list){ return CategoryDomain.saveRecipeCatsCustom(list); }
let recipeCatsCustom = loadRecipeCatsCustom();
function getAllRecipeCategories(){ recipeCatsCustom = CategoryDomain.getCustomRecipeCategories(); return CategoryDomain.getRecipeCategories(); }
function isValidRecipeCategory(id){ return CategoryDomain.isValidRecipeCategory(id); }

function populateRecipeCategorySelect(sel){
  if(!sel) return;
  const prev = sel.value;
  sel.innerHTML = "";
  const cats = CategoryDomain.getRecipeCategories().slice().sort((a,b)=>String(a.label||'').localeCompare(String(b.label||''), 'fr'));
  for(const c of cats){
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.label;
    sel.appendChild(opt);
  }
  if(prev && [...sel.options].some(o=>o.value===prev)) sel.value = prev;
}

window.loadRecipeCatsCustom = loadRecipeCatsCustom;
window.saveRecipeCatsCustom = saveRecipeCatsCustom;
window.getAllRecipeCategories = getAllRecipeCategories;
window.isValidRecipeCategory = isValidRecipeCategory;
window.populateRecipeCategorySelect = populateRecipeCategorySelect;
Object.defineProperty(window, 'recipeCatsCustom', {
  configurable: true,
  enumerable: false,
  get(){ return recipeCatsCustom; },
  set(v){ recipeCatsCustom = Array.isArray(v) ? v : []; }
});

/* Sample ingredient library (prototype only) */
let ingredients = [
  { id:"ing_1", name:"Flocons d'avoine", categoryId:"cereales_feculents", kcal100:389, prot100:16.9, carb100:66.3, fat100:6.9 },
  { id:"ing_2", name:"Banane", categoryId:"fruits", kcal100:89, prot100:1.1, carb100:22.8, fat100:0.3 },
  { id:"ing_3", name:"Fromage blanc 0%", categoryId:"produits_laitiers", kcal100:46, prot100:8.0, carb100:3.6, fat100:0.2 },
  { id:"ing_4", name:"Beurre de cacahuète", categoryId:"matieres_grasses", kcal100:588, prot100:25.1, carb100:20.0, fat100:50.0 },
  { id:"ing_5", name:"Œuf entier", categoryId:"oeufs", kcal100:143, prot100:12.6, carb100:0.7, fat100:9.5 },
];

function getIngredientById(id){ return ingredients.find(i=>i.id===id); }
function getIngCatLabel(id){ return ((window.ING_CATEGORY_ITEMS||[]).find(x=>x.id===id)||{}).label || ""; }
})();

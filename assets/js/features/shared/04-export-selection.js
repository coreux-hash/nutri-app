/* NutriApp v18.1 — « Exporter des cartes » : export d'une sélection d'ingrédients et/ou de recettes en paquet exchange.v1.
   - Passe par NutriAppExchange.exportCardPack (même moteur que « Partager la carte ») : chaque recette emporte
     automatiquement les ingrédients qu'elle utilise ; un ingrédient coché ET utilisé n'est pas dupliqué.
   - Lecture seule : rien n'est modifié ni retiré dans l'app.
   - Le paquet est validé (validateExchangePack) avant téléchargement. */
(function(){
  "use strict";
  const byId = (id) => document.getElementById(id);
  const asArray = (v) => Array.isArray(v) ? v : [];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, m => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));
  const fold = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const KEYS = window.STORAGE_KEYS || {};
  const ING_KEY = KEYS.ingredients || "nutriapp.ingredients.v2";
  const REC_KEY = KEYS.recipes || "nutriapp.recipes.v2";

  function readKey(key){ try{ return JSON.parse(localStorage.getItem(key) || "[]"); }catch(_){ return []; } }
  function getIngredients(){
    try{ if(window.NutriAppData && typeof window.NutriAppData.getIngredients === "function") return asArray(window.NutriAppData.getIngredients()); }catch(_){}
    return asArray(readKey(ING_KEY));
  }
  function getRecipes(){
    try{ if(window.NutriStore && typeof window.NutriStore.getRecipes === "function") return asArray(window.NutriStore.getRecipes()); }catch(_){}
    return asArray(readKey(REC_KEY));
  }
  function ingCategoryLabel(id){
    const map = window.NutriIngredients && window.NutriIngredients.domain && window.NutriIngredients.domain.ING_CAT_LABEL_BY_ID;
    return (map && map[id]) || id || "Sans catégorie";
  }
  let recipeCatMap = null;
  function recCategoryLabel(id){
    if(!recipeCatMap){
      recipeCatMap = new Map();
      try{ asArray(typeof window.getAllRecipeCategories === "function" ? window.getAllRecipeCategories() : []).forEach(c => recipeCatMap.set(String(c.id), String(c.label || c.id))); }catch(_){}
    }
    return recipeCatMap.get(String(id)) || id || "Sans catégorie";
  }
  function formatSize(chars){
    if(chars >= 1024 * 1024) return (chars / (1024 * 1024)).toFixed(1).replace(".", ",") + " Mo";
    return Math.max(1, Math.round(chars / 1024)) + " Ko";
  }
  const plural = (n, one, many) => n + " " + (n > 1 ? many : one);

  const overlay = byId("exportOverlay");
  if(!overlay) return;
  const openBtn = byId("btnOpenExport");
  const listEl = byId("exportList");
  const searchEl = byId("exportSearch");
  const catEl = byId("exportCategory");
  const summaryEl = byId("exportSummary");
  const titleEl = byId("exportTitle");
  const downloadBtn = byId("btnExportDownload");
  const clearBtn = byId("btnExportClear");
  const selectVisibleBtn = byId("btnExportSelectVisible");
  const tabs = Array.from(overlay.querySelectorAll("[data-export-tab]"));

  const state = {
    tab:"ingredients",
    sel:{ ingredients:new Set(), recipes:new Set() },
    data:{ ingredients:[], recipes:[] },
    filters:{ ingredients:{ q:"", cat:"" }, recipes:{ q:"", cat:"" } },
    status:""
  };

  const thumbOf = (type, item) => type === "recipes" ? item.thumbDataUrl : item.thumb;
  const catIdOf = (item) => String(item && item.categoryId || "");
  const catLabelOf = (type, id) => type === "recipes" ? recCategoryLabel(id) : ingCategoryLabel(id);

  function refreshData(){
    state.data.ingredients = getIngredients().filter(i => i && i.id);
    state.data.recipes = getRecipes().filter(r => r && r.id);
    ["ingredients", "recipes"].forEach(type => {
      const ids = new Set(state.data[type].map(i => String(i.id)));
      Array.from(state.sel[type]).forEach(id => { if(!ids.has(id)) state.sel[type].delete(id); });
    });
  }
  function selection(){
    return [
      ...Array.from(state.sel.recipes).map(id => ({ type:"recipe", id })),
      ...Array.from(state.sel.ingredients).map(id => ({ type:"ingredient", id }))
    ];
  }
  function buildPack(){
    const sel = selection();
    if(!sel.length || !window.NutriAppExchange || typeof window.NutriAppExchange.exportCardPack !== "function") return null;
    const nR = state.sel.recipes.size, nI = state.sel.ingredients.size;
    const day = new Date().toISOString().slice(0, 10);
    const auto = [nR ? plural(nR, "recette", "recettes") : "", nI ? plural(nI, "ingrédient", "ingrédients") : ""].filter(Boolean).join(" + ");
    const title = String(titleEl && titleEl.value || "").trim() || `Paquet NutriApp ${day} — ${auto}`;
    return window.NutriAppExchange.exportCardPack(sel, { title, message:"Paquet NutriApp. Import : Échanges → Importer un fichier." });
  }

  function fillCategories(){
    if(!catEl) return;
    const type = state.tab;
    const counts = new Map();
    state.data[type].forEach(i => { const id = catIdOf(i); counts.set(id, (counts.get(id) || 0) + 1); });
    const opts = Array.from(counts.entries()).map(([id, n]) => ({ id, label:catLabelOf(type, id), n }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr"));
    catEl.innerHTML = `<option value="">Toutes les catégories (${state.data[type].length})</option>` +
      opts.map(o => `<option value="${esc(o.id)}">${esc(o.label)} (${o.n})</option>`).join("");
    const want = state.filters[type].cat;
    catEl.value = want && counts.has(want) ? want : "";
  }
  function visibleItems(){
    const type = state.tab;
    const q = fold(state.filters[type].q);
    const cat = state.filters[type].cat;
    return state.data[type]
      .filter(i => (!cat || catIdOf(i) === cat) && (!q || fold(i.name).includes(q)))
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "fr"));
  }
  function renderTabs(){
    tabs.forEach(btn => {
      const type = btn.dataset.exportTab;
      const on = type === state.tab;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      const n = state.sel[type].size;
      btn.textContent = (type === "recipes" ? "Recettes" : "Ingrédients") + ` (${state.data[type].length})` + (n ? ` · ${n} cochée${n > 1 ? "s" : ""}` : "");
    });
    if(searchEl){
      searchEl.value = state.filters[state.tab].q;
      searchEl.placeholder = state.tab === "recipes" ? "Rechercher une recette" : "Rechercher un ingrédient";
    }
  }
  function renderList(){
    if(!listEl) return;
    const type = state.tab;
    const items = visibleItems();
    if(!state.data[type].length){
      listEl.innerHTML = `<div class="archiveEmpty">${type === "recipes" ? "Aucune recette dans l’app." : "Aucun ingrédient dans l’app."}</div>`;
      return;
    }
    if(!items.length){ listEl.innerHTML = `<div class="archiveEmpty">Aucun résultat.</div>`; return; }
    listEl.innerHTML = items.map(i => {
      const id = String(i.id);
      const checked = state.sel[type].has(id);
      const src = thumbOf(type, i);
      const thumb = src ? `<img class="archiveThumb" src="${esc(src)}" alt=""/>` : `<span class="archiveThumb archiveThumb--empty" aria-hidden="true"></span>`;
      const extra = type === "recipes" ? " · " + plural(asArray(i.rows).length, "ligne", "lignes") : "";
      return `<label class="archiveRow${checked ? " is-checked" : ""}" role="listitem">
        <input type="checkbox" data-export-id="${esc(id)}" ${checked ? "checked" : ""}/>
        ${thumb}
        <span class="archiveRowText"><b>${esc(i.name || "(sans nom)")}</b><small>${esc(catLabelOf(type, catIdOf(i)))}${esc(extra)}</small></span>
      </label>`;
    }).join("");
  }
  function renderSummary(){
    const nR = state.sel.recipes.size, nI = state.sel.ingredients.size;
    const any = nR + nI > 0;
    if(downloadBtn) downloadBtn.disabled = !any;
    if(clearBtn) clearBtn.disabled = !any;
    if(!summaryEl) return;
    if(state.status){ summaryEl.textContent = state.status; return; }
    if(!any){ summaryEl.textContent = "Coche au moins une carte."; return; }
    const pack = buildPack();
    if(!pack){ summaryEl.textContent = "Export indisponible."; return; }
    const c = pack.meta.counts;
    const linked = Math.max(0, c.ingredients - nI);
    const missing = asArray(pack.dependencies && pack.dependencies.missing).length;
    let size = 0; try{ size = JSON.stringify(pack).length; }catch(_){}
    const parts = [];
    if(c.recipes) parts.push(plural(c.recipes, "recette", "recettes"));
    if(c.ingredients) parts.push(plural(c.ingredients, "ingrédient", "ingrédients") + (linked ? ` (dont ${linked} apporté${linked > 1 ? "s" : ""} par les recettes)` : ""));
    summaryEl.textContent = `Le paquet contiendra ${parts.join(" et ")} · ≈ ${formatSize(size)}.` +
      (missing ? ` Attention : ${plural(missing, "ingrédient introuvable", "ingrédients introuvables")} dans l’app, non inclus.` : "");
  }
  function renderAll(){ renderTabs(); fillCategories(); renderList(); renderSummary(); }

  function download(pack, filename){
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type:"application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function slug(v){ return fold(v).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40); }
  function onDownload(){
    refreshData();
    state.status = "";
    const pack = buildPack();
    if(!pack){ renderAll(); return; }
    const validator = window.NutriAppState && window.NutriAppState.validateExchangePack;
    const report = typeof validator === "function" ? validator(pack) : { ok:true, errors:[] };
    if(!report.ok){
      state.status = "Paquet non conforme, rien n’a été téléchargé : " + asArray(report.errors).join(" · ");
      renderSummary();
      return;
    }
    const c = pack.meta.counts;
    const day = new Date().toISOString().slice(0, 10);
    const custom = slug(titleEl && titleEl.value);
    const filename = `nutriapp-paquet-${custom ? custom + "-" : ""}${day}-${c.recipes}r-${c.ingredients}i.json`;
    download(pack, filename);
    state.status = `Paquet téléchargé : « ${filename} » (${plural(c.recipes, "recette", "recettes")}, ${plural(c.ingredients, "ingrédient", "ingrédients")}). Rien n’a été modifié dans l’app.`;
    renderSummary();
  }

  function open(){
    refreshData();
    recipeCatMap = null;
    state.status = "";
    renderAll();
    overlay.classList.remove("hidden");
    overlay.setAttribute("aria-hidden", "false");
    try{ overlay.inert = false; }catch(_){}
    document.body.style.overflow = "hidden";
    try{ searchEl && searchEl.focus(); }catch(_){}
  }
  function close(){
    overlay.classList.add("hidden");
    overlay.setAttribute("aria-hidden", "true");
    try{ overlay.inert = true; }catch(_){}
    document.body.style.overflow = "";
    try{ openBtn && openBtn.focus(); }catch(_){}
  }

  openBtn && openBtn.addEventListener("click", (e) => { e.preventDefault(); open(); });
  byId("btnExportClose") && byId("btnExportClose").addEventListener("click", close);
  byId("btnExportBack") && byId("btnExportBack").addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if(e.target === overlay) close(); });
  tabs.forEach(btn => btn.addEventListener("click", () => {
    if(state.tab === btn.dataset.exportTab) return;
    state.tab = btn.dataset.exportTab;
    renderTabs(); fillCategories(); renderList();
  }));
  searchEl && searchEl.addEventListener("input", () => { state.filters[state.tab].q = searchEl.value; renderList(); });
  catEl && catEl.addEventListener("change", () => { state.filters[state.tab].cat = catEl.value; renderList(); });
  listEl && listEl.addEventListener("change", (e) => {
    const box = e.target;
    if(!(box instanceof HTMLInputElement) || !box.dataset.exportId) return;
    const set = state.sel[state.tab];
    if(box.checked) set.add(box.dataset.exportId); else set.delete(box.dataset.exportId);
    const row = box.closest(".archiveRow"); if(row) row.classList.toggle("is-checked", box.checked);
    state.status = "";
    renderTabs(); renderSummary();
  });
  selectVisibleBtn && selectVisibleBtn.addEventListener("click", () => {
    const set = state.sel[state.tab];
    const vis = visibleItems().map(i => String(i.id));
    const allOn = vis.length > 0 && vis.every(id => set.has(id));
    vis.forEach(id => { if(allOn) set.delete(id); else set.add(id); });
    state.status = "";
    renderTabs(); renderList(); renderSummary();
  });
  clearBtn && clearBtn.addEventListener("click", () => {
    state.sel.ingredients.clear(); state.sel.recipes.clear(); state.status = "";
    renderTabs(); renderList(); renderSummary();
  });
  titleEl && titleEl.addEventListener("input", () => { state.status = ""; });
  downloadBtn && downloadBtn.addEventListener("click", onDownload);

  window.NutriExport = { open, close, buildPack:() => { refreshData(); return buildPack(); } };
})();

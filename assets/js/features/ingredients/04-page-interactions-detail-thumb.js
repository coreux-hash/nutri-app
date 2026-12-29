/* Phase 4.2 — Features / Ingredients / Page interactions + detail + thumb */
(function(){
  const ns = window.NutriIngredients = window.NutriIngredients || {};
  const buildIngredientPillsHTML = function(data){ return ns.ui && typeof ns.ui.buildIngredientPillsHTML === 'function' ? ns.ui.buildIngredientPillsHTML(data) : ''; };
  const formatUnitLabel = function(u){ return ns.ui && typeof ns.ui.formatUnitLabel === 'function' ? ns.ui.formatUnitLabel(u) : String(u||''); };
  const formatProfileLabel = function(p){ return ns.ui && typeof ns.ui.formatProfileLabel === 'function' ? ns.ui.formatProfileLabel(p) : String(p||''); };
  const upsertCard = function(data){ return ns.ui && typeof ns.ui.upsertCard === 'function' ? ns.ui.upsertCard(data) : undefined; };
  const upsertIngredientInStore = function(data){ return ns.store && typeof ns.store.upsertIngredientInStore === 'function' ? ns.store.upsertIngredientInStore(data) : undefined; };
  function getIngredientStoreSnapshot(){
    if(ns.store && typeof ns.store.getIngredientStoreSnapshot === 'function') return ns.store.getIngredientStoreSnapshot();
    if(typeof window.getIngredientStoreSnapshot === 'function') return window.getIngredientStoreSnapshot();
    if(window.NutriStore && typeof window.NutriStore.getIngredients === 'function') return window.NutriStore.getIngredients();
    return [];
  }
  function persistIngredientToStore(data){
    const direct = upsertIngredientInStore(data);
    if(typeof direct !== 'undefined') return direct;
    if(window.NutriStore && typeof window.NutriStore.getIngredients === 'function' && typeof window.NutriStore.setIngredients === 'function'){
      const next = window.NutriStore.getIngredients().slice();
      const idx = next.findIndex(x => x && String(x.id) === String(data && data.id));
      if(idx >= 0) next[idx] = data;
      else next.unshift(data);
      return window.NutriStore.setIngredients(next);
    }
    return false;
  }
  function alertWriteRefused(){
    alert(window.NutriStorageNotice.message('Ingrédients'));
  }
  function duplicateIngredientById(id){
    if(!id) return false;
    const source = (window.NutriAppData && typeof window.NutriAppData.findIngredientById === 'function')
      ? window.NutriAppData.findIngredientById(id)
      : (getIngredientStoreSnapshot().find(it => it && String(it.id) === String(id)) || null);
    if(!source){
      alert('Ingrédient introuvable.');
      return false;
    }
    const copy = JSON.parse(JSON.stringify(source));
    copy.id = 'ing_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6);
    copy.name = (copy.name || 'Ingrédient') + ' (copie)';
    const ok = persistIngredientToStore(copy);
    if(ok === false){
      console.warn('[NutriApp] Duplicate ingredient: écriture refusée ou store indisponible');
      alertWriteRefused();
      return false;
    }
    if(ns.ui && typeof ns.ui.applyIngredientFilters === 'function') ns.ui.applyIngredientFilters();
    else upsertCard(copy);
    return true;
  }
  // v19.0.0 — actions appelables sans l'ancien balisage de carte. Les règles sont celles des gestionnaires
  // ci-dessous, qui passent désormais par ces fonctions : une seule écriture de chaque règle.
  function editIngredientById(id){
    const it = window.NutriAppData?.findIngredientById ? window.NutriAppData.findIngredientById(id) : null;
    if(!it){ alert('Ingrédient introuvable.'); return false; }
    window.NutriAppOpenCreate ? window.NutriAppOpenCreate(it) : document.getElementById('btnOpenCreate')?.click();
    return true;
  }
  function deleteIngredientWithChecks(id, fallbackName){
    if(!id) return false;
    const it = window.NutriAppData?.findIngredientById ? window.NutriAppData.findIngredientById(id) : null;
    const name = it?.name || fallbackName || 'cet ingrédient';

    const usage = window.NutriArchive?.computeUsage().get(String(id));
    if(usage?.unavailable){
      alert('Suppression impossible. Les liens ne peuvent pas être vérifiés.');
      return false;
    }
    if(usage){
      alert(`Suppression impossible. « ${name} » est utilisé dans ${usage.recipes} recette(s) et ${usage.menus} menu(s) en lien direct. Retire ou remplace ces liens avant de supprimer la carte.`);
      return false;
    }
    if(!confirm(`Supprimer l’ingrédient “${name}” ?`)) return false;

    const ok = window.NutriAppData?.deleteIngredientById ? window.NutriAppData.deleteIngredientById(id) : false;
    if(!ok){
      alert('Suppression refusée. Vérifie les liens et le stockage.');
      return false;
    }
    return true;
  }
  const THUMB_MAX = 94 * 1024; // 94 KB
  // '' si le fichier est accepté, sinon le texte du refus.
  function checkThumbFile(file){
    if(file.size > THUMB_MAX) return 'Max 94 KB';
    if(!file.type.startsWith('image/')) return 'Fichier image uniquement';
    return '';
  }
  // null : ingrédient introuvable (rien d'écrit) ; false : écriture refusée ; sinon l'ingrédient enregistré.
  // Sur une copie : l'objet lu est aussi celui du cache mémoire.
  function writeIngredientThumb(id, dataUrl){
    if(!(id && window.NutriAppData && typeof window.NutriAppData.findIngredientById === 'function')) return null;
    const it = window.NutriAppData.findIngredientById(id);
    if(!it) return null;
    const next = { ...it, thumb:dataUrl };
    if(!upsertIngredientInStore(next)) return false;
    upsertCard(next);
    return next;
  }
  function setThumbFromFile(id, file, done){
    const finish = result => { if(typeof done === 'function') done(result); };
    if(!file){ finish({ ok:false, error:'' }); return; }
    const refusal = checkThumbFile(file);
    if(refusal){ finish({ ok:false, error:refusal }); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const saved = writeIngredientThumb(String(id || ''), String(reader.result || ''));
      if(saved === false){ alertWriteRefused(); finish({ ok:false, error:'' }); return; }
      if(!saved){ finish({ ok:false, error:'Ingrédient introuvable.' }); return; }
      finish({ ok:true, ingredient:saved });
    };
    reader.onerror = () => finish({ ok:false, error:'Photo illisible. Essaie une autre image.' });
    reader.readAsDataURL(file);
  }
  function removeThumb(id){
    if(!confirm("Retirer la photo de cet ingrédient ? Cette action est irréversible.")) return false;
    const saved = writeIngredientThumb(String(id || ''), '');
    if(saved === false){ alertWriteRefused(); return false; }
    return !!saved;
  }
  ns.actions = Object.assign({}, ns.actions || {}, {
    editIngredientById, duplicateIngredientById, deleteIngredientById:deleteIngredientWithChecks,
    checkThumbFile, setThumbFromFile, removeThumb
  });
  // Le drawer est piloté avec la navigation et la pile d’overlays centrales.
  // La navigation globale est pilotée par NAV_REGISTRY dans core/05-navigation-and-overlays.js.







// Ingredient cards: kebab (3 dots) actions (Modifier / Dupliquer)
(function(){
  const ingPage = document.getElementById('pageIngredients');
  if(!ingPage) return;

  function readableNote(value){
    const text = value == null ? '' : String(value).trim();
    return /^(?:undefined|null)$/i.test(text) ? '' : text;
  }

  function closeAll(){
    ingPage.querySelectorAll('.kebabMenu').forEach(m=> m.classList.add('hidden'));
    ingPage.querySelectorAll('.notePop').forEach(p=> p.classList.add('hidden'));
  }

  ingPage.addEventListener('click', (e)=>{
    const info = e.target.closest('.infoDot');
    if(info){
      const card = info.closest('.card');
      const pop = card?.querySelector('.notePop');
      if(!card || !pop) return;
      const note = decodeURIComponent(card.dataset.note || '');
      const noteTxt = readableNote(note);
      if(!noteTxt){
        info.classList.add('hidden');
        pop.textContent = '';
        pop.classList.add('hidden');
        return;
      }

      // close others, toggle this one
      ingPage.querySelectorAll('.notePop').forEach(p=> { if(p!==pop) p.classList.add('hidden'); });
      pop.textContent = noteTxt;
      pop.classList.toggle('hidden');
      e.stopPropagation();
      return;
    }


    const btn = e.target.closest('.kebabBtn');
    if(btn){
      const card = btn.closest('.card');
      const menu = card?.querySelector('.kebabMenu');
      if(!menu) return;
      const wasHidden = menu.classList.contains('hidden');
      closeAll();
      if(wasHidden) menu.classList.remove('hidden');
      e.stopPropagation();
      return;
    }

    const act = e.target.closest('.kebabMenu button');
    if(act){
      const action = act.dataset.action;
      const card = act.closest('.card');
      closeAll();

      if(action === 'edit'){
        // UI preview: open Create modal in Manual mode
        const card = act.closest('.card');
        const d = card ? {
          id: card.dataset.id,
          name: decodeURIComponent(card.dataset.name || ''),
          category: decodeURIComponent(card.dataset.category || ''),
          kcal: parseFloat(card.dataset.kcal || '0'),
          p: parseFloat(card.dataset.p || '0'),
          carbs: parseFloat(card.dataset.carbs || '0'),
          fat: parseFloat(card.dataset.fat || '0'),
          note: decodeURIComponent(card.dataset.note || ''),
          profile: decodeURIComponent(card.dataset.profile || 'solid'),
          allowedUnits: (()=>{ try{return JSON.parse(decodeURIComponent(card.dataset.allowedunits || '%5B%22g%22%5D'));}catch(_){return ['g'];} })(),
          defaultUnit: decodeURIComponent(card.dataset.defaultunit || 'g'),
          conversions: (()=>{ try{return JSON.parse(decodeURIComponent(card.dataset.conversions || '%7B%7D'));}catch(_){return {}; } })(),
          thumb: decodeURIComponent(card.dataset.thumb || '')
        } : {};
        window.NutriAppOpenCreate ? window.NutriAppOpenCreate(d) : document.getElementById('btnOpenCreate')?.click();
      }
      if(action === 'duplicate'){
        const id = card?.dataset?.id;
        duplicateIngredientById(id);
      }
      if(action === 'delete'){
        const id = card?.dataset?.id;
        if(!id) return;
        if(!deleteIngredientWithChecks(id, card.querySelector('.cardTitle')?.textContent)) return;
        card.remove();
        try{ window.NutriIngredients?.ui?.applyIngredientFilters?.(); }catch(_){ }
      }

      e.stopPropagation();
      return;
    }
  });

  document.addEventListener('click', (e)=>{
    // click outside closes
    if(!e.target.closest('#pageIngredients .card')) closeAll();
    else if(!e.target.closest('.kebabMenu') && !e.target.closest('.kebabBtn') && !e.target.closest('.notePop') && !e.target.closest('.infoDot')) closeAll();
  });
})();



(function(){
  const overlay = document.getElementById('ingredientDetailOverlay');
  const body = document.getElementById('ingredientDetailBody');
  const closeBtn = document.getElementById('ingredientDetailClose');
  const ingPageEl = document.getElementById('pageIngredients');
  if(!overlay || !body || !ingPageEl) return;

  function escapeHtml(s){ return String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
  function fmt(n){
    const v = Number(n || 0);
    return Number.isFinite(v) ? (Math.round(v * 10) / 10).toString().replace(/\.0$/, '') : '0';
  }
  function decodeJson(str, fallback){
    try{ return JSON.parse(decodeURIComponent(str || '')); }catch(_){ return fallback; }
  }
  function getIngredientFromCard(card){
    const id = card?.dataset?.id || '';
    const stored = window.NutriAppData?.findIngredientById ? window.NutriAppData.findIngredientById(id) : null;
    if(stored) return stored;
    return {
      id,
      name: decodeURIComponent(card?.dataset?.name || ''),
      categoryId: decodeURIComponent(card?.dataset?.category || ''),
      categoryLabel: decodeURIComponent(card?.dataset?.categorylabel || '—'),
      kcal: parseFloat(card?.dataset?.kcal || '0'),
      p: parseFloat(card?.dataset?.p || '0'),
      carbs: parseFloat(card?.dataset?.carbs || '0'),
      fat: parseFloat(card?.dataset?.fat || '0'),
      note: decodeURIComponent(card?.dataset?.note || ''),
      profile: decodeURIComponent(card?.dataset?.profile || 'solid'),
      allowedUnits: decodeJson(card?.dataset?.allowedunits, ['g']),
      defaultUnit: decodeURIComponent(card?.dataset?.defaultunit || 'g'),
      conversions: decodeJson(card?.dataset?.conversions, {}),
      thumb: decodeURIComponent(card?.dataset?.thumb || '')
    };
  }
  function conversionRows(ing){
    const conv = ing?.conversions || {};
    const allowed = Array.isArray(ing?.allowedUnits) ? ing.allowedUnits : ['g'];
    const rows = [];
    if(allowed.includes('g')) rows.push('<div class="ingConvItem"><div class="ingConvTitle">Grammage</div><div class="ingMuted">Base du moteur : calcul nutritionnel direct sur 100 g.</div></div>');
    if(allowed.includes('piece')) rows.push(`<div class="ingConvItem"><div class="ingConvTitle">Pièce</div><div>1 pièce = <b>${fmt(conv.pieceWeightG)}</b> g</div></div>`);
    if(allowed.includes('ml')) rows.push(`<div class="ingConvItem"><div class="ingConvTitle">Millilitres</div><div>1 ml = <b>${fmt(conv.mlWeightG)}</b> g</div></div>`);
    if(allowed.includes('tbsp')) rows.push(`<div class="ingConvItem"><div class="ingConvTitle">Cuillère à soupe</div><div>1 càs = <b>${fmt(conv.tbspWeightG)}</b> g</div></div>`);
    if(allowed.includes('tsp')) rows.push(`<div class="ingConvItem"><div class="ingConvTitle">Cuillère à café</div><div>1 càc = <b>${fmt(conv.tspWeightG)}</b> g</div></div>`);
    return rows.join('');
  }
  function renderDetail(ing){
    const thumb = (typeof ing?.thumb === 'string' ? ing.thumb : '').trim();
    const leadThumb = thumb && thumb.startsWith('data:image') ? `<img src="${thumb}" alt="${escapeHtml(ing?.name || 'Ingrédient')}">` : '🥣';
    const allowed = Array.isArray(ing?.allowedUnits) ? ing.allowedUnits : ['g'];
    body.innerHTML = `
      <section class="ingLeadCard">
        <div class="ingLeadTop">
          <div class="ingLeadThumb">${leadThumb}</div>
          <div>
            <h3 class="ingLeadName">${escapeHtml(ing?.name || 'Ingrédient')}</h3>
            ${buildIngredientPillsHTML(ing)}
          </div>
        </div>
        <div class="ingKv">
          <div class="ingKvItem"><div class="k">Catégorie</div><div class="v">${escapeHtml(ing?.categoryLabel || '—')}</div></div>
          <div class="ingKvItem"><div class="k">Profil</div><div class="v">${formatProfileLabel(ing?.profile)}</div></div>
          <div class="ingKvItem"><div class="k">Unités autorisées</div><div class="v">${allowed.map(formatUnitLabel).join(' · ')}</div></div>
          <div class="ingKvItem"><div class="k">Unité par défaut</div><div class="v">${formatUnitLabel(ing?.defaultUnit || 'g')}</div></div>
        </div>
        <div class="ingMacroGrid">
          <div class="ingMacroCell"><div class="ingMacroVal">${fmt(ing?.kcal)}</div><div class="ingMacroLbl">Kcal /100g</div></div>
          <div class="ingMacroCell"><div class="ingMacroVal">${fmt(ing?.p)}</div><div class="ingMacroLbl">P /100g</div></div>
          <div class="ingMacroCell"><div class="ingMacroVal">${fmt(ing?.carbs)}</div><div class="ingMacroLbl">G /100g</div></div>
          <div class="ingMacroCell"><div class="ingMacroVal">${fmt(ing?.fat)}</div><div class="ingMacroLbl">L /100g</div></div>
        </div>
        ${ing?.note ? `<div class="ingNoteBox"><b>Note</b><div style="margin-top:8px">${escapeHtml(ing.note)}</div></div>` : ''}
        <div class="exchangeDetailActions">
          <button class="btn ghost" data-exchange-share="ingredient" data-exchange-id="${escapeHtml(ing?.id || '')}" type="button">Partager la carte</button>
        </div>
      </section>
      <aside class="ingAsideCard">
        <div class="bigTitle" style="margin-top:0;font-size:20px;">Conversions</div>
        <div class="createHint" style="margin-bottom:12px;">Ces équivalences servent au moteur recette pour convertir vers des grammes résolus.</div>
        <div class="ingConvList">${conversionRows(ing)}</div>
      </aside>`;
  }
  function openDetail(ing){
    renderDetail(ing);
    overlay.classList.add('show');
    overlay.setAttribute('aria-hidden','false');
    try{ overlay.inert = false; }catch(_e){}
    document.body.style.overflow = 'hidden';
    const focusTarget = closeBtn || overlay.querySelector('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])');
    try{ focusTarget && focusTarget.focus && focusTarget.focus(); }catch(_e){}
  }
  function closeDetail(){
    try{
      if(document.activeElement && overlay.contains(document.activeElement)){
        if(closeBtn && typeof closeBtn.blur === 'function') closeBtn.blur();
        else if(document.body && typeof document.body.focus === 'function') document.body.focus();
      }
    }catch(_e){}
    overlay.classList.remove('show');
    overlay.setAttribute('aria-hidden','true');
    try{ overlay.inert = true; }catch(_e){}
    document.body.style.overflow = '';
  }
  ingPageEl.addEventListener('click', (e)=>{
    const bodyEl = e.target.closest('.cardBody');
    if(!bodyEl) return;
    const bridge = window.NutriRecipeLibraryBridge;
    const composeMode = !!(bridge && typeof bridge.isActive === 'function' && bridge.isActive());
    if(composeMode){
      if(e.target.closest('.infoDot, .notePop')) return;
      if(e.target.closest('.kebabBtn, .kebabMenu, .cardSelectCtl, .cardSelectInput')) return;
      const card = bodyEl.closest('.card[data-id]');
      if(!card) return;
      e.preventDefault();
      if(typeof bridge.toggleIngredientSelection === 'function'){
        bridge.toggleIngredientSelection(card.dataset.id);
      }
      return;
    }
    if(e.target.closest('.kebabBtn, .kebabMenu, .infoDot, .notePop, .thumb, .thumbRemove, .thumbInput, .thumbUpload')) return;
    const card = bodyEl.closest('.card');
    if(!card) return;
    openDetail(getIngredientFromCard(card));
  });
  closeBtn.addEventListener('click', closeDetail);
  overlay.addEventListener('click', (e)=>{ if(e.target === overlay) closeDetail(); });
  document.addEventListener('keydown', (e)=>{ if(e.key === 'Escape' && overlay.classList.contains('show')) closeDetail(); });
})();

// Échap est capturé une seule fois par NutriOverlayManager.


// Thumb upload (max 94 KB) for ingredient vignettes
(function(){
  document.addEventListener('change', (e)=>{
    const input = e.target;
    if(!(input instanceof HTMLInputElement)) return;
    if(!input.classList.contains('thumbInput')) return;
    const file = input.files && input.files[0];
    const wrap = input.closest('.thumb');
    const img = wrap && wrap.querySelector('.thumbPreview');
    const ph  = wrap && wrap.querySelector('.thumbPlaceholder');
    const err = wrap && wrap.querySelector('.thumbError');
    if(!wrap || !img || !ph || !err) return;

    err.classList.add('hidden');

    if(!file){
      img.classList.add('hidden');
      ph.classList.remove('hidden');
      return;
    }
    const refusal = checkThumbFile(file);
    if(refusal){
      input.value = '';
      img.classList.add('hidden');
      ph.classList.remove('hidden');
      err.textContent = refusal;
      err.classList.remove('hidden');
      return;
    }
    const reader = new FileReader();
    const rm = wrap.querySelector('.thumbRemove');
    reader.onload = () => {
      const dataUrl = String(reader.result || '');

      // Persist with ingredient — sur une copie : l'objet lu est aussi celui du cache mémoire.
      const card = input.closest('.card');
      const id = card ? String(card.getAttribute('data-id') || '') : '';
      if(writeIngredientThumb(id, dataUrl) === false){
        input.value = '';
        alertWriteRefused();
        return;
      }
      img.src = dataUrl;
      img.classList.remove('hidden');
      ph.classList.add('hidden');
      if(rm) rm.classList.remove('hidden');
    };
    reader.readAsDataURL(file);
  });

  // Remove thumb (small cross on top-left)
  document.addEventListener('click', (e)=>{
    const btn = e.target;
    if(!(btn instanceof HTMLElement)) return;
    if(!btn.classList.contains('thumbRemove')) return;

    e.preventDefault();
    e.stopPropagation();

    const card = btn.closest('.card');
    const wrap = btn.closest('.thumb');
    if(!card || !wrap) return;
    if(!confirm("Retirer la photo de cet ingrédient ? Cette action est irréversible.")) return;

    const id = String(card.getAttribute('data-id') || '');
    // Écriture d'abord : en cas de refus, la photo reste affichée.
    if(writeIngredientThumb(id, '') === false){
      alertWriteRefused();
      return;
    }

    const img = wrap.querySelector('.thumbPreview');
    const ph  = wrap.querySelector('.thumbPlaceholder');
    const err = wrap.querySelector('.thumbError');
    const inp = wrap.querySelector('.thumbInput');

    if(err) err.classList.add('hidden');
    if(inp) inp.value = '';
    if(img){
      img.removeAttribute('src');
      img.classList.add('hidden');
    }
    if(ph) ph.classList.remove('hidden');
    btn.classList.add('hidden');
  });
})();
})();


if(typeof window.byId!=="function"){ window.byId = function(id){ return document.getElementById(id); }; }
/* ===== Modal unique sauvegarde JSON (ingrédients) ===== */
(function(){
  const byId = (id)=>document.getElementById(id);

  // Elements
  const openBtn = byId('btnOpenBackup');
  const overlay = byId('backupOverlay');
  const closeBtn= byId('btnBackupClose');
  const backBtn = byId('btnBackupBack');

    const statusEl = byId('ingJsonModalStatus');
    const jsonBox  = byId('ingJsonBox');
    const reportEl = byId('backupReport');
    const fileInput = byId('backupFileInput');
    const applyBtn = byId('btnIngJsonApply');

    const setStatus = (msg)=>{ if(statusEl) statusEl.textContent = msg || ''; };
    function escapeHtml(v){
      return String(v ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
    }
    function clearReport(){
      if(!reportEl) return;
      reportEl.classList.add('hidden');
      reportEl.innerHTML = '';
    }
    function renderReport(report, title){
      if(!reportEl) return;
      const counts = report && report.counts ? report.counts : {};
      const errors = Array.isArray(report && report.errors) ? report.errors : [];
      const warnings = Array.isArray(report && report.warnings) ? report.warnings : [];
      const info = Array.isArray(report && report.info) ? report.info : [];
      const stats = report && report.stats ? report.stats : (report && report.report && report.report.stats ? report.report.stats : null);
      const items = [
        ...errors.map(text => ({ level:'error', text })),
        ...warnings.map(text => ({ level:'warning', text })),
        ...info.map(text => ({ level:'ok', text }))
      ];
      if(stats){
        ['ingredients','recipes','menus'].forEach(key=>{
          const row = stats[key] || {};
          items.push({ level:'ok', text:`${key}: ${row.incoming || 0} entrant(s), ${row.added || 0} ajouté(s), ${row.updated || 0} mis à jour, ${row.final || 0} au total.` });
        });
      }
      reportEl.classList.remove('hidden');
      reportEl.innerHTML = `
        <div class="backupReportTitle">${escapeHtml(title || 'Rapport sauvegarde')}</div>
        <div class="backupReportGrid">
          <div class="backupReportCell"><b>${escapeHtml(String(counts.ingredients ?? 0))}</b><span>Ingrédients</span></div>
          <div class="backupReportCell"><b>${escapeHtml(String(counts.recipes ?? 0))}</b><span>Recettes</span></div>
          <div class="backupReportCell"><b>${escapeHtml(String(counts.menus ?? 0))}</b><span>Menus</span></div>
        </div>
        ${items.length ? `<div class="backupReportList">${items.map(item => `<div class="backupReportItem" data-level="${escapeHtml(item.level)}">${escapeHtml(item.text)}</div>`).join('')}</div>` : ''}
      `;
      reportEl.scrollIntoView?.({ block:'nearest' }); // v19.6.2 : le rapport est en haut de la fenêtre
    }
    function parseJsonBox(){
      const raw = (jsonBox?.value || '').trim();
      if(!raw) return { ok:false, error:'Zone JSON vide.' };
      try{ return { ok:true, value:JSON.parse(raw) }; }
      catch(_){ return { ok:false, error:'JSON invalide (parse).' }; }
    }
    function validateCurrentJson(){
      if(applyBtn) applyBtn.disabled = true;
      if(typeof NutriAppData !== 'object' || typeof NutriAppData.validateAll !== 'function'){
        setStatus('Validation indisponible: NutriAppData.validateAll manquant.');
        return null;
      }
      const parsed = parseJsonBox();
      if(!parsed.ok){
        setStatus(parsed.error);
        renderReport({ counts:{ingredients:0,recipes:0,menus:0}, errors:[parsed.error] }, 'Validation impossible');
        return null;
      }
      const schema = String(parsed.value && parsed.value.meta && parsed.value.meta.schema || '');
      if(/^exchange\./.test(schema)){
        renderReport({ counts:{ingredients:0,recipes:0,menus:0}, warnings:['Ce fichier est un paquet de cartes (' + schema + '), pas une sauvegarde complète. Il s’importe dans « Recevoir des cartes », sans rien écraser.'] }, 'Mauvaise fenêtre');
        reportEl && reportEl.insertAdjacentHTML('beforeend', '<button class="pillBtn green backupToExchangeBtn" type="button" data-backup-to-exchange>Ouvrir dans « Recevoir des cartes »</button>');
        setStatus('Paquet de cartes détecté.');
        try{ reportEl && reportEl.scrollIntoView({ block:'nearest', behavior:'smooth' }); }catch(_){}
        return null;
      }
      // v18.1.10 : les avertissements sur les catégories personnalisées viennent de validateAll.
      const report = NutriAppData.validateAll(parsed.value);
      renderReport(report, report && report.ok ? 'Sauvegarde valide' : 'Sauvegarde invalide');
      setStatus(report && report.ok ? 'Validation OK.' : 'Validation échouée.');
      if(applyBtn) applyBtn.disabled = !(report && report.ok);
      return { parsed: parsed.value, report };
    }
    // v18.1.8 (constat Y) : copie de la valeur brute illisible avant une restauration complète.
    let rawCopySignature = '';
    let applyBusy = false;      // v18.1.9 : un seul import à la fois pendant l'enregistrement des photos
    function downloadRawLibraries(libs){
      const stamp = new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
      const names = [];
      libs.forEach(lib => {
        if(lib.raw == null) return;
        // v18.1.12 (constat W) : autre nom de fichier pour une liste lisible qui contient des entrées non reconnues.
        const name = `nutriapp-${lib.slug}-${lib.reason === 'rejected' ? 'entrees-non-reconnues' : 'illisible'}-${stamp}.txt`;
        const url = URL.createObjectURL(new Blob([String(lib.raw)], { type:'text/plain' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(url), 800);
        names.push(name);
      });
      return names;
    }
    function downloadJsonFromBox(){
      const raw = (jsonBox?.value || '').trim();
      if(!raw){ setStatus('Rien à télécharger. Lance d’abord Export.'); return; }
      const parsed = parseJsonBox();
      if(!parsed.ok){ setStatus(parsed.error); return; }
      const stamp = new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
      const blob = new Blob([JSON.stringify(parsed.value, null, 2)], { type:'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nutriapp-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(url), 800);
      setStatus('Fichier JSON préparé.');
    }

  // Template (aligné sur le format courant NutriApp)
  const getTemplate = ()=> JSON.stringify({
    meta:{ app:'NutriApp', schema:'backup.v3', exportedAt:new Date().toISOString() },
    ingredients:[
      {
        id:'ing_demo_1',
        name:'Avoine',
        categoryId:'cereales_feculents',
        profile:'solid',
        allowedUnits:['g','tbsp'],
        defaultUnit:'g',
        conversions:{ pieceWeightG:0, mlWeightG:0, tbspWeightG:9, tspWeightG:3 },
        kcal:358,
        p:13,
        carbs:60,
        fat:7,
        note:'Source: étiquette / CIQUAL'
      }
    ],
    recipes:[
      {
        id:'rec_demo_1',
        name:'Porridge avoine',
        categoryId:'autre',
        tags:'petit-déjeuner, batch',
        parts:1,
        cookedWeight:300,
        prepTime:'5 min',
        prep:'Mélanger puis chauffer.',
        thumbDataUrl:'',
        rows:[
          {
            categoryId:'cereales_feculents',
            ingredientId:'ing_demo_1',
            ingredientName:'Avoine',
            qty:60,
            unit:'g',
            gramsResolved:60,
            macrosResolved:{ kcal:214.8, p:7.8, c:36, f:4.2 }
          }
        ]
      }
    ],
    menus:[]
  }, null, 2);

  const copyText = async (txt)=>{
    try{
      await navigator.clipboard.writeText(txt);
      return true;
    }catch(_){
      // fallback
      try{
        const ta=document.createElement('textarea');
        ta.value=txt;
        ta.style.position='fixed';
        ta.style.left='-9999px';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        return true;
      }catch(__){ return false; }
    }
  };

  function open(){
    if(!overlay) return;

      // Show overlay and make it visible to AT
      overlay.classList.remove('hidden');
      overlay.setAttribute('aria-hidden','false');

    // If supported, ensure focus can't go behind the dialog
    try{ overlay.inert = false; }catch(_){}

      setStatus('');
      clearReport();

    // Move focus into the dialog (prevents aria-hidden focus warnings later)
    const first = (byId('btnBackupClose') || byId('btnBackupBack') || overlay.querySelector('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])'));
    first && first.focus();
  }

  function close(){
    if(!overlay) return;

    // If focus is inside the overlay, move it back to the opener BEFORE hiding from AT
    try{
      if(document.activeElement && overlay.contains(document.activeElement)){
        if(openBtn) openBtn.focus();
        else document.body && document.body.focus && document.body.focus();
      }
    }catch(_){}

    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden','true');

    // If supported, inert prevents focus/interaction while hidden
    try{ overlay.inert = true; }catch(_){}
  }

  function receiveText(text, sourceName){
    open();
    if(jsonBox) jsonBox.value = String(text || '');
    const result = validateCurrentJson();
    if(sourceName && result && result.report && result.report.ok) setStatus('Fichier chargé : ' + sourceName + '. Choisis le mode puis « Appliquer ».');
    return result;
  }
  window.NutriBackupUI = Object.assign({}, window.NutriBackupUI || {}, { open, receiveText });
  reportEl && reportEl.addEventListener('click', (e)=>{
    const target = e.target instanceof Element ? e.target.closest('[data-backup-to-exchange]') : null;
    if(!target) return;
    e.preventDefault();
    const text = jsonBox ? jsonBox.value : '';
    close();
    if(window.NutriExchangeUI && typeof window.NutriExchangeUI.receiveText === 'function') window.NutriExchangeUI.receiveText(text, 'transfert depuis la sauvegarde technique');
  });

  // Open/close wiring
  if(openBtn) openBtn.addEventListener('click', (e)=>{ e.preventDefault(); open(); });
  if(closeBtn) closeBtn.addEventListener('click', close);
  if(backBtn) backBtn.addEventListener('click', close);
  if(overlay) overlay.addEventListener('click', (e)=>{ if(e.target===overlay) close(); });
// Buttons inside modal (IDs v3_5_4)
  byId('btnIngJsonTemplate')?.addEventListener('click', ()=>{
    if(jsonBox) jsonBox.value = getTemplate();
    if(applyBtn) applyBtn.disabled = true;
    setStatus('Template inséré.');
  });

  byId('btnIngJsonCopyTemplate')?.addEventListener('click', async ()=>{
    const ok = await copyText(getTemplate());
    setStatus(ok ? 'Template copié.' : 'Copie impossible.');
  });

  byId('btnIngJsonExport')?.addEventListener('click', ()=>{
    if(typeof NutriAppData !== 'object' || typeof NutriAppData.exportAll !== 'function'){
      setStatus('Export indisponible: NutriAppData.exportAll manquant.');
      return;
    }
      // v18.1.8 (constat Y) : pas de sauvegarde tant qu'une bibliothèque est illisible.
      const blockedExport = typeof NutriAppData.exportBlockedMessage === 'function' ? NutriAppData.exportBlockedMessage() : '';
      if(blockedExport){
        renderReport({ counts:{ingredients:0,recipes:0,menus:0}, errors:[blockedExport] }, 'Export refusé');
        setStatus(blockedExport);
        if(applyBtn) applyBtn.disabled = true;
        return;
      }
      try{
        const payload = NutriAppData.exportAll();
        if(jsonBox) jsonBox.value = JSON.stringify(payload, null, 2);
        // v18.1.12 (constat W) : les entrées non reconnues ne sont jamais dans le fichier ; le dire ici.
        const exportNotice = typeof NutriAppData.exportNotice === 'function' ? NutriAppData.exportNotice() : '';
        if(typeof NutriAppData.validateAll === 'function'){
          const exportReport = NutriAppData.validateAll(payload);
          renderReport(exportNotice ? Object.assign({}, exportReport, { warnings:[...(exportReport.warnings || []), exportNotice] }) : exportReport, 'Export généré');
        }
        setStatus('Export généré. Tu peux maintenant le télécharger ou le copier.' + (exportNotice ? ' ' + exportNotice : ''));
        if(applyBtn) applyBtn.disabled = true;
      }catch(err){
        setStatus('Erreur export.');
        console.error(err);
      }
    });

    byId('btnIngJsonDownload')?.addEventListener('click', downloadJsonFromBox);

  
    // Mode buttons wiring (Remplacer / Fusionner)
    (function(){
      const bR = byId('btnModeReplace');
      const bM = byId('btnModeMerge');
      const rR = byId('ingImportModeReplace');
      const rM = byId('ingImportModeMerge');

      function setMode(mode){
        const isMerge = (mode === 'merge');
        if(rR) rR.checked = !isMerge;
        if(rM) rM.checked = isMerge;

        if(bR){
          bR.classList.toggle('green', !isMerge);
          bR.classList.toggle('gray',  isMerge);
          bR.setAttribute('aria-pressed', (!isMerge).toString());
        }
        if(bM){
          bM.classList.toggle('green', isMerge);
          bM.classList.toggle('gray',  !isMerge);
          bM.setAttribute('aria-pressed', (isMerge).toString());
        }
      }

      bR && bR.addEventListener('click', ()=> setMode('replace'));
      bM && bM.addEventListener('click', ()=> setMode('merge'));

      // init
      setMode((rM && rM.checked) ? 'merge' : 'replace');
    })();

    byId('btnBackupLoadFile')?.addEventListener('click', ()=>{
      fileInput?.click();
    });

    fileInput?.addEventListener('change', async ()=>{
      const file = fileInput.files && fileInput.files[0];
      if(!file) return;
      try{
        const text = await file.text();
        if(jsonBox) jsonBox.value = text;
        setStatus('Fichier chargé : ' + file.name);
        validateCurrentJson();
      }catch(err){
        setStatus('Lecture fichier impossible.');
        console.error(err);
      }finally{
        try{ fileInput.value = ''; }catch(_){}
      }
    });

    byId('btnIngJsonValidate')?.addEventListener('click', validateCurrentJson);

    jsonBox?.addEventListener('input', ()=>{
      if(applyBtn) applyBtn.disabled = true;
      clearReport();
      setStatus('Contenu modifié. Valide le JSON avant de l’appliquer.');
    });

    byId('btnIngJsonApply')?.addEventListener('click', async ()=>{
      if(applyBusy) return;
      if(typeof NutriAppData !== 'object' || typeof NutriAppData.importAll !== 'function'){
        setStatus('Import indisponible: NutriAppData.importAll manquant.');
        return;
      }
      const validation = validateCurrentJson();
      if(!validation || !validation.report || !validation.report.ok){
        setStatus('Import refusé : corrige d’abord le JSON.');
        return;
      }
      const mode = byId('ingImportModeMerge')?.checked ? 'merge' : 'replace';
      // v18.1.8 (constat Y). Restauration par-dessus une valeur illisible : 1er clic, la valeur brute
      // est téléchargée et rien n'est écrit ; 2e clic, confirmation nommée puis remplacement.
      // v18.1.12 (constat W) : même parcours pour une bibliothèque qui contient des entrées non reconnues.
      const unreadable = mode !== 'replace' ? []
        : (typeof NutriAppData.lockedLibraries === 'function' ? NutriAppData.lockedLibraries()
          : (typeof NutriAppData.unreadableLibraries === 'function' ? NutriAppData.unreadableLibraries() : []));
      let replaceUnreadable = false;
      if(unreadable.length){
        const names = unreadable.map(lib => lib.label).join(' et ');
        const hasRejected = unreadable.some(lib => lib.reason === 'rejected');
        const title = hasRejected
          ? unreadable.map(lib => 'Bibliothèque ' + lib.label + (lib.reason === 'rejected'
              ? ' : ' + (lib.rejected > 1 ? lib.rejected + ' entrées non reconnues' : '1 entrée non reconnue') : ' illisible')).join(' ; ')
          : (unreadable.length > 1 ? 'Bibliothèques ' + names + ' illisibles' : 'Bibliothèque ' + names + ' illisible');
        const signature = unreadable.map(lib => lib.key + '\u0000' + String(lib.raw)).join('\u0001');
        if(rawCopySignature !== signature){
          const files = downloadRawLibraries(unreadable);
          rawCopySignature = signature;
          const copyText = files.length
            ? 'La valeur brute vient d’être téléchargée (' + files.join(', ') + '). Elle contient le texte et les références des photos, pas les photos.'
            : 'La valeur brute ne peut pas être lue : aucune copie n’a pu être téléchargée.';
          const text = 'Rien n’a été écrit. ' + title + ' dans ce navigateur. ' + copyText + ' Vérifie le fichier, puis clique de nouveau sur Appliquer pour remplacer.';
          renderReport(Object.assign({}, validation.report, { warnings:[...(validation.report.warnings || []), text] }), 'Copie avant remplacement');
          setStatus(text);
          return;
        }
        const fate = hasRejected ? 'Les entrées non reconnues seront retirées ; il n’en restera que le fichier téléchargé.' : 'La valeur illisible sera écrasée ; il n’en restera que le fichier téléchargé.';
        const ok = confirm(title + '.\n\nRemplacer ingrédients, recettes et menus par cette sauvegarde ? ' + fate + '\n\nOK = Remplacer\nAnnuler = Ne rien écrire');
        if(!ok){ setStatus('Import annulé. Rien n’a été écrit.'); return; }
        replaceUnreadable = true;
      }else if(mode === 'replace'){
        const ok = confirm('Remplacer toute la bibliothèque locale par cette sauvegarde ?\n\nCette action écrase ingrédients, recettes et menus actuels.');
        if(!ok){ setStatus('Import annulé.'); return; }
      }
      // v18.1.9 (constat D) : les photos de la sauvegarde sont enregistrées et confirmées avant toute
      // écriture des bibliothèques. En cas d'échec, rien n'est écrit.
      const imageStore = window.NutriImageStore;
      if(imageStore && typeof imageStore.prepare === 'function'){
        applyBusy = true;
        if(applyBtn) applyBtn.disabled = true;
        setStatus('Enregistrement des photos…');
        try{
          await imageStore.prepare(imageStore.collectImages(validation.parsed));
        }catch(err){
          console.error(err);
          const text = 'Import non appliqué : les photos de cette sauvegarde n’ont pas pu être enregistrées dans ce navigateur. Rien n’a été écrit, la bibliothèque actuelle et ses photos sont conservées.';
          renderReport(Object.assign({}, validation.report, { ok:false, errors:[text] }), 'Import refusé');
          setStatus(text);
          return;
        }finally{
          applyBusy = false;
          if(applyBtn) applyBtn.disabled = false;
        }
      }
      const res = NutriAppData.importAll(validation.parsed, {mode, replaceUnreadable});
      if(res && res.ok) rawCopySignature = '';
      if(res && res.ok){
        const c = res.counts || {};
        const report = Object.assign({}, res.report || {}, { counts:c });
        renderReport(report, 'Import appliqué');
        setStatus(`Import appliqué. Ingrédients: ${c.ingredients||0} · Recettes: ${c.recipes||0} · Menus: ${c.menus||0}`);
      }else{
        if(res && res.report) renderReport(res.report, 'Import refusé');
        setStatus((res && res.error) ? res.error : 'Import échoué.');
      }
    });

  byId('btnIngJsonClose')?.addEventListener('click', close);

  // Email helper (prépare un mail, ne colle pas automatiquement le JSON)
  byId('btnBackupEmail')?.addEventListener('click', ()=>{
    const email = (byId('backupEmail')?.value || '').trim();
    const subj = encodeURIComponent('NutriApp — sauvegarde JSON complète');
    const body = encodeURIComponent(
`Bonjour,

Je t’envoie une sauvegarde NutriApp.

1) Ouvre la modale 'Sauvegarde JSON'
2) Clique sur Export
3) Copie/colle le JSON complet dans ce mail (ou en pièce jointe)

Note : le JSON peut être long.
`
    );
    const href = 'mailto:' + encodeURIComponent(email) + '?subject=' + subj + '&body=' + body;
    try{ window.location.href = href; }catch(_){}
    setStatus('Email préparé (client mail).');
  });

})();

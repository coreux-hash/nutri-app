// NutriApp v19.6.1. Une révision par livraison, un cache par périmètre.
// Incrémenter la révision pour chaque nouvelle version du contenu local.
const PREFIX = 'nutriapp-shell:' + self.registration.scope + ':';
const CACHE_NAME = PREFIX + '19.6.1';
const FILES = [
  'index.html',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'assets/css/core/01-core.css',
  'assets/css/ui/shared/05-library-cards.css',
  'assets/css/ui/recipes/01-recipes-page-scoped.css',
  'assets/css/ui/recipes/02-recipe-editor-scoped.css',
  'assets/css/ui/recipes/03-recipe-modal-viewport-fix.css',
  'assets/css/ui/ingredients/01-mobile-create-modal-no-xscroll-v2.css',
  'assets/css/ui/shared/01-textarea-clear-and-resize.css',
  'assets/css/ui/shared/02-unified-info-dots.css',
  'assets/css/ui/shared/03-unify-modal-ui-patch.css',
  'assets/css/ui/recipes/04-pills-quiet-patch.css',
  'assets/css/ui/recipes/05-mobile-vertical-recipe-editor.css',
  'assets/css/ui/shared/04-modal-form-micro-hierarchy.css',
  'assets/css/ui/ingredients/02-mobile-two-cols-ingredients.css',
  'assets/css/ui/ingredients/03-mobile-cards-fixed-proportions.css',
  'assets/css/ui/ingredients/04-ingredient-cards-thumb-title-ingpills.css',
  'assets/css/ui/menus/02-menus-studio.css',
  'assets/css/ui/shared/06-unified-kpi-and-tokens.css',
  'assets/css/ui/shared/07-card-requalified.css',
  'assets/css/ui/shared/08-card-skin-04-fenetre-index.css',
  'assets/css/ui/shared/09-responsive-cousin-fix.css?v=18.1.4',
  'assets/css/ui/ingredients/05-ingredient-detail-polish.css',
  'assets/css/ui/recipes/06-recipe-mobile-polish.css',
  'assets/css/ui/shared/10-exchange-import-flow.css?v=18.1.2',
  'assets/css/ui/ingredients/06-ingredient-thumb-visible-fix.css',
  'assets/css/ui/shared/11-archive-to-file.css?v=18.1.2',
  'assets/css/ui/shared/12-exchange-hub-and-export.css?v=18.1.2',
  'assets/css/studio/document.css?v=19.4.0',
  'assets/css/studio/maquette-v1.8.css?v=19.0.0',
  'assets/css/studio/amendements-maquette.css?v=19.4.8',
  'assets/css/studio/ajouts.css?v=19.6.1',
  'assets/fonts/manrope-400.ttf',
  'assets/fonts/manrope-700.ttf',
  'assets/js/core/00-image-store.js?v=18.1.9',
  'assets/js/core/00-app-shell.js',
  'assets/js/core/01-dom-refs-and-storage.js',
  'assets/js/core/04-data-contracts-and-state.js?v=18.1.12',
  'assets/js/core/05-navigation-and-overlays.js?v=18.1.4',
  'assets/js/ui/app/01-filters-shell.js',
  'assets/js/core/02-modal-and-form-runtime.js?v=18.1.12',
  'assets/js/features/ingredients/01-create-modal-and-categories.js',
  'assets/js/features/ingredients/02-cards-filters-manual.js?v=19.2.0',
  'assets/js/features/ingredients/03-storage-and-backup.js?v=19.6.1',
  'assets/js/features/ingredients/04-page-interactions-detail-thumb.js?v=19.0.0',
  'assets/js/features/ingredients/02-quick-import.js',
  'assets/js/core/03-file-button-bridge.js',
  'assets/js/ui/recipes/01-create-modal-shell.js',
  'assets/js/ui/recipes/03-library-bridge.js?v=19.2.1',
  'assets/js/domain/01-recipe-domains.js?v=19.6.1',
  'assets/js/features/recipes/01-recipe-import-ocr.js?v=19.2.0',
  'assets/js/features/recipes/03-store-runtime.js?v=18.1.12',
  'assets/js/features/recipes/04-filter-list-view.js?v=19.1.0',
  'assets/js/features/recipes/05-scenario-actions-runtime.js?v=19.2.0',
  'assets/js/features/recipes/06-print-init.js?v=18.1.4',
  'assets/js/ui/app/02-filters-modal-tabs.js?v=18.1.4',
  'assets/js/features/recipes/04-recipe-editor-runtime.js?v=19.2.0',
  'assets/js/ui/recipes/02-safe-ui-modules.js',
  'assets/js/features/recipes/02-recipe-editor-init.js?v=18.1.7',
  'assets/js/features/shared/01-ocr-shared-patch.js?v=19.2.0',
  'assets/js/ui/shared/01-unified-info-dots.js',
  'assets/js/core/99-layer-registry.js',
  'assets/js/ui/menus/02-menus-studio.js?v=19.3.0',
  'assets/js/features/shared/02-card-exchange.js?v=19.4.0',
  'assets/js/features/shared/03-archive-to-file.js?v=18.1.2',
  'assets/js/features/shared/04-export-selection.js?v=18.1.2',
  'assets/js/studio/02-adaptation.js?v=19.6.1',
  'assets/js/studio/01-rendu.js?v=19.6.1',
  'assets/js/studio/03-coque.js?v=19.6.1',
  'assets/js/studio/04-page-ingredients.js?v=19.5.0',
  'assets/js/studio/05-page-recettes.js?v=19.5.0',
  'assets/js/studio/06-fenetres-creation.js?v=19.6.1',
  'assets/js/studio/07-page-menus.js?v=19.6.1',
  'assets/js/studio/08-page-echanges.js?v=19.4.2',
];
const absolute = path => new URL(path, self.registration.scope).href;
const shell = new Set(FILES.map(absolute));
const index = absolute('index.html');

self.addEventListener('install', event => {
  // addAll valide le lot entier. Un échec laisse le worker actif en place.
  // Pas de skipWaiting : une page en cours reste sur sa propre révision.
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll([...shell].map(url => new Request(url, {cache:'reload'})))
  ));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Ne jamais supprimer des caches tiers ou l’ancien cache v18 partagé.
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE_NAME)
      .map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if(request.method !== 'GET') return;
  const url = new URL(request.url);
  if(url.origin !== self.location.origin) return;
  let key = url.href;
  if(request.mode === 'navigate'){
    url.search = '';
    url.hash = '';
    if(url.href !== self.registration.scope && url.href !== index) return;
    key = index;
  }
  if(!shell.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(key);
    return cached || fetch(request);
  })());
});

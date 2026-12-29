'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {createBrowserHarness} = require('./helpers/browser-harness');
const keys = { ingredients:'ingredients', recipes:'recipes', menus:'menus', meals:'menus' };
function app(confirm = () => true){
  const h = createBrowserHarness({window:{ STORAGE_KEYS:keys, confirm }});
  Object.assign(h.context, {el:{ingGrid:null}, STORAGE_KEYS:keys});
  h.document.createElementWithId('archiveOverlay');
  for(const s of ['core/04-data-contracts-and-state','features/ingredients/03-storage-and-backup',
    'features/shared/03-archive-to-file','features/shared/02-card-exchange']){
    h.loadClassicScript(path.join(__dirname,'../assets/js',s+'.js'));
  }
  h.window.getRecipes=()=>JSON.parse(h.localStorage.getItem(keys.recipes) || "[]");
  return h.window;
}
function backup(id){
  return {meta:{app:'NutriApp',schema:'backup.v3'},
    ingredients:[{id,name:'Avoine',kcal:360}],
    recipes:[{id:'bol',name:'Bol',rows:[{ingredientId:id,ingredientName:'Avoine',qty:100,unit:'g'}]}],
    menus:[{id:'matin',title:'Matin',lines:[
      {id:'a',kind:'ingredient',name:'Avoine',sourceId:id,lane:'breakfast'},
      {id:'b',kind:'recipe',name:'Bol',sourceId:'bol',lane:'breakfast'}]}]};
}
const merge = {mode:'merge'};
test('fusion par nom : liens entrants réaffectés, liens locaux intacts, paquet complet',()=>{
  const w=app(), db=w.NutriAppData;
  const old=backup('local');
  old.recipes[0].id='ancien';
  old.menus=[];
  assert.ok(db.importAll(old).ok);
  const input=backup('autre');
  assert.ok(db.importAll(input,merge).ok);
  const out=db.exportAll();
  assert.equal(out.ingredients.length,1);
  assert.equal(out.recipes.length,2);
  assert.ok(out.recipes.every(r=>r.rows[0].ingredientId==='local'));
  assert.equal(out.menus[0].lines[0].sourceId,'local');
  assert.equal(out.menus[0].lines[1].sourceId,'bol');
  assert.equal(input.recipes[0].rows[0].ingredientId,'autre');
  const pack=w.NutriAppExchange.exportCardPack({type:'menu',id:'matin'});
  assert.equal(pack.meta.schema,'exchange.v1');
  assert.equal(pack.dependencies.missing.length,0);
  assert.equal(pack.payload.ingredients[0].id,'local');
  assert.equal(pack.payload.recipes.length,1);
  assert.equal(pack.payload.menus.length,1);
});
test('refus de fusion et conflit entre ID et nom : aucune écriture',()=>{
  for(const accept of [true,false]){
    const w=app(()=>accept), db=w.NutriAppData;
    const d=backup('local');
    if(accept)d.ingredients.push({id:'entrant',name:'Riz'});
    assert.ok(db.importAll(d).ok);
    const before=[...w.localStorage.values];
    assert.equal(db.importAll(backup('entrant'),merge).ok,false);
    assert.deepEqual([...w.localStorage.values],before);
  }
});
test('suppression simple et groupée protégées pour chaque type de lien',()=>{
  for(const kind of ['recipe','menu','libre']){
    const w=app(), db=w.NutriAppData, d=backup('i');
    if(kind!=='recipe') d.recipes=[];
    if(kind!=='menu') d.menus=[];
    assert.ok(db.importAll(d).ok);
    assert.equal(w.NutriArchive.computeUsage().has('i'),kind!=='libre');
    assert.equal(db.deleteIngredientById('i'),kind==='libre');
    if(kind!=='libre')assert.equal(db.deleteIngredientsByIds(['i']).ok,false);
    assert.equal(db.getIngredients().length,kind==='libre'?0:1);
  }
});
test('source absente : un homonyme reste protégé sans masquer le mauvais ID',()=>{
  const w=app(), db=w.NutriAppData, d=backup('absent');
  d.menus=[];d.ingredients[0].id='memeNom';
  assert.ok(db.importAll(d).ok);
  assert.equal(db.missingRecipeRows(db.exportAll().recipes[0]).length,1);
  assert.equal(db.deleteIngredientById('memeNom'),false);
});
test('liens illisibles : aucune suppression tant que le contrôle est impossible',()=>{
  const w=app(), db=w.NutriAppData;
  assert.ok(db.importAll(backup('i')).ok);
  w.localStorage.setItem(keys.recipes,'{');
  assert.equal(w.NutriArchive.computeUsage().get('i').unavailable,true);
  assert.equal(db.deleteIngredientById('i'),false);
});

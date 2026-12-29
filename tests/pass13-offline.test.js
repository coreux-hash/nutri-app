'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname,'..');
const scope = 'https://example.test/nutri/';
const absolute = file => new URL(file,scope).href;
function worker(fail=false){
  const events={}, requests=[], deleted=[], saved=new Map();
  const self = { registration:{scope}, location:new URL(scope), clients:{claim(){}},
    addEventListener(type,fn){events[type]=fn;} };
  const cache = {
    async addAll(items){
      if(fail) throw Error('asset manquant');
      for(const item of items){requests.push(item.url); saved.set(item.url,item.url);}
    },
    async match(url){return saved.get(url);}
  };
  const caches = {async open(){return cache;},
    async keys(){return ['tiers','nutriapp-shell:'+scope+':ancien','nutriapp-shell:https://example.test/autre/:18'];},
    async delete(key){deleted.push(key);}
  };
  vm.runInNewContext(fs.readFileSync(path.join(root,'sw.js'),'utf8'),
    {self,caches,URL,Request,fetch(){throw Error('réseau coupé');}});
  function run(type,request){
    let task;
    events[type]({request,waitUntil(p){task=p;},respondWith(p){task=p;}});
    return task;
  }
  return {run,requests,deleted};
}

test('installation : toutes les ressources actives de index.html, y compris les scripts différés',async()=>{
  const {run,requests}=worker();
  await run('install');
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const files=[...html.matchAll(/(?:src|href)="((?:icons|assets)\/[^"]+)"/g)].map(m=>m[1]);
  files.push('index.html','manifest.webmanifest','icons/icon-512.png');
  assert.deepEqual(new Set(requests),new Set(files.map(absolute)));
  for(const name of files) assert.ok(fs.existsSync(path.join(root,name.split('?')[0])),name);
});
test('hors ligne : accueil et index partagent la même révision, les autres routes restent libres',async()=>{
  const {run,requests}=worker();
  await run('install');
  for(const url of [scope,absolute('index.html?source=app')]){
    assert.equal(await run('fetch',{method:'GET',mode:'navigate',url}),absolute('index.html'));
  }
  for(const url of requests)assert.equal(await run('fetch',{method:'GET',url}),url);
  for(const url of [absolute('autre.html'),'https://cdn.example.test/tesseract.js']){
    assert.equal(run('fetch',{method:'GET',mode:'navigate',url}),undefined);
  }
  assert.equal(run('fetch',{method:'POST',url:scope}),undefined);
});
test('installation incomplète rejetée et aucune suppression avant activation',async()=>{
  const {run,deleted}=worker(true);
  await assert.rejects(run('install'),/asset manquant/);
  assert.deepEqual(deleted,[]);
});
test('activation : seuls les caches obsolètes de ce périmètre sont retirés',async()=>{
  const {run,deleted}=worker();
  await run('activate');
  assert.deepEqual(deleted,['nutriapp-shell:'+scope+':ancien']);
});

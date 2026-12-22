import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {Script} from 'node:vm';

const root=new URL('../',import.meta.url);
function* pages(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    if(entry.name.startsWith('.')||entry.name==='node_modules')continue;
    if(entry.isDirectory())yield* pages(new URL(entry.name+'/',dir));
    else if(entry.name.endsWith('.html'))yield new URL(entry.name,dir);
  }
}
test('relative links and assets resolve on a static server',()=>{
  for(const page of pages(root)){
    const html=readFileSync(page,'utf8');
    for(const [,path] of html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)){
      if(path.startsWith('#')||/^[a-z]+:/i.test(path))continue;
      const target=new URL(path,page);
      target.hash=target.search='';
      if(target.pathname.endsWith('/'))target.pathname+='index.html';
      assert.ok(target.href.startsWith(root.href)&&existsSync(target),page.pathname+' links to '+path);
    }
  }
});
test('BT Tools pages load local JavaScript from external files',()=>{
  for(const page of pages(root)){
    const html=readFileSync(page,'utf8');
    assert.doesNotMatch(html,/\son[a-z]+\s*=|\b(?:href|src)\s*=\s*["']javascript:/i,page.pathname);
    for(const [,attrs,body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
      const src=attrs.match(/\bsrc=["']([^"']+)["']/)?.[1];
      assert.ok(src&&!body.trim(),'Inline script in '+page.pathname);
      const file=new URL(src,page);
      assert.ok(file.href.startsWith(root.href),'Non-local script in '+page.pathname);
      new Script(readFileSync(file,'utf8'),{filename:file.pathname});
    }
  }
});
test('both analysis modes use the packaged worker files',()=>{
  for(const mode of ['explorer','viewer']){
    const code=readFileSync(new URL('map-analyser/vendor/'+mode+'.js',root),'utf8');
    assert.doesNotMatch(code,/VisibilityModel\.toString|text\/javascript/);
    const workers=[...code.matchAll(/new Worker\('([^']+)'\)/g)];
    assert.equal(workers.length,4);
    for(const [,file] of workers){
      const worker=readFileSync(new URL('map-analyser/vendor/'+file,root),'utf8');
      assert.match(worker,/importScripts\('visibility-model.js'\)/);
    }
  }
});

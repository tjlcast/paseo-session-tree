import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import * as path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../server/draft-storage.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
function setup({env={},home='/home/test',paths=path,filesystem=fs}={}){const exports={};vm.runInNewContext(source,{exports,process:{env},require:name=>name==='node:fs/promises'?filesystem:name==='node:os'?{homedir:()=>home}:paths});return exports.createDraftStorage;}
test('fresh installation creates missing parents, persists and reopens drafts atomically',async()=>{
 const root=await fs.mkdtemp(path.join(tmpdir(),'paseo-draft-storage-'));try{const directory=path.join(root,'missing','nested'),create=setup(),store=create(directory,[]);assert.equal(await store.read(),'{}');await store.write('{"drafts":["idea"]}');assert.equal(await create(directory,[]).read(),'{"drafts":["idea"]}');await assert.rejects(fs.stat(path.join(directory,'drafts-data.json.tmp')),{code:'ENOENT'});}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('reads legacy data until first save, keeps original and then prefers new data',async()=>{
 const root=await fs.mkdtemp(path.join(tmpdir(),'paseo-draft-legacy-'));try{const old=path.join(root,'old.json');await fs.writeFile(old,'{"drafts":["old"]}');const store=setup()(path.join(root,'new'),[old]);assert.equal(await store.read(),'{"drafts":["old"]}');await store.write('{"drafts":["new"]}');assert.equal(await store.read(),'{"drafts":["new"]}');assert.equal(await fs.readFile(old,'utf8'),'{"drafts":["old"]}');}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('Windows default and PASEO_HOME paths use current user and native separators',async()=>{
 for(const [env,expected] of [[{},'C:\\Users\\Alice\\.paseo\\plugin-data\\session-navigator'],[{PASEO_HOME:'D:\\PaseoData'},'D:\\PaseoData\\plugin-data\\session-navigator']]){const created=[],written=[];const create=setup({env,home:'C:\\Users\\Alice',paths:path.win32,filesystem:{mkdir:async p=>created.push(p),writeFile:async p=>written.push(p),rename:async()=>{}}});await create().write('{}');assert.equal(created[0],expected);assert.equal(written[0],path.win32.join(expected,'drafts-data.json.tmp'));}
});
test('read failures other than missing files are surfaced instead of losing data',async()=>{
 const create=setup({filesystem:{readFile:async()=>{throw Object.assign(new Error('access denied'),{code:'EACCES'});}}});await assert.rejects(create().read(),{code:'EACCES'});
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {knownSessionTitles,TITLE_HISTORY_KEY} from '../shared/title-history.ts';
const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../server/auto-lineage.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports,require:name=>name.includes('title-history')?{knownSessionTitles}:name==='node:util'?{promisify:fn=>fn}:{}});
test('title history keeps distinct existing names and ignores malformed metadata',()=>{
 assert.deepEqual(knownSessionTitles('New',{[TITLE_HISTORY_KEY]:['Old','New',null,1,'']}),['New','Old']);
 assert.deepEqual(knownSessionTitles('New',{[TITLE_HISTORY_KEY]:'bad'}),['New']);
});
test('native fork matches the old title after a rename, while still requiring exact cwd and messages',()=>{
 const summary='<chat-history-summary>\nChat history from a previous Paseo agent.\nSource agent: Old\nSource directory: /work\n\n[User] question\n[Assistant] answer\n</chat-history-summary>';
 const messages=[{role:'user',text:'question'},{role:'assistant',text:'answer'}],candidate={title:'New',cwd:'/work',metadata:{[TITLE_HISTORY_KEY]:['Old']}};
 assert.equal(exports.matchSummary(summary,candidate,messages),true);
 assert.equal(exports.matchSummary(summary,{...candidate,metadata:{}},messages),false);
 assert.equal(exports.matchSummary(summary,{...candidate,cwd:'/other'},messages),false);
 assert.equal(exports.matchSummary(summary,candidate,[{role:'user',text:'different'}]),false);
});

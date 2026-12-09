import {combineSummary,RECENT_SEPARATOR} from '../shared/transcript-parts.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function compile(path,require){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports,require,console});return exports;}
const {CHECKPOINT_PROMPT,checkpointPrompt}=compile('../shared/checkpoint-prompt.ts',()=>({}));
function setup({workspace='w',result={status:'idle',lastMessage:'- 已完成：发现原因。\n- 待办：修复。'},runError,gate,createGate,onArchive}={}){
 const handlers=new Map(),calls={creates:[],runs:[],archives:0,removed:[]};let seq=0;
 const module=compile('../server/compression.ts',name=>{
  if(name==='node:crypto')return {randomUUID:()=>`job-${++seq}`};
  if(name==='node:path')return {join:(...parts)=>parts.join('/')};
  if(name==='node:fs/promises')return {mkdir:async()=>{},mkdtemp:async prefix=>`${prefix}temp`,rm:async path=>calls.removed.push(path)};
  if(name.includes('checkpoint-prompt'))return {CHECKPOINT_PROMPT,checkpointPrompt};
  if(name.includes('transcript-parts'))return {combineSummary};
  return {startCompression:'start',readCompression:'read',cancelCompression:'cancel'};
 });
 const context={paseo:{agents:{ref:()=>({refresh:async()=>({agent:{id:'a',workspaceId:workspace,provider:'codex',model:'model',thinkingOptionId:'medium',availableModes:[{id:'full-access'},{id:'read-only'}]}})}),create:async options=>{calls.creates.push(options);if(createGate)await createGate;return {run:async(prompt,options)=>{calls.runs.push({prompt,options});if(gate)await gate;if(runError)throw Error(runError);return result;},archive:async()=>{calls.archives++;if(onArchive)await onArchive();}};}}}};
 const stop=module.registerCompression({handle:(key,handler)=>handlers.set(key,handler)});
 const call=(key,input)=>handlers.get(key)(input,context);
 async function finish(jobId){let state;for(let i=0;i<30;i++){state=await call('read',{workspaceId:'w',agentId:'a',jobId});if(state.status!=='running'&&state.status!=='stopping'){await Promise.resolve();return state;}}throw Error('did not finish');}
 return {calls,call,finish,stop};
}
const input={workspaceId:'w',agentId:'a',text:'User:\n修复问题，保留格式。\n\nAssistant:\n找到原因，尚未修改。',recentText:'User:\n最近的提问\n\nAssistant:\n最近的答复必须原样保留。',requestKey:'r1'};
test('summarizes a snapshot in an isolated background agent, preserves prompt rules and archives worker',async()=>{
 const s=setup(),{jobId}=await s.call('start',input),state=await s.finish(jobId);
 assert.equal(state.status,'done');assert.match(state.text,/待办/);assert.equal(s.calls.creates.length,1);
 const options=s.calls.creates[0];assert.equal(options.background,true);assert.match(options.cwd,/\.compression-workspaces\/copy-/);assert.equal(options.config.provider,'codex/model');assert.equal(options.config.modeId,'read-only');assert.equal(options.parent,undefined);assert.equal(options.config.toolPolicy.preapproved.length,0);
 const run=s.calls.runs[0];assert.equal(run.prompt,CHECKPOINT_PROMPT);assert.equal(run.options.attachments[0].text,input.text);assert.match(run.prompt,/most recent 6 user-assistant rounds/);assert.match(run.prompt,/newer one wins/);assert.equal(s.calls.archives,1);assert.equal(s.calls.removed.length,1);assert.equal(state.text,'- 已完成：发现原因。\n- 待办：修复。'+RECENT_SEPARATOR+input.recentText);assert.ok(!run.options.attachments[0].text.includes(input.recentText));
});
test('retries with same key reuse the job and cannot replace its input or access another scope',async()=>{
 const s=setup();const [a,b]=await Promise.all([s.call('start',input),s.call('start',input)]);assert.equal(a.jobId,b.jobId);await s.finish(a.jobId);assert.equal(s.calls.creates.length,1);
 await assert.rejects(()=>s.call('start',{...input,text:'different'}),/内容已改变/);
 await assert.rejects(()=>s.call('read',{workspaceId:'other',agentId:'a',jobId:a.jobId}),/不存在/);
 await assert.rejects(()=>s.call('read',{workspaceId:'w',agentId:'other',jobId:a.jobId}),/不存在/);
});
test('wrong workspace never creates a worker',async()=>{const s=setup({workspace:'other'}),job=await s.call('start',input),state=await s.finish(job.jobId);assert.equal(state.status,'error');assert.match(state.error,/workspace/);assert.equal(s.calls.creates.length,0);});
test('model errors, missing output, permissions and timeout never return partial summaries and clean up',async()=>{
 for(const config of [{runError:'offline'},{result:{status:'idle',lastMessage:' '}},{result:{status:'permission',lastMessage:'partial'}},{result:{status:'timeout',lastMessage:'partial'}},{result:{status:'error',error:'bad model',lastMessage:'partial'}}]){const s=setup(config),job=await s.call('start',input),state=await s.finish(job.jobId);assert.equal(state.status,'error');assert.equal(state.text,undefined);assert.equal(s.calls.archives,1);assert.equal(s.calls.removed.length,1);}
});

async function until(predicate){for(let i=0;i<50;i++){if(predicate())return;await Promise.resolve();}throw Error('condition did not happen');}
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
test('stop closes running worker once and discards even a late valid model result',async()=>{
 const gate=deferred(),s=setup({gate:gate.promise,onArchive:()=>gate.resolve()});
 const {jobId}=await s.call('start',input);await until(()=>s.calls.runs.length===1);
 const result=await s.call('cancel',input);assert.equal(result.status,'cancelled');
 const state=await s.finish(jobId);assert.equal(state.status,'cancelled');assert.equal(state.text,undefined);assert.equal(s.calls.archives,1);
 await s.call('cancel',input);assert.equal(s.calls.archives,1);
});
test('stop during worker creation prevents sending prompt and archives worker as soon as it exists',async()=>{
 const creation=deferred(),s=setup({createGate:creation.promise});
 const {jobId}=await s.call('start',input);await until(()=>s.calls.creates.length===1);
 assert.equal((await s.call('cancel',input)).status,'stopping');creation.resolve();
 const state=await s.finish(jobId);assert.equal(state.status,'cancelled');assert.equal(s.calls.runs.length,0);assert.equal(s.calls.archives,1);
});
test('stop arriving before start blocks that request key; other conversation keys are isolated',async()=>{
 const s=setup();assert.equal((await s.call('cancel',input)).status,'cancelled');
 const {jobId}=await s.call('start',input);assert.equal((await s.finish(jobId)).status,'cancelled');assert.equal(s.calls.creates.length,0);
 const fresh=await s.call('start',{...input,requestKey:'new'});assert.equal((await s.finish(fresh.jobId)).status,'done');
});
test('stop failure is reported, can retry and never publishes late output',async()=>{
 const gate=deferred();let attempts=0;const s=setup({gate:gate.promise,onArchive:()=>{if(++attempts===1)throw Error('stop offline');gate.resolve();}});
 const {jobId}=await s.call('start',input);await until(()=>s.calls.runs.length===1);
 await assert.rejects(()=>s.call('cancel',input),/stop offline/);
 assert.equal((await s.call('read',{...input,jobId})).status,'stopping');
 assert.equal((await s.call('cancel',input)).status,'cancelled');
 const state=await s.finish(jobId);assert.equal(state.text,undefined);assert.equal(s.calls.archives,2);
});

test('configured retained count reaches model prompt and exact separator; zero retains only summary',async()=>{
 for(const keepPairs of [0,2,9]){
  const s=setup(),recentText=keepPairs?`User:\n保留 ${keepPairs} 对的文本\n\nAssistant:\n  原文不变  `:'';
  const job=await s.call('start',{...input,keepPairs,recentText}),state=await s.finish(job.jobId);
  assert.equal(state.status,'done');
  assert.equal(state.text,combineSummary('- 已完成：发现原因。\n- 待办：修复。',recentText,keepPairs));
  if(keepPairs)assert.ok(s.calls.runs[0].prompt.includes(`most recent ${keepPairs} user-assistant rounds`));
  else{assert.ok(s.calls.runs[0].prompt.includes('No recent messages are retained verbatim'));assert.ok(!state.text.includes('下面是最近'));}
  await assert.rejects(()=>s.call('start',{...input,keepPairs:keepPairs+1,recentText}),/内容已改变/);
 }
});

import {knownSessionTitles,TITLE_HISTORY_KEY} from '../shared/title-history.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {validateSessionTitle,DEFAULT_NAMING_INSTRUCTIONS} from '../shared/naming.ts';
function setup({workspaceId='w',modelTitle='[功能]草稿归档交互优化',gate,cliGate}={}){
 const handlers=new Map(),calls={created:[],runs:[],updates:[],metadata:[],archives:0};let serial=0,title='Original';
 const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../server/naming.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports,console,process:{platform:'darwin',env:{}},require:name=>{
  if(name==='node:crypto')return {randomUUID:()=>`job-${++serial}`};
  if(name==='node:path')return {join:(...parts)=>parts.join('/')};
  if(name==='node:fs/promises')return {mkdir:async()=>{},mkdtemp:async prefix=>prefix+'test',rm:async()=>{}};
  if(name==='node:util')return {promisify:fn=>fn};
  if(name==='node:child_process')return {execFile:async(binary,args)=>{calls.updates.push({binary,args});if(cliGate)await cliGate;title=args[args.indexOf('--name')+1];}};
  if(name.includes('title-history'))return {knownSessionTitles,TITLE_HISTORY_KEY};
  if(name.includes('transcript'))return {fetchTranscript:async()=>({count:2,text:'User:\n改进草稿台\n\nAssistant:\n已实现归档动画。'})};
  return {startNaming:'start',readNaming:'read',resumeNaming:'resume',applyNaming:'apply',cancelNaming:'cancel',validateSessionTitle,DEFAULT_NAMING_INSTRUCTIONS};
 }});
 const context={paseo:{agents:{ref:()=>({refresh:async()=>({agent:{id:'a',workspaceId,title,provider:'codex',model:'model',status:'running',availableModes:[{id:'read-only'}]}}),setMetadata:async patch=>calls.metadata.push(patch),timeline:{}}),create:async options=>{calls.created.push(options);return {run:async(prompt,options)=>{calls.runs.push({prompt,options});if(gate)await gate;return {status:'idle',lastMessage:modelTitle};},archive:async()=>{calls.archives++;}};}}}};
 const stop=exports.registerNaming({handle:(key,fn)=>handlers.set(key,fn)});
 const call=(key,input)=>handlers.get(key)(input,context);
 async function finish(jobId){let result;for(let i=0;i<40;i++){result=await call('read',{workspaceId:'w',agentId:'a',jobId});if(result.status!=='running'){await Promise.resolve();return result;}}throw Error('did not finish');}
 return {call,finish,calls,title:()=>title,setTitle:value=>title=value,stop};
}
const input={workspaceId:'w',agentId:'a',instructions:'突出草稿归档，使用功能类型',requestKey:'r'};
test('title format is strict and summary is at most twenty visible characters',()=>{
 assert.equal(validateSessionTitle('[功能]'+ '字'.repeat(20)),'[功能]'+ '字'.repeat(20));
 assert.equal(validateSessionTitle('```text\n[修复]会话定位滚动\n```'),'[修复]会话定位滚动');
 assert.equal(validateSessionTitle('[研究]'+ '👨‍👩‍👧‍👦'.repeat(20)),'[研究]'+ '👨‍👩‍👧‍👦'.repeat(20));
 for(const bad of ['missing format','[功能]'+ '字'.repeat(21),'[]summary','[功能]','[功能]一\n[功能]二'])assert.throws(()=>validateSessionTitle(bad));
});
test('generation uses conversation and user input but never renames before confirmation',async()=>{
 const s=setup(),job=await s.call('start',input),result=await s.finish(job.jobId);
 assert.equal(result.status,'done');assert.equal(result.title,'[功能]草稿归档交互优化');assert.equal(s.title(),'Original');assert.equal(s.calls.updates.length,0);assert.equal(s.calls.metadata.length,0);assert.equal(s.calls.archives,1);
 assert.equal(s.calls.created[0].background,true);assert.equal(s.calls.created[0].config.provider,'codex/model');assert.match(s.calls.runs[0].prompt,/20/);assert.match(s.calls.runs[0].prompt,/突出草稿归档/);assert.match(s.calls.runs[0].options.attachments[0].text,/已实现归档动画/);
});
test('confirmed suggestion applies a title-only native update once, and rejects cross-workspace access',async()=>{
 const s=setup(),job=await s.call('start',input);await s.finish(job.jobId);const scope={...input,jobId:job.jobId};
 await assert.rejects(()=>s.call('apply',{...scope,workspaceId:'other'}),/过期/);
 await Promise.all([s.call('apply',scope),s.call('apply',scope)]);assert.equal(s.calls.updates.length,1);assert.equal(s.title(),'[功能]草稿归档交互优化');assert.equal(s.calls.metadata[0][TITLE_HISTORY_KEY][0],'Original');assert.deepEqual(Array.from(s.calls.updates[0].args),['agent','update','a','--name','[功能]草稿归档交互优化','--json']);
});
test('renames made elsewhere and invalid model output cannot be overwritten',async()=>{
 const s=setup(),job=await s.call('start',input);await s.finish(job.jobId);s.setTitle('Changed elsewhere');await assert.rejects(()=>s.call('apply',{...input,jobId:job.jobId}),/其他地方修改/);assert.equal(s.calls.updates.length,0);
 const invalid=setup({modelTitle:'[功能]'+ '字'.repeat(21)}),bad=await invalid.call('start',input);assert.equal((await invalid.finish(bad.jobId)).status,'error');await assert.rejects(()=>invalid.call('apply',{...input,jobId:bad.jobId}),/尚无/);
});
test('cancelled suggestion cannot apply and repeated start keys never create duplicate workers',async()=>{
 const s=setup(),jobs=await Promise.all([s.call('start',input),s.call('start',input)]);assert.equal(jobs[0].jobId,jobs[1].jobId);await s.finish(jobs[0].jobId);assert.equal(s.calls.created.length,1);await s.call('cancel',input);await assert.rejects(()=>s.call('apply',{...input,jobId:jobs[0].jobId}),/尚无/);assert.equal(s.title(),'Original');
 const wrong=setup({workspaceId:'other'}),job=await wrong.call('start',input);assert.equal((await wrong.finish(job.jobId)).status,'error');assert.equal(wrong.calls.created.length,0);
});

test('cancelling a running generation discards late output; cancel-before-start also prevents model calls',async()=>{
 let release;const gate=new Promise(resolve=>release=resolve),s=setup({gate});
 const job=await s.call('start',input);for(let i=0;i<40&&!s.calls.runs.length;i++)await Promise.resolve();
 await s.call('cancel',input);release();const result=await s.finish(job.jobId);assert.equal(result.status,'cancelled');assert.equal(result.title,undefined);assert.equal(s.calls.updates.length,0);
 const before=setup();await before.call('cancel',input);const skipped=await before.call('start',input);assert.equal((await before.finish(skipped.jobId)).status,'cancelled');assert.equal(before.calls.created.length,0);
});

test('background job can be recovered by scope until explicitly discarded or applied',async()=>{
 const s=setup(),job=await s.call('start',input);await s.finish(job.jobId);
 const recovered=(await s.call('resume',input)).job;
 assert.equal(recovered.jobId,job.jobId);assert.equal(recovered.requestKey,input.requestKey);assert.equal(recovered.status,'done');assert.equal(recovered.title,'[功能]草稿归档交互优化');assert.equal(s.calls.updates.length,0);
 assert.equal((await s.call('resume',{workspaceId:'other',agentId:'a'})).job,null);
 await s.call('cancel',input);assert.equal((await s.call('resume',input)).job,null);
 const next=await s.call('start',{...input,requestKey:'next'});await s.finish(next.jobId);await s.call('apply',{...input,jobId:next.jobId});assert.equal((await s.call('resume',input)).job,null);
});

test('recovering a confirmed latest job does not resurrect an older unconfirmed suggestion',async()=>{
 const s=setup(),old=await s.call('start',input);await s.finish(old.jobId);
 const latest=await s.call('start',{...input,requestKey:'latest'});await s.finish(latest.jobId);
 await s.call('apply',{...input,jobId:latest.jobId});assert.equal((await s.call('resume',input)).job,null);
});

test('default instructions use the requested category>summary format and examples',async()=>{
 assert.equal(DEFAULT_NAMING_INSTRUCTIONS,'类型>会话概要\n类型有： 研发、闲聊、调研等等');
 assert.equal(validateSessionTitle('研发>草稿归档交互优化'),'研发>草稿归档交互优化');
 assert.equal(validateSessionTitle('调研＞会话管理方案'),'调研>会话管理方案');
 assert.throws(()=>validateSessionTitle('研发>'+ '字'.repeat(21)),/20/);
 const s=setup({modelTitle:'研发>草稿归档交互优化'}),job=await s.call('start',{...input,instructions:''});
 assert.equal((await s.finish(job.jobId)).title,'研发>草稿归档交互优化');
 assert.ok(s.calls.runs[0].prompt.includes(JSON.stringify(DEFAULT_NAMING_INSTRUCTIONS)));
 assert.equal(s.calls.updates.length,0);
});

import {partitionTranscript,formatMessages} from '../shared/transcript-parts.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../server/transcript.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports,require:name=>name.includes('transcript-parts')?{partitionTranscript,formatMessages}:{}});
const {formatTranscript,fetchTranscript}=exports;
const message=(type,text)=>({type,text});
function page(items,{older=false,seq=0,epoch='e',...rest}={}){return {entries:items.map(item=>({item})),hasOlder:older,startCursor:{epoch,seq},epoch,error:null,staleCursor:false,gap:false,...rest};}
test('exports only user and assistant text in order, retaining repeated messages',()=>{const result=formatTranscript([message('user_message','hello'),message('tool_call','secret tool output'),message('assistant_message','reply'),message('user_message','hello'),message('assistant_message',' ')]);assert.equal(result.text,'User:\nhello\n\nAssistant:\nreply\n\nUser:\nhello');assert.equal(result.count,3);});
test('fetches older pages and emits full conversation chronologically',async()=>{const calls=[];const pages=[page([message('assistant_message','last')],{older:true,seq:20}),page([message('user_message','first')],{seq:1})];const result=await fetchTranscript({refetch:async options=>{calls.push(options);return pages.shift();}});assert.equal(result.text,'User:\nfirst\n\nAssistant:\nlast');assert.equal(calls[1].direction,'before');assert.equal(calls[1].cursor.seq,20);});
test('rejects history changes rather than copying an incomplete export',async()=>{const pages=[page([],{older:true,seq:20}),page([],{epoch:'replaced'})];await assert.rejects(()=>fetchTranscript({refetch:async()=>pages.shift()}),/历史发生变化/);});
test('rejects stuck pagination',async()=>{await assert.rejects(()=>fetchTranscript({refetch:async()=>page([],{older:true,seq:20})}),/未前进/);});

test('counts completed user-assistant rounds, ignoring assistant progress messages and unfinished input',()=>{
 const six=Array.from({length:6},(_,i)=>[message('user_message',`question ${i}`),message('assistant_message','progress'),message('assistant_message','answer')]).flat();
 assert.equal(formatTranscript(six).pairs,6);
 assert.equal(formatTranscript([...six,message('user_message','pending')]).pairs,6);
 assert.equal(formatTranscript([...six,message('user_message','seventh'),message('assistant_message','User:\nquoted text, not a new message')]).pairs,7);
 assert.equal(formatTranscript([message('assistant_message','intro'),message('user_message','first input'),message('user_message','correction'),message('assistant_message','reply')]).pairs,1);
});

test('copies the final answer of a turn, excluding commentary around tools and injected Codex dividers',()=>{
 const item=(type,text,messageId)=>({type,text,messageId,turnId:'t1',provider:'codex'});
 const result=formatTranscript([
  item('user_message','将保留问答数量改为可调参数。'),
  item('assistant_message','我会先查看代码。','progress-1'),
  item('tool_call','tool output is not conversation text'),
  item('assistant_message','\n\n---\n\n参数已新增，正在检查。','progress-2'),
  item('tool_call','typecheck passed'),
  item('assistant_message','\n\n---\n\n已实现并重新加载插件。\n\n---\n\n这是结论中的分隔线，应完整保留。','final'),
 ]);
 assert.equal(result.text,'User:\n将保留问答数量改为可调参数。\n\nAssistant:\n已实现并重新加载插件。\n\n---\n\n这是结论中的分隔线，应完整保留。');
 assert.equal(result.count,2);assert.equal(result.pairs,1);
});
test('current running turn contributes user input but no assistant progress or incomplete answer',()=>{
 const result=formatTranscript([
  {type:'user_message',text:'previous question',turnId:'done'},
  {type:'assistant_message',text:'previous progress',turnId:'done',messageId:'p'},
  {type:'assistant_message',text:'previous conclusion',turnId:'done',messageId:'f'},
  {type:'user_message',text:'new question',turnId:'active'},
  {type:'assistant_message',text:'working on new question',turnId:'active'},
 ],{status:'running',activeTurnId:'active'});
 assert.equal(result.text,'User:\nprevious question\n\nAssistant:\nprevious conclusion\n\nUser:\nnew question');assert.equal(result.pairs,1);
 const legacy=formatTranscript([message('user_message','new'),message('assistant_message','working')],{status:'running',activeTurnId:'not-in-old-records'});assert.equal(legacy.text,'User:\nnew');
});
test('keeps streamed chunks of the final message, including headings, whitespace and genuine Markdown rules',()=>{
 const result=formatTranscript([
  {type:'user_message',text:'question',turnId:'t'},
  {type:'assistant_message',text:'progress',messageId:'p',turnId:'t'},
  {type:'assistant_message',text:'  final begins\n',messageId:'f',turnId:'t'},
  {type:'notification',turnId:'t'},
  {type:'assistant_message',text:'\n---\n\nfinal continues  \n',messageId:'f',turnId:'t'},
 ]);
 assert.equal(result.messages[1].text,'  final begins\n\n---\n\nfinal continues  \n');
});
test('tool or error without a later answer does not turn prior progress into a conclusion',()=>{
 for(const type of ['tool_call','error']){
  const result=formatTranscript([message('user_message','question'),message('assistant_message','progress'),message(type,'failed or interrupted')]);
  assert.equal(result.text,'User:\nquestion');assert.equal(result.pairs,0);
 }
});
test('legacy messages without turn metadata keep only the last assistant message per exchange',()=>{
 const result=formatTranscript([message('user_message','one'),message('assistant_message','progress one'),message('assistant_message','final one'),message('user_message','two'),message('assistant_message','progress two'),message('assistant_message','final two')]);
 assert.equal(result.text,'User:\none\n\nAssistant:\nfinal one\n\nUser:\ntwo\n\nAssistant:\nfinal two');assert.equal(result.pairs,2);
});
test('turn boundaries survive pagination; a running tail is excluded without losing older conclusions',async()=>{
 const entry=(type,text,turnId,messageId)=>({item:{type,text,messageId},turnId,provider:'codex'});
 const agent={status:'running',activeTurn:{turnId:'active'}};
 const pages=[{...page([],{older:true,seq:20}),agent,entries:[entry('assistant_message','\n\n---\n\nconclusion','done','f'),entry('user_message','new question','active'),entry('assistant_message','new progress','active','p2')]},{...page([],{seq:1}),agent,entries:[entry('user_message','question','done'),entry('assistant_message','old progress','done','p1')]}];
 const result=await fetchTranscript({refetch:async()=>pages.shift()});
 assert.equal(result.text,'User:\nquestion\n\nAssistant:\nconclusion\n\nUser:\nnew question');assert.equal(result.pairs,1);
});
test('full-history callers can explicitly retain intermediate assistant messages',()=>{
 const result=formatTranscript([message('user_message','one'),message('assistant_message','progress'),message('assistant_message','final')],{assistantText:'all'});
 assert.equal(result.count,3);assert.ok(result.text.includes('progress'));
});

test('a completed page snapshot overrides an older running status observed before reading history',async()=>{
 const result=await fetchTranscript({refetch:async()=>({...page([]),agent:{status:'idle',activeTurn:null},entries:[{item:message('user_message','q'),turnId:'just-finished',provider:'codex'},{item:message('assistant_message','final'),turnId:'just-finished',provider:'codex'}]})},{status:'running',activeTurnId:'just-finished'});
 assert.equal(result.text,'User:\nq\n\nAssistant:\nfinal');
});

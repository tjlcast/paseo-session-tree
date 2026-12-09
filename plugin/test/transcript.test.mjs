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

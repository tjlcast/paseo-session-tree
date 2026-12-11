import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function setup({reduced=false}={}){
 const pending=[],cleanup=[],toast=[],states=[];let index=0;
 class Value{setValue(){}interpolate(value){return value;}}
 function animation(kind,duration){let callback;return {start(fn){callback=fn;if(duration===0)fn({finished:true});else pending.push({kind,complete:()=>{const cb=callback;callback=null;cb?.({finished:true});}});},stop(){const cb=callback;callback=null;cb?.({finished:false});}};}
 const react={useRef:value=>({current:value}),useState:value=>{const i=index++;return [value,next=>states.push({i,value:next})];},useEffect:fn=>cleanup.push(fn())};
 const native={AccessibilityInfo:{isReduceMotionEnabled:async()=>reduced,addEventListener:()=>({remove(){}})},Animated:{Value,timing:(_,options)=>animation('flight',options.duration),sequence:()=>animation('pulse',360)},Easing:{inOut:x=>x,out:x=>x,cubic:{},quad:{}}};
 const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../client/archive-motion.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,{exports,setTimeout,clearTimeout,console,require:name=>name==='react'?react:name==='react-native'?native:name==='react/jsx-runtime'?{jsx:()=>null,jsxs:()=>null}:{useToast:()=>({show:(text,options)=>toast.push({text,...options})})}});
 const motion=exports.useArchiveMotion({});const view=(x,y,width,height)=>({measureInWindow:fn=>fn(x,y,width,height)});
 motion.stageRef.current=view(10,20,500,800);motion.listRef.current=view(10,150,400,80);motion.cardRefs.current.set('draft',view(30,150,172,70));motion.archiveTabRef.current=view(130,100,110,40);
 return {motion,pending,toast,states,unmount:()=>cleanup.forEach(fn=>fn?.())};
}
async function until(predicate){for(let i=0;i<40;i++){if(predicate())return;await Promise.resolve();}throw Error('condition did not happen');}
test('confirmed archive result enters the list only when card arrives; then target tab receives feedback',async()=>{
 const s=setup();let commits=0;const done=s.motion.archive([{id:'draft',label:'idea'}],()=>commits++);
 await until(()=>s.pending.length===1);assert.equal(commits,0);assert.equal(s.toast.length,0);
 s.pending.shift().complete();await until(()=>s.pending.length===1);assert.equal(commits,1);assert.equal(s.toast[0].variant,'success');
 s.pending.shift().complete();await done;assert.equal(commits,1);s.unmount();
});
test('closing component during transfer still commits the persisted result once and stops visual feedback',async()=>{
 const s=setup();let commits=0;const done=s.motion.archive([{id:'draft',label:'idea'}],()=>commits++);
 await until(()=>s.pending.length===1);s.unmount();await done;assert.equal(commits,1);assert.equal(s.toast.length,0);
});
test('reduced motion skips the transfer and tab bounce but keeps archive result and batch count feedback',async()=>{
 const s=setup({reduced:true});await Promise.resolve();let commits=0;
 await s.motion.archive([{id:'draft',label:'one'},{id:'second',label:'two'}],()=>commits++);
 assert.equal(commits,1);assert.equal(s.pending.length,0);assert.match(s.toast[0].text,/2/);s.unmount();
});

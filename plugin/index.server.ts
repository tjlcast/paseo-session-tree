import type { PluginServerContext } from '@getpaseo/plugin/server';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { readLinks, writeLink } from './shared/lineage';
import { detect } from './server/auto-lineage';
const path='/Users/jialiangtang/Desktop/printer/paseo-session-tree/plugin/lineage-data.json';
type Edge={child:string;parent:string};
type Data=Record<string,Edge[]>;
let serial=Promise.resolve();
async function read():Promise<Data>{try {return JSON.parse(await readFile(path,'utf8')) as Data;} catch(e){if ((e as NodeJS.ErrnoException).code==='ENOENT') return {}; throw e;}}
export default function contribute(server:PluginServerContext){
 server.handle(readLinks,async ({workspaceId})=>{const manual=(await read())[workspaceId]||[]; let auto:Awaited<ReturnType<typeof detect>>=[]; try { auto=await detect(workspaceId); } catch(error) { console.error('[session-navigator] 自动识别失败',error); } return {edges:[...manual.map(e=>({...e,source:'manual' as const})),...auto.filter(e=>!manual.some(m=>m.child===e.child)).map(e=>({...e,source:'auto' as const}))]};});
 server.handle(writeLink,async ({workspaceId,child,parent},context)=>{
   let result:Edge[]=[];
   const work=serial.then(async()=>{
    const childSnapshot=await context.paseo.agents.ref(child).refresh();
    if(!childSnapshot || childSnapshot.agent.workspaceId!==workspaceId) throw new Error('子会话不在当前工作空间');
    if(parent){const p=await context.paseo.agents.ref(parent).refresh(); if(!p||p.agent.workspaceId!==workspaceId) throw new Error('父会话不在当前工作空间');}
    const data=await read(), edges=(data[workspaceId]||[]).filter(e=>e.child!==child);
    if(parent){let at:string|undefined=parent; const seen=new Set<string>(); while(at){if(at===child||seen.has(at)) throw new Error('关系会形成循环'); seen.add(at); at=edges.find(e=>e.child===at)?.parent;} edges.push({child,parent});}
    data[workspaceId]=edges; const temp=path+'.tmp'; await writeFile(temp,JSON.stringify(data,null,2),{mode:0o600}); await rename(temp,path); result=edges;
   }); serial=work.catch(()=>{}); await work; return {edges:result};
 });
 return ()=>{};
}

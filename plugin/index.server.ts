import {registerNaming} from './server/naming';
import {registerCompression} from './server/compression';
import {registerWorkspaceFavorites} from './server/workspaces';
import type { PluginServerContext, PluginHandlerContext } from '@getpaseo/plugin/server';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { readLinks, writeLink, moveNode } from './shared/lineage';
import { registerFork } from './server/fork';
import { registerTranscript } from './server/transcript';
import { registerDrafts } from './server/drafts';
import { registerReplies } from './server/replies';
import { detect } from './server/auto-lineage';
import { assertParent, reorder, type Edge } from './shared/tree';
const path='/Users/jialiangtang/Desktop/printer/paseo-session-tree/plugin/lineage-data.json';
type State={links:Array<{child:string;parent:string|null}>;order:string[]};
type Data=Record<string,State>;
let serial=Promise.resolve();
async function read():Promise<Data>{try{const raw=JSON.parse(await readFile(path,'utf8'));for(const key of Object.keys(raw))if(Array.isArray(raw[key]))raw[key]={links:raw[key],order:[]};return raw;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {};throw e;}}
async function merged(workspaceId:string,state:State){let auto:Edge[]=[];try{auto=await detect(workspaceId);}catch(e){console.error('[session-navigator] 自动识别失败',e);}return {edges:[...state.links.filter((e):e is {child:string;parent:string}=>e.parent!==null).map(e=>({...e,source:'manual' as const})),...auto.filter(e=>!state.links.some(m=>m.child===e.child)).map(e=>({...e,source:'auto' as const}))],order:state.order};}
async function validate(context:PluginHandlerContext,workspaceId:string,ids:string[]){for(const id of new Set(ids)){const result=await context.paseo.agents.ref(id).refresh();if(!result||result.agent.workspaceId!==workspaceId)throw new Error('会话已不可用或不在当前工作空间');}}
export default function contribute(server:PluginServerContext){
 registerWorkspaceFavorites(server);
 const stopDrafts=registerDrafts(server);
 registerReplies(server);
 registerTranscript(server);
 const stopCompression=registerCompression(server);
 const stopNaming=registerNaming(server);
 registerFork(server);
 server.handle(readLinks,async({workspaceId})=>merged(workspaceId,(await read())[workspaceId]||{links:[],order:[]}));
 async function save(input:{workspaceId:string;child:string;parent:string|null;before?:string|null;siblings?:string[]},context:PluginHandlerContext){
  let result:{edges:Edge[];order:string[]}={edges:[],order:[]};
  const work=serial.then(async()=>{const {workspaceId,child,parent}=input;await validate(context,workspaceId,[child,...(parent?[parent]:[]),...(input.siblings||[])]);const data=await read(),state=data[workspaceId]||{links:[],order:[]};const effective=await merged(workspaceId,state);assertParent(child,parent,effective.edges);
   if(input.before && !input.siblings?.includes(input.before))throw new Error('排序目标已改变，请重试');
   if(input.siblings){for(const id of input.siblings){if((effective.edges.find(e=>e.child===id)?.parent||null)!==parent)throw new Error('列表关系已改变，请刷新后重试');}}
   if(!input.siblings || (effective.edges.find(e=>e.child===child)?.parent||null)!==parent){state.links=state.links.filter(e=>e.child!==child);state.links.push({child,parent});}
   if(input.siblings){const order=[...new Set([...state.order,...input.siblings,child])];state.order=reorder(order,child,input.before??null);}
   data[workspaceId]=state;await writeFile(path+'.tmp',JSON.stringify(data,null,2),{mode:0o600});await rename(path+'.tmp',path);result=await merged(workspaceId,state);
  });serial=work.catch(()=>{});await work;return result;
 }
 server.handle(writeLink,save);server.handle(moveNode,save);return ()=>{stopNaming();stopCompression();stopDrafts();};
}

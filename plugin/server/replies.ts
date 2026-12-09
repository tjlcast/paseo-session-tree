import type { PluginServerContext, PluginHandlerContext } from '@getpaseo/plugin/server';
import { readFile,writeFile,rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { latestReply,readReply } from '../shared/replies';
const path='/Users/jialiangtang/Desktop/printer/paseo-session-tree/plugin/reply-read-state.json';
let serial=Promise.resolve();
async function load():Promise<Record<string,string>>{try{return JSON.parse(await readFile(path,'utf8'));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {};throw e;}}
async function mutate(work:(state:Record<string,string>)=>void){const p=serial.then(async()=>{const state=await load();work(state);await writeFile(path+'.tmp',JSON.stringify(state),{mode:0o600});await rename(path+'.tmp',path);});serial=p.catch(()=>{});return p;}
async function agent(context:PluginHandlerContext,workspaceId:string,id:string){const ref=context.paseo.agents.ref(id);const snapshot=await ref.refresh();if(!snapshot||snapshot.agent.workspaceId!==workspaceId)throw new Error('会话不在当前工作空间');return {ref,snapshot};}
export function lastText(items:ReadonlyArray<{type:string;text?:string;messageId?:string}>){for(let i=items.length-1;i>=0;i--){const item=items[i];if(item.type==='assistant_message'&&item.text?.trim()){const text=item.text.trim();return {text,version:createHash('sha256').update((item.messageId||'')+'\0'+text).digest('hex')};}}return {text:'',version:''};}
export function registerReplies(server:PluginServerContext){
 server.handle(latestReply,async({workspaceId,agentId},context)=>{const {ref}=await agent(context,workspaceId,agentId);const page=await ref.timeline.refetch({direction:'tail',limit:100});const reply=lastText(page.entries.map(e=>e.item));const key=workspaceId+':'+agentId;
 // Existing replies form the initial read baseline; later versions are unread.
 await mutate(state=>{if(state[key]===undefined)state[key]=reply.version;});const state=await load();return {...reply,unread:!!reply.version&&state[key]!==reply.version};
 });
 server.handle(readReply,async({workspaceId,agentId,version},context)=>{await agent(context,workspaceId,agentId);await mutate(state=>{state[workspaceId+':'+agentId]=version;});return {ok:true};});
}

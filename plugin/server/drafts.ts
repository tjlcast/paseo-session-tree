import type {PluginServerContext,PluginHandlerContext} from '@getpaseo/plugin/server';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {listDrafts,createDraft,saveDraft,deleteDraft,clearDrafts,type Draft} from '../shared/drafts';
const path='/Users/jialiangtang/Desktop/printer/paseo-session-tree/plugin/drafts-data.json';
export function checkRevision(drafts:Draft[],id:string,revision:number){const draft=drafts.find(d=>d.id===id);if(!draft)throw new Error('草稿已删除，请刷新列表');if(draft.revision!==revision)throw new Error('草稿已在其他窗口修改，请保留本地文字并重新打开草稿');return draft;}
export function registerDrafts(server:PluginServerContext){
 let serial=Promise.resolve();
 async function load():Promise<Record<string,Draft[]>>{try{return JSON.parse(await readFile(path,'utf8'));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {};throw e;}}
 async function validate(input:{workspaceId:string;agentId:string},context:PluginHandlerContext){const a=await context.paseo.agents.ref(input.agentId).refresh();if(!a||a.agent.workspaceId!==input.workspaceId)throw new Error('会话不在当前工作空间');}
 function mutate<T>(input:{workspaceId:string;agentId:string},context:PluginHandlerContext,change:(drafts:Draft[])=>T):Promise<T>{let result:T;const task=serial.then(async()=>{await validate(input,context);const data=await load(),key=input.workspaceId+':'+input.agentId,drafts=data[key]||[];result=change(drafts);data[key]=drafts;await writeFile(path+'.tmp',JSON.stringify(data),{mode:0o600});await rename(path+'.tmp',path);});serial=task.catch(()=>{});return task.then(()=>result!);}
 server.handle(listDrafts,async(input,context)=>{await validate(input,context);await serial;return {drafts:(await load())[input.workspaceId+':'+input.agentId]||[]};});
 server.handle(createDraft,(input,context)=>mutate(input,context,drafts=>{const d={id:randomUUID(),text:'',revision:1,updatedAt:new Date().toISOString()};drafts.unshift(d);return d;}));
 server.handle(saveDraft,(input,context)=>mutate(input,context,drafts=>{const d=checkRevision(drafts,input.id,input.revision);d.text=input.text;d.revision++;d.updatedAt=new Date().toISOString();return d;}));
 server.handle(clearDrafts,(input,context)=>mutate(input,context,drafts=>{if(drafts.length!==input.expected.length||new Set(input.expected.map(d=>d.id)).size!==drafts.length)throw new Error('草稿列表已变化，请重新打开后确认清空');for(const d of input.expected)checkRevision(drafts,d.id,d.revision);drafts.splice(0);return {ok:true};}));
 server.handle(deleteDraft,(input,context)=>mutate(input,context,drafts=>{checkRevision(drafts,input.id,input.revision);drafts.splice(drafts.findIndex(d=>d.id===input.id),1);return {ok:true};}));
}

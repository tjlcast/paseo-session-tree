import type {PluginServerContext,PluginHandlerContext} from '@getpaseo/plugin/server';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {listDrafts,createDraft,saveDraft,deleteDraft,clearDrafts,sendDraft,restoreDraft,type Draft} from '../shared/drafts';
const path='/Users/jialiangtang/Desktop/printer/paseo-session-tree/plugin/drafts-data.json';
export function composeDraft(draft:{text:string;prefix?:string;suffix?:string}){return [draft.prefix||'',draft.text,draft.suffix||''].filter(part=>part.trim().length>0).join('\n\n');}
export function checkRevision(drafts:Draft[],id:string,revision:number){const draft=drafts.find(d=>d.id===id);if(!draft)throw new Error('草稿已删除，请刷新列表');if(draft.revision!==revision)throw new Error('草稿已在其他窗口修改，请保留本地文字并重新打开草稿');return draft;}
export function registerDrafts(server:PluginServerContext){
 let serial=Promise.resolve();
 async function load():Promise<Record<string,Draft[]>>{try{return JSON.parse(await readFile(path,'utf8'));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {};throw e;}}
 async function validate(input:{workspaceId:string;agentId:string},context:PluginHandlerContext){const a=await context.paseo.agents.ref(input.agentId).refresh();if(!a||a.agent.workspaceId!==input.workspaceId)throw new Error('会话不在当前工作空间');}
 function mutate<T>(input:{workspaceId:string;agentId:string},context:PluginHandlerContext,change:(drafts:Draft[])=>T):Promise<T>{let result:T;const task=serial.then(async()=>{await validate(input,context);const data=await load(),key=input.workspaceId+':'+input.agentId,drafts=data[key]||[];result=change(drafts);data[key]=drafts;await writeFile(path+'.tmp',JSON.stringify(data),{mode:0o600});await rename(path+'.tmp',path);});serial=task.catch(()=>{});return task.then(()=>result!);}
 server.handle(listDrafts,async(input,context)=>{await validate(input,context);await serial;return {drafts:(await load())[input.workspaceId+':'+input.agentId]||[]};});
 server.handle(createDraft,(input,context)=>mutate(input,context,drafts=>{const d={id:randomUUID(),text:'',revision:1,updatedAt:new Date().toISOString()};drafts.unshift(d);return d;}));
 server.handle(saveDraft,(input,context)=>mutate(input,context,drafts=>{const d=checkRevision(drafts,input.id,input.revision);if(d.delivery==='sending')throw new Error('草稿正在发送，请稍后操作');d.delivery='draft';delete d.sentAt;d.text=input.text;if(input.prefix!==undefined)d.prefix=input.prefix;if(input.suffix!==undefined)d.suffix=input.suffix;d.revision++;d.updatedAt=new Date().toISOString();return d;}));
 server.handle(sendDraft,async(input,context)=>{
  const ref=context.paseo.agents.ref(input.agentId);const snapshot=await ref.refresh();if(!snapshot||snapshot.agent.workspaceId!==input.workspaceId||snapshot.agent.archivedAt)throw new Error('会话不可用');if(snapshot.agent.status==='running'||snapshot.agent.status==='initializing')throw new Error('会话正在运行，请等待完成后发送');
  const pending=await mutate(input,context,drafts=>{const d=checkRevision(drafts,input.id,input.revision);if(d.delivery==='sending'||d.delivery==='uncertain')throw new Error('发送结果待核对，请先查看目标会话');if(!d.text.trim())throw new Error('草稿内容不能为空');d.delivery='sending';d.revision++;return {...d};});
  try{await ref.send(composeDraft(pending));}catch{await mutate(input,context,drafts=>{const d=checkRevision(drafts,input.id,pending.revision);d.delivery='uncertain';d.revision++;return d;});throw new Error('发送结果未确认，请先查看目标会话，避免重复发送');}
  return mutate(input,context,drafts=>{const d=checkRevision(drafts,input.id,pending.revision);d.delivery='sent';d.sentAt=new Date().toISOString();d.updatedAt=d.sentAt;d.sendCount=(d.sendCount||0)+1;if(input.archive)d.archivedAt=d.sentAt;d.revision++;return d;});
 });
 server.handle(restoreDraft,(input,context)=>mutate(input,context,drafts=>{const d=checkRevision(drafts,input.id,input.revision);if(d.delivery==='sending')throw new Error('正在发送，请稍后恢复');delete d.archivedAt;d.revision++;d.updatedAt=new Date().toISOString();return d;}));
 server.handle(clearDrafts,(input,context)=>mutate(input,context,drafts=>{const target=drafts.filter(d=>!!d.archivedAt===!!input.archived);if(target.length!==input.expected.length||new Set(input.expected.map(d=>d.id)).size!==target.length)throw new Error('草稿列表已变化，请重新打开后确认清空');for(const d of input.expected){const found=checkRevision(target,d.id,d.revision);if(found.delivery==='sending')throw new Error('有草稿正在发送，请稍后清空');}const ids=new Set(target.map(d=>d.id));for(let i=drafts.length-1;i>=0;i--)if(ids.has(drafts[i].id))drafts.splice(i,1);return {ok:true};}));
 server.handle(deleteDraft,(input,context)=>mutate(input,context,drafts=>{if(checkRevision(drafts,input.id,input.revision).delivery==='sending')throw new Error('草稿正在发送，请稍后删除');drafts.splice(drafts.findIndex(d=>d.id===input.id),1);return {ok:true};}));
}

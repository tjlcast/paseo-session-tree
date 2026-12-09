import type {PluginServerContext} from '@getpaseo/plugin/server';
import {forkMessage} from '../shared/fork';
import {fetchTranscript} from './transcript';
export function registerFork(server:PluginServerContext){
 server.handle(forkMessage,async(input,context)=>{
  if(!input.text.trim())throw new Error('请输入新会话的消息');
  const ref=context.paseo.agents.ref(input.agentId),snapshot=await ref.refresh();
  if(!snapshot||snapshot.agent.workspaceId!==input.workspaceId||snapshot.agent.archivedAt)throw new Error('来源会话不可用');
  const a=snapshot.agent,history=await fetchTranscript(ref.timeline,{assistantText:'all'});
  const attachment={type:'text' as const,mimeType:'text/plain' as const,contextKind:'chat_history' as const,title:'Chat history',text:`<chat-history-summary>\nChat history from a previous Paseo agent.\nSource agent: ${a.title||a.id}\nSource directory: ${a.cwd}\n\n${history.text}\n</chat-history-summary>`};
  const created=await context.paseo.workspaces.ref(input.workspaceId).agents.create({idempotencyKey:input.requestKey,title:`Fork: ${a.title||a.id}`.slice(0,120),config:{provider:a.model?`${a.provider}/${a.model}`:a.provider,modeId:a.currentModeId||undefined,thinkingOptionId:a.thinkingOptionId||undefined},prompt:input.text,attachments:history.count?[attachment]:[],metadata:{'session-navigator.fork':{parentId:a.id,createdAt:new Date().toISOString()}}});
  return {agentId:created.id};
 });
}

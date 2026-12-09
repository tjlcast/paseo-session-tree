import type { PluginServerContext } from '@getpaseo/plugin/server';
import type { PaseoAgentTimelineHandle } from '@getpaseo/client';
import { transcript } from '../shared/transcript';
import {partitionTranscript,formatMessages,type TranscriptMessage} from '../shared/transcript-parts';
type Item={type:string;text?:string};
export function formatTranscript(items:ReadonlyArray<Item>){
 const messages:TranscriptMessage[]=items.filter(i=>(i.type==='user_message'||i.type==='assistant_message')&&i.text?.trim()).map(i=>({role:i.type==='user_message'?'user':'assistant',text:i.text!}));
 return {messages,text:formatMessages(messages),count:messages.length,...partitionTranscript(messages)};
}
export async function fetchTranscript(timeline:Pick<PaseoAgentTimelineHandle,'refetch'>){
 let page=await timeline.refetch({direction:'tail',limit:250});const epoch=page.epoch;const chunks:Item[][]=[];
 for(;;){if(page.error||page.staleCursor||page.gap||page.epoch!==epoch)throw new Error('会话历史发生变化或读取不完整，请重新复制');chunks.unshift(page.entries.map(e=>e.item));if(!page.hasOlder)break;
  const cursor=page.startCursor;if(!cursor)throw new Error('缺少历史游标，无法复制完整对话');
  const next=await timeline.refetch({direction:'before',cursor,limit:250});if(next.hasOlder&&(!next.startCursor||next.startCursor.seq>=cursor.seq))throw new Error('历史读取未前进，请重试');page=next;
 }
 return formatTranscript(chunks.flat());
}
export function registerTranscript(server:PluginServerContext){server.handle(transcript,async({workspaceId,agentId},context)=>{const ref=context.paseo.agents.ref(agentId);const snapshot=await ref.refresh();if(!snapshot||snapshot.agent.workspaceId!==workspaceId)throw new Error('会话不在当前工作空间');return fetchTranscript(ref.timeline);});}

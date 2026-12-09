import type {PluginServerContext} from '@getpaseo/plugin/server';
import type {PaseoAgentTimelineHandle} from '@getpaseo/client';
import {transcript} from '../shared/transcript';
import {partitionTranscript,formatMessages,type TranscriptMessage} from '../shared/transcript-parts';
type Item={type:string;text?:string;messageId?:string;turnId?:string;provider?:string};
type Options={assistantText?:'final'|'all';status?:string;activeTurnId?:string};
type Candidate={index:number;text:string;messageId?:string;provider?:string;earlierAssistant:boolean};
/** Public timeline items have no final/commentary channel; use turn and message boundaries. */
export function finalMessages(items:readonly Item[],options:Options={}):TranscriptMessage[]{
 const users:Array<{index:number;message:TranscriptMessage}>=[],turns=new Map<string,{candidate?:Candidate;seenAssistant:boolean}>();
 let legacy=0,legacyHasActivity=false,lastKey='';
 for(let index=0;index<items.length;index++){
  const item=items[index];
  if(!item.turnId&&item.type==='user_message'&&legacyHasActivity){legacy++;legacyHasActivity=false;}
  const key=item.turnId?`turn:${item.turnId}`:`legacy:${legacy}`;
  let turn=turns.get(key);if(!turn){turn={seenAssistant:false};turns.set(key,turn);}
  if(item.type==='user_message'){
   lastKey=key;
   if(item.text?.trim())users.push({index,message:{role:'user',text:item.text}});
  }else if(item.type==='assistant_message'&&item.text?.trim()){
   lastKey=key;legacyHasActivity=true;
   const previous=turn.candidate;
   if(previous&&item.messageId&&previous.messageId===item.messageId){previous.text+=item.text;previous.index=index;}
   else turn.candidate={index,text:item.text,messageId:item.messageId,provider:item.provider,earlierAssistant:turn.seenAssistant};
   turn.seenAssistant=true;
  }else if(item.type==='tool_call'||item.type==='error'){
   // A progress message followed by a tool call is not a final answer.
   lastKey=key;legacyHasActivity=true;turn.candidate=undefined;
  }
 }
 const busy=options.status==='running'||options.status==='initializing';
 const finals:Array<{index:number;message:TranscriptMessage}>=[];
 for(const [key,turn]of turns){
  const candidate=turn.candidate;if(!candidate)continue;
  if(options.activeTurnId&&key===`turn:${options.activeTurnId}`||busy&&key===lastKey&&(!options.activeTurnId||key.startsWith('legacy:')))continue;
  // Codex injects this prefix at a new assistant message boundary, independently of its content.
  const text=candidate.provider==='codex'&&candidate.earlierAssistant&&candidate.text.startsWith('\n\n---\n\n')?candidate.text.slice(7):candidate.text;
  if(text.trim())finals.push({index:candidate.index,message:{role:'assistant',text}});
 }
 return [...users,...finals].sort((a,b)=>a.index-b.index).map(row=>row.message);
}
export function formatTranscript(items:readonly Item[],options:Options={}){
 const messages:TranscriptMessage[]=options.assistantText==='all'?items.filter(i=>(i.type==='user_message'||i.type==='assistant_message')&&i.text?.trim()).map(i=>({role:i.type==='user_message'?'user':'assistant',text:i.text!})):finalMessages(items,options);
 return {messages,text:formatMessages(messages),count:messages.length,...partitionTranscript(messages)};
}
export async function fetchTranscript(timeline:Pick<PaseoAgentTimelineHandle,'refetch'>,options:Options={}){
 let page=await timeline.refetch({direction:'tail',limit:250,projection:'projected'});
 const epoch=page.epoch,snapshot=page.agent,chunks:Item[][]=[];
 for(;;){
  if(page.error||page.staleCursor||page.gap||page.epoch!==epoch)throw new Error('会话历史发生变化或读取不完整，请重新复制');
  chunks.unshift(page.entries.map(e=>({...e.item,turnId:e.turnId,provider:e.provider})));
  if(!page.hasOlder)break;
  const cursor=page.startCursor;if(!cursor)throw new Error('缺少历史游标，无法复制完整对话');
  const next=await timeline.refetch({direction:'before',cursor,limit:250,projection:'projected'});if(next.hasOlder&&(!next.startCursor||next.startCursor.seq>=cursor.seq))throw new Error('历史读取未前进，请重试');page=next;
 }
 return formatTranscript(chunks.flat(),{...options,status:snapshot?.status??options.status,activeTurnId:snapshot?snapshot.activeTurn?.turnId:options.activeTurnId});
}
export function registerTranscript(server:PluginServerContext){server.handle(transcript,async({workspaceId,agentId},context)=>{
 const ref=context.paseo.agents.ref(agentId),snapshot=await ref.refresh();
 if(!snapshot||snapshot.agent.workspaceId!==workspaceId)throw new Error('会话不在当前工作空间');
 return fetchTranscript(ref.timeline,{status:snapshot.agent.status,activeTurnId:snapshot.agent.activeTurn?.turnId});
});}

import {WorkspacePicker} from './workspaces';
import type {ReactNode} from 'react';
import {ForkAction} from './fork-action';
import type { PluginAgentPanelProps } from '@getpaseo/plugin/client';
import { useAgent, useAgents, usePaseo, useRpc } from '@getpaseo/plugin/client';
import type { PluginAgentSnapshot } from '@getpaseo/plugin';
type AgentRef = ReturnType<typeof useAgents>[number] extends infer T ? Extract<T, { kind: 'agent' }> : never;
import { ScrollView } from '@getpaseo/plugin/client/ui';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { attachOutsidePress } from './web';
import {forkMessage,forkRequestKey} from '../shared/fork';
import { SessionTree } from './tree';
import { readLinks, writeLink, moveNode } from '../shared/lineage';
import { Pressable, Text, TextInput, View, Platform } from 'react-native';

type Colors = PluginAgentPanelProps['theme']['colors'];
const title = (a: Pick<PluginAgentSnapshot,'title'|'id'>) => a.title || a.id;
function PickRow({agentRef, colors, onSelect}: {agentRef:AgentRef; colors:Colors; onSelect:(id:string)=>void}) {
  const a=useAgent(agentRef,x=>({id:x.id,title:x.title}));
  return a?<Pressable accessibilityRole="button" onPress={()=>onSelect(a.id)} style={{padding:8}}><Text style={{color:colors.accent}}>{title(a)}</Text></Pressable>:null;
}
function ChildRow({agentRef, parentId, colors, onSelect}: {agentRef:AgentRef; parentId:string; colors:Colors; onSelect:(id:string)=>void}) {
  const a=useAgent(agentRef,x=>({id:x.id,title:x.title,parentAgentId:x.parentAgentId}));
  if(!a || a.parentAgentId!==parentId) return null;
  return <Pressable accessibilityRole="button" onPress={()=>onSelect(a.id)} style={{paddingVertical:4}}><Text style={{color:colors.accent}}>↳ {title(a)}</Text></Pressable>;
}
export function Panel(props:PluginAgentPanelProps){
 const [workspace,setWorkspace]=useState(props.workspaceId);
 useEffect(()=>setWorkspace(props.workspaceId),[props.workspaceId,props.host.id]);
 return <WorkspacePanel {...props} workspaceId={workspace} currentWorkspaceId={props.workspaceId} onLocateCurrent={()=>setWorkspace(props.workspaceId)} workspacePicker={disabled=><WorkspacePicker hostId={props.host.id} currentId={props.workspaceId} selectedId={workspace} onSelect={setWorkspace} colors={props.theme.colors} disabled={disabled}/>}/>;
}
function WorkspacePanel({params,host,theme,navigation,workspaceId,currentWorkspaceId,onLocateCurrent,workspacePicker}:PluginAgentPanelProps&{currentWorkspaceId:string;onLocateCurrent:()=>void;workspacePicker:(disabled:boolean)=>ReactNode}) {
  const c=theme.colors, paseo=usePaseo();
  const fork=useRpc(forkMessage),read=useRpc(readLinks), write=useRpc(writeLink), move=useRpc(moveNode), qc=useQueryClient();
  const [moving,setMoving]=useState(false);
  const [detailsExpanded,setDetailsExpanded]=useState(false);
  const detailsRef=useRef<View>(null);
  const links=useQuery({queryKey:['session-links',host.id,workspaceId],queryFn:()=>read({workspaceId}),refetchInterval:30000});
  const [picking,setPicking]=useState(false);
  const edges=links.data?.edges || [];
  async function setParent(parent:string|null){try{await write({workspaceId,child:selected,parent}); await qc.invalidateQueries({queryKey:['session-links',host.id,workspaceId]}); setPicking(false);setNotice(parent?'已保存手动关联':'已移除关联');}catch(e){setNotice(`保存失败：${e instanceof Error?e.message:String(e)}`)}}
  const refs=useAgents({where:a=>a.hostId===host.id && a.workspaceId===workspaceId && !a.background,orderBy:['lastActivityAt','desc']});
  const [selected,setSelected]=useState(workspaceId===currentWorkspaceId?params.agentId:''), [query,setQuery]=useState(''), [drafts,setDrafts]=useState<Record<string,string>>({}), [busy,setBusy]=useState(false), [notice,setNotice]=useState('');
  useEffect(()=>{setSelected(workspaceId===currentWorkspaceId?params.agentId:'');setQuery('');setPicking(false);setNotice('');setDetailsExpanded(false);},[params.agentId,host.id,workspaceId,currentWorkspaceId]);
  const current=useAgent(params.agentId,a=>({id:a.id,title:a.title}));
  const selectedRef=refs.find(r=>r.id===selected);
  const selectedSnapshot=useAgent(selectedRef || selected,a=>({id:a.id,title:a.title,status:a.status,parentAgentId:a.parentAgentId,workspaceId:a.workspaceId}));
  const selectedAgent=selectedSnapshot?.workspaceId===workspaceId?selectedSnapshot:null;
  useEffect(()=>{if(!detailsExpanded)return;return attachOutsidePress(detailsRef.current,()=>setDetailsExpanded(false));},[detailsExpanded,selectedAgent?.id]);
  const forkEdge=edges.find(e=>e.child===selected);
  const forkParent=useAgent(forkEdge?.parent || '',a=>({id:a.id,title:a.title}));
  const parent=useAgent(selectedAgent?.parentAgentId || '',a=>({id:a.id,title:a.title,workspaceId:a.workspaceId}));
  const visibleParent=parent?.workspaceId===workspaceId ? parent : null;
  useEffect(()=>{setPicking(false);},[selected,workspaceId,host.id]);
  const draft=drafts[selected]||'';
  const button=(label:string, action:()=>void, disabled=false)=><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={action} style={{paddingVertical:8,paddingHorizontal:10,backgroundColor:c.surface2,borderRadius:6,opacity:disabled?.5:1}}><Text style={{color:c.foreground}}>{label}</Text></Pressable>;
  const forkAttempt=useRef<{text:string;agentId:string;key:string}|null>(null);
  async function branch(){if(busy||!draft.trim()||!selectedAgent)return;const target=selectedAgent.id,text=draft;if(forkAttempt.current?.text!==text||forkAttempt.current?.agentId!==target)forkAttempt.current={text,agentId:target,key:forkRequestKey()};setBusy(true);setNotice('');try{const result=await fork({workspaceId,agentId:target,text,requestKey:forkAttempt.current!.key});forkAttempt.current=null;setDrafts(old=>({...old,[target]:''}));await qc.invalidateQueries({queryKey:['session-links',host.id,workspaceId]});navigation?.openAgent({agentId:result.agentId,serverId:host.id});setNotice('已创建分叉会话');}catch(e){setNotice(`分叉未确认：${e instanceof Error?e.message:String(e)}。请检查会话列表后再重试。`);}finally{setBusy(false);}}
  async function send(){
    if(!selectedAgent || busy || !draft.trim() || selectedAgent.status==='running') return;
    const target=selectedAgent.id, text=draft; setBusy(true); setNotice('');
    try { const ref=paseo.agents.ref(target); const fresh=await ref.refresh(); if(!fresh || fresh.agent.workspaceId!==workspaceId || fresh.agent.archivedAt || fresh.agent.status==='running') throw new Error('会话不可用、已归档或正在运行'); await ref.send(text); setDrafts(old=>old[target]===text?{...old,[target]:''}:old); setNotice('消息已交给 Paseo。'); }
    catch(e){setNotice(`发送未确认：${e instanceof Error?e.message:String(e)}。请先打开会话核对，避免重复发送。`);} finally {setBusy(false);}
  }
  return <View onTouchStart={()=>{if(Platform.OS!=='web')setDetailsExpanded(false);}} style={{flex:1,backgroundColor:c.surface0,padding:12,gap:8}}>
    <Text style={{color:c.foreground,fontSize:17,fontWeight:'700'}}>会话导航</Text>
    <Text style={{color:c.foregroundMuted}}>当前：{current?title(current):params.agentId}</Text>
    <Text style={{color:c.foregroundMuted,fontSize:12}}>自动识别基于原生历史摘要及消息匹配；存在歧义时不关联。</Text>
    {workspacePicker(busy||moving)}
    <TextInput accessibilityLabel="搜索会话" placeholder="搜索名称或 ID" placeholderTextColor={c.foregroundMuted} value={query} onChangeText={setQuery} style={{color:c.foreground,borderColor:c.border,borderWidth:1,borderRadius:6,padding:8}} />
    <SessionTree onOpen={navigation?id=>navigation.openAgent({agentId:id,serverId:host.id}):undefined} hostId={host.id} workspaceId={workspaceId} key={`${host.id}:${workspaceId}`} refs={refs} edges={edges} order={links.data?.order||[]} query={query} current={params.agentId} selected={selected} colors={c} onSelect={id=>{setSelected(id);setNotice('');setDetailsExpanded(true);}} disabled={moving||links.isLoading||!!query} onMove={async input=>{setMoving(true);try{const result=await move({workspaceId,...input});qc.setQueryData(['session-links',host.id,workspaceId],result);setNotice('已保存排序和分叉来源');}catch(e){setNotice(`拖动未保存：${e instanceof Error?e.message:String(e)}`);}finally{setMoving(false);}}} />
    {selectedAgent ? <View ref={detailsRef} collapsable={false} onTouchStart={event=>{if(Platform.OS!=='web')event.stopPropagation();}} style={{borderTopWidth:1,borderColor:c.border,paddingTop:8,flexShrink:1,maxHeight:'50%'}}>
      <Pressable accessibilityRole="button" accessibilityLabel={detailsExpanded?'折叠会话详情与消息':'展开会话详情与消息'} accessibilityState={{expanded:detailsExpanded}} onPress={()=>setDetailsExpanded(value=>!value)} style={{paddingVertical:7,gap:4}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:6}}><Text style={{color:c.foreground,fontWeight:'600',flex:1}}>{detailsExpanded?'▾':'▸'} 会话详情与消息</Text><Text style={{color:c.foregroundMuted,fontSize:12}}>{busy?'发送中…':!detailsExpanded&&draft.trim()?'有草稿':detailsExpanded?'收起':'展开'}</Text></View>
        <Text style={{color:c.foregroundMuted,fontSize:12}} numberOfLines={1}>已选择：{title(selectedAgent)}</Text>
        {!detailsExpanded&&notice?<Text style={{color:c.foregroundMuted,fontSize:12}} numberOfLines={2}>{notice}</Text>:null}
      </Pressable>
      {detailsExpanded?<ScrollView style={{flexShrink:1}} contentContainerStyle={{gap:6,paddingBottom:4}} keyboardShouldPersistTaps="handled"><Text style={{color:c.foregroundMuted,fontSize:12}}>ID：{selectedAgent.id}{'\n'}分叉来源：{forkParent ? title(forkParent) : (forkEdge?.parent || '未知')} {edges.find(e=>e.child===selected)?.source==='auto'?'（自动匹配）':edges.find(e=>e.child===selected)?'（手动确认）':''}{'\n'}父代理：{selectedAgent.parentAgentId ? (visibleParent?title(visibleParent):'不在当前 workspace') : '无已记录的父代理'}</Text><Text style={{color:c.foregroundMuted,fontSize:12}}>分叉子会话：</Text>{edges.filter(e=>e.parent===selected).map(e=>{const ref=refs.find(r=>r.id===e.child);return ref?<PickRow key={e.child} agentRef={ref} colors={c} onSelect={setSelected}/>:<Text key={e.child} style={{color:c.foregroundMuted}}>会话不可用：{e.child}</Text>})}<View style={{flexDirection:'row',gap:8}}>{button('设置分叉来源',()=>setPicking(!picking))}{edges.some(e=>e.child===selected && e.source==='manual')?button('移除手动来源',()=>void setParent(null)):null}{edges.find(e=>e.child===selected && refs.some(r=>r.id===e.parent))?button('选择来源',()=>setSelected(edges.find(e=>e.child===selected)!.parent)):null}</View>{picking?<ScrollView style={{maxHeight:160}}><Text style={{color:c.foregroundMuted}}>选择所选会话的来源：</Text>{refs.filter(r=>r.id!==selected).map(r=><PickRow key={r.key} agentRef={r} colors={c} onSelect={id=>void setParent(id)}/>)}</ScrollView>:null}{links.error?<Text style={{color:c.foregroundMuted}}>读取关系失败：{String(links.error)}</Text>:null}<Text style={{color:c.foregroundMuted,fontSize:12}}>子代理（非原生分叉）：</Text>{refs.map(ref=><ChildRow key={ref.key} agentRef={ref} parentId={selectedAgent.id} colors={c} onSelect={setSelected}/>)}<View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>{button('打开所选会话',()=>navigation?.openAgent({agentId:selectedAgent.id,serverId:host.id}),!navigation)}{visibleParent?button('选择父代理',()=>setSelected(visibleParent.id)):null}{button('定位当前',()=>{onLocateCurrent();setQuery('');setSelected(params.agentId);})}</View><TextInput accessibilityLabel="消息内容" multiline placeholder={`发送至：${title(selectedAgent)}`} placeholderTextColor={c.foregroundMuted} value={draft} onChangeText={text=>setDrafts(old=>({...old,[selected]:text}))} style={{color:c.foreground,borderColor:c.border,borderWidth:1,borderRadius:6,padding:8,minHeight:55}} />{button(busy?'发送中…':`发送至：${title(selectedAgent)}`,()=>void send(),busy||!draft.trim()||selectedAgent.status==='running')}<ForkAction colors={c} onPress={()=>void branch()} disabled={!draft.trim()} busy={busy}/>{selectedAgent.status==='running'?<Text style={{color:c.foregroundMuted}}>会话正在运行，请等待完成后发送。</Text>:null}{notice?<Text style={{color:c.foregroundMuted}}>{notice}</Text>:null}</ScrollView>:null}</View>:<Text style={{color:c.foregroundMuted}}>{selected?'所选会话不可用。':'点击会话节点查看详情与消息。'}</Text>}
  </View>;
}

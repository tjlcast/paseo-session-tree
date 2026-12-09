import type { PluginAgentPanelProps } from '@getpaseo/plugin/client';
import { useAgent, useAgents } from '@getpaseo/plugin/client';
import { ScrollView } from '@getpaseo/plugin/client/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View, Pressable, Platform } from 'react-native';
import { ReplyPreview } from './reply-preview';
import { attachDesktopDrag } from './web';
import { flatten, type Edge, type Node } from '../shared/tree';
type AgentRef=Extract<ReturnType<typeof useAgents>[number],{kind:'agent'}>;
type Drop={target:string|null;zone:'before'|'inside'|'after'};
type Move={child:string;parent:string|null;before:string|null;siblings:string[]};
function DragHandle({label,disabled,color,onStart,onMove,onEnd,onCancel}:{label:string;disabled:boolean;color:string;onStart:(x:number,y:number)=>void;onMove:(x:number,y:number)=>void;onEnd:()=>void;onCancel:()=>void}){
 const ref=useRef<View>(null);const latest=useRef({onStart,onMove,onEnd,onCancel});latest.current={onStart,onMove,onEnd,onCancel};
 useEffect(()=>{if(disabled||Platform.OS!=='web')return;return attachDesktopDrag(ref.current,{start:(x,y)=>latest.current.onStart(x,y),move:(x,y)=>latest.current.onMove(x,y),end:()=>latest.current.onEnd(),cancel:()=>latest.current.onCancel()});},[disabled]);
 return <View ref={ref} collapsable={false} accessibilityLabel={label} accessibilityRole="button" onStartShouldSetResponder={()=>!disabled&&Platform.OS!=='web'} onResponderGrant={e=>onStart(e.nativeEvent.pageX,e.nativeEvent.pageY)} onResponderMove={e=>onMove(e.nativeEvent.pageX,e.nativeEvent.pageY)} onResponderRelease={onEnd} onResponderTerminate={onCancel} onResponderTerminationRequest={()=>false} style={{width:34,justifyContent:'center',alignItems:'center'}}><Text selectable={false} style={{color,fontSize:23}}>⠿</Text></View>;
}
function Observe({agentRef,report}:{agentRef:AgentRef;report:(n:Node)=>void}){const a=useAgent(agentRef,x=>({id:x.id,title:x.title||x.id,status:x.status}));useEffect(()=>{if(a)report(a);},[a?.id,a?.title,a?.status,report]);return null;}
export function SessionTree({refs,edges,order,query,current,selected,colors,onSelect,onMove,disabled,hostId,workspaceId,onOpen}:{refs:readonly AgentRef[];edges:Edge[];order:string[];query:string;current:string;selected:string;colors:PluginAgentPanelProps['theme']['colors'];onSelect:(id:string)=>void;onMove:(move:Move)=>Promise<void>;disabled:boolean;hostId:string;workspaceId:string;onOpen?:(id:string)=>void}){
 const [nodes,setNodes]=useState<Record<string,Node>>({});const report=useCallback((n:Node)=>setNodes(old=>{const p=old[n.id];return p?.title===n.title&&p.status===n.status?old:{...old,[n.id]:n};}),[]);
 const rows=flatten(refs.flatMap(r=>nodes[r.id]?[nodes[r.id]]:[]),edges,order,query);
 const views=useRef(new Map<string,View>()),bounds=useRef(new Map<string,{x:number;y:number;width:number;height:number}>());const root=useRef<View>(null);
 const [drag,setDrag]=useState<string|null>(null),[drop,setDrop]=useState<Drop|null>(null);
 const active=useRef<string|null>(null),candidate=useRef<Drop|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),start=useRef({x:0,y:0});
 const clear=()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;active.current=null;candidate.current=null;setDrag(null);setDrop(null);};
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 useEffect(()=>{clear();},[refs.map(r=>r.key).join('|')]);
 function begin(id:string,x:number,y:number){if(disabled)return;clear();start.current={x,y};timer.current=setTimeout(()=>{active.current=id;setDrag(id);bounds.current.clear();for(const [key,view] of views.current)view.measureInWindow((x,y,width,height)=>bounds.current.set(key,{x,y,width,height}));root.current?.measureInWindow((x,y,width,height)=>bounds.current.set('__root__',{x,y,width,height}));},350);}
 function move(x:number,y:number){if(!active.current){if(Math.abs(y-start.current.y)+Math.abs(x-start.current.x)>10)clear();return;}let target:Drop|null=null;for(const [id,b]of bounds.current){if(x>=b.x&&x<=b.x+b.width&&y>=b.y&&y<=b.y+b.height){target=id==='__root__'?{target:null,zone:'inside'}:{target:id,zone:(y-b.y)/b.height<.25?'before':(y-b.y)/b.height>.75?'after':'inside'};break;}}candidate.current=target;setDrop(target);}
 function finish(){const child=active.current,d=candidate.current;clear();if(!child||!d||child===d.target)return;
  const row=rows.find(r=>r.node.id===d.target);const parent=d.target===null?null:d.zone==='inside'?d.target:row?.parent??null;
  const siblings=rows.filter(r=>r.parent===parent&&r.node.id!==child).map(r=>r.node.id);
  const before=d.zone==='before'?d.target:d.zone==='after'?siblings[siblings.indexOf(d.target!)+1]??null:null;
  void onMove({child,parent,before,siblings});
 }
 return <View style={{flex:1,gap:5}}>
  {refs.map(r=><Observe key={r.key} agentRef={r} report={report}/>)}
  <Text style={{color:colors.foregroundMuted,fontSize:11}}>{drag?'正在拖动：移到目标上松开。':query?'清空搜索后可拖动排序和设置来源。':'长按 ⠿ 拖动；上下边缘调整位置，中间设为子会话。'}</Text>
  <View ref={root} style={{padding:7,borderWidth:1,borderStyle:'dashed',borderColor:drop?.target===null?colors.accent:colors.border}}><Text style={{color:colors.foregroundMuted,fontSize:12}}>拖到这里设为根会话</Text></View>
  <ScrollView style={{flex:1}} scrollEnabled={!drag} keyboardShouldPersistTaps="handled">
   {rows.map(({node,depth,parent})=>{const over=drop?.target===node.id;return <View key={node.id} ref={v=>{if(v)views.current.set(node.id,v);else views.current.delete(node.id);}} style={{marginLeft:Math.min(depth,10)*16,marginBottom:5,borderRadius:7,borderWidth:1,borderColor:over?colors.accent:node.id===selected?colors.accent:colors.border,borderTopWidth:over&&drop.zone==='before'?4:1,borderBottomWidth:over&&drop.zone==='after'?4:1,backgroundColor:over&&drop.zone==='inside'?colors.surface2:undefined,opacity:drag===node.id?.45:1,flexDirection:'row'}}>
    <DragHandle label={`长按拖动 ${node.title}`} disabled={disabled} color={colors.foregroundMuted} onStart={(x,y)=>begin(node.id,x,y)} onMove={move} onEnd={finish} onCancel={clear}/>

    <ReplyPreview onNavigate={onOpen} onOpen={onOpen?()=>onOpen(node.id):undefined} id={node.id} title={node.title} current={node.id===current} hostId={hostId} workspaceId={workspaceId} colors={colors} onSelect={()=>onSelect(node.id)} detail={`${node.status} · ${node.id.slice(0,8)}
分叉来源：${parent?(nodes[parent]?.title||parent):'未记录'}${parent?(edges.find(e=>e.child===node.id)?.source==='auto'?'（自动）':'（手动）'):''}`}/>

   </View>;})}
  </ScrollView>
 </View>;
}

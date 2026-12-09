import { useAgent,useRpc,type PluginAgentPanelProps } from '@getpaseo/plugin/client';
import { ScrollView } from '@getpaseo/plugin/client/ui';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Text,View,Pressable } from 'react-native';
import { latestReply,readReply } from '../shared/replies';
export function ReplyPreview({id,title,current,hostId,workspaceId,colors,detail,onSelect}:{id:string;title:string;current:boolean;hostId:string;workspaceId:string;colors:PluginAgentPanelProps['theme']['colors'];detail:string;onSelect:()=>void}){
 const get=useRpc(latestReply),read=useRpc(readReply),qc=useQueryClient();const [expanded,setExpanded]=useState(false),[error,setError]=useState('');
 const status=useAgent(id,a=>({status:a.status,activity:a.lastActivityAt}));
 const key=['latest-reply',hostId,workspaceId,id,status?.status,status?.activity];
 const reply=useQuery({queryKey:key,queryFn:()=>get({workspaceId,agentId:id}),enabled:status?.status!=='running',refetchInterval:15000,placeholderData:previous=>previous});
 async function mark(){const version=reply.data?.version;if(!version)return;try{await read({workspaceId,agentId:id,version});qc.setQueryData(key,(old:typeof reply.data)=>old?.version===version?{...old,unread:false}:old);setError('');}catch{setError('未读标记保存失败，请重试');}}
 return <View style={{padding:9,flex:1,gap:4}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:6}}><Pressable accessibilityRole="button" onPress={()=>{onSelect();void mark();}} style={{flex:1}}><Text style={{color:colors.foreground,fontWeight:'600'}} numberOfLines={2}>{current?'● 当前 · ':''}{title}</Text></Pressable>{reply.data?.unread?<Pressable accessibilityLabel="新回复，点击标为已读" accessibilityRole="button" onPress={()=>void mark()} style={{padding:7}}><View style={{width:8,height:8,borderRadius:4,backgroundColor:colors.statusSuccess}}/></Pressable>:null}</View>
  <Text style={{color:colors.foregroundMuted,fontSize:11}} numberOfLines={2}>{detail}</Text>
  {reply.data?.text?<View style={{padding:7,borderRadius:5,backgroundColor:colors.surface2,gap:4}}>
   {expanded?<ScrollView style={{maxHeight:220}}><Text selectable style={{color:colors.foreground,fontSize:12,lineHeight:18}}>{reply.data.text}</Text></ScrollView>:<Text style={{color:colors.foregroundMuted,fontSize:12,lineHeight:18}} numberOfLines={2}>{reply.data.text}</Text>}
   <Pressable accessibilityRole="button" onPress={()=>{setExpanded(!expanded);void mark();}}><Text style={{color:colors.accent,fontSize:11}}>{expanded?'收起回复':'查看完整回复'}</Text></Pressable>
  </View>:null}
  {error||reply.error?<Text style={{color:colors.foregroundMuted,fontSize:11}}>{error||'最新回复暂时无法读取'}</Text>:null}
 </View>;
}

import { useEffect,useRef } from 'react';
import { Text,View } from 'react-native';
import type { PluginAgentPanelProps } from '@getpaseo/plugin/client';
import { attachReplyHover } from './web';
export function ReplyHover({text,colors}:{text:string;colors:PluginAgentPanelProps['theme']['colors']}){
 const ref=useRef<View>(null);
 useEffect(()=>attachReplyHover(ref.current,text,colors),[text,colors]);
 return <View ref={ref} collapsable={false}><Text style={{color:colors.foregroundMuted,fontSize:12,lineHeight:18}} numberOfLines={2}>{text}</Text></View>;
}

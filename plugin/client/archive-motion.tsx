import type {PluginAgentPanelProps} from '@getpaseo/plugin/client';
import {Icon,useToast} from '@getpaseo/plugin/client/ui';
import {useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Easing,Text,View} from 'react-native';
type Colors=PluginAgentPanelProps['theme']['colors'];
type Box={x:number;y:number;width:number;height:number};
type ArchivedCard={id:string;label:string};
type Flight={x:number;y:number;width:number;height:number;dx:number;dy:number;label:string;count:number};
function measure(view:View|null|undefined):Promise<Box|null>{
 return new Promise(resolve=>{if(!view){resolve(null);return;}let done=false;const finish=(box:Box|null)=>{if(done)return;done=true;clearTimeout(timer);resolve(box);};const timer=setTimeout(()=>finish(null),160);try{view.measureInWindow((x,y,width,height)=>finish(width>0&&height>0?{x,y,width,height}:null));}catch{finish(null);}});
}
export function useArchiveMotion(c:Colors){
 const toast=useToast();
 const stageRef=useRef<View>(null),archiveTabRef=useRef<View>(null),listRef=useRef<View>(null),cardRefs=useRef(new Map<string,View>());
 const progress=useRef(new Animated.Value(0)).current,pulse=useRef(new Animated.Value(0)).current,alive=useRef(true),reduced=useRef(false);
 const [leaving,setLeaving]=useState<Set<string>>(new Set()),[flight,setFlight]=useState<Flight|null>(null),[received,setReceived]=useState(false),[feedback,setFeedback]=useState<{count:number;id:string}|null>(null);
 const feedbackTimer=useRef<ReturnType<typeof setTimeout>|null>(null),animations=useRef(new Set<Animated.CompositeAnimation>());
 useEffect(()=>{
  alive.current=true;void AccessibilityInfo.isReduceMotionEnabled().then(value=>{reduced.current=value;}).catch(()=>{});
  const subscription=AccessibilityInfo.addEventListener('reduceMotionChanged',value=>{reduced.current=value;});
  return ()=>{alive.current=false;subscription.remove();if(feedbackTimer.current)clearTimeout(feedbackTimer.current);for(const animation of animations.current)animation.stop();};
 },[]);
 async function play(animation:Animated.CompositeAnimation){if(!alive.current)return;await new Promise<void>(resolve=>{animations.current.add(animation);try{animation.start(()=>{animations.current.delete(animation);resolve();});}catch{animations.current.delete(animation);resolve();}});}
 async function archive(cards:ArchivedCard[],commit:()=>void){
  if(!cards.length){commit();return;}
  if(feedbackTimer.current)clearTimeout(feedbackTimer.current);
  const [stage,source,target,list]=await Promise.all([measure(stageRef.current),measure(cardRefs.current.get(cards[0].id)),measure(archiveTabRef.current),measure(listRef.current)]);
  if(alive.current){
   progress.setValue(0);setLeaving(new Set(cards.map(card=>card.id)));setFeedback(null);setReceived(false);
   const visible=source&&list&&source.x+source.width>list.x&&source.x<list.x+list.width&&source.y+source.height>list.y&&source.y<list.y+list.height;
   if(stage&&source&&target&&visible&&!reduced.current)setFlight({x:source.x-stage.x,y:source.y-stage.y,width:source.width,height:source.height,dx:target.x+target.width/2-source.x-source.width/2,dy:target.y+target.height/2-source.y-source.height/2,label:cards[0].label,count:cards.length});
   await play(Animated.timing(progress,{toValue:1,duration:reduced.current?0:440,easing:Easing.inOut(Easing.cubic),useNativeDriver:false}));
  }
  // Persisted archive result becomes visible at the moment the card arrives at the tab.
  commit();
  if(!alive.current)return;
  setFlight(null);setLeaving(new Set());setReceived(true);setFeedback({count:cards.length,id:cards[0].id});toast.show(`已将 ${cards.length} 条草稿移入已归档`,{variant:'success',durationMs:2400});pulse.setValue(0);
  if(!reduced.current)await play(Animated.sequence([Animated.timing(pulse,{toValue:1,duration:140,easing:Easing.out(Easing.quad),useNativeDriver:false}),Animated.timing(pulse,{toValue:0,duration:220,easing:Easing.inOut(Easing.quad),useNativeDriver:false})]));
  if(alive.current)feedbackTimer.current=setTimeout(()=>{setReceived(false);},1800);
 }
 const cardStyle=(id:string)=>leaving.has(id)?{width:progress.interpolate({inputRange:[0,1],outputRange:[172,0]}),marginRight:progress.interpolate({inputRange:[0,1],outputRange:[0,-8]}),opacity:progress.interpolate({inputRange:[0,.18,1],outputRange:[1,0,0]}),overflow:'hidden' as const}:{width:172};
 const tabStyle={borderWidth:1,borderColor:received?c.statusSuccess:'transparent',borderRadius:9,transform:[{scale:pulse.interpolate({inputRange:[0,1],outputRange:[1,1.07]})}]};
 const overlay=flight?<Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:'absolute',left:flight.x,top:flight.y,width:flight.width,height:flight.height,zIndex:1000,borderWidth:1,borderColor:c.accent,borderRadius:9,padding:10,gap:5,backgroundColor:c.surface2,opacity:progress.interpolate({inputRange:[0,.75,1],outputRange:[1,1,0]}),transform:[{translateX:progress.interpolate({inputRange:[0,1],outputRange:[0,flight.dx]})},{translateY:progress.interpolate({inputRange:[0,.45,1],outputRange:[0,flight.dy-18,flight.dy]})},{scale:progress.interpolate({inputRange:[0,.55,1],outputRange:[1,.82,.16]})}]}}><Text numberOfLines={1} style={{color:c.foreground,fontSize:12,fontWeight:'600'}}>{flight.label}</Text><View style={{flexDirection:'row',gap:5,alignItems:'center'}}><Icon name="Archive" size={13} color={c.accent}/><Text style={{color:c.accent,fontSize:11}}>{flight.count>1?`${flight.count} 条草稿移入归档`:'移入已归档'}</Text></View></Animated.View>:null;
 const clearFeedback=()=>{setFeedback(null);setReceived(false);};
 return {clearFeedback,stageRef,archiveTabRef,listRef,cardRefs,archive,cardStyle,tabStyle,feedback,overlay};
}

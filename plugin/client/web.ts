import { Linking, Platform } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare const window: { open(url: string, target: string, features: string): unknown };

export async function openExternal(url: string): Promise<void> {
  if (Platform.OS === "web") {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await Linking.openURL(url);
}

// Desktop Pointer Events are attached to the rendered RN Web View. Window-level
// listeners keep the gesture alive after the pointer leaves the narrow handle.
type Pointer = { pointerId:number; button:number; isPrimary?:boolean; clientX:number; clientY:number; preventDefault():void };
type Listener = (event:Pointer)=>void;
type PointerTarget = {addEventListener(name:string,listener:Listener,options?:unknown):void;removeEventListener(name:string,listener:Listener,options?:unknown):void;setPointerCapture?(id:number):void;releasePointerCapture?(id:number):void;style?:{touchAction:string;userSelect:string;cursor:string}};
export function attachDesktopDrag(target:unknown, callbacks:{start(x:number,y:number):void;move(x:number,y:number):void;end():void;cancel():void}):()=>void {
 if(Platform.OS!=='web')return ()=>{};
 const element=target as PointerTarget; if(!element?.addEventListener)return ()=>{};
 const events=window as unknown as PointerTarget;
 let pointer:number|null=null;
 const old=element.style?{touchAction:element.style.touchAction,userSelect:element.style.userSelect,cursor:element.style.cursor}:null;
 if(element.style)Object.assign(element.style,{touchAction:'none',userSelect:'none',cursor:'grab'});
 const down:Listener=e=>{if(e.button!==0||e.isPrimary===false||pointer!==null)return;e.preventDefault();pointer=e.pointerId;try{element.setPointerCapture?.(pointer);}catch{}callbacks.start(e.clientX,e.clientY);};
 const move:Listener=e=>{if(e.pointerId!==pointer)return;e.preventDefault();callbacks.move(e.clientX,e.clientY);};
 const release=()=>{const id=pointer;pointer=null;if(id!==null)try{element.releasePointerCapture?.(id);}catch{}};
 const up:Listener=e=>{if(e.pointerId!==pointer)return;callbacks.move(e.clientX,e.clientY);release();callbacks.end();};
 const cancel:Listener=e=>{if(e.pointerId!==pointer)return;release();callbacks.cancel();};
 const menu:Listener=e=>e.preventDefault();
 element.addEventListener('pointerdown',down);element.addEventListener('contextmenu',menu);
 events.addEventListener('pointermove',move,{passive:false});events.addEventListener('pointerup',up);events.addEventListener('pointercancel',cancel);
 return ()=>{if(pointer!==null){release();callbacks.cancel();}element.removeEventListener('pointerdown',down);element.removeEventListener('contextmenu',menu);events.removeEventListener('pointermove',move);events.removeEventListener('pointerup',up);events.removeEventListener('pointercancel',cancel);if(old&&element.style)Object.assign(element.style,old);};
}

export function attachOutsidePress(target:unknown,onOutside:()=>void):()=>void {
 if(Platform.OS!=='web')return ()=>{};
 const element=target as {contains?(node:unknown):boolean};if(!element?.contains)return ()=>{};
 const events=window as unknown as {addEventListener(name:string,fn:(event:{target:unknown})=>void,capture:boolean):void;removeEventListener(name:string,fn:(event:{target:unknown})=>void,capture:boolean):void};
 const listener=(event:{target:unknown})=>{if(!element.contains!(event.target))onOutside();};
 // Capture also observes clicks handled/stopped by the tree or the host app.
 events.addEventListener('pointerdown',listener,true);
 return ()=>events.removeEventListener('pointerdown',listener,true);
}

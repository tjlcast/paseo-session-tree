export type Edge={child:string;parent:string;source?:'auto'|'manual'};
export type Node={id:string;title:string;status:string};
export function flatten(nodes:Node[],edges:Edge[],order:string[],query='') {
 const byId=new Map(nodes.map(n=>[n.id,n])); const parents=new Map(edges.map(e=>[e.child,e.parent]));
 const rank=new Map(order.map((id,i)=>[id,i]));
 const visible=new Set<string>();
 for(const n of nodes) if(!query || `${n.title} ${n.id}`.toLowerCase().includes(query.toLowerCase())) {let at:string|undefined=n.id;const seen=new Set<string>();while(at&&byId.has(at)&&!seen.has(at)){visible.add(at);seen.add(at);at=parents.get(at);}}
 const sorted=[...nodes].sort((a,b)=>(rank.get(a.id)??Number.MAX_SAFE_INTEGER)-(rank.get(b.id)??Number.MAX_SAFE_INTEGER));
 const rows:Array<{node:Node;depth:number;parent:string|null}>=[],seen=new Set<string>();
 function walk(n:Node,depth:number){if(seen.has(n.id))return;seen.add(n.id);if(visible.has(n.id))rows.push({node:n,depth,parent:parents.get(n.id)||null});for(const child of sorted)if(parents.get(child.id)===n.id)walk(child,depth+1);}
 for(const n of sorted)if(!parents.has(n.id)||!byId.has(parents.get(n.id)!))walk(n,0);
 for(const n of sorted)walk(n,0);return rows;
}
export function assertParent(child:string,parent:string|null,edges:Edge[]){const seen=new Set<string>();let at=parent;while(at){if(at===child||seen.has(at))throw new Error('不能将会话拖到自身或其子会话下');seen.add(at);at=edges.find(e=>e.child===at)?.parent||null;}}
export function reorder(order:string[],child:string,before:string|null){const next=order.filter(id=>id!==child);const i=before?next.indexOf(before):-1;next.splice(i<0?next.length:i,0,child);return next;}

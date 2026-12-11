import {knownSessionTitles} from '../shared/title-history';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec=promisify(execFile);
type Agent={id:string;metadata?:Record<string,unknown>; workspaceId?:string; title?:string; cwd?:string; persistence?:{provider?:string;sessionId?:string}};
type Message={role:string;text:string};
export function matchSummary(summary:string, candidate:Pick<Agent,'title'|'cwd'|'metadata'>, messages:Message[]):boolean {
 const parts=summary.match(/^<chat-history-summary>\nChat history from a previous Paseo agent\.\n([\s\S]*?)\n\n([\s\S]*?)\n<\/chat-history-summary>$/);
 if(!parts) return false;
 const title=parts[1].match(/^Source agent: (.*)$/m)?.[1], cwd=parts[1].match(/^Source directory: (.*)$/m)?.[1];
 if(!title||!knownSessionTitles(candidate.title,candidate.metadata).includes(title) || (cwd && cwd!==candidate.cwd)) return false;
 const chunks=[...parts[2].matchAll(/(?:^|\n)\[(User|Assistant)\] ([\s\S]*?)(?=\n\[(?:User|Assistant|Tool)\] |$)/g)];
 if(!chunks.length) return false;
 let index=0;
 for(const chunk of chunks){const role=chunk[1].toLowerCase(), value=chunk[2].trim(); if(!value || value.includes('[Message truncated]')) return false;
  const found=messages.findIndex((m,i)=>i>=index && m.role===role && m.text.trim()===value); if(found<0)return false; index=found+1; }
 return true;
}
async function agents():Promise<Agent[]>{const root=join(homedir(),'.paseo','agents');const dirs=await readdir(root,{withFileTypes:true});const result:Agent[]=[];for(const d of dirs){if(!d.isDirectory())continue;const dir=join(root,d.name); for(const f of await readdir(dir)){if(!f.endsWith('.json'))continue;try{const a=JSON.parse(await readFile(join(dir,f),'utf8')) as Agent;if(a.id&&a.workspaceId)result.push(a);}catch{/* ignore unrelated or incomplete records */}}}return result;}
async function rolloutPaths():Promise<Map<string,string>>{const root=join(homedir(),'.codex'); const names=(await readdir(root)).filter(n=>/^state_\d+\.sqlite$/.test(n)).sort((a,b)=>Number(b.match(/\d+/)?.[0])-Number(a.match(/\d+/)?.[0])); if(!names.length)return new Map(); const db=join(root,names[0]); const {stdout}=await exec('sqlite3',['-readonly','-json',db,'select id, rollout_path from threads'],{maxBuffer:20_000_000});const rows=JSON.parse(stdout||'[]') as Array<{id:string;rollout_path:string}>;return new Map(rows.map(r=>[r.id,r.rollout_path]));}
async function readMessages(path:string):Promise<Message[]>{const text=await readFile(path,'utf8');const out:Message[]=[];for(const line of text.split('\n')){if(!line)continue;try{const item=JSON.parse(line);const p=item.payload;if(item.type==='response_item' && (p?.role==='user'||p?.role==='assistant')){for(const c of p.content||[]){if(typeof c.text==='string')out.push({role:p.role,text:c.text});}}}catch{/* ignore incomplete lines */}}return out;}
export async function detect(workspaceId:string):Promise<Array<{child:string;parent:string}>>{
 const all=(await agents()).filter(a=>a.workspaceId===workspaceId&&a.persistence?.provider==='codex'&&a.persistence.sessionId);if(!all.length)return [];const paths=await rolloutPaths();const histories=new Map<string,Message[]>();
 await Promise.all(all.map(async a=>{const path=paths.get(a.persistence!.sessionId!);if(path){try{histories.set(a.id,await readMessages(path));}catch{/* unavailable history */}}}));
 const edges:Array<{child:string;parent:string}>=[];
 for(const child of all){const explicit=child.metadata?.['session-navigator.fork'] as {parentId?:string}|undefined;if(explicit?.parentId&&explicit.parentId!==child.id&&all.some(a=>a.id===explicit.parentId)){edges.push({child:child.id,parent:explicit.parentId});continue;}const history=histories.get(child.id)||[];const summaries=history.flatMap(m=>m.role==='user'?[...m.text.matchAll(/<chat-history-summary>\nChat history from a previous Paseo agent\.[\s\S]*?\n<\/chat-history-summary>/g)].map(x=>x[0]):[]);if(summaries.length!==1)continue;
  const matches=all.filter(a=>a.id!==child.id&&matchSummary(summaries[0],a,histories.get(a.id)||[]));if(matches.length===1)edges.push({child:child.id,parent:matches[0].id}); }
 return edges;
}

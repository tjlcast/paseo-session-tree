import type {PluginServerContext} from '@getpaseo/plugin/server';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {listWorkspaceFavorites,setWorkspaceFavorite,type WorkspaceFavorite} from '../shared/workspaces';
const path='/Users/jialiangtang/Desktop/printer/paseo-session-tree/plugin/workspace-favorites.json';
export function registerWorkspaceFavorites(server:PluginServerContext){
 let serial=Promise.resolve();
 async function read():Promise<WorkspaceFavorite[]>{try{return JSON.parse(await readFile(path,'utf8')).favorites;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e;}}
 server.handle(listWorkspaceFavorites,async()=>{await serial;return {favorites:await read()};});
 server.handle(setWorkspaceFavorite,async({workspace,favorite})=>{
  let favorites:WorkspaceFavorite[]=[];
  const work=serial.then(async()=>{favorites=(await read()).filter(w=>w.id!==workspace.id);if(favorite)favorites.push(workspace);await writeFile(path+'.tmp',JSON.stringify({favorites},null,2),{mode:0o600});await rename(path+'.tmp',path);});
  serial=work.catch(()=>{});await work;return {favorites};
 });
}

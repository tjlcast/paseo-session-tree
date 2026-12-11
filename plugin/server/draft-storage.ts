import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';

// Keep user data independent of the plugin checkout and installation directory.
export function createDraftStorage(directory=join(resolve(process.env.PASEO_HOME||join(homedir(),'.paseo')),'plugin-data','session-navigator'),legacyPaths=[join(homedir(),'Desktop','printer','paseo-session-tree','plugin','drafts-data.json')]){
 const path=join(directory,'drafts-data.json');
 return {
  async read():Promise<string>{
   try{return await readFile(path,'utf8');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
   for(const legacy of legacyPaths){try{return await readFile(legacy,'utf8');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}}
   return '{}';
  },
  async write(data:string){
   await mkdir(directory,{recursive:true,mode:0o700});
   await writeFile(path+'.tmp',data,{mode:0o600});
   await rename(path+'.tmp',path);
  },
 };
}

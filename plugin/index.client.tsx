import type { PluginClientContext, PluginButtonRegistration } from '@getpaseo/plugin/client';
import { Panel } from './client/panel';

export default function contribute(client: PluginClientContext) {
  const removers = [client.addAgentPanel({ id: 'navigator', title: '会话导航', icon: 'GitFork', locations: ['explorer'], Component: Panel }), client.addCommandCenterItem({ id:'open', title:'会话导航：打开侧边面板', icon:'GitFork', keywords:['session','fork','会话','分叉'], context:'agent', onSelect({openPanel}) { openPanel('navigator', {location:'explorer'}); } })];
  const pills = new Map<string, PluginButtonRegistration>();
  const lifetime = new AbortController();
  function register(a: { id:string; workspaceId?:string|null; background?:boolean }) {
    if (!a.workspaceId || a.background || lifetime.signal.aborted) return;
    pills.get(a.id)?.remove();
    const workspaceId = a.workspaceId, agentId = a.id;
    pills.set(agentId, client.addComposerPill({id:'navigator', workspaceId, agentId, button:{title:'打开会话导航', label:'会话导航', icon:'GitFork', behavior:{kind:'action', onPress:()=>client.openPanel('navigator',{workspaceId, agentId, location:'explorer'})}}}));
  }
  void client.paseo.agents.list({subscribe:{}, signal:lifetime.signal}).then(({subscription})=>{
    subscription.subscribe({snapshot:({entries})=>{for (const p of pills.values()) p.remove(); pills.clear(); for(const {agent} of entries) register(agent);},update:(message)=>{if(message.type !== 'agent_update') return; const u=message.payload; if(u.kind==='upsert') register(u.agent); else {pills.get(u.agentId)?.remove(); pills.delete(u.agentId);}}});
    lifetime.signal.addEventListener('abort',()=>void subscription.release(),{once:true});
  }).catch(e=>console.error('[session-navigator]',e));
  return ()=>{lifetime.abort(); for(const p of pills.values()) p.remove(); for(const remove of removers) remove();};
}

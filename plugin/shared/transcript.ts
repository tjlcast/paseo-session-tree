import { defineRpc } from '@getpaseo/plugin';
import { z } from 'zod';
export const transcript=defineRpc({name:'transcript.read',input:z.object({workspaceId:z.string(),agentId:z.string()}),output:z.object({text:z.string(),count:z.number()})});

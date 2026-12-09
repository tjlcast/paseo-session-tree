import { defineRpc } from '@getpaseo/plugin';
import { z } from 'zod';
const edge=z.object({child:z.string().min(1),parent:z.string().min(1), source:z.enum(['manual','auto']).optional()});
export const readLinks=defineRpc({name:'lineage.read',input:z.object({workspaceId:z.string().min(1)}),output:z.object({edges:z.array(edge)})});
export const writeLink=defineRpc({name:'lineage.write',input:z.object({workspaceId:z.string().min(1),child:z.string().min(1),parent:z.string().nullable()}),output:z.object({edges:z.array(edge)})});

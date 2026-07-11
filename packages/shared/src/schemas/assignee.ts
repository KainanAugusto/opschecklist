import { z } from 'zod';
import { Role } from '../enums';

/**
 * Forma JSONB de `schedules.assignee_config` (RN-D01): responsáveis por setor,
 * papel, usuários específicos, ou "qualquer operador da unidade".
 */
export const assigneeConfigSchema = z.object({
  anyOperator: z.boolean().default(false),
  sectorIds: z.array(z.string().uuid()).default([]),
  roles: z.array(Role).default([]),
  userIds: z.array(z.string().uuid()).default([]),
});

export type AssigneeConfig = z.infer<typeof assigneeConfigSchema>;

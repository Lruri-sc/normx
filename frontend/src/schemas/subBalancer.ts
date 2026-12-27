import { z } from 'zod';

export const SubBalancerStrategySchema = z.enum(['leastLoad', 'leastPing', 'random', 'roundRobin']);
export type SubBalancerStrategy = z.infer<typeof SubBalancerStrategySchema>;

export const SubBalancerProblemCodeSchema = z.enum([
  'unknown_inbound',
  'disabled_inbound',
  'json_incapable_protocol',
  'inbound_without_clients',
  'hosts_excluded_from_json',
  'no_members',
  'invalid_observatory_destination',
  'invalid_observatory_interval',
  'invalid_observatory_sampling',
  'invalid_observatory_timing',
]);
export const SubBalancerProblemSchema = z.object({
  code: SubBalancerProblemCodeSchema,
  inboundIds: z.array(z.number()).optional(),
  detail: z.string().optional(),
});
export type SubBalancerProblem = z.infer<typeof SubBalancerProblemSchema>;

// Read side is structural only: an invalid stored value must stay visible and
// editable instead of failing the whole list parse. 0/absent sampling = inherit.
export const SubBalancerObservatorySchema = z.object({
  destination: z.string().nullable().optional(),
  interval: z.string().nullable().optional(),
  sampling: z.number().int().nullable().optional(),
});
export const SubBalancerSchema = z.object({
  id: z.number(),
  remark: z.string(),
  strategy: SubBalancerStrategySchema,
  inboundIds: z.array(z.number()),
  memberWeights: z.record(z.string(), z.number()).nullish(),
  observatory: SubBalancerObservatorySchema.nullish(),
  sortOrder: z.number(),
  enabled: z.boolean(),
  // Advisories from the list API; create/update responses omit them.
  problems: z.array(SubBalancerProblemSchema).optional(),
  createdAt: z.number().optional(),
  updatedAt: z.number().optional(),
});
export type SubBalancer = z.infer<typeof SubBalancerSchema>;

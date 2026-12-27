import { z } from 'zod';

const invalidKeepAlive = 'amneziaWgKeepAliveInvalid';
const MAX_KEEPALIVE_SECONDS = 65535;

export const AmneziaWGKeepAliveRangeSchema = z.string().refine((value) => {
  if (!/^(0|[1-9]\d*)-(0|[1-9]\d*)$/.test(value)) return false;
  const [minimum, maximum] = value.split('-').map(Number);
  return minimum >= 0 && minimum <= maximum && maximum <= MAX_KEEPALIVE_SECONDS;
}, invalidKeepAlive);

// Numeric values stay permissive here so older stored values remain readable.
export const ClientKeepAliveSchema = z.union([z.number(), AmneziaWGKeepAliveRangeSchema]);
export const OptionalClientKeepAliveSchema = z.preprocess(
  (value) => (value == null ? undefined : value),
  ClientKeepAliveSchema.optional(),
);

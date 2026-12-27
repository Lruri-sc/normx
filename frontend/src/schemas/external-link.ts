import { z } from 'zod';

// The schemes link.ParseLink dispatches on. Only the scheme is checked while typing: the
// server's parser vets the whole link when the client is saved.
export const SHARE_LINK_SCHEMES = [
  'vmess',
  'vless',
  'trojan',
  'ss',
  'hysteria2',
  'hy2',
  'wireguard',
  'wg',
  'masque',
  'vpn',
] as const;

export const ExternalShareLinkValueSchema = z
  .string()
  .trim()
  .refine(
    (value) =>
      value === '' || SHARE_LINK_SCHEMES.some((scheme) => value.startsWith(`${scheme}://`)),
    'externalLinkInvalid',
  );
export const ExternalSubscriptionValueSchema = z
  .string()
  .trim()
  .refine((value) => {
    if (value === '') return true;
    try {
      const url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
    } catch {
      return false;
    }
  }, 'externalSubscriptionInvalid');

export const ExternalLinkInputSchema = z
  .object({
    kind: z.enum(['link', 'subscription']),
    value: z.string().trim(),
    remark: z.string().trim(),
    enable: z.boolean(),
    expiryTime: z.number().int().min(0),
    namePrefix: z.string(),
  })
  .superRefine((row, ctx) => {
    const schema =
      row.kind === 'subscription' ? ExternalSubscriptionValueSchema : ExternalShareLinkValueSchema;
    const result = schema.safeParse(row.value);
    if (!result.success)
      ctx.addIssue({ code: 'custom', path: ['value'], message: result.error.issues[0].message });
  });

export type ExternalLinkInput = z.infer<typeof ExternalLinkInputSchema>;

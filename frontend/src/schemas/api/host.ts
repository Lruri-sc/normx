import { z } from 'zod';

export const HostRecordSchema = z
  .object({
    groupId: z.string(),
    inboundIds: z.array(z.number()),
    hosts: z.array(z.string()),
    sortOrder: z.number().optional(),
    remark: z.string().optional(),
    serverDescription: z.string().optional(),
    isDisabled: z.boolean().optional(),
    isHidden: z.boolean().optional(),
    tags: z.array(z.string()).nullish(),
    port: z.number().optional(),
    security: z.string().optional(),
    sni: z.string().optional(),
    snis: z.array(z.string()).nullish(),
    sniSharedRandom: z.boolean().optional(),
    hostHeader: z.string().optional(),
    path: z.string().optional(),
    alpn: z.array(z.string()).nullish(),
    fingerprint: z.string().optional(),
    cipherSuites: z.string().optional(),
    overrideSniFromAddress: z.boolean().optional(),
    keepSniBlank: z.boolean().optional(),
    pinnedPeerCertSha256: z.array(z.string()).nullish(),
    verifyPeerCertByName: z.preprocess(
      (v) => (typeof v === 'boolean' ? '' : v),
      z.string().optional(),
    ),
    allowInsecure: z.boolean().optional(),
    echConfigList: z.string().optional(),
    muxParams: z.unknown().optional(),
    sockoptParams: z.unknown().optional(),
    finalMask: z.string().optional(),
    vlessRoute: z.string().optional(),
    excludeFromSubTypes: z.array(z.string()).nullish(),
    nodeGuids: z.array(z.string()).nullish(),
    mihomoIpVersion: z.string().optional(),
    mihomoX25519: z.boolean().optional(),
    shuffleHost: z.boolean().optional(),
    randomCount: z.number().optional(),
  })
  .loose();
export type HostRecord = z.infer<typeof HostRecordSchema>;

export const HostListSchema = z.array(HostRecordSchema);

import type { z } from 'zod';

import { isOutboundProtocol } from '@/schemas/primitives';
import { XrayConfigPayloadSchema } from '@/schemas/xray';
import type { XraySettingsValueSchema } from '@/schemas/xray';
import { HttpUtil } from '@/utils';

// The core lowercases a protocol id and a transport name before resolving
// either, so "WireGuard"/"KCP" still build a UDP handler a TCP dial misreports.
export function isUdpOutbound(outbound: unknown): boolean {
  const o = outbound as
    | { protocol?: unknown; streamSettings?: { network?: unknown } }
    | null
    | undefined;
  const rawNetwork = o?.streamSettings?.network;
  const network = typeof rawNetwork === 'string' ? rawNetwork.toLowerCase() : '';
  return (
    isOutboundProtocol(o, 'wireguard') ||
    isOutboundProtocol(o, 'hysteria') ||
    isOutboundProtocol(o, 'amneziawg') ||
    isOutboundProtocol(o, 'openvpn') ||
    network === 'hysteria' ||
    network === 'kcp' ||
    // The core resolves "kcp" and "mkcp" to the same mKCP transport.
    network === 'mkcp' ||
    network === 'quic'
  );
}

export type XraySettingsValue = z.infer<typeof XraySettingsValueSchema>;

// A result describes the configuration that was probed, not a row: delete and
// reorder keep it on its outbound, and an edit retires it.
export function outboundTestKey(outbound: unknown): string {
  return JSON.stringify(outbound);
}

type XrayConfigPayload = z.infer<typeof XrayConfigPayloadSchema>;

export async function fetchXrayConfig(): Promise<XrayConfigPayload> {
  const msg = await HttpUtil.post('/panel/api/xray/');
  if (!msg?.success) throw new Error(msg?.reason || 'Failed to load xray config');
  if (typeof msg.obj !== 'string')
    throw new Error('Malformed xray config response: expected string');
  let parsed: unknown;
  try {
    parsed = JSON.parse(msg.obj);
  } catch (e) {
    const err = e as Error;
    throw new Error(`Malformed xray config response: ${err.message}`, { cause: e });
  }
  const result = XrayConfigPayloadSchema.safeParse(parsed);
  if (!result.success) {
    console.warn('[zod] xray/ config payload failed validation', result.error.issues);
    return parsed as XrayConfigPayload;
  }
  return result.data;
}

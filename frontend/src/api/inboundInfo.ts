import { z } from 'zod';

import { withBasePath } from '@/api/http-init';
import { InboundDetailSchema } from '@/schemas/inbound';

export const INBOUND_PEER_PAGE_SIZE = 50;
export const InboundInfoPageSchema = z.object({
  inbound: InboundDetailSchema,
  totalPeers: z.number().int().nonnegative(),
  peerOffset: z.number().int().nonnegative(),
});

export function inboundPeerExportPath(id: number) {
  return withBasePath(`/panel/api/inbounds/${id}/peerExport`);
}

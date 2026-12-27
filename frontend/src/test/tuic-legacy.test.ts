import { expect, it } from 'vitest';

import { valuesOf } from '@/app/data/entry/model';
import type { EntryDoc, Values } from '@/app/data/entry/model';
import { troublesOf } from '@/app/data/entry/save';
import { setIn } from '@/app/ui/path';
import { formValuesToWirePayload } from '@/lib/xray/inbound-form-adapter';

// The first TUIC entrances kept every setting flat, without a `server` around them.
const legacy = {
  certificate: '/old/cert.pem',
  private_key: '/old/key.pem',
  congestion_control: 'cubic',
  log_level: 'error',
  udp_relay_mode: 'quic',
  sni: 'old.example',
  zero_rtt_handshake: false,
  max_idle_time: 77,
  authentication_timeout: 11,
  max_udp_relay_packet_size: 8192,
};
const saved = (v: Values) => {
  const doc = { v, who: [], falls: [], hosts: [], watch: { auto: false, spares: [] } } as EntryDoc;
  const { bad, wire } = troublesOf(doc, { id: 1, entries: [], people: [] });
  expect(bad).toEqual({});
  return JSON.parse(formValuesToWirePayload(wire!).settings).server;
};

it('keeps what an old entrance was set to when only its SNI changes', () => {
  const v = valuesOf({ protocol: 'tuic', port: 8443, settings: legacy });
  expect(saved(setIn(v, 'settings.server.sni', 'new.example') as Values)).toMatchObject({
    ...legacy,
    sni: 'new.example',
  });
});

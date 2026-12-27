import { describe, expect, it } from 'vitest';

import { serverOf } from '@/app/data/exits';
import type { Outbound } from '@/app/data/exits';

// The core lowercases a protocol id before resolving the handler, so one
// spelled "VMess" must still show the address its settings carry.
const exit = (protocol: string, settings: Record<string, unknown>) =>
  ({ tag: 'p', protocol, settings }) as Outbound;

const vnext = { vnext: [{ address: 'a.example.com', port: 443 }] };

describe('serverOf', () => {
  it('reads a capitalised vmess id', () => {
    expect(serverOf(exit('VMess', vnext))).toBe('a.example.com:443');
  });

  it('reads a capitalised trojan id', () => {
    expect(serverOf(exit('Trojan', { servers: [{ address: 'b.example.com', port: 8443 }] }))).toBe(
      'b.example.com:8443',
    );
  });

  it('reads a capitalised wireguard id', () => {
    expect(serverOf(exit('WireGuard', { peers: [{ endpoint: 'c.example.com:51820' }] }))).toBe(
      'c.example.com:51820',
    );
  });

  it('reads a capitalised dns id', () => {
    expect(serverOf(exit('DNS', { rewriteAddress: '1.1.1.1', rewritePort: 53 }))).toBe(
      '1.1.1.1:53',
    );
  });

  it('reads the flat server of a capitalised vless id', () => {
    expect(serverOf(exit('VLESS', { address: 'd.example.com', port: 443 }))).toBe(
      'd.example.com:443',
    );
  });

  it('leaves a canonical id unchanged', () => {
    expect(serverOf(exit('vmess', vnext))).toBe('a.example.com:443');
  });

  it('still returns nothing for a protocol that carries no address', () => {
    expect(serverOf(exit('freedom', {}))).toBe('');
  });

  it('reads the vnext server of a vless row', () => {
    expect(serverOf(exit('VLESS', vnext))).toBe('a.example.com:443');
  });

  it('returns no bare separator for a vless row that carries no server', () => {
    expect(serverOf(exit('VLESS', {}))).toBe('');
  });

  it('reads the flat server of a hysteria id', () => {
    expect(serverOf(exit('hysteria', { address: 'e.example.com', port: 443 }))).toBe(
      'e.example.com:443',
    );
  });

  it('reads the peer endpoint of an amneziawg id', () => {
    expect(serverOf(exit('amneziawg', { peers: [{ endpoint: 'f.example.com:51820' }] }))).toBe(
      'f.example.com:51820',
    );
  });
});

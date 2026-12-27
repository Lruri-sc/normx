import { describe, it, expect } from 'vitest';

import {
  detectPanelChannel,
  isNodePanelUpdateAvailable,
  supportsExplicitUpdateChannel,
} from '@/lib/panel-version';

describe('detectPanelChannel, supportsExplicitUpdateChannel and isNodePanelUpdateAvailable', () => {
  it('classifies official stable releases, dev commits, and unknown labels with Go parity', () => {
    expect(detectPanelChannel('v3.12.0')).toBe('stable');
    expect(detectPanelChannel('3.4.1')).toBe('stable');
    expect(detectPanelChannel('dev+1a2b3c4d')).toBe('dev');
    expect(detectPanelChannel('dev+1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b')).toBe('dev');
    expect(detectPanelChannel('')).toBe('unknown');
    expect(detectPanelChannel('dev')).toBe('unknown');
    expect(detectPanelChannel('dev+ 1a2b3c4d')).toBe('unknown');
    expect(detectPanelChannel('dev+123')).toBe('unknown');
    expect(detectPanelChannel('dev+nothex!')).toBe('unknown');
    expect(detectPanelChannel('nightly-1')).toBe('unknown');
    expect(detectPanelChannel('3.12.0-custom')).toBe('unknown');
    expect(detectPanelChannel('2147483648.0.0')).toBe('unknown');
  });

  it('enforces the v3.4.1 explicit channel floor and excludes ambiguous historic 3.4.0', () => {
    expect(supportsExplicitUpdateChannel('3.4.1')).toBe(true);
    expect(supportsExplicitUpdateChannel('v3.12.0')).toBe(true);
    expect(supportsExplicitUpdateChannel('dev+1a2b3c4d')).toBe(true);
    expect(supportsExplicitUpdateChannel('3.4.0')).toBe(false);
    expect(supportsExplicitUpdateChannel('3.3.1')).toBe(false);
    expect(supportsExplicitUpdateChannel('custom-1.0')).toBe(false);
    expect(supportsExplicitUpdateChannel('')).toBe(false);
  });

  it('compares each node only against its own channel and never flags ahead or unsupported nodes', () => {
    const both = { stable: 'v3.14.0', dev: 'dev+22222222' };
    expect(isNodePanelUpdateAvailable(both, '3.13.0')).toBe(true);
    expect(isNodePanelUpdateAvailable(both, 'v3.14.0')).toBe(false);
    expect(isNodePanelUpdateAvailable(both, '3.15.0')).toBe(false);
    expect(isNodePanelUpdateAvailable(both, '3.4.0')).toBe(false);
    expect(isNodePanelUpdateAvailable(both, '3.3.1')).toBe(false);
    expect(isNodePanelUpdateAvailable(both, 'dev+11111111')).toBe(true);
    expect(isNodePanelUpdateAvailable(both, 'dev+22222222')).toBe(false);
    expect(isNodePanelUpdateAvailable(both, 'dev+22222222deadbeef')).toBe(false);
    expect(isNodePanelUpdateAvailable(both, 'custom-fork-1.0')).toBe(false);
    expect(isNodePanelUpdateAvailable(both, '')).toBe(false);
  });

  it('isolates missing channel metadata without falling back across channels', () => {
    expect(isNodePanelUpdateAvailable({ stable: 'v3.14.0' }, '3.13.0')).toBe(true);
    expect(isNodePanelUpdateAvailable({ stable: 'v3.14.0' }, 'dev+11111111')).toBe(false);
    expect(isNodePanelUpdateAvailable({ dev: 'dev+22222222' }, 'dev+11111111')).toBe(true);
    expect(isNodePanelUpdateAvailable({ dev: 'dev+22222222' }, '3.13.0')).toBe(false);
  });
});

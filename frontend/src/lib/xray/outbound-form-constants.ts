export const NETWORK_OPTIONS: { value: string; label: string }[] = [
  { value: 'tcp', label: 'RAW' },
  { value: 'kcp', label: 'mKCP' },
  { value: 'ws', label: 'WebSocket' },
  { value: 'grpc', label: 'gRPC' },
  { value: 'httpupgrade', label: 'HTTPUpgrade' },
  { value: 'xhttp', label: 'XHTTP' },
  { value: 'xdrive', label: 'XDRIVE' },
];

// xray-core 26.10.17 (#7182) carries only VLESS over XDRIVE.
export function networkOptionsFor(protocol: string): { value: string; label: string }[] {
  return protocol === 'vless'
    ? NETWORK_OPTIONS
    : NETWORK_OPTIONS.filter((option) => option.value !== 'xdrive');
}

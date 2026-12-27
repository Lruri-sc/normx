const NETWORK_ALIASES: Record<string, string> = {
  raw: 'tcp',
  splithttp: 'xhttp',
  mkcp: 'kcp',
  websocket: 'ws',
};

/** Rewrites, in place, the other names xray-core reads for a transport to the panel's own. */
export function canonicalizeStreamNames(stream: Record<string, unknown>): void {
  if (typeof stream.method === 'string' && stream.method !== '') stream.network = stream.method;
  delete stream.method;
  if (typeof stream.network === 'string') {
    const network = stream.network.toLowerCase();
    stream.network = NETWORK_ALIASES[network] ?? network;
  }
  // The core lets rawSettings replace tcpSettings, and xhttpSettings replace splithttpSettings.
  if (stream.rawSettings != null) stream.tcpSettings = stream.rawSettings;
  delete stream.rawSettings;
  if (stream.xhttpSettings == null && stream.splithttpSettings != null) {
    stream.xhttpSettings = stream.splithttpSettings;
  }
  delete stream.splithttpSettings;
}

const BLOCKS: Record<string, string> = {
  tcp: 'tcpSettings',
  kcp: 'kcpSettings',
  ws: 'wsSettings',
  grpc: 'grpcSettings',
  httpupgrade: 'httpupgradeSettings',
  xhttp: 'xhttpSettings',
  hysteria: 'hysteriaSettings',
  xdrive: 'xdriveSettings',
  masque: 'masqueSettings',
  tls: 'tlsSettings',
  reality: 'realitySettings',
};
/** Puts in, empty, whichever block of settings was left out: the core needs none, a form does. */
export function seatStreamBlocks(stream: Record<string, unknown>): void {
  for (const name of [stream.network, stream.security]) {
    const key = BLOCKS[String(name)];
    if (key && (stream[key] == null || typeof stream[key] !== 'object')) stream[key] = {};
  }
}

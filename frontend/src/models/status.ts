import type { StatusInput as ParsedStatusInput } from '@/schemas/status';

const twoDecimals = (n: number) => Math.round(n * 100) / 100;

export class CurTotal {
  current: number;
  total: number;

  constructor(current: number, total: number) {
    this.current = current;
    this.total = total;
  }

  get percent(): number {
    if (this.total === 0) return 0;
    return twoDecimals((this.current / this.total) * 100);
  }
}

export interface NetIO {
  up: number;
  down: number;
  pktUp?: number;
  pktDown?: number;
}

export interface NetTraffic {
  sent: number;
  recv: number;
}

export interface PublicIP {
  ipv4: string | number;
  ipv6: string | number;
}

export interface AppStats {
  threads: number;
  mem: number;
  uptime: number;
}

export interface XrayInfo {
  state: 'running' | 'stop' | 'error' | string;
  errorMsg: string;
  version: string;
}

export interface AmneziaWGInfo {
  configured: boolean;
  running: boolean;
}

interface StatusInput extends Pick<
  ParsedStatusInput,
  'resourceScope' | 'unavailableMetrics' | 'panelVersion'
> {
  networkInterface?: ParsedStatusInput['networkInterface'];
  diskIO?: ParsedStatusInput['diskIO'];
  cpu?: number;
  cpuCores?: number;
  logicalPro?: number;
  cpuSpeedMhz?: number;
  disk?: { current?: number; total?: number };
  loads?: number[];
  mem?: { current?: number; total?: number };
  netIO?: NetIO;
  netTraffic?: NetTraffic;
  publicIP?: PublicIP;
  swap?: { current?: number; total?: number };
  tcpCount?: number;
  udpCount?: number;
  uptime?: number;
  appUptime?: number;
  appStats?: AppStats;
  xray?: Partial<XrayInfo>;
  amneziawg?: Partial<AmneziaWGInfo>;
}

export class Status {
  networkInterface: ParsedStatusInput['networkInterface'];
  resourceScope = '';
  unavailableMetrics: string[] = [];

  metricAvailable(metric: string): boolean {
    return !this.unavailableMetrics.includes(metric);
  }

  cpu: CurTotal = new CurTotal(0, 0);
  cpuCores = 0;
  logicalPro = 0;
  cpuSpeedMhz = 0;
  disk: CurTotal = new CurTotal(0, 0);
  loads: number[] = [0, 0, 0];
  mem: CurTotal = new CurTotal(0, 0);
  netIO: NetIO = { up: 0, down: 0 };
  netTraffic: NetTraffic = { sent: 0, recv: 0 };
  diskIO = { read: 0, write: 0 };
  publicIP: PublicIP = { ipv4: 0, ipv6: 0 };
  swap: CurTotal = new CurTotal(0, 0);
  tcpCount = 0;
  udpCount = 0;
  uptime = 0;
  appUptime = 0;
  appStats: AppStats = { threads: 0, mem: 0, uptime: 0 };
  panelVersion = '';
  xray: XrayInfo = { state: 'stop', errorMsg: '', version: '' };
  amneziawg: AmneziaWGInfo = { configured: false, running: false };

  constructor(data?: StatusInput | null) {
    if (data == null) return;

    this.resourceScope = data.resourceScope ?? '';
    this.networkInterface = data.networkInterface;
    this.unavailableMetrics = data.unavailableMetrics ?? [];
    this.cpu = new CurTotal(data.cpu ?? 0, 100);
    this.cpuCores = data.cpuCores ?? 0;
    this.logicalPro = data.logicalPro ?? 0;
    this.cpuSpeedMhz = data.cpuSpeedMhz ?? 0;
    this.disk = new CurTotal(data.disk?.current ?? 0, data.disk?.total ?? 0);
    this.loads = (data.loads || [0, 0, 0]).map((v) => twoDecimals(v));
    this.mem = new CurTotal(data.mem?.current ?? 0, data.mem?.total ?? 0);
    this.netIO = data.netIO ?? this.netIO;
    this.netTraffic = data.netTraffic ?? this.netTraffic;
    this.diskIO = data.diskIO ?? this.diskIO;
    this.publicIP = data.publicIP ?? this.publicIP;
    this.swap = new CurTotal(data.swap?.current ?? 0, data.swap?.total ?? 0);
    this.tcpCount = data.tcpCount ?? 0;
    this.udpCount = data.udpCount ?? 0;
    this.uptime = data.uptime ?? 0;
    this.appUptime = data.appUptime ?? 0;
    this.appStats = data.appStats ?? this.appStats;
    this.panelVersion = data.panelVersion ?? '';
    this.xray = { ...this.xray, ...(data.xray || {}) };
    this.amneziawg = { ...this.amneziawg, ...(data.amneziawg || {}) };
  }
}

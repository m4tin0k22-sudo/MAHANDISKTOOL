export type Health = 'healthy' | 'warning' | 'critical' | 'unknown';
export type MediaType = 'HDD' | 'SSD' | 'NVMe' | 'SCM' | 'unknown';

export interface Partition {
  number: number;
  sizeBytes: number;
  offsetBytes: number;
  driveLetter: string | null;
  fileSystem: string | null;
  label: string | null;
  freeBytes: number | null;
}

export interface Disk {
  id: string;
  number: number | null;
  model: string | null;
  manufacturer: string | null;
  serial: string | null;
  sizeBytes: number | null;
  media: MediaType;
  bus: string | null;
  /** Windows Storage health status. This is NOT a SMART attribute reading. */
  windowsHealth: Health;
  isSystem: boolean | null;
  partitionStyle: 'MBR' | 'GPT' | null;
  partitions: Partition[];
}

export interface Inventory {
  disks: Disk[];
  warnings: string[];
  scannedAt: string;
}

export interface SystemInfo {
  osName: string;
  arch: string;
  ramBytes: number;
  uptimeSeconds: number;
}

export interface MdtApi {
  getSystem(): Promise<SystemInfo>;
  getInventory(): Promise<Inventory>;
  revealSerial(diskId: string): Promise<string | null>;
  minimize(): void;
  toggleMaximize(): void;
  close(): void;
}

const BUS: Record<number, string> = {
  1: 'SCSI', 2: 'ATAPI', 3: 'ATA', 4: '1394', 5: 'SSA', 6: 'Fibre Channel', 7: 'USB',
  8: 'RAID', 9: 'iSCSI', 10: 'SAS', 11: 'SATA', 12: 'SD', 13: 'MMC', 14: 'Virtual',
  15: 'File-backed virtual', 16: 'Storage Spaces', 17: 'NVMe',
};

type Raw = Record<string, unknown>;

const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, 256) : null;
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

export function healthFromCode(code: unknown): Health {
  if (code === 0) return 'healthy';
  if (code === 1) return 'warning';
  if (code === 2) return 'critical';
  return 'unknown';
}

export function mediaType(media: unknown, bus: unknown): MediaType {
  if (bus === 17) return 'NVMe';
  if (media === 3) return 'HDD';
  if (media === 4) return 'SSD';
  if (media === 5) return 'SCM';
  return 'unknown';
}

export function maskSerial(serial: string | null): string | null {
  if (!serial) return null;
  return serial.length <= 4 ? '••••' : '••••' + serial.slice(-4);
}

function parsePartition(value: unknown): Partition | null {
  const p = obj(value);
  const number = num(p.number);
  const sizeBytes = num(p.sizeBytes);
  const offsetBytes = num(p.offsetBytes);
  if (number === null || sizeBytes === null || offsetBytes === null) return null;
  return {
    number, sizeBytes, offsetBytes,
    driveLetter: text(p.driveLetter),
    fileSystem: text(p.fileSystem),
    label: text(p.label),
    freeBytes: num(p.freeBytes),
  };
}

/** Validates the helper's JSON. Missing values stay null and are never replaced by zero. */
export function parseInventory(json: string): Inventory {
  const root = obj(JSON.parse(json));
  if (!Array.isArray(root.disks)) throw new Error('Invalid helper output: disks missing');
  const disks = root.disks.map((value, index): Disk => {
    const d = obj(value);
    const style = d.partitionStyle === 1 ? 'MBR' : d.partitionStyle === 2 ? 'GPT' : null;
    return {
      id: text(d.id) ?? `disk-${index}`,
      number: num(d.number),
      model: text(d.model),
      manufacturer: text(d.manufacturer),
      serial: text(d.serial),
      sizeBytes: num(d.sizeBytes),
      media: mediaType(d.mediaType, d.busType),
      bus: typeof d.busType === 'number' ? BUS[d.busType] ?? null : null,
      windowsHealth: healthFromCode(d.healthStatus),
      isSystem: typeof d.isSystem === 'boolean' ? d.isSystem : null,
      partitionStyle: style,
      partitions: list(d.partitions).map(parsePartition).filter((p): p is Partition => p !== null),
    };
  });
  return {
    disks,
    warnings: list(root.warnings).map(text).filter((w): w is string => w !== null),
    scannedAt: text(root.scannedAt) ?? new Date().toISOString(),
  };
}

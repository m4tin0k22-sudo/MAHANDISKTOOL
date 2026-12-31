import type { Inventory, SystemInfo } from './inventory';

export type Command = 'smart' | 'activity' | 'events' | 'scan' | 'bench' | 'writebench' | 'check' | 'format' | 'convert' | 'createPartition' | 'deletePartition';
export interface Settings { slowMs: number; blockKb: number; maxMbps: number }
export interface HistoryRow { id: number; at: string; kind: string; diskId: string; data: unknown }

export interface MdtApi {
  getSystem(): Promise<SystemInfo>;
  getInventory(): Promise<Inventory>;
  revealSerial(diskId: string): Promise<string | null>;
  /** Runs one helper command. The main process validates the arguments and confirms destructive ones. */
  run(command: Command, args?: Record<string, unknown>): Promise<unknown>;
  control(action: 'pause' | 'resume' | 'cancel'): void;
  onProgress(listener: (command: Command, data: unknown) => void): () => void;
  history(diskId?: string): Promise<HistoryRow[]>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<Settings>;
  exportReport(diskId: string, format: 'pdf' | 'json'): Promise<string | null>;
  minimize(): void;
  toggleMaximize(): void;
  close(): void;
}

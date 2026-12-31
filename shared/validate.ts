import type { Command, Settings } from './api';

type Kind = 'int' | 'bool' | 'letter' | 'id' | 'label' | 'fs' | 'mode';
const volume = { disk: 'int', id: 'id', letter: 'letter' } as const;
const format = { fileSystem: 'fs', label: 'label', allocationUnit: 'int', full: 'bool' } as const;

const SHAPES: Record<Command, Record<string, Kind>> = {
  smart: { disk: 'int' },
  activity: {},
  events: {},
  scan: { disk: 'int', id: 'id', blockKb: 'int', maxMbps: 'int', slowMs: 'int', mode: 'mode' },
  bench: { disk: 'int', id: 'id' },
  writebench: volume,
  check: { ...volume, fix: 'bool' },
  format: { ...volume, ...format },
  convert: volume,
  createPartition: { disk: 'int', id: 'id', sizeMb: 'int', ...format },
  deletePartition: { disk: 'int', id: 'id', offset: 'int' },
};

const CHECKS: Record<Kind, (v: unknown) => boolean> = {
  int: (v) => Number.isSafeInteger(v) && (v as number) >= 0,
  bool: (v) => typeof v === 'boolean',
  letter: (v) => typeof v === 'string' && /^[A-Z]$/.test(v),
  id: (v) => typeof v === 'string' && v.length > 0 && v.length <= 256 && !/[\r\n]/.test(v),
  label: (v) => typeof v === 'string' && v.length <= 32 && !/[\x00-\x1f\\/:*?"<>|]/.test(v),
  fs: (v) => ['NTFS', 'FAT32', 'exFAT', 'ReFS'].includes(v as string),
  mode: (v) => v === 'quick' || v === 'full',
};

/** Returns only the expected, type-checked fields; throws on anything else. */
export function validate(command: unknown, args: unknown): { command: Command; args: Record<string, unknown> } {
  if (typeof command !== 'string' || !Object.prototype.hasOwnProperty.call(SHAPES, command)) throw new Error('Unknown command');
  const input = (args ?? {}) as Record<string, unknown>;
  const clean: Record<string, unknown> = {};
  for (const [key, kind] of Object.entries(SHAPES[command as Command])) {
    if (!CHECKS[kind](input[key])) throw new Error(`Invalid argument: ${key}`);
    clean[key] = input[key];
  }
  return { command: command as Command, args: clean };
}

export function cleanSettings(value: unknown): Settings {
  const v = (value ?? {}) as Partial<Settings>;
  const pick = (n: unknown, min: number, max: number, fallback: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
  return { slowMs: pick(v.slowMs, 20, 5000, 500), blockKb: pick(v.blockKb, 64, 8192, 1024), maxMbps: pick(v.maxMbps, 0, 10000, 0) };
}

export function isDestructive(command: Command, args: Record<string, unknown>): boolean {
  return ['format', 'convert', 'createPartition', 'deletePartition', 'writebench'].includes(command) || (command === 'check' && args.fix === true);
}

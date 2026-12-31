import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import type { MdtApi, Settings } from '../../shared/api';
import type { SmartData } from '../../shared/health';
import type { Disk, Health, Partition } from '../../shared/inventory';

declare global { interface Window { mdt: MdtApi } }

export interface PageProps {
  disk: Disk;
  smart: SmartData | null;
  settings: Settings;
  /** A disk operation is running. */
  busy: boolean;
  progress: Record<string, unknown>;
  run: <T>(command: Parameters<MdtApi['run']>[0], args?: Record<string, unknown>) => Promise<T | null>;
  reload: () => Promise<void>;
  note: (text: string) => void;
}

export const HEALTH: Record<Health, string> = { healthy: 'سالم', warning: 'هشدار', critical: 'بحرانی', unknown: 'نامشخص' };
export const NA = 'در دسترس نیست';

export function size(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return NA;
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = bytes > 0 ? Math.max(0, Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)) : 0;
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}
export const show = (v: number | null | undefined, unit = '') => (v === null || v === undefined ? NA : `${v.toLocaleString('en-US')}${unit}`);

export const KV = ({ label, value }: { label: string; value: string | null }) => (
  <div className="kv"><span className="muted">{label}</span><span dir="auto">{value ?? NA}</span></div>
);

export function SectorMap({ cells }: { cells?: number[] }) {
  const list = cells ?? Array<number>(600).fill(0);
  return (
    <>
      <div className="map">{list.map((c, i) => <i key={i} className={`s${c}`} />)}</div>
      <div className="legend"><span><i className="s1" />سالم</span><span><i className="s2" />کند</span><span><i className="s3" />خطای خواندن</span><span><i className="s0" />بررسی نشده</span></div>
    </>
  );
}

export function LineChart({ labels, values, title }: { labels: string[]; values: number[]; title: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const chart = new Chart(ref.current!, {
      type: 'line',
      data: { labels, datasets: [{ label: title, data: values, borderColor: '#22f58a', backgroundColor: '#22f58a22', fill: true, tension: 0.25 }] },
      options: { animation: false, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#dfe7e3' } } }, scales: { x: { ticks: { color: '#7f8f88' } }, y: { ticks: { color: '#7f8f88' } } } },
    });
    return () => chart.destroy();
  }, [labels, values, title]);
  return <div className="chart"><canvas ref={ref} /></div>;
}

export function VolumeSelect({ parts, value, onChange }: { parts: Partition[]; value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">انتخاب درایو…</option>
      {parts.filter((p) => p.driveLetter).map((p) => (
        <option key={p.number} value={p.driveLetter!}>{p.driveLetter}: {p.label} ({p.fileSystem ?? '?'}, {size(p.sizeBytes)})</option>
      ))}
    </select>
  );
}

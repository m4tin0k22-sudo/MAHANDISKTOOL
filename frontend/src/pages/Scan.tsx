import { useState } from 'react';
import { KV, PageProps, SectorMap, size, VolumeSelect } from '../common';

export interface ScanResult {
  cells: number[]; done: number; total: number; slow: number; errors: number; mbps: number; maxLatencyMs: number;
  seconds: number; cancelled: boolean; mode: string; blockBytes: number; bad: { offset: number; ms: number; error: number }[];
}
interface Bench { sequentialReadMbps: number; randomReadIops: number; averageLatencyMs: number; p99LatencyMs: number }

export function ScanPage({ disk, settings, busy, progress, run, note }: PageProps) {
  const [result, setResult] = useState<ScanResult | null>(null);
  const [bench, setBench] = useState<Bench | null>(null);
  const [write, setWrite] = useState<number | null>(null);
  const [letter, setLetter] = useState('');
  const [lines, setLines] = useState<string[]>([]);
  const [paused, setPaused] = useState(false);
  const [scanning, setScanning] = useState(false);
  const live = scanning ? (progress.scan as ScanResult | undefined) : undefined;
  const view = live ?? result;
  const percent = view ? Math.floor((view.done / view.total) * 100) : 0;
  const target = { disk: disk.number, id: disk.id };
  const checkLine = (progress.check as { line?: string } | undefined)?.line;

  async function scan(mode: 'quick' | 'full') {
    delete progress.scan;
    setResult(null); setPaused(false); setScanning(true);
    setResult(await run<ScanResult>('scan', { ...target, ...settings, mode }));
    setScanning(false);
  }
  async function check(fix: boolean) {
    setLines([]);
    const r = await run<{ ok: boolean; exitCode: number }>('check', { ...target, letter, fix });
    if (r) { setLines([r.ok ? 'بررسی تمام شد.' : `chkdsk کد ${r.exitCode} برگرداند؛ مشکل برطرف نشده یا بررسی کامل نشده است.`]); note(`chkdsk ${letter}: کد ${r.exitCode}`); }
  }

  return (
    <div className="page grid2">
      <section className="panel">
        <h2>اسکن سطح دیسک (فقط خواندنی)</h2>
        <p className="muted">اگر دیسک نشانهٔ خرابی دارد، اول از داده‌ها بکاپ بگیرید. اسکن کامل ممکن است ساعت‌ها طول بکشد.</p>
        <div className="buttons">
          <button className="action" disabled={busy} onClick={() => void scan('quick')}>اسکن سریع (نمونه‌برداری)</button>
          <button className="action" disabled={busy} onClick={() => void scan('full')}>اسکن کامل</button>
          <button className="action" disabled={!scanning} onClick={() => { window.mdt.control(paused ? 'resume' : 'pause'); setPaused(!paused); }}>{paused ? 'ادامه' : 'مکث'}</button>
          <button className="action" disabled={!scanning} onClick={() => window.mdt.control('cancel')}>لغو</button>
        </div>
        <progress max={100} value={percent} />
        <SectorMap cells={view?.cells} />
        {view && <>
          <KV label="پیشرفت" value={`${percent}%${view.cancelled ? ' (لغو شد)' : ''}`} />
          <KV label="سرعت خواندن" value={`${view.mbps} MB/s`} />
          <KV label="بلوک کند / خطا" value={`${view.slow} / ${view.errors}`} />
          <KV label="بیشترین تأخیر" value={`${view.maxLatencyMs} ms`} />
          {view.mode === 'quick' && <p className="muted">اسکن سریع فقط بخشی از دیسک را می‌خواند و سالم بودن کل آن را ثابت نمی‌کند.</p>}
          {view.bad.slice(0, 20).map((b) => <KV key={b.offset} label={`offset ${size(b.offset)}`} value={b.error ? `خطای ${b.error}` : `${b.ms} ms`} />)}
        </>}
      </section>
      <section className="panel">
        <h2>بنچمارک</h2>
        <div className="buttons">
          <button className="action" disabled={busy} onClick={async () => setBench(await run<Bench>('bench', target))}>تست خواندن (امن)</button>
        </div>
        {bench && <>
          <KV label="خواندن ترتیبی" value={`${bench.sequentialReadMbps} MB/s`} />
          <KV label="خواندن تصادفی 4K" value={`${bench.randomReadIops} IOPS`} />
          <KV label="تأخیر میانگین / p99" value={`${bench.averageLatencyMs} / ${bench.p99LatencyMs} ms`} />
        </>}
        <h2>مرکز تعمیر منطقی</h2>
        <VolumeSelect parts={disk.partitions} value={letter} onChange={setLetter} />
        <div className="buttons">
          <button className="action" disabled={busy || !letter} onClick={() => void check(false)}>بررسی فایل‌سیستم</button>
          <button className="action" disabled={busy || !letter} onClick={() => void check(true)}>تعمیر فایل‌سیستم</button>
          <button className="action" disabled={busy || !letter} onClick={async () => setWrite((await run<{ sequentialWriteMbps: number }>('writebench', { ...target, letter }))?.sequentialWriteMbps ?? null)}>تست نوشتن (۱۲۸ مگابایت)</button>
        </div>
        {write !== null && <KV label="نوشتن ترتیبی" value={`${write} MB/s`} />}
        <p className="muted">تعمیر منطقی، بد سکتور فیزیکی را درمان نمی‌کند.</p>
        <pre dir="ltr">{[checkLine, ...lines].filter(Boolean).join('\n')}</pre>
      </section>
    </div>
  );
}

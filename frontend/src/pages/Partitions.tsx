import { useState } from 'react';
import { PageProps, size } from '../common';
import { DEFAULT_FORMAT, FormatFields } from './Format';

export function PartitionsPage({ disk, busy, run, reload, note }: PageProps) {
  const [sizeMb, setSizeMb] = useState(0);
  const [options, setOptions] = useState(DEFAULT_FORMAT);
  const [backup, setBackup] = useState(false);
  const locked = disk.isSystem !== false;
  const total = disk.sizeBytes ?? 0;

  async function go(command: 'createPartition' | 'deletePartition', args: Record<string, unknown>) {
    const r = await run<{ message: string }>(command, { disk: disk.number, id: disk.id, ...args });
    setBackup(false);
    if (r) note(r.message);
    await reload();
  }

  return (
    <div className="page grid2">
      <section className="panel">
        <h2>چیدمان دیسک {disk.number} ({disk.partitionStyle ?? 'بدون جدول پارتیشن'})</h2>
        {locked && <p className="critical">دیسک ویندوز: فقط مشاهده.</p>}
        {total > 0 && (
          <svg width="100%" height="28" direction="ltr">
            <rect width="100%" height="28" fill="#1b2b24" />
            {disk.partitions.map((p) => <rect key={p.number} x={`${(p.offsetBytes / total) * 100}%`} width={`${Math.max(0.4, (p.sizeBytes / total) * 100 - 0.2)}%`} height="28" fill={p.isProtected ? '#64748b' : '#10b981'} />)}
          </svg>
        )}
        <table>
          <thead><tr>{['#', 'درایو', 'برچسب', 'File system', 'اندازه', 'خالی', ''].map((h, i) => <th key={i} className="muted">{h}</th>)}</tr></thead>
          <tbody>{disk.partitions.map((p) => (
            <tr key={p.number}>
              <td>{p.number}</td><td>{p.driveLetter ?? '—'}</td><td dir="auto">{p.label ?? '—'}</td><td>{p.fileSystem ?? '—'}</td>
              <td><bdi>{size(p.sizeBytes)}</bdi></td><td><bdi>{size(p.freeBytes)}</bdi></td>
              <td>{p.isProtected || locked ? <span className="tag">محافظت‌شده</span> :
                <button className="critical" disabled={busy || !backup} onClick={() => void go('deletePartition', { offset: p.offsetBytes })}>حذف</button>}</td>
            </tr>
          ))}</tbody>
        </table>
        <label><input type="checkbox" checked={backup} onChange={(e) => setBackup(e.target.checked)} />از داده‌ها بکاپ گرفته‌ام (برای فعال شدن حذف و ساخت)</label>
      </section>
      <section className="panel">
        <h2>ساخت پارتیشن در فضای خالی</h2>
        <label>اندازه به MB (صفر = همهٔ فضای خالی)<input type="number" min={0} value={sizeMb} onChange={(e) => setSizeMb(Math.max(0, Math.floor(Number(e.target.value))))} /></label>
        <FormatFields value={options} onChange={setOptions} />
        <button className="action" disabled={busy || locked || !backup || !disk.partitionStyle} onClick={() => void go('createPartition', { sizeMb, ...options })}>ساخت و فرمت</button>
        {!disk.partitionStyle && <p className="muted">دیسک Initialize نشده است؛ اول آن را در Disk Management آماده کنید.</p>}
        {busy && <progress />}
      </section>
    </div>
  );
}

import { useState } from 'react';
import { KV, PageProps, size, VolumeSelect } from '../common';

export function FormatFields({ value, onChange }: { value: FormatOptions; onChange: (v: FormatOptions) => void }) {
  const set = (patch: Partial<FormatOptions>) => onChange({ ...value, ...patch });
  return (
    <>
      <label>File system
        <select value={value.fileSystem} onChange={(e) => set({ fileSystem: e.target.value })}>
          {['NTFS', 'FAT32', 'exFAT', 'ReFS'].map((f) => <option key={f}>{f}</option>)}
        </select>
      </label>
      <label>Volume label<input maxLength={value.fileSystem === 'NTFS' ? 32 : 11} value={value.label} onChange={(e) => set({ label: e.target.value })} /></label>
      <label>Allocation unit
        <select value={value.allocationUnit} onChange={(e) => set({ allocationUnit: Number(e.target.value) })}>
          {[0, 4096, 8192, 16384, 32768, 65536].map((n) => <option key={n} value={n}>{n ? size(n) : 'پیش‌فرض'}</option>)}
        </select>
      </label>
      <label><input type="checkbox" checked={value.full} onChange={(e) => set({ full: e.target.checked })} />فرمت کامل (کندتر)</label>
    </>
  );
}
export interface FormatOptions { fileSystem: string; label: string; allocationUnit: number; full: boolean }
export const DEFAULT_FORMAT: FormatOptions = { fileSystem: 'NTFS', label: '', allocationUnit: 0, full: false };

export function FormatPage({ disk, busy, run, reload, note }: PageProps) {
  const [letter, setLetter] = useState('');
  const [options, setOptions] = useState(DEFAULT_FORMAT);
  const [backup, setBackup] = useState(false);
  const [typed, setTyped] = useState('');
  const part = disk.partitions.find((p) => p.driveLetter === letter);
  const blocked = disk.isSystem !== false || part?.isProtected;
  const ready = !busy && !!part && !blocked && backup && typed.toUpperCase() === letter;

  async function go(command: 'format' | 'convert') {
    const r = await run<{ message: string }>(command, { disk: disk.number, id: disk.id, letter, ...(command === 'format' ? options : {}) });
    setTyped(''); setBackup(false);
    if (r) { note(r.message); await reload(); }
  }

  return (
    <div className="page grid2">
      <section className="panel">
        <h2>فرمت</h2>
        {disk.isSystem !== false && <p className="critical">دیسک ویندوز است؛ فرمت و تبدیل روی آن غیرفعال است.</p>}
        <VolumeSelect parts={disk.partitions} value={letter} onChange={(v) => { setLetter(v); setTyped(''); }} />
        <KV label="دیسک" value={`${disk.number}: ${disk.model ?? ''} (${size(disk.sizeBytes)})`} />
        {part && <KV label="درایو" value={`${letter}: ${part.label ?? ''} — ${part.fileSystem ?? '?'} — ${size(part.sizeBytes)}`} />}
        <FormatFields value={options} onChange={setOptions} />
        <label><input type="checkbox" checked={backup} onChange={(e) => setBackup(e.target.checked)} />از داده‌ها بکاپ گرفته‌ام</label>
        <label>برای تأیید، حرف درایو را بنویسید<input value={typed} maxLength={1} dir="ltr" onChange={(e) => setTyped(e.target.value)} /></label>
        <button className="action danger" disabled={!ready} onClick={() => void go('format')}>فرمت (همهٔ داده‌های این درایو پاک می‌شود)</button>
        {busy && <progress />}
      </section>
      <section className="panel">
        <h2>تبدیل فرمت</h2>
        <p>فقط تبدیل <b>FAT/FAT32 به NTFS</b> بدون پاک کردن انجام می‌شود. قطع برق در حین کار می‌تواند به داده آسیب بزند.</p>
        <p>سایر تبدیل‌ها (مثل NTFS به FAT32 یا exFAT) نیاز به بکاپ و فرمت دارند و داده‌ها را حفظ نمی‌کنند.</p>
        <p className="muted">درایو و تأیید را در بخش فرمت انتخاب کنید.</p>
        <button className="action" disabled={!ready || !['FAT', 'FAT32'].includes(part?.fileSystem ?? '')} onClick={() => void go('convert')}>تبدیل به NTFS</button>
      </section>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Disk, Health, Inventory, MdtApi, Partition, SystemInfo } from '../../shared/inventory';
import './styles.css';

declare global { interface Window { mdt: MdtApi } }

const HEALTH: Record<Health, string> = { healthy: 'سالم', warning: 'هشدار', critical: 'بحرانی', unknown: 'نامشخص' };
const NA = 'در دسترس نیست';
const SOON = ['بررسی سلامت هارد', 'اسکن و تعمیر', 'فرمت و تبدیل فرمت', 'مدیریت پارتیشن', 'تشخیص هدها', 'مانیتور SMART', 'تنظیمات پیشرفته', 'گزارش‌ها'];
const ACTIONS = ['اسکن سریع', 'تعمیر فایل‌سیستم', 'فرمت درایو', 'تبدیل فرمت'];
const SMART = ['دما', 'ساعات کارکرد', 'سکتورهای جابه‌جاشده', 'سکتورهای در انتظار', 'خطاهای خواندن', 'خطاهای نوشتن'];

function size(bytes: number | null): string {
  if (bytes === null) return NA;
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = bytes > 0 ? Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1) : 0;
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

const clock = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60].map((n) => String(n).padStart(2, '0')).join(':');

const KV = ({ label, value }: { label: string; value: string | null }) => (
  <div className="kv"><span className="muted">{label}</span><span dir="auto">{value ?? NA}</span></div>
);

// SVG attributes are used for bar widths because the CSP blocks inline styles.
function Usage({ part }: { part: Partition }) {
  if (part.freeBytes === null || part.sizeBytes <= 0) return <div className="muted">فضای مصرفی: {NA}</div>;
  const used = Math.round(Math.min(1, Math.max(0, 1 - part.freeBytes / part.sizeBytes)) * 100);
  return (
    <>
      <div className="line muted"><span>آزاد <bdi>{size(part.freeBytes)}</bdi></span><span>{used}% پر</span></div>
      <svg className="bar" direction="ltr">
        <rect width="100%" height="6" rx="3" fill="#1b2b24" />
        <rect width={`${used}%`} height="6" rx="3" fill="#22f58a" />
      </svg>
    </>
  );
}

function DriveList({ disks, selected, onSelect }: { disks: Disk[]; selected?: string; onSelect: (id: string) => void }) {
  return (
    <section className="panel">
      <h2>لیست درایوها</h2>
      {disks.map((d) => {
        const volumes = d.partitions.filter((p) => p.driveLetter);
        return (
          <button key={d.id} className={`drive ${d.id === selected ? 'active' : ''}`} onClick={() => onSelect(d.id)}>
            <div className="line"><b className="ltr">{d.model ?? NA}</b><span className="tag">{d.media === 'unknown' ? '?' : d.media}</span></div>
            <div className="muted ltr">{size(d.sizeBytes)}</div>
            {volumes.map((p) => (
              <div key={p.number}>
                <div className="ltr">{p.driveLetter}:\ {p.label}</div>
                <Usage part={p} />
              </div>
            ))}
          </button>
        );
      })}
    </section>
  );
}

function Status({ disk }: { disk?: Disk }) {
  const health = disk?.windowsHealth ?? 'unknown';
  return (
    <section className={`panel center ${health}`}>
      <svg className="ring" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="9" />
        <text x="60" y="68" textAnchor="middle" fill="currentColor" fontSize="22" fontWeight="700">{HEALTH[health]}</text>
      </svg>
      <b>وضعیت گزارش‌شده توسط Windows</b>
      <span className="muted">این درصد سلامت یا نتیجهٔ SMART نیست.</span>
    </section>
  );
}

function Details({ disk }: { disk?: Disk }) {
  const [tab, setTab] = useState<'info' | 'parts'>('info');
  const [serial, setSerial] = useState<string | null>(null);
  return (
    <section className="panel">
      <div className="tabs">
        <button className={tab === 'info' ? 'active' : ''} onClick={() => setTab('info')}>جزئیات دیسک</button>
        <button className={tab === 'parts' ? 'active' : ''} onClick={() => setTab('parts')}>پارتیشن‌ها</button>
      </div>
      {!disk ? <p className="muted">دیسکی انتخاب نشده است.</p> : tab === 'info' ? (
        <div className="split">
          <div>
            <KV label="مدل" value={disk.model} />
            <KV label="رابط" value={disk.bus} />
            <KV label="ظرفیت" value={size(disk.sizeBytes)} />
            <KV label="نوع" value={disk.media === 'unknown' ? null : disk.media} />
            <KV label="Partition style" value={disk.partitionStyle} />
            <KV label="Serial" value={serial ?? disk.serial} />
            {disk.serial && (
              <button className="green" onClick={async () => setSerial(serial ? null : await window.mdt.revealSerial(disk.id))}>
                {serial ? 'پنهان کردن Serial' : 'نمایش Serial'}
              </button>
            )}
          </div>
          <div>
            <h2>نقشهٔ سکتورها <span className="muted">(بررسی نشده)</span></h2>
            <div className="map">{Array.from({ length: 240 }, (_, i) => <i key={i} />)}</div>
          </div>
        </div>
      ) : (
        <table>
          <thead><tr>{['#', 'درایو', 'برچسب', 'File system', 'اندازه', 'فضای خالی'].map((h) => <th key={h} className="muted">{h}</th>)}</tr></thead>
          <tbody>
            {disk.partitions.map((p) => (
              <tr key={p.number}>
                <td>{p.number}</td><td className="ltr">{p.driveLetter ? `${p.driveLetter}:` : '—'}</td><td dir="auto">{p.label ?? '—'}</td>
                <td>{p.fileSystem ?? NA}</td><td><bdi>{size(p.sizeBytes)}</bdi></td><td><bdi>{size(p.freeBytes)}</bdi></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function App() {
  const [data, setData] = useState<Inventory | null>(null);
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [events, setEvents] = useState<{ time: string; text: string }[]>([]);

  const note = useCallback((text: string) => {
    setEvents((old) => [{ time: new Date().toLocaleTimeString('en-GB'), text }, ...old].slice(0, 30));
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const next = await window.mdt.getInventory();
      setData(next);
      note(`${next.disks.length} دیسک شناسایی شد.`);
      next.warnings.forEach(note);
    } catch (e) {
      setData(null);
      note(`خواندن دیسک‌ها ناموفق بود: ${(e as Error).message}`);
    } finally { setBusy(false); }
  }, [note]);

  useEffect(() => {
    window.mdt.getSystem().then(setSystem, (e: Error) => note(e.message));
    void load();
    const started = Date.now();
    const timer = setInterval(() => setElapsed((Date.now() - started) / 1000), 1000);
    return () => clearInterval(timer);
  }, [load, note]);

  const disk = data?.disks.find((d) => d.id === selected) ?? data?.disks[0];
  return (
    <div className="app">
      <aside className="panel side">
        <div className="brand"><b>MDT</b><span>MAHAN DISK TOOL</span><div className="muted">Diagnose . Repair . Optimize</div></div>
        <button className="nav active">داشبورد</button>
        {SOON.map((n) => <button key={n} className="nav" disabled><span>{n}</span><span className="tag">به‌زودی</span></button>)}
        <div className="version muted">Version 0.1.0</div>
      </aside>

      <main className="main">
        <header className="panel top drag">
          <div><b>وضعیت کلی</b><div className="green">{busy ? 'در حال خواندن دیسک‌ها…' : data ? `${data.disks.length} دیسک شناسایی شده` : NA}</div></div>
          <div className="ltr">{system ? `${system.osName} ${system.arch}` : NA}</div>
          <div className="ltr">RAM {system ? size(system.ramBytes) : NA}</div>
          <div>زمان کارکرد سیستم <bdi>{system ? clock(system.uptimeSeconds + elapsed) : NA}</bdi></div>
          <div className="win">
            <button aria-label="minimize" onClick={() => window.mdt.minimize()}>—</button>
            <button aria-label="maximize" onClick={() => window.mdt.toggleMaximize()}>▢</button>
            <button aria-label="close" onClick={() => window.mdt.close()}>✕</button>
          </div>
        </header>

        <div className="row r1">
          <DriveList disks={data?.disks ?? []} selected={disk?.id} onSelect={setSelected} />
          <Status disk={disk} />
          <section className="panel">
            <h2>اطلاعات S.M.A.R.T</h2>
            {SMART.map((s) => <KV key={s} label={s} value={null} />)}
          </section>
        </div>

        <div className="row r2">
          <Details key={disk?.id} disk={disk} />
          <section className="panel">
            <h2>عملیات سریع</h2>
            <button className="action" disabled={busy} onClick={load}>بازخوانی دیسک‌ها</button>
            {ACTIONS.map((a) => <button key={a} className="action" disabled>{a} (به‌زودی)</button>)}
          </section>
        </div>

        <div className="row r3">
          <section className="panel center unknown"><h2>اسکن سطح دیسک</h2><span>هنوز پیاده‌سازی نشده است.</span></section>
          <section className="panel center unknown"><h2>تشخیص و بررسی هدها</h2><span>تعداد و وضعیت هدها خوانده نمی‌شود.</span></section>
          <section className="panel">
            <h2>لاگ فعالیت‌ها</h2>
            {events.map((e, i) => <div key={i} className="kv"><span dir="auto">{e.text}</span><span className="muted">{e.time}</span></div>)}
          </section>
        </div>
      </main>

      <footer className="foot">
        <span>{busy ? 'در حال کار' : 'آماده به کار'}</span>
        <span className="green ltr">MAHAN DISK TOOL | Professional Disk Diagnostic Software</span>
        <span className="muted ltr">Powered by Node.js</span>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);

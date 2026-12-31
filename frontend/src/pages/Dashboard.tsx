import { useState } from 'react';
import { interpret, metrics } from '../../../shared/health';
import type { Disk, Partition } from '../../../shared/inventory';
import { HEALTH, KV, PageProps, SectorMap, show, size } from '../common';
import type { ScanResult } from './Scan';

// SVG attributes are used for bar widths because the CSP blocks inline styles.
function Usage({ part }: { part: Partition }) {
  if (part.freeBytes === null || part.sizeBytes <= 0) return null;
  const used = Math.round(Math.min(1, Math.max(0, 1 - part.freeBytes / part.sizeBytes)) * 100);
  return (
    <>
      <div className="line muted"><span>آزاد <bdi>{size(part.freeBytes)}</bdi></span><span>{used}% پر</span></div>
      <svg className="bar" direction="ltr"><rect width="100%" height="6" rx="3" fill="#1b2b24" /><rect width={`${used}%`} height="6" rx="3" fill="#22f58a" /></svg>
    </>
  );
}

interface Props extends PageProps {
  disks: Disk[];
  onSelect: (id: string) => void;
  go: (page: string) => void;
  events: { time: string; text: string }[];
  lastScan: ScanResult | null;
}

export function Dashboard({ disks, disk, smart, onSelect, go, events, lastScan, busy, reload }: Props) {
  const [serial, setSerial] = useState<{ id: string; value: string | null } | null>(null);
  const verdict = interpret(smart);
  const m = metrics(smart);
  const shown = serial?.id === disk.id ? serial.value : null;
  return (
    <>
      <div className="row r1">
        <section className="panel">
          <h2>لیست درایوها</h2>
          {disks.map((d) => (
            <button key={d.id} className={`drive ${d.id === disk.id ? 'active' : ''}`} onClick={() => onSelect(d.id)}>
              <div className="line"><b className="ltr">{d.model ?? '?'}</b><span className="tag">{d.media === 'unknown' ? (d.bus ?? '?') : d.media}</span></div>
              <div className="muted ltr">{size(d.sizeBytes)}</div>
              {d.partitions.filter((p) => p.driveLetter).map((p) => <div key={p.number}><div className="ltr">{p.driveLetter}:\ {p.label}</div><Usage part={p} /></div>)}
            </button>
          ))}
        </section>
        <section className={`panel center ${verdict.health}`}>
          <svg className="ring" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="9" />
            <text x="60" y="68" textAnchor="middle" fill="currentColor" fontSize="22" fontWeight="700">{HEALTH[verdict.health]}</text>
          </svg>
          <b>سلامت دیسک</b><span className="muted">{verdict.reasons[0]}</span>
        </section>
        <section className="panel">
          <h2>اطلاعات S.M.A.R.T</h2>
          <KV label="دما" value={show(m.temperature, ' °C')} />
          <KV label="ساعات کارکرد" value={show(m.powerOnHours)} />
          <KV label="سکتورهای جابه‌جاشده" value={show(m.reallocated)} />
          <KV label="سکتورهای در انتظار" value={show(m.pending)} />
          <KV label="خطاهای خواندن" value={show(m.readErrors)} />
          <KV label="خطاهای نوشتن" value={show(m.writeErrors)} />
        </section>
      </div>
      <div className="row r2">
        <section className="panel split">
          <div>
            <h2>جزئیات دیسک</h2>
            <KV label="مدل" value={disk.model} />
            <KV label="سازنده" value={disk.manufacturer} />
            <KV label="رابط" value={disk.bus} />
            <KV label="ظرفیت" value={size(disk.sizeBytes)} />
            <KV label="Partition style" value={disk.partitionStyle} />
            <KV label="Serial" value={shown ?? disk.serial} />
            {disk.serial && <button className="green" onClick={async () => setSerial(shown ? null : { id: disk.id, value: await window.mdt.revealSerial(disk.id) })}>{shown ? 'پنهان کردن Serial' : 'نمایش Serial'}</button>}
          </div>
          <div><h2>نقشهٔ سکتورها <span className="muted">{lastScan ? '(آخرین اسکن)' : '(بررسی نشده)'}</span></h2><SectorMap cells={lastScan?.cells} /></div>
        </section>
        <section className="panel">
          <h2>عملیات سریع</h2>
          <button className="action" disabled={busy} onClick={() => void reload()}>بازخوانی دیسک‌ها</button>
          <button className="action" onClick={() => go('scan')}>اسکن و تعمیر</button>
          <button className="action" onClick={() => go('format')}>فرمت و تبدیل</button>
          <button className="action" onClick={() => go('partitions')}>مدیریت پارتیشن</button>
          <button className="action" onClick={() => go('reports')}>گزارش‌ها</button>
        </section>
      </div>
      <div className="row r3">
        <section className="panel center">
          <h2>آخرین اسکن سطح</h2>
          {lastScan ? <span>{lastScan.mode === 'quick' ? 'سریع' : 'کامل'}: خطا {lastScan.errors}، کند {lastScan.slow}، {lastScan.mbps} MB/s</span> : <span className="muted">اسکنی ثبت نشده است.</span>}
          <button className="action" onClick={() => go('scan')}>باز کردن اسکنر</button>
        </section>
        <section className="panel center">
          <h2>تشخیص و بررسی هدها</h2>
          <span className="muted">شاخص‌های مرتبط از SMART؛ تست تک‌تک هدها پشتیبانی نمی‌شود.</span>
          <button className="action" onClick={() => go('heads')}>HEAD LAB</button>
        </section>
        <section className="panel">
          <h2>لاگ فعالیت‌ها</h2>
          {events.map((e, i) => <div key={i} className="kv"><span dir="auto">{e.text}</span><span className="muted">{e.time}</span></div>)}
        </section>
      </div>
    </>
  );
}

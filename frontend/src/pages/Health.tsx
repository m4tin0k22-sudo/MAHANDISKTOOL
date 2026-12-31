import { useEffect, useMemo, useState } from 'react';
import { ATTRIBUTE_NAMES, interpret, metrics, SmartData } from '../../../shared/health';
import { HEALTH, KV, LineChart, PageProps, show, size } from '../common';

export function HealthPage({ disk, smart, busy, run }: PageProps) {
  const [temps, setTemps] = useState<{ at: string; t: number }[]>([]);
  useEffect(() => {
    void window.mdt.history(disk.id).then((rows) => setTemps(rows.filter((r) => r.kind === 'smart')
      .map((r) => ({ at: new Date(r.at).toLocaleTimeString('en-GB'), t: metrics(r.data as SmartData).temperature }))
      .filter((x): x is { at: string; t: number } => x.t !== null).slice(0, 60).reverse()));
  }, [disk.id, smart]);
  const labels = useMemo(() => temps.map((x) => x.at), [temps]);
  const values = useMemo(() => temps.map((x) => x.t), [temps]);
  const verdict = interpret(smart);
  const m = metrics(smart);
  const n = smart?.nvme;

  return (
    <div className="page grid2">
      <section className="panel">
        <h2 className={verdict.health}>وضعیت: {HEALTH[verdict.health]}</h2>
        <ul>{verdict.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        <button className="action" disabled={busy} onClick={() => void run('smart', { disk: disk.number })}>خواندن دوبارهٔ SMART</button>
        <KV label="دما" value={show(m.temperature, ' °C')} />
        <KV label="ساعات کارکرد" value={show(m.powerOnHours)} />
        <KV label="دفعات روشن شدن" value={show(m.powerCycles)} />
        <KV label="Reallocated Sectors" value={show(m.reallocated)} />
        <KV label="Pending Sectors" value={show(m.pending)} />
        <KV label="Offline Uncorrectable" value={show(m.offlineUncorrectable)} />
        <KV label="Reported Uncorrectable" value={show(m.reportedUncorrectable)} />
        <KV label="Interface CRC Errors" value={show(m.crcErrors)} />
        <KV label="SSD Wear (Windows)" value={disk.media === 'HDD' ? 'کاربرد ندارد' : show(smart?.counters?.wear, '%')} />
        {n && <>
          <KV label="NVMe Critical Warning" value={show(n.criticalWarning)} />
          <KV label="Available Spare" value={show(n.availableSpare, '%')} />
          <KV label="Percentage Used" value={show(n.percentageUsed, '%')} />
          <KV label="Media / Data Integrity Errors" value={show(n.mediaErrors)} />
          <KV label="Unsafe Shutdowns" value={show(n.unsafeShutdowns)} />
          <KV label="کل خوانده‌شده" value={size(n.bytesRead)} />
          <KV label="کل نوشته‌شده" value={size(n.bytesWritten)} />
        </>}
        {smart?.notes.map((x) => <p key={x} className="muted" dir="auto">{x}</p>)}
      </section>
      <section className="panel">
        <h2>تاریخچهٔ دما</h2>
        {values.length ? <LineChart title="°C" labels={labels} values={values} /> : <p className="muted">دمایی ثبت نشده است.</p>}
        <h2>جدول ATA SMART</h2>
        {smart?.ata ? (
          <table>
            <thead><tr>{['ID', 'Attribute', 'Value', 'Worst', 'Threshold', 'Raw'].map((h) => <th key={h} className="muted">{h}</th>)}</tr></thead>
            <tbody>{smart.ata.attributes.map((a) => (
              <tr key={a.id}><td>{a.id}</td><td>{ATTRIBUTE_NAMES[a.id] ?? 'Vendor specific'}</td><td>{a.value}</td><td>{a.worst}</td><td>{a.threshold ?? '—'}</td><td>{a.raw}</td></tr>
            ))}</tbody>
          </table>
        ) : <p className="muted">این دیسک جدول ATA SMART ارائه نمی‌کند (NVMe، USB، RAID یا دیسک مجازی).</p>}
      </section>
    </div>
  );
}

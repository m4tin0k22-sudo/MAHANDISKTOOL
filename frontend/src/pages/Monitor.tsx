import { useEffect, useMemo, useState } from 'react';
import { KV, LineChart, PageProps, show, size } from '../common';

interface Activity { number: number; readBytes: number; writeBytes: number; queue: number; busyPercent: number }
interface LogEvent { time: string; source: string; id: number; level: number; disk: number | null; message: string }

export function MonitorPage({ disk, note }: PageProps) {
  const [samples, setSamples] = useState<(Activity & { at: string })[]>([]);
  const [events, setEvents] = useState<LogEvent[] | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: number;
    const tick = async () => {
      try {
        const r = (await window.mdt.run('activity')) as { disks: Activity[] };
        const mine = r.disks.find((d) => d.number === disk.number);
        if (alive && mine) setSamples((s) => [...s, { ...mine, at: new Date().toLocaleTimeString('en-GB') }].slice(-40));
      } catch (e) { note((e as Error).message); return; }
      if (alive) timer = window.setTimeout(tick, 2000);
    };
    void tick();
    window.mdt.run('events').then((r) => alive && setEvents((r as { events: LogEvent[] }).events), (e: Error) => note(e.message));
    return () => { alive = false; window.clearTimeout(timer); };
  }, [disk.number, note]);

  const last = samples[samples.length - 1];
  const labels = useMemo(() => samples.map((s) => s.at), [samples]);
  const values = useMemo(() => samples.map((s) => (s.readBytes + s.writeBytes) / 1048576), [samples]);
  const relevant = events?.filter((e) => e.disk === null || e.disk === disk.number);

  return (
    <div className="page grid2">
      <section className="panel">
        <h2>فعالیت زندهٔ دیسک {disk.number}</h2>
        <KV label="خواندن" value={last ? `${size(last.readBytes)}/s` : null} />
        <KV label="نوشتن" value={last ? `${size(last.writeBytes)}/s` : null} />
        <KV label="صف دیسک" value={show(last?.queue)} />
        <LineChart title="MB/s" labels={labels} values={values} />
      </section>
      <section className="panel">
        <h2>خطاهای ذخیره‌سازی در Event Log</h2>
        <p className="muted">رویدادهای بدون شمارهٔ دیسک را نمی‌توان با اطمینان به دیسک خاصی نسبت داد.</p>
        {!relevant ? <p>در حال خواندن…</p> : relevant.length === 0 ? <p>رویدادی ثبت نشده است.</p> : relevant.map((e, i) => (
          <div key={i} className="kv">
            <span dir="auto" className={e.level <= 2 ? 'critical' : 'warning'}>{e.source} #{e.id}{e.disk !== null ? ` · دیسک ${e.disk}` : ''} — {e.message}</span>
            <span className="muted">{new Date(e.time).toLocaleString('en-GB')}</span>
          </div>
        ))}
      </section>
    </div>
  );
}

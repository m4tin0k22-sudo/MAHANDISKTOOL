import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Settings } from '../../shared/api';
import type { SmartData } from '../../shared/health';
import type { Inventory, SystemInfo } from '../../shared/inventory';
import { NA, PageProps, size } from './common';
import { Dashboard } from './pages/Dashboard';
import { FormatPage } from './pages/Format';
import { HeadsPage } from './pages/Heads';
import { HealthPage } from './pages/Health';
import { MonitorPage } from './pages/Monitor';
import { PartitionsPage } from './pages/Partitions';
import { ReportsPage } from './pages/Reports';
import { ScanPage, ScanResult } from './pages/Scan';
import { SettingsPage } from './pages/Settings';
import './styles.css';

const NAV = [
  ['dashboard', 'داشبورد'], ['health', 'بررسی سلامت هارد'], ['scan', 'اسکن و تعمیر'], ['format', 'فرمت و تبدیل فرمت'],
  ['partitions', 'مدیریت پارتیشن'], ['heads', 'تشخیص هدها'], ['monitor', 'مانیتور SMART'], ['settings', 'تنظیمات پیشرفته'], ['reports', 'گزارش‌ها'],
] as const;

const clock = (s: number) => [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60].map((n) => String(n).padStart(2, '0')).join(':');

function App() {
  const [page, setPage] = useState<string>('dashboard');
  const [data, setData] = useState<Inventory | null>(null);
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [smart, setSmart] = useState<Record<string, SmartData>>({});
  const [lastScan, setLastScan] = useState<ScanResult | null>(null);
  const [settings, setSettings] = useState<Settings>({ slowMs: 500, blockKb: 1024, maxMbps: 0 });
  const [progress, setProgress] = useState<Record<string, unknown>>({});
  const [events, setEvents] = useState<{ time: string; text: string }[]>([]);
  const inventory = useRef<Inventory | null>(null);

  const note = useCallback((text: string) => {
    setEvents((old) => [{ time: new Date().toLocaleTimeString('en-GB'), text }, ...old].slice(0, 30));
  }, []);

  const load = useCallback(async () => {
    try {
      const next = await window.mdt.getInventory();
      inventory.current = next;
      setData(next);
      note(`${next.disks.length} دیسک شناسایی شد.`);
      next.warnings.forEach(note);
    } catch (e) { note(`خواندن دیسک‌ها ناموفق بود: ${(e as Error).message}`); }
  }, [note]);

  const disk = data?.disks.find((d) => d.id === selected) ?? data?.disks[0];

  const run = useCallback<PageProps['run']>(async <T,>(command: Parameters<PageProps['run']>[0], args?: Record<string, unknown>) => {
    const long = !['smart', 'activity', 'events'].includes(command);
    if (long) setRunning(true);
    try {
      const result = (await window.mdt.run(command, args)) as T | null;
      if (command === 'smart' && result) {
        const id = inventory.current?.disks.find((d) => d.number === args?.disk)?.id;
        if (id) setSmart((s) => ({ ...s, [id]: result as unknown as SmartData }));
      }
      if (command === 'scan' && result) setLastScan(result as unknown as ScanResult);
      return result;
    } catch (e) {
      note(`${command}: ${(e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`);
      return null;
    } finally { if (long) setRunning(false); }
  }, [note]);

  useEffect(() => {
    window.mdt.getSystem().then(setSystem, (e: Error) => note(e.message));
    window.mdt.getSettings().then(setSettings, (e: Error) => note(e.message));
    void load();
    const off = window.mdt.onProgress((command, value) => setProgress((p) => ({ ...p, [command]: value })));
    const started = Date.now();
    const timer = setInterval(() => setElapsed((Date.now() - started) / 1000), 1000);
    return () => { clearInterval(timer); off(); };
  }, [load, note]);

  // Read health data and the last stored scan whenever the selected disk changes.
  useEffect(() => {
    if (!disk) return;
    if (disk.number !== null) void run('smart', { disk: disk.number });
    setLastScan(null);
    void window.mdt.history(disk.id).then((rows) => {
      const found = rows.find((r) => r.kind === 'scan' && (r.data as ScanResult).cells);
      setLastScan(found ? (found.data as ScanResult) : null);
    });
  }, [disk?.id, run]);

  const props: PageProps | null = disk ? { disk, smart: smart[disk.id] ?? null, settings, busy: running, progress, run, reload: load, note } : null;

  function content() {
    if (page === 'settings') return <SettingsPage key={JSON.stringify(settings)} settings={settings} onSave={(s) => void window.mdt.saveSettings(s).then((v) => { setSettings(v); note('تنظیمات ذخیره شد.'); })} />;
    if (!props) return <div className="page"><section className="panel">{events[0]?.text ?? 'در حال خواندن دیسک‌ها…'}<button className="action" onClick={() => void load()}>تلاش دوباره</button></section></div>;
    const key = props.disk.id;
    switch (page) {
      case 'health': return <HealthPage key={key} {...props} />;
      case 'format': return <FormatPage key={key} {...props} />;
      case 'partitions': return <PartitionsPage key={key} {...props} />;
      case 'heads': return <HeadsPage key={key} {...props} />;
      case 'monitor': return <MonitorPage key={key} {...props} />;
      case 'reports': return <ReportsPage key={key} {...props} />;
      default: return <Dashboard {...props} disks={data!.disks} onSelect={(id) => { if (!running) setSelected(id); }} go={setPage} events={events} lastScan={lastScan} />;
    }
  }

  return (
    <div className="app">
      <aside className="panel side">
        <div className="brand"><b>MDT</b><span>MAHAN DISK TOOL</span><div className="muted">Diagnose . Repair . Optimize</div></div>
        {NAV.map(([id, label]) => <button key={id} data-page={id} className={`nav ${page === id ? 'active' : ''}`} onClick={() => setPage(id)}>{label}</button>)}
        <div className="version muted">Version 1.0.0</div>
      </aside>

      <main className={`main ${page === 'dashboard' && props ? '' : 'single'}`}>
        <header className="panel top drag">
          <div><b>وضعیت کلی</b><div className="green">{running ? 'عملیات در حال اجراست…' : data ? `${data.disks.length} دیسک شناسایی شده` : NA}</div></div>
          {page !== 'dashboard' && data && (
            <select value={disk?.id} disabled={running} onChange={(e) => setSelected(e.target.value)}>
              {data.disks.map((d) => <option key={d.id} value={d.id}>{d.number}: {d.model} ({size(d.sizeBytes)})</option>)}
            </select>
          )}
          <div className="ltr">{system ? `${system.osName} ${system.arch}` : NA}</div>
          <div className="ltr">RAM {system ? size(system.ramBytes) : NA}</div>
          <div>زمان کارکرد <bdi>{system ? clock(system.uptimeSeconds + elapsed) : NA}</bdi></div>
          <div className="win">
            <button aria-label="minimize" onClick={() => window.mdt.minimize()}>—</button>
            <button aria-label="maximize" onClick={() => window.mdt.toggleMaximize()}>▢</button>
            <button aria-label="close" onClick={() => window.mdt.close()}>✕</button>
          </div>
        </header>
        {/* The scanner stays mounted so a running scan keeps its controls. */}
        {props && <div hidden={page !== 'scan'} className="scroll"><ScanPage key={props.disk.id} {...props} /></div>}
        {page !== 'scan' && content()}
      </main>

      <footer className="foot">
        <span>{running ? 'در حال کار' : 'آماده به کار'}</span>
        <span className="green ltr">MAHAN DISK TOOL | Professional Disk Diagnostic Software</span>
        <span className="muted ltr">Powered by Node.js</span>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);

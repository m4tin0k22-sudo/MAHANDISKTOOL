import { useEffect, useState } from 'react';
import type { HistoryRow } from '../../../shared/api';
import { PageProps } from '../common';

export function ReportsPage({ disk, busy, note }: PageProps) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  useEffect(() => { void window.mdt.history(disk.id).then(setRows); }, [disk.id, busy]);
  const save = async (format: 'pdf' | 'json') => {
    try {
      const file = await window.mdt.exportReport(disk.id, format);
      if (file) note(`گزارش ذخیره شد: ${file}`);
    } catch (e) { note((e as Error).message); }
  };
  return (
    <div className="page">
      <section className="panel">
        <h2>گزارش دیسک {disk.number}</h2>
        <div className="buttons">
          <button className="action" onClick={() => void save('pdf')}>خروجی PDF</button>
          <button className="action" onClick={() => void save('json')}>خروجی JSON</button>
        </div>
        <table>
          <thead><tr>{['زمان', 'عملیات', 'نتیجه'].map((h) => <th key={h} className="muted">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => {
            const d = r.data as { error?: string; errors?: number; slow?: number; message?: string };
            return <tr key={r.id}><td>{new Date(r.at).toLocaleString('en-GB')}</td><td>{r.kind}</td>
              <td dir="auto">{d.error ?? d.message ?? (r.kind === 'scan' ? `خطا ${d.errors}، کند ${d.slow}` : 'ثبت شد')}</td></tr>;
          })}</tbody>
        </table>
      </section>
    </div>
  );
}

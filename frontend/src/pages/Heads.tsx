import { ATTRIBUTE_NAMES, attribute, HEAD_ATTRIBUTES } from '../../../shared/health';
import { KV, PageProps } from '../common';

export function HeadsPage({ disk, smart }: PageProps) {
  const rows = HEAD_ATTRIBUTES.map((id) => attribute(smart, id)).filter((a) => a !== null);
  return (
    <div className="page grid2">
      <section className="panel">
        <h2>MAHAN HEAD LAB</h2>
        {disk.media !== 'HDD' && <p className="warning">{disk.media === 'unknown' ? 'نوع دیسک گزارش نشده است.' : 'این دیسک هد مکانیکی ندارد.'}</p>}
        <KV label="تعداد هدهای فیزیکی" value={null} />
        <KV label="تست جداگانهٔ هر هد" value="پشتیبانی نمی‌شود" />
        <KV label="فعال/غیرفعال کردن هد" value="پشتیبانی نمی‌شود (ناامن)" />
        <p>Windows و استاندارد ATA تعداد هد واقعی و کنترل تک‌تک هدها را ارائه نمی‌کنند. عدد «Heads» در مشخصات منطقی دیسک، تعداد هد فیزیکی نیست.</p>
        <p className="muted">ابزار رسمی سازنده برای مدل دیسک خود را هم اجرا کنید. برای صدای تق‌تق یا ناشناس شدن دیسک، آن را خاموش کنید و به مرکز بازیابی بسپارید.</p>
      </section>
      <section className="panel">
        <h2>شاخص‌های مرتبط با هد (استنباطی، نه تست مستقیم)</h2>
        {disk.media === 'HDD' && rows.length ? (
          <table>
            <thead><tr>{['Attribute', 'Value', 'Worst', 'Threshold', 'Raw'].map((h) => <th key={h} className="muted">{h}</th>)}</tr></thead>
            <tbody>{rows.map((a) => <tr key={a.id}><td>{ATTRIBUTE_NAMES[a.id]}</td><td>{a.value}</td><td>{a.worst}</td><td>{a.threshold ?? '—'}</td><td>{a.raw}</td></tr>)}</tbody>
          </table>
        ) : <p className="muted">داده‌ای برای این دیسک در دسترس نیست.</p>}
        <p className="muted">معنی مقدار Raw بین سازنده‌ها فرق دارد؛ معیار قابل‌اعتمادتر، رسیدن Value به Threshold است.</p>
      </section>
    </div>
  );
}

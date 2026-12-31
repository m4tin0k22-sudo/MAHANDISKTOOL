import { useState } from 'react';
import type { Settings } from '../../../shared/api';

export function SettingsPage({ settings, onSave }: { settings: Settings; onSave: (s: Settings) => void }) {
  const [draft, setDraft] = useState(settings);
  const field = (key: keyof Settings, label: string) => (
    <label>{label}<input type="number" value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })} /></label>
  );
  return (
    <div className="page">
      <section className="panel">
        <h2>تنظیمات پیشرفتهٔ اسکن</h2>
        {field('blockKb', 'اندازهٔ بلوک (KB، بین ۶۴ و ۸۱۹۲)')}
        {field('slowMs', 'آستانهٔ بلوک کند (ms)')}
        {field('maxMbps', 'حداکثر سرعت اسکن (MB/s، صفر = بدون محدودیت)')}
        <button className="action" onClick={() => onSave(draft)}>ذخیره</button>
      </section>
    </div>
  );
}

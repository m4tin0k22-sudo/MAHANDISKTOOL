import type { Health } from './inventory';

export interface Attribute { id: number; prefail: boolean; value: number; worst: number; threshold: number | null; raw: number }
export interface SmartData {
  counters: null | Record<'temperature' | 'powerOnHours' | 'startStopCycles' | 'readErrorsTotal' | 'readErrorsUncorrected' | 'writeErrorsTotal' | 'writeErrorsUncorrected' | 'wear', number | null>;
  ata: null | { predictFailure: boolean | null; attributes: Attribute[] };
  nvme: null | {
    criticalWarning: number; temperature: number | null; availableSpare: number; spareThreshold: number; percentageUsed: number;
    bytesRead: number; bytesWritten: number; powerCycles: number; powerOnHours: number; unsafeShutdowns: number; mediaErrors: number; errorLogEntries: number;
  };
  notes: string[];
}

export const ATTRIBUTE_NAMES: Record<number, string> = {
  1: 'Raw Read Error Rate', 3: 'Spin-Up Time', 4: 'Start/Stop Count', 5: 'Reallocated Sector Count', 7: 'Seek Error Rate',
  9: 'Power-On Hours', 10: 'Spin Retry Count', 12: 'Power Cycle Count', 184: 'End-to-End Error', 187: 'Reported Uncorrectable',
  188: 'Command Timeout', 190: 'Airflow Temperature', 191: 'G-Sense Error Rate', 192: 'Power-off Retract Count',
  193: 'Load Cycle Count', 194: 'Temperature', 196: 'Reallocation Events', 197: 'Current Pending Sector', 198: 'Offline Uncorrectable',
  199: 'UDMA CRC Error Count', 240: 'Head Flying Hours', 241: 'Total LBAs Written', 242: 'Total LBAs Read',
};
/** Attributes related to head movement. They are indicators only, not a per-head test. */
export const HEAD_ATTRIBUTES = [1, 7, 10, 191, 192, 193, 240];

export const attribute = (s: SmartData | null, id: number) => s?.ata?.attributes.find((a) => a.id === id) ?? null;

export function metrics(s: SmartData | null) {
  const raw = (id: number) => attribute(s, id)?.raw ?? null;
  const temp = raw(194) ?? raw(190);
  return {
    temperature: s?.nvme?.temperature ?? (temp === null ? s?.counters?.temperature || null : temp % 256),
    powerOnHours: s?.nvme?.powerOnHours ?? raw(9) ?? s?.counters?.powerOnHours ?? null,
    powerCycles: s?.nvme?.powerCycles ?? raw(12),
    reallocated: raw(5),
    pending: raw(197),
    offlineUncorrectable: raw(198),
    reportedUncorrectable: raw(187),
    crcErrors: raw(199),
    readErrors: s?.counters?.readErrorsUncorrected ?? null,
    writeErrors: s?.counters?.writeErrorsUncorrected ?? null,
  };
}

export function interpret(s: SmartData | null): { health: Health; reasons: string[] } {
  if (!s || (!s.ata && !s.nvme && !s.counters)) return { health: 'unknown', reasons: ['دیسک داده‌ای گزارش نکرده است.'] };
  const critical: string[] = [];
  const warning: string[] = [];
  const m = metrics(s);
  if (s.ata?.predictFailure) critical.push('خود دیسک خرابی قریب‌الوقوع را پیش‌بینی کرده است.');
  for (const a of s.ata?.attributes ?? []) {
    if (a.prefail && a.threshold && a.value <= a.threshold) critical.push(`${ATTRIBUTE_NAMES[a.id] ?? a.id} به آستانهٔ خرابی رسیده است.`);
  }
  if (s.nvme) {
    if (s.nvme.criticalWarning !== 0) critical.push('NVMe Critical Warning فعال است.');
    if (s.nvme.availableSpare < s.nvme.spareThreshold) critical.push('Available Spare کمتر از آستانه است.');
    if (s.nvme.mediaErrors > 0) warning.push('خطای Media/Data Integrity ثبت شده است.');
    if (s.nvme.percentageUsed >= 90) warning.push('عمر مصرفی SSD به ۹۰٪ یا بیشتر رسیده است.');
  }
  if (m.reallocated) warning.push('سکتور جابه‌جاشده وجود دارد.');
  if (m.pending) warning.push('سکتور ناپایدار (Pending) وجود دارد. ابتدا بکاپ بگیرید.');
  if (m.offlineUncorrectable || m.reportedUncorrectable) warning.push('خطای غیرقابل‌تصحیح ثبت شده است.');
  if (m.crcErrors) warning.push('خطای CRC رابط؛ کابل و درگاه را بررسی کنید.');
  if (m.readErrors || m.writeErrors) warning.push('Windows خطای تصحیح‌نشدهٔ خواندن یا نوشتن گزارش کرده است.');
  if (m.temperature !== null && m.temperature >= 65) warning.push('دمای دیسک بالا است.');
  if (critical.length) return { health: 'critical', reasons: [...critical, ...warning] };
  if (warning.length) return { health: 'warning', reasons: warning };
  // Temperature or counters alone are not enough to call a disk healthy.
  if (!s.ata && !s.nvme) return { health: 'unknown', reasons: ['فقط شمارنده‌های Windows در دسترس‌اند؛ برای قضاوت کافی نیست.'] };
  return { health: 'healthy', reasons: ['نشانهٔ هشداری در داده‌های گزارش‌شده دیده نشد.'] };
}

import { BrowserWindow, dialog } from 'electron';
import { writeFile } from 'node:fs/promises';
import { ATTRIBUTE_NAMES, interpret, metrics, SmartData } from '../shared/health';
import type { Disk } from '../shared/inventory';
import { history } from './store';

const esc = (v: unknown) => String(v ?? 'در دسترس نیست').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const table = (head: string[], rows: unknown[][]) =>
  `<table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;

export async function exportReport(parent: BrowserWindow, disk: Disk, format: 'pdf' | 'json'): Promise<string | null> {
  const rows = history(disk.id);
  const smart = (rows.find((r) => r.kind === 'smart')?.data ?? null) as SmartData | null;
  const report = {
    generatedAt: new Date().toISOString(),
    disk,
    smart,
    interpretation: interpret(smart),
    history: rows,
  };
  const target = await dialog.showSaveDialog(parent, {
    defaultPath: `MDT-report-disk${disk.number ?? ''}.${format}`,
    filters: [{ name: format.toUpperCase(), extensions: [format] }],
  });
  if (target.canceled || !target.filePath) return null;
  if (format === 'json') {
    await writeFile(target.filePath, JSON.stringify(report, null, 2), 'utf8');
    return target.filePath;
  }

  const m = metrics(smart);
  const html = `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8">
<style>body{font:12px Segoe UI,Tahoma}h1{color:#047857}table{width:100%;border-collapse:collapse;margin-bottom:14px}td,th{border:1px solid #bbb;padding:4px;text-align:right}</style>
<h1>MAHAN DISK TOOL</h1><p>${esc(report.generatedAt)}</p>
<h2>مشخصات دیسک</h2>${table(['مدل', 'Serial', 'ظرفیت (بایت)', 'نوع', 'رابط'], [[disk.model, disk.serial, disk.sizeBytes, disk.media, disk.bus]])}
<h2>تفسیر سلامت: ${esc(report.interpretation.health)}</h2><ul>${report.interpretation.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
<h2>مقادیر</h2>${table(['شاخص', 'مقدار'], Object.entries(m))}
${smart?.ata ? table(['ID', 'Attribute', 'Value', 'Worst', 'Threshold', 'Raw'], smart.ata.attributes.map((a) => [a.id, ATTRIBUTE_NAMES[a.id], a.value, a.worst, a.threshold, a.raw])) : ''}
${smart?.nvme ? table(['NVMe', 'مقدار'], Object.entries(smart.nvme)) : ''}
<h2>تاریخچهٔ اسکن، تعمیر و دما</h2>${table(['زمان', 'عملیات', 'نتیجه'], rows.slice(0, 40).map((r) => {
    const d = { ...(r.data as Record<string, unknown>) };
    delete d.cells; delete d.bad; delete d.ata;
    return [r.at, r.kind, r.kind === 'smart' ? `دما: ${metrics(r.data as SmartData).temperature ?? '—'}` : JSON.stringify(d).slice(0, 300)];
  }))}
<p>گزارش فقط داده‌هایی را نشان می‌دهد که سخت‌افزار و Windows گزارش کرده‌اند. خرابی فیزیکی سطح دیسک با نرم‌افزار تعمیر نمی‌شود.</p></html>`;

  const view = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await view.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await writeFile(target.filePath, await view.webContents.printToPDF({ pageSize: 'A4', printBackground: true }));
  } finally { view.destroy(); }
  return target.filePath;
}

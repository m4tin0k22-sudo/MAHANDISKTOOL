# MAHAN DISK TOOL (MDT): فاز ۱

## وضعیت آزمایش
- تست شده: منطق اعتبارسنجی و تبدیل داده (`shared/inventory.ts`)، ۴ تست.
- **تست نشده:** Electron، رابط React، helper زبان C# و ساخت installer. هنوز روی Windows اجرا نشده‌اند.

## پیش‌نیازها
Windows 10/11 (x64)، Node.js 22، و .NET 8 SDK.

توجه: پشتیبانی رسمی .NET 8 در نوامبر ۲۰۲۶ تمام شده است. بهتر است در قدم بعد به .NET 10 منتقل شود.

## نصب و اجرا
ترمینال را با **Run as administrator** باز کنید (خواندن WMI Storage معمولاً دسترسی مدیر می‌خواهد).

    npm install          # نصب وابستگی‌ها
    npm run helper       # ساخت helper
    npm start            # اجرای برنامه
    npm test             # تست‌ها
    npm run dist         # ساخت installer در پوشه release

فایل `.github/workflows/build.yml` نیز installer را روی GitHub Actions می‌سازد.

## ساختار
    electron/        main و preload (IPC محدود و اعتبارسنجی‌شده)
    frontend/        React + Tailwind (فارسی، RTL)
    shared/          قرارداد داده و اعتبارسنجی
    native-helper/   خواندن دیسک‌ها با C# (فقط خواندنی)
    test/            تست‌ها

## آنچه کار می‌کند (پس از تأیید روی Windows)
فهرست دیسک‌های فیزیکی، نوع، رابط، ظرفیت، Serial پنهان‌شده، وضعیت سلامت Windows، پارتیشن‌ها و لاگ عملیات.

## هنوز ساخته نشده
SMART و دما، اسکن سطح، I/O diagnostics، HEAD LAB، فرمت، مدیریت پارتیشن، Repair، Benchmark، گزارش PDF/JSON، SQLite و Chart.js.
برای این‌ها دکمه‌ای در برنامه گذاشته نشده است.

## محدودیت‌ها
- «وضعیت Windows» ارزیابی خود Windows است، نه خواندن مستقیم SMART. «سالم» بودن آن جای بکاپ را نمی‌گیرد.
- برای اعضای Storage Spaces و برخی RAID یا USB ممکن است شماره دیسک و پارتیشن‌ها در دسترس نباشد.
- helper فعلاً به‌صورت پردازش کوتاه‌مدت اجرا می‌شود، نه Windows Service، و کل برنامه با دسترسی مدیر اجرا می‌شود. پیش از افزودن فرمت باید بخش دارای دسترسی مدیر جدا شود.
- آیکن اختصاصی و امضای دیجیتال ندارد. `package-lock.json` پس از اولین `npm install` ساخته می‌شود.

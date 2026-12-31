# MAHAN DISK TOOL (MDT) 1.0.0

ابزار فارسی تشخیص و مدیریت دیسک برای Windows 10/11 (x64).

## دریافت فایل نصبی
تب **Actions** ← آخرین اجرای موفق «Build Windows installer» ← **Artifacts** ← `mdt-installer`.
فایل امضای دیجیتال ندارد و برنامه دسترسی Administrator می‌خواهد.

## امکانات
| بخش | محل کد |
|---|---|
| فهرست دیسک و پارتیشن | `native-helper/Inventory.cs` |
| SMART، NVMe health و تفسیر سلامت | `native-helper/Smart.cs`، `shared/health.ts` |
| اسکن فقط‌خواندنی (مکث، لغو، سقف سرعت) و بنچمارک | `native-helper/Scanner.cs` |
| فرمت، تبدیل FAT32 به NTFS، پارتیشن، chkdsk | `native-helper/Manage.cs` |
| فعالیت دیسک و Event Log | `native-helper/Events.cs` |
| تاریخچه SQLite و گزارش PDF/JSON | `electron/store.ts`، `electron/report.ts` |
| صفحه‌های رابط کاربری | `frontend/src/pages/` |

## ایمنی
- helper دیسک و پارتیشن ویندوز، EFI، Recovery و page file را تغییر نمی‌دهد.
- پیش از هر عملیات تغییردهنده، هویت دیسک دوباره بررسی و از کاربر تأیید گرفته می‌شود.

## وضعیت آزمایش
در GitHub Actions: تست‌های منطق، تست helper روی **دیسک مجازی** (شامل رد شدن فرمت دیسک سیستم) و باز کردن همهٔ صفحه‌ها.
**روی سخت‌افزار واقعی آزمایش نشده است**، به‌ویژه خواندن SMART از HDD، SSD و NVMe.

## محدودیت‌ها
- تعداد هد فیزیکی، تست یا خاموش کردن تک‌تک هدها پشتیبانی نمی‌شود.
- بد سکتور فیزیکی با نرم‌افزار تعمیر نمی‌شود.
- دیسک‌های USB، RAID و مجازی ممکن است SMART ندهند.
- Initialize کردن دیسک خام پشتیبانی نمی‌شود. ReFS به نسخهٔ Windows بستگی دارد.
- کل برنامه با دسترسی مدیر اجرا می‌شود.
- پشتیبانی .NET 8 تمام شده است؛ انتقال به .NET 10 پیشنهاد می‌شود.

## ساخت محلی
Node.js 22 و .NET 8 SDK، سپس `npm install` و `npm run dist`.
`test/integration.ps1` فقط مخصوص CI است.

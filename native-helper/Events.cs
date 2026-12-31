using System.Diagnostics.Eventing.Reader;
using System.Text.RegularExpressions;
using static Mdt.Wmi;

namespace Mdt;

static class Events
{
    public static object Activity() => new
    {
        disks = Query("Win32_PerfFormattedData_PerfDisk_PhysicalDisk", @"\\.\root\cimv2")
            .Select(o => new { o, name = Get(o, "Name") as string ?? "" })
            .Where(x => x.name.Length > 0 && char.IsDigit(x.name[0]))
            .Select(x => new
            {
                number = int.Parse(x.name.Split(' ')[0]),
                readBytes = Long(Get(x.o, "DiskReadBytesPersec")),
                writeBytes = Long(Get(x.o, "DiskWriteBytesPersec")),
                queue = Long(Get(x.o, "CurrentDiskQueueLength")),
                busyPercent = Long(Get(x.o, "PercentDiskTime")),
            }).ToList(),
    };

    public static object Log()
    {
        const string xpath = "*[System[Provider[@Name='disk' or @Name='storahci' or @Name='stornvme' or @Name='Ntfs' or @Name='Microsoft-Windows-Ntfs' or @Name='volmgr'] and (Level=1 or Level=2 or Level=3)]]";
        using var reader = new EventLogReader(new EventLogQuery("System", PathType.LogName, xpath) { ReverseDirection = true });
        var events = new List<object>();
        for (var record = reader.ReadEvent(); record != null && events.Count < 150; record = reader.ReadEvent())
        {
            using (record)
            {
                string message;
                try { message = record.FormatDescription() ?? ""; }
                catch (EventLogException) { message = ""; }
                var match = Regex.Match(message, @"\\Device\\Harddisk(\d+)", RegexOptions.IgnoreCase);
                events.Add(new
                {
                    time = record.TimeCreated?.ToUniversalTime().ToString("o"),
                    source = record.ProviderName,
                    id = record.Id,
                    level = record.Level,
                    disk = match.Success ? int.Parse(match.Groups[1].Value) : (int?)null,
                    message = message.Length > 500 ? message[..500] : message,
                });
            }
        }
        return new { events };
    }
}

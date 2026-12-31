// Read-only disk inventory using the Windows Storage WMI provider. This program writes nothing to any disk.
using System.Management;
using System.Text;
using System.Text.Json;

Console.OutputEncoding = new UTF8Encoding(false);
if (args.Length != 1 || args[0] != "inventory")
{
    Console.Error.WriteLine("Usage: MdtHelper inventory");
    return 2;
}

try
{
    var warnings = new List<string>();
    var scope = new ManagementScope(@"\\.\root\Microsoft\Windows\Storage");
    scope.Connect();

    List<ManagementBaseObject> Query(string cls)
    {
        using var searcher = new ManagementObjectSearcher(scope, new ObjectQuery($"SELECT * FROM {cls}"));
        using var results = searcher.Get();
        return results.Cast<ManagementBaseObject>().ToList();
    }

    // Optional classes: a failure is reported as a warning, never filled with made-up data.
    List<ManagementBaseObject> TryQuery(string cls)
    {
        try { return Query(cls); }
        catch (ManagementException e) { warnings.Add($"{cls}: {e.Message}"); return new(); }
    }

    var physical = Query("MSFT_PhysicalDisk");
    var disks = TryQuery("MSFT_Disk");
    var partitions = TryQuery("MSFT_Partition");
    var volumes = TryQuery("MSFT_Volume");

    static object? Get(ManagementBaseObject? o, string name) => o?[name];
    static int? Int(object? v) => v is null ? null : Convert.ToInt32(v);
    static ulong? Long(object? v) => v is null ? null : Convert.ToUInt64(v);
    static string? Letter(object? v) => v is char c && c != '\0' ? c.ToString() : null;

    object PartitionInfo(ManagementBaseObject p)
    {
        var paths = Get(p, "AccessPaths") as string[] ?? Array.Empty<string>();
        var volume = volumes.FirstOrDefault(v => Get(v, "Path") is string path &&
            paths.Contains(path, StringComparer.OrdinalIgnoreCase));
        return new
        {
            number = Int(Get(p, "PartitionNumber")),
            sizeBytes = Long(Get(p, "Size")),
            offsetBytes = Long(Get(p, "Offset")),
            driveLetter = Letter(Get(p, "DriveLetter")),
            fileSystem = Get(volume, "FileSystem") as string,
            label = Get(volume, "FileSystemLabel") as string,
            freeBytes = Long(Get(volume, "SizeRemaining")),
        };
    }

    var result = physical.Select(pd =>
    {
        // MSFT_PhysicalDisk.DeviceId equals MSFT_Disk.Number for directly attached disks.
        // Storage Spaces members have no matching MSFT_Disk; their fields stay null.
        int? number = int.TryParse(Get(pd, "DeviceId") as string, out var n) ? n : null;
        var disk = disks.FirstOrDefault(d => number != null && Int(Get(d, "Number")) == number);
        bool? isSystem = disk is null ? null
            : Get(disk, "IsSystem") is true || Get(disk, "IsBoot") is true;
        return new
        {
            id = Get(pd, "UniqueId") as string ?? Get(pd, "DeviceId") as string,
            number = disk is null ? null : number,
            model = Get(pd, "Model") as string ?? Get(pd, "FriendlyName") as string,
            manufacturer = Get(pd, "Manufacturer") as string,
            serial = Get(pd, "SerialNumber") as string,
            sizeBytes = Long(Get(pd, "Size")),
            mediaType = Int(Get(pd, "MediaType")),
            busType = Int(Get(pd, "BusType")),
            healthStatus = Int(Get(pd, "HealthStatus")),
            isSystem,
            partitionStyle = Int(Get(disk, "PartitionStyle")),
            partitions = partitions
                .Where(p => disk != null && Int(Get(p, "DiskNumber")) == number)
                .OrderBy(p => Long(Get(p, "Offset")))
                .Select(PartitionInfo)
                .ToList(),
        };
    }).OrderBy(d => d.number ?? int.MaxValue).ToList();

    Console.WriteLine(JsonSerializer.Serialize(new { disks = result, warnings, scannedAt = DateTime.UtcNow.ToString("o") }));
    return 0;
}
catch (UnauthorizedAccessException)
{
    Console.Error.WriteLine("Access denied. Run MAHAN DISK TOOL as administrator.");
    return 5;
}
catch (Exception e)
{
    Console.Error.WriteLine(e.Message);
    return 1;
}

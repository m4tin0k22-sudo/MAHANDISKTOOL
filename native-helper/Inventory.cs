using System.Management;
using static Mdt.Wmi;

namespace Mdt;

static class Inventory
{
    public static object Read()
    {
        var warnings = new List<string>();
        List<ManagementObject> Try(string cls)
        {
            try { return Query(cls); }
            catch (ManagementException e) { warnings.Add($"{cls}: {e.Message}"); return new(); }
        }

        var disks = Query("MSFT_Disk");
        var physical = Try("MSFT_PhysicalDisk");
        var partitions = Try("MSFT_Partition");
        var volumes = Try("MSFT_Volume");

        object Part(ManagementObject p)
        {
            var paths = Get(p, "AccessPaths") as string[] ?? Array.Empty<string>();
            var v = volumes.FirstOrDefault(x => Get(x, "Path") is string path && paths.Contains(path, StringComparer.OrdinalIgnoreCase));
            return new
            {
                number = Int(Get(p, "PartitionNumber")),
                sizeBytes = Long(Get(p, "Size")),
                offsetBytes = Long(Get(p, "Offset")),
                driveLetter = Letter(Get(p, "DriveLetter")),
                fileSystem = Get(v, "FileSystem") as string,
                label = Get(v, "FileSystemLabel") as string,
                freeBytes = Long(Get(v, "SizeRemaining")),
                isProtected = Manage.IsProtected(p),
            };
        }

        var result = disks.Select(d =>
        {
            var number = Int(Get(d, "Number"));
            var pd = physical.FirstOrDefault(x => Get(x, "DeviceId") as string == number?.ToString());
            return new
            {
                id = Get(d, "UniqueId") as string ?? $"disk-{number}",
                number,
                model = Get(d, "Model") as string ?? Get(d, "FriendlyName") as string,
                manufacturer = Get(d, "Manufacturer") as string,
                serial = Get(d, "SerialNumber") as string,
                sizeBytes = Long(Get(d, "Size")),
                mediaType = Int(Get(pd, "MediaType")),
                busType = Int(Get(d, "BusType")),
                healthStatus = Int(Get(pd, "HealthStatus") ?? Get(d, "HealthStatus")),
                isSystem = Flag(d, "IsSystem") || Flag(d, "IsBoot"),
                partitionStyle = Int(Get(d, "PartitionStyle")),
                partitions = partitions.Where(p => Int(Get(p, "DiskNumber")) == number)
                    .OrderBy(p => Long(Get(p, "Offset"))).Select(Part).ToList(),
            };
        }).OrderBy(d => d.number).ToList();

        return new { disks = result, warnings, scannedAt = DateTime.UtcNow.ToString("o") };
    }
}

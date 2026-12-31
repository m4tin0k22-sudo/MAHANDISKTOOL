using System.Management;
using System.Text.Json;
using static Mdt.Wmi;

namespace Mdt;

/// <summary>Read-only health data. Anything the drive or driver does not report stays null.</summary>
static class Smart
{
    public static object Read(JsonElement a)
    {
        var number = (int)Args.Num(a, "disk");
        var notes = new List<string>();
        T? Try<T>(string what, Func<T?> f) where T : class
        {
            try { return f(); }
            catch (Exception e) { notes.Add($"{what}: {e.Message}"); return null; }
        }

        var counters = Try("Reliability counters", () => Reliability(number));
        var ata = Try("ATA SMART", () => Ata(number));
        var nvme = Try("NVMe health log", () => Nvme(number));
        return new { counters, ata, nvme, notes };
    }

    static object? Reliability(int number)
    {
        var pd = Query("MSFT_PhysicalDisk").FirstOrDefault(x => Get(x, "DeviceId") as string == number.ToString());
        if (pd is null) return null;
        var c = pd.GetRelated("MSFT_StorageReliabilityCounter").Cast<ManagementObject>().FirstOrDefault();
        if (c is null) return null;
        return new
        {
            temperature = Long(Get(c, "Temperature")),
            powerOnHours = Long(Get(c, "PowerOnHours")),
            startStopCycles = Long(Get(c, "StartStopCycleCount")),
            readErrorsTotal = Long(Get(c, "ReadErrorsTotal")),
            readErrorsUncorrected = Long(Get(c, "ReadErrorsUncorrected")),
            writeErrorsTotal = Long(Get(c, "WriteErrorsTotal")),
            writeErrorsUncorrected = Long(Get(c, "WriteErrorsUncorrected")),
            wear = Long(Get(c, "Wear")),
        };
    }

    static object? Ata(int number)
    {
        const string wmi = @"\\.\root\wmi";
        var drive = Query("Win32_DiskDrive", @"\\.\root\cimv2").FirstOrDefault(d => Int(Get(d, "Index")) == number);
        var pnp = Get(drive, "PNPDeviceID") as string;
        if (pnp is null) return null;
        ManagementObject? Find(string cls) => Query(cls, wmi).FirstOrDefault(x =>
            (Get(x, "InstanceName") as string ?? "").StartsWith(pnp + "_", StringComparison.OrdinalIgnoreCase));

        var data = Get(Find("MSStorageDriver_FailurePredictData"), "VendorSpecific") as byte[];
        if (data is null) return null;
        var limits = Get(Find("MSStorageDriver_FailurePredictThresholds"), "VendorSpecific") as byte[];
        var thresholds = new Dictionary<int, int>();
        for (var i = 2; limits != null && i + 12 <= limits.Length && i < 362; i += 12)
            if (limits[i] != 0) thresholds[limits[i]] = limits[i + 1];

        var attributes = new List<object>();
        for (var i = 2; i + 12 <= data.Length && i < 362; i += 12)
        {
            int id = data[i];
            if (id == 0) continue;
            long raw = 0;
            for (var b = 5; b >= 0; b--) raw = (raw << 8) | data[i + 5 + b];
            attributes.Add(new
            {
                id,
                prefail = (data[i + 1] & 1) == 1,
                value = (int)data[i + 3],
                worst = (int)data[i + 4],
                threshold = thresholds.TryGetValue(id, out var t) ? t : (int?)null,
                raw,
            });
        }
        var predict = Get(Find("MSStorageDriver_FailurePredictStatus"), "PredictFailure") as bool?;
        return new { predictFailure = predict, attributes };
    }

    static object? Nvme(int number)
    {
        var bus = Int(Get(Query("MSFT_Disk").FirstOrDefault(d => Int(Get(d, "Number")) == number), "BusType"));
        if (bus != 17) return null;
        using var h = Native.Open($@"\\.\PhysicalDrive{number}", Native.Read | Native.Write, 0);
        var buffer = new byte[8 + 40 + 512];
        void Put(int offset, int value) => BitConverter.GetBytes(value).CopyTo(buffer, offset);
        Put(0, 50); // StorageDeviceProtocolSpecificProperty
        Put(8, 3);  // NVMe
        Put(12, 2); // log page
        Put(16, 2); // SMART / health information
        Put(24, 40);
        Put(28, 512);
        var output = new byte[buffer.Length];
        if (!Native.DeviceIoControl(h, 0x002D1400, buffer, buffer.Length, output, output.Length, out _, IntPtr.Zero))
            throw new System.ComponentModel.Win32Exception();
        var log = output.AsSpan(48, 512).ToArray();
        double Wide(int o) => BitConverter.ToUInt64(log, o) + BitConverter.ToUInt64(log, o + 8) * 18446744073709551616.0;
        var kelvin = BitConverter.ToUInt16(log, 1);
        return new
        {
            criticalWarning = (int)log[0],
            temperature = kelvin == 0 ? (int?)null : kelvin - 273,
            availableSpare = (int)log[3],
            spareThreshold = (int)log[4],
            percentageUsed = (int)log[5],
            bytesRead = Wide(32) * 512000,
            bytesWritten = Wide(48) * 512000,
            powerCycles = Wide(112),
            powerOnHours = Wide(128),
            unsafeShutdowns = Wide(144),
            mediaErrors = Wide(160),
            errorLogEntries = Wide(176),
        };
    }
}

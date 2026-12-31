using System.Diagnostics;
using System.Management;
using System.Text.Json;
using static Mdt.Wmi;

namespace Mdt;

/// <summary>Operations that can change data. Every one re-checks disk identity and protection here, not in the UI.</summary>
static class Manage
{
    static readonly string[] FileSystems = { "NTFS", "FAT32", "exFAT", "ReFS" };
    static readonly string[] ReservedGpt =
    {
        "{c12a7328-f81f-11d2-ba4b-00a0c93ec93b}", // EFI system
        "{e3c9e316-0b5c-4db8-817d-f92df00215ae}", // Microsoft reserved
        "{de94bba4-06d1-4d40-a16a-bfd50179d6ac}", // recovery
    };

    static string SystemLetter => Environment.GetFolderPath(Environment.SpecialFolder.Windows)[..1].ToUpperInvariant();

    public static bool IsProtected(ManagementObject p)
    {
        var letter = Letter(Get(p, "DriveLetter"));
        return Flag(p, "IsSystem") || Flag(p, "IsBoot") || letter == SystemLetter
            || ReservedGpt.Contains((Get(p, "GptType") as string ?? "").ToLowerInvariant())
            || (letter != null && Query("Win32_PageFileUsage", @"\\.\root\cimv2")
                .Any(f => (Get(f, "Name") as string ?? "").StartsWith(letter + ":", StringComparison.OrdinalIgnoreCase)));
    }

    public static ManagementObject FindDisk(JsonElement a)
    {
        var number = Args.Num(a, "disk");
        var id = Args.Str(a, "id");
        var disk = Query("MSFT_Disk").FirstOrDefault(d => Long(Get(d, "Number")) == number);
        if (disk is null || (Get(disk, "UniqueId") as string ?? $"disk-{number}") != id)
            throw new InvalidOperationException("Disk identity changed. Refresh the disk list.");
        return disk;
    }

    static List<ManagementObject> Partitions(long disk) =>
        Query("MSFT_Partition").Where(p => Long(Get(p, "DiskNumber")) == disk).ToList();

    static ManagementObject WritableDisk(JsonElement a)
    {
        var disk = FindDisk(a);
        if (Flag(disk, "IsSystem") || Flag(disk, "IsBoot")) throw new InvalidOperationException("Refused: this is the Windows system disk.");
        if (Partitions(Args.Num(a, "disk")).Any(p => Letter(Get(p, "DriveLetter")) == SystemLetter))
            throw new InvalidOperationException("Refused: this disk holds Windows.");
        if (Flag(disk, "IsReadOnly") || Flag(disk, "IsOffline")) throw new InvalidOperationException("Disk is read-only or offline.");
        return disk;
    }

    /// <summary>The drive letter must belong to the identified disk.</summary>
    public static (ManagementObject partition, string letter) FindVolume(JsonElement a)
    {
        FindDisk(a);
        var letter = Args.Str(a, "letter").ToUpperInvariant();
        if (letter.Length != 1 || letter[0] < 'A' || letter[0] > 'Z') throw new ArgumentException("Bad drive letter");
        var p = Partitions(Args.Num(a, "disk")).FirstOrDefault(x => Letter(Get(x, "DriveLetter")) == letter)
            ?? throw new InvalidOperationException("That drive letter is not on the selected disk.");
        return (p, letter);
    }

    static ManagementObject Volume(string letter) =>
        Query("MSFT_Volume").FirstOrDefault(v => Letter(Get(v, "DriveLetter")) == letter)
        ?? throw new InvalidOperationException("Volume not found");

    static (ManagementObject, string) WritableVolume(JsonElement a)
    {
        WritableDisk(a);
        var (p, letter) = FindVolume(a);
        if (IsProtected(p)) throw new InvalidOperationException("Refused: protected partition.");
        return (p, letter);
    }

    static void FormatLetter(string letter, JsonElement a)
    {
        var fs = Args.Str(a, "fileSystem");
        if (!FileSystems.Contains(fs)) throw new ArgumentException("Unsupported file system");
        var args = new Dictionary<string, object>
        {
            ["FileSystem"] = fs,
            ["FileSystemLabel"] = Args.Str(a, "label"),
            ["Full"] = Args.Bool(a, "full"),
            ["Force"] = true,
        };
        var unit = Args.Num(a, "allocationUnit");
        if (unit > 0) args["AllocationUnitSize"] = (uint)unit;
        Call(Volume(letter), "Format", args);
    }

    public static object Format(JsonElement a)
    {
        var (_, letter) = WritableVolume(a);
        Io.Progress(new { line = $"Formatting {letter}:" });
        FormatLetter(letter, a);
        return new { ok = true, message = $"{letter}: formatted" };
    }

    /// <summary>Only FAT/FAT32 to NTFS can be converted in place by Windows.</summary>
    public static object Convert(JsonElement a)
    {
        var (_, letter) = WritableVolume(a);
        var volume = Volume(letter);
        var fs = Get(volume, "FileSystem") as string;
        if (fs != "FAT32" && fs != "FAT") throw new InvalidOperationException($"{fs} cannot be converted in place. It needs a backup and a format.");
        var code = Run("convert.exe", new[] { $"{letter}:", "/fs:ntfs", "/x" }, Get(volume, "FileSystemLabel") as string);
        if (code != 0) throw new InvalidOperationException($"convert.exe exit code {code}");
        return new { ok = true, message = $"{letter}: converted to NTFS" };
    }

    public static object Check(JsonElement a)
    {
        var fix = Args.Bool(a, "fix");
        var (_, letter) = fix ? WritableVolume(a) : FindVolume(a);
        var fs = Get(Volume(letter), "FileSystem") as string;
        var list = new List<string> { $"{letter}:" };
        if (fix) list.AddRange(new[] { "/f", "/x" });
        else if (fs == "NTFS") list.Add("/scan");
        var code = Run("chkdsk.exe", list.ToArray(), null);
        return new { ok = code is 0 or 1, exitCode = code };
    }

    public static object CreatePartition(JsonElement a)
    {
        var disk = WritableDisk(a);
        if (Int(Get(disk, "PartitionStyle")) is not (1 or 2)) throw new InvalidOperationException("Disk is not initialized.");
        var sizeMb = Args.Num(a, "sizeMb");
        var args = new Dictionary<string, object> { ["AssignDriveLetter"] = true };
        if (sizeMb > 0) args["Size"] = (ulong)sizeMb * 1048576; else args["UseMaximumSize"] = true;
        var created = (ManagementBaseObject)Call(disk, "CreatePartition", args)["CreatedPartition"];
        var offset = Long(Get(created, "Offset"));
        string? letter = null;
        for (var i = 0; i < 20 && letter == null; i++)
        {
            Thread.Sleep(500);
            letter = Letter(Get(Partitions(Args.Num(a, "disk")).FirstOrDefault(p => Long(Get(p, "Offset")) == offset), "DriveLetter"));
        }
        if (letter == null) throw new InvalidOperationException("Partition created, but Windows assigned no drive letter. It was not formatted.");
        FormatLetter(letter, a);
        return new { ok = true, message = $"Partition {letter}: created" };
    }

    public static object DeletePartition(JsonElement a)
    {
        WritableDisk(a);
        var offset = Args.Num(a, "offset");
        var p = Partitions(Args.Num(a, "disk")).FirstOrDefault(x => Long(Get(x, "Offset")) == offset)
            ?? throw new InvalidOperationException("Partition not found");
        if (IsProtected(p)) throw new InvalidOperationException("Refused: protected partition.");
        Call(p, "DeleteObject", new());
        return new { ok = true, message = "Partition deleted" };
    }

    static int Run(string tool, string[] args, string? input)
    {
        var info = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, tool))
        {
            UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true,
        };
        foreach (var x in args) info.ArgumentList.Add(x);
        using var process = Process.Start(info)!;
        process.OutputDataReceived += (_, e) => { if (!string.IsNullOrWhiteSpace(e.Data)) Io.Progress(new { line = e.Data }); };
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        if (!string.IsNullOrEmpty(input)) process.StandardInput.WriteLine(input);
        process.StandardInput.Close();
        process.WaitForExit();
        return process.ExitCode;
    }
}

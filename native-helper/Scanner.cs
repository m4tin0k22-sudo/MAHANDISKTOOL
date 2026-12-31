using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using static Mdt.Wmi;

namespace Mdt;

static class Scanner
{
    static (long size, string path) Target(JsonElement a)
    {
        var d = Manage.FindDisk(a);
        return (Long(Get(d, "Size")) ?? 0, $@"\\.\PhysicalDrive{Args.Num(a, "disk")}");
    }

    static bool ReadAt(Microsoft.Win32.SafeHandles.SafeFileHandle h, long offset, IntPtr buffer, int count) =>
        Native.SetFilePointerEx(h, offset, IntPtr.Zero, 0) && Native.ReadFile(h, buffer, (uint)count, out var n, IntPtr.Zero) && n == count;

    /// <summary>Read-only surface scan. mode "full" reads everything, "quick" reads one block per map cell.</summary>
    public static object Scan(JsonElement a)
    {
        var (size, path) = Target(a);
        var block = (int)Math.Clamp(Args.Num(a, "blockKb"), 64, 8192) * 1024;
        var maxMbps = Math.Clamp(Args.Num(a, "maxMbps"), 0, 10000);
        var slowMs = Math.Clamp(Args.Num(a, "slowMs"), 20, 5000);
        var quick = Args.Str(a, "mode") == "quick";
        var blocks = size / block;
        if (blocks < 1) throw new InvalidOperationException("Disk is too small to scan");
        var count = (int)Math.Min(600, blocks);
        var cells = new int[count]; // 0 unscanned, 1 ok, 2 slow, 3 error

        var paused = false;
        var cancelled = false;
        new Thread(() =>
        {
            string? line;
            while ((line = Console.ReadLine()) != null)
            {
                if (line == "pause") paused = true;
                else if (line == "resume") paused = false;
                else if (line == "cancel") cancelled = true;
            }
            cancelled = true; // parent went away
        }) { IsBackground = true }.Start();
        // Tests run the helper with a closed stdin and set keepAlive.
        var ignoreEof = Args.Bool(a, "keepAlive");

        using var h = Native.Open(path, Native.Read, Native.NoBuffering);
        var buffer = Native.Buffer(block);
        long slow = 0, errors = 0, done = 0, bytes = 0;
        double maxLatency = 0, busy = 0;
        var bad = new List<object>();
        var total = quick ? count : blocks;
        var started = Stopwatch.StartNew();
        var report = Stopwatch.StartNew();

        for (long i = 0; i < total && !(cancelled && !ignoreEof); i++)
        {
            while (paused && !cancelled) Thread.Sleep(100);
            var index = quick ? (long)((double)i * blocks / count) : i;
            var cell = quick ? (int)i : (int)((double)index * count / blocks);
            var t = Stopwatch.GetTimestamp();
            var ok = ReadAt(h, index * block, buffer, block);
            var code = ok ? 0 : Marshal.GetLastWin32Error();
            var ms = Stopwatch.GetElapsedTime(t).TotalMilliseconds;
            busy += ms;
            done++;
            var state = !ok ? 3 : ms > slowMs ? 2 : 1;
            if (ok) bytes += block;
            if (state == 3) errors++;
            if (state == 2) slow++;
            if (state > 1 && bad.Count < 200) bad.Add(new { offset = index * block, ms = Math.Round(ms), error = code });
            cells[cell] = Math.Max(cells[cell], state);
            maxLatency = Math.Max(maxLatency, ms);

            if (maxMbps > 0)
            {
                var wait = bytes / (maxMbps * 1048576.0) * 1000 - started.Elapsed.TotalMilliseconds;
                if (wait > 1) Thread.Sleep((int)Math.Min(wait, 1000));
            }
            if (report.ElapsedMilliseconds > 500) { report.Restart(); Io.Progress(Snapshot(false)); }
        }
        return Snapshot(done < total);

        object Snapshot(bool stopped) => new
        {
            cells, done, total, slow, errors, bad, cancelled = stopped, blockBytes = block, mode = quick ? "quick" : "full",
            mbps = busy > 0 ? Math.Round(bytes / 1048576.0 / (busy / 1000), 1) : 0,
            maxLatencyMs = Math.Round(maxLatency, 1),
            seconds = Math.Round(started.Elapsed.TotalSeconds),
        };
    }

    public static object Bench(JsonElement a)
    {
        var (size, path) = Target(a);
        using var h = Native.Open(path, Native.Read, Native.NoBuffering);
        const int big = 4 * 1024 * 1024;
        var buffer = Native.Buffer(big);

        Io.Progress(new { step = "sequential" });
        var sw = Stopwatch.StartNew();
        long bytes = 0;
        while (bytes + big <= Math.Min(size, 1L << 30) && sw.Elapsed.TotalSeconds < 8)
        {
            if (!ReadAt(h, bytes, buffer, big)) throw new IOException($"Read error at byte {bytes}");
            bytes += big;
        }
        var seq = bytes / 1048576.0 / sw.Elapsed.TotalSeconds;

        Io.Progress(new { step = "random" });
        var latencies = new List<double>();
        var random = new Random(1);
        sw.Restart();
        while (latencies.Count < 2000 && sw.Elapsed.TotalSeconds < 8)
        {
            var offset = random.NextInt64(size / 4096 - 1) * 4096;
            var t = Stopwatch.GetTimestamp();
            if (!ReadAt(h, offset, buffer, 4096)) throw new IOException($"Read error at byte {offset}");
            latencies.Add(Stopwatch.GetElapsedTime(t).TotalMilliseconds);
        }
        var iops = latencies.Count / sw.Elapsed.TotalSeconds;
        latencies.Sort();
        return new
        {
            sequentialReadMbps = Math.Round(seq, 1),
            randomReadIops = Math.Round(iops),
            averageLatencyMs = Math.Round(latencies.Average(), 3),
            p99LatencyMs = Math.Round(latencies[(int)(latencies.Count * 0.99)], 3),
        };
    }

    /// <summary>Opt-in write test through a new temporary file. Existing files are not touched.</summary>
    public static object WriteBench(JsonElement a)
    {
        var (_, letter) = Manage.FindVolume(a);
        const int chunk = 4 * 1024 * 1024, chunks = 32;
        if (new DriveInfo(letter).AvailableFreeSpace < (long)chunk * chunks * 2) throw new InvalidOperationException("Not enough free space (256 MB needed)");
        var file = $@"{letter}:\mdt-write-test-{Guid.NewGuid():N}.tmp";
        var buffer = Native.Buffer(chunk);
        var data = new byte[chunk];
        new Random(2).NextBytes(data);
        Marshal.Copy(data, 0, buffer, chunk);
        try
        {
            using var h = Native.Open(file, Native.Write, Native.NoBuffering | Native.WriteThrough, 1);
            var sw = Stopwatch.StartNew();
            for (var i = 0; i < chunks; i++)
                if (!Native.WriteFile(h, buffer, chunk, out _, IntPtr.Zero)) throw new System.ComponentModel.Win32Exception();
            return new { sequentialWriteMbps = Math.Round(chunk / 1048576.0 * chunks / sw.Elapsed.TotalSeconds, 1) };
        }
        finally { File.Delete(file); }
    }
}

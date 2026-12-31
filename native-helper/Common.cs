using System.Management;
using System.Text.Json;

namespace Mdt;

static class Io
{
    static readonly object Gate = new();
    public static void Send(object o) { lock (Gate) { Console.WriteLine(JsonSerializer.Serialize(o)); Console.Out.Flush(); } }
    public static void Progress(object data) => Send(new { type = "progress", data });
}

static class Wmi
{
    public const string Storage = @"\\.\root\Microsoft\Windows\Storage";

    public static List<ManagementObject> Query(string cls, string scope = Storage, string? where = null)
    {
        var s = new ManagementScope(scope);
        s.Connect();
        using var search = new ManagementObjectSearcher(s, new ObjectQuery($"SELECT * FROM {cls}" + (where is null ? "" : $" WHERE {where}")));
        using var results = search.Get();
        return results.Cast<ManagementObject>().ToList();
    }

    public static object? Get(ManagementBaseObject? o, string name)
    {
        try { return o?[name]; } catch (ManagementException) { return null; }
    }
    public static int? Int(object? v) => v is null ? null : System.Convert.ToInt32(v);
    public static long? Long(object? v) => v is null ? null : System.Convert.ToInt64(v);
    public static string? Letter(object? v) => v is char c && c != '\0' ? char.ToUpperInvariant(c).ToString() : null;
    public static bool Flag(ManagementBaseObject o, string name) => Get(o, name) is true;

    /// <summary>Calls a Storage API method and throws unless it returns 0.</summary>
    public static ManagementBaseObject Call(ManagementObject target, string method, Dictionary<string, object> args)
    {
        using var input = target.GetMethodParameters(method);
        if (input != null) foreach (var (k, v) in args) input[k] = v;
        var output = target.InvokeMethod(method, input, new InvokeMethodOptions { Timeout = TimeSpan.FromHours(24) });
        var code = System.Convert.ToUInt32(output["ReturnValue"]);
        if (code != 0)
        {
            var extra = Get(output, "ExtendedStatus") as ManagementBaseObject;
            throw new InvalidOperationException($"{method} failed with Windows code {code}. {Get(extra, "Message")}");
        }
        return output;
    }
}

static class Args
{
    public static string Str(JsonElement a, string name) =>
        a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : throw new ArgumentException($"Missing {name}");
    public static long Num(JsonElement a, string name) =>
        a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt64() : throw new ArgumentException($"Missing {name}");
    public static bool Bool(JsonElement a, string name) => a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;
}

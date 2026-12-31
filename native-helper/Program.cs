// Usage: MdtHelper <command>. Arguments arrive as one JSON line on stdin; later lines are pause/resume/cancel.
// Output is JSON lines: {type:"progress"|"result"|"error", data|message}.
using System.Text;
using System.Text.Json;
using Mdt;

Console.OutputEncoding = new UTF8Encoding(false);
Console.InputEncoding = new UTF8Encoding(false);
try
{
    var line = Console.ReadLine();
    using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(line) ? "{}" : line.TrimStart('\uFEFF'));
    var a = doc.RootElement;
    object data = (args.Length == 1 ? args[0] : "") switch
    {
        "inventory" => Inventory.Read(),
        "smart" => Smart.Read(a),
        "activity" => Events.Activity(),
        "events" => Events.Log(),
        "scan" => Scanner.Scan(a),
        "bench" => Scanner.Bench(a),
        "writebench" => Scanner.WriteBench(a),
        "check" => Manage.Check(a),
        "format" => Manage.Format(a),
        "convert" => Manage.Convert(a),
        "createPartition" => Manage.CreatePartition(a),
        "deletePartition" => Manage.DeletePartition(a),
        _ => throw new ArgumentException("Unknown command"),
    };
    Io.Send(new { type = "result", data });
    return 0;
}
catch (Exception e)
{
    Io.Send(new { type = "error", message = e is UnauthorizedAccessException ? "Access denied. Run as administrator." : e.Message });
    return 1;
}

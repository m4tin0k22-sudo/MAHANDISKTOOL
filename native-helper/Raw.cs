using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace Mdt;

static class Native
{
    public const uint Read = 0x80000000, Write = 0x40000000, NoBuffering = 0x20000000, WriteThrough = 0x80000000;

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr sec, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool ReadFile(SafeFileHandle h, IntPtr buffer, uint count, out uint read, IntPtr overlapped);
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool WriteFile(SafeFileHandle h, IntPtr buffer, uint count, out uint written, IntPtr overlapped);
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool SetFilePointerEx(SafeFileHandle h, long distance, IntPtr newPointer, uint method);
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool DeviceIoControl(SafeFileHandle h, uint code, byte[] input, int inSize, byte[] output, int outSize, out int returned, IntPtr overlapped);
    [DllImport("kernel32.dll")]
    public static extern IntPtr VirtualAlloc(IntPtr address, UIntPtr size, uint type, uint protect);

    public static SafeFileHandle Open(string name, uint access, uint flags, uint disposition = 3)
    {
        var h = CreateFileW(name, access, 3, IntPtr.Zero, disposition, flags, IntPtr.Zero);
        if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
        return h;
    }

    /// <summary>Page-aligned buffer, as unbuffered I/O requires. Freed when the process exits.</summary>
    public static IntPtr Buffer(int size)
    {
        var p = VirtualAlloc(IntPtr.Zero, (UIntPtr)size, 0x3000, 4);
        if (p == IntPtr.Zero) throw new OutOfMemoryException();
        return p;
    }
}

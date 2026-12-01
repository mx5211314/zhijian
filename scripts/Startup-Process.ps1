if (-not ('Between.StartupProcessReader' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace Between {
    public sealed class StartupProcessInfo {
        public int ProcessId { get; set; }
        public string Name { get; set; }
        public string ExecutablePath { get; set; }
        public string CommandLine { get; set; }
    }

    public static class StartupProcessReader {
        [StructLayout(LayoutKind.Sequential)]
        private struct UnicodeString {
            public ushort Length;
            public ushort MaximumLength;
            public IntPtr Buffer;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint access, bool inherit, int processId);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref uint size);
        [DllImport("kernel32.dll")]
        private static extern bool CloseHandle(IntPtr handle);
        [DllImport("ntdll.dll")]
        private static extern int NtQueryInformationProcess(IntPtr process, int infoClass, IntPtr data, int size, out int returned);

        public static StartupProcessInfo Read(int processId) {
            IntPtr process = OpenProcess(0x1000, false, processId);
            if (process == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
            IntPtr data = IntPtr.Zero;
            try {
                var name = new StringBuilder(32768);
                uint size = (uint)name.Capacity;
                if (!QueryFullProcessImageName(process, 0, name, ref size))
                    throw new Win32Exception(Marshal.GetLastWin32Error());
                // ProcessCommandLineInformation 直接读取目标进程，不调用 WMI 提供程序。
                int needed;
                NtQueryInformationProcess(process, 60, IntPtr.Zero, 0, out needed);
                if (needed < Marshal.SizeOf(typeof(UnicodeString)) || needed > 1048576)
                    throw new InvalidOperationException("Invalid process command line size.");
                data = Marshal.AllocHGlobal(needed);
                int returned;
                int status = NtQueryInformationProcess(process, 60, data, needed, out returned);
                if (status != 0) throw new InvalidOperationException("Cannot read process command line: 0x" + status.ToString("X8"));
                var value = (UnicodeString)Marshal.PtrToStructure(data, typeof(UnicodeString));
                long offset = value.Buffer.ToInt64() - data.ToInt64();
                if (value.Length % 2 != 0 || offset < 0 || offset > needed - value.Length)
                    throw new InvalidOperationException("Invalid process command line buffer.");
                string executable = name.ToString();
                return new StartupProcessInfo {
                    ProcessId = processId, Name = Path.GetFileName(executable),
                    ExecutablePath = executable,
                    CommandLine = Marshal.PtrToStringUni(value.Buffer, value.Length / 2)
                };
            } finally {
                if (data != IntPtr.Zero) Marshal.FreeHGlobal(data);
                CloseHandle(process);
            }
        }
    }
}
'@
}

function Get-StartupProcess {
    [CmdletBinding(DefaultParameterSetName = 'Name')]
    param(
        [Parameter(Mandatory = $true, ParameterSetName = 'Name')][string[]]$Name,
        [Parameter(Mandatory = $true, ParameterSetName = 'Id')][int]$ProcessId
    )
    $candidates = if ($PSCmdlet.ParameterSetName -eq 'Id') {
        @(Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)
    } else {
        $names = @($Name | ForEach-Object { [IO.Path]::GetFileNameWithoutExtension($_) })
        @(Get-Process -Name $names -ErrorAction SilentlyContinue)
    }
    foreach ($candidate in $candidates) {
        try { [Between.StartupProcessReader]::Read($candidate.Id) }
        catch {
            $candidate.Refresh()
            if ($candidate.HasExited) { continue }
            throw "无法读取进程 $($candidate.Id) 的完整启动参数，已停止操作以保留现有服务。$($_.Exception.Message)"
        }
    }
}

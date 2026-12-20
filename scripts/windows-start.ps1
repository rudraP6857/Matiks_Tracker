param([Parameter(Mandatory = $true)][string]$AppDir)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Set-Location $AppDir
$runtimeDir = Join-Path $AppDir '.runtime'
New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null

$server = $null
$job = $null
$mutex = $null
$ownsMutex = $false
$readers = @()
$readyFile = $null
$exitCode = 0

function Write-Step([string]$Message) { Write-Host "[Streak Studio] $Message" -ForegroundColor Cyan }
function Get-NodeVersion([string]$Path) {
  try { $value = (& $Path --version 2>$null).Trim(); if ($value -match '^v(\d+)\.(\d+)') { return [version]::new([int]$Matches[1], [int]$Matches[2]) } } catch {}
  return $null
}
function Find-Node {
  $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($nodeCommand) {
    $candidate = $nodeCommand.Source
    $version = Get-NodeVersion $candidate
    $npm = Join-Path (Split-Path $candidate) 'npm.cmd'
    if (-not (Test-Path $npm)) { $npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue; if ($npmCommand) { $npm = $npmCommand.Source } }
    if ($version -and ($version.Major -gt 20 -or ($version.Major -eq 20 -and $version.Minor -ge 19)) -and (Test-Path $npm)) {
      return @{ Node = $candidate; Npm = $npm; Directory = Split-Path $candidate }
    }
  }
  $portable = Join-Path $runtimeDir 'node'
  $node = Join-Path $portable 'node.exe'
  $npm = Join-Path $portable 'npm.cmd'
  if ((Test-Path $node) -and (Test-Path $npm)) {
    $version = Get-NodeVersion $node
    if ($version -and ($version.Major -gt 20 -or ($version.Major -eq 20 -and $version.Minor -ge 19))) {
      return @{ Node = $node; Npm = $npm; Directory = $portable }
    }
  }
  return $null
}
function Install-PortableNode {
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'This app needs 64-bit Windows. Please use a 64-bit PC.' }
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
  $base = 'https://nodejs.org/dist/latest-v22.x/'
  Write-Step 'Node.js is missing or too old. Downloading portable Node.js 22 LTS (no administrator rights needed)...'
  $sums = (Invoke-WebRequest -Uri ($base + 'SHASUMS256.txt') -UseBasicParsing).Content
  $line = ($sums -split "`n" | Where-Object { $_ -match "node-v[0-9.]+-win-$arch\.zip$" } | Select-Object -First 1)
  if (-not $line -or $line -notmatch '^\s*([0-9a-fA-F]{64})\s+\*?(.+\.zip)\s*$') { throw 'Could not find the official Windows Node.js download.' }
  $hash = $Matches[1]; $filename = $Matches[2].Trim()
  $zip = Join-Path $runtimeDir 'node-download.zip'
  $temp = Join-Path $runtimeDir 'node-extract'
  $target = Join-Path $runtimeDir 'node'
  if (Test-Path $zip) { Remove-Item $zip -Force }
  if (Test-Path $temp) { Remove-Item $temp -Recurse -Force }
  Invoke-WebRequest -Uri ($base + $filename) -OutFile $zip -UseBasicParsing
  $actual = (Get-FileHash -Path $zip -Algorithm SHA256).Hash
  if ($actual -ne $hash) { Remove-Item $zip -Force; throw 'Node.js download checksum did not match. Please try again.' }
  Expand-Archive -Path $zip -DestinationPath $temp -Force
  $folder = Get-ChildItem $temp -Directory | Select-Object -First 1
  if (-not $folder) { throw 'The Node.js archive could not be extracted.' }
  if (Test-Path $target) { Remove-Item $target -Recurse -Force }
  Move-Item $folder.FullName $target
  Remove-Item $zip -Force
  Remove-Item $temp -Recurse -Force
  return @{ Node = (Join-Path $target 'node.exe'); Npm = (Join-Path $target 'npm.cmd'); Directory = $target }
}
function Get-PreferredPort {
  $value = $env:PORT
  if (-not $value -and (Test-Path '.env')) {
    $line = Get-Content '.env' | Where-Object { $_ -match '^\s*PORT\s*=' } | Select-Object -First 1
    if ($line -and $line -match '=\s*(\d+)') { $value = $Matches[1] }
  }
  if ($value -match '^\d+$' -and [int]$value -ge 1 -and [int]$value -le 65535) { return [int]$value }
  return 3000
}
function Get-Health([int]$Port) {
  try { return Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop } catch { return $null }
}
function Test-Port([int]$Port) {
  $client = New-Object System.Net.Sockets.TcpClient
  try { $result = $client.BeginConnect('127.0.0.1', $Port, $null, $null); $ready = $result.AsyncWaitHandle.WaitOne(300); if ($ready) { $client.EndConnect($result); return $true } } catch {}
  finally { $client.Close() }
  return $false
}
function Get-InstanceName {
  $sha = [Security.Cryptography.SHA256]::Create()
  try {
    $folder = (Get-Item $AppDir).FullName.TrimEnd('\').ToLowerInvariant()
    $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($folder))).Replace('-', '')
    return 'Local\MatiksStreakStudio-' + $hash.Substring(0, 32)
  } finally { $sha.Dispose() }
}
function Add-JobType {
  if (-not ('MatiksStudio.WindowsJob' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

namespace MatiksStudio {
    public sealed class WindowsJob : IDisposable {
        [StructLayout(LayoutKind.Sequential)]
        private struct BasicLimits {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct IoCounters {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct ExtendedLimits {
            public BasicLimits BasicLimitInformation;
            public IoCounters IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetInformationJobObject(IntPtr job, int kind, IntPtr data, uint size);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool TerminateJobObject(IntPtr job, uint exitCode);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr handle);

        private IntPtr handle;
        public WindowsJob() {
            handle = CreateJobObject(IntPtr.Zero, null);
            if (handle == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
            IntPtr data = IntPtr.Zero;
            try {
                ExtendedLimits limits = new ExtendedLimits();
                limits.BasicLimitInformation.LimitFlags = 0x00002000;
                int size = Marshal.SizeOf(typeof(ExtendedLimits));
                data = Marshal.AllocHGlobal(size);
                Marshal.StructureToPtr(limits, data, false);
                if (!SetInformationJobObject(handle, 9, data, (uint)size)) throw new Win32Exception(Marshal.GetLastWin32Error());
            } catch { CloseHandle(handle); handle = IntPtr.Zero; throw; }
            finally { if (data != IntPtr.Zero) Marshal.FreeHGlobal(data); }
        }
        public void Assign(int pid) {
            IntPtr process = OpenProcess(0x0001 | 0x0100, false, pid);
            if (process == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
            try { if (!AssignProcessToJobObject(handle, process)) throw new Win32Exception(Marshal.GetLastWin32Error()); }
            finally { CloseHandle(process); }
        }
        public void Dispose() {
            if (handle != IntPtr.Zero) { TerminateJobObject(handle, 1); CloseHandle(handle); handle = IntPtr.Zero; }
            GC.SuppressFinalize(this);
        }
        ~WindowsJob() { Dispose(); }
    }
}
'@
  }
}
function Open-LogReader([string]$Path, [string]$Color) {
  try {
    $stream = [IO.File]::Open($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
    $reader = [System.IO.StreamReader]::new($stream)
    $script:readers += @{ Reader = $reader; Color = $Color }
  } catch { Write-Warning "Could not open the live log: $($_.Exception.Message)" }
}
function Show-Logs {
  foreach ($entry in $script:readers) {
    try {
      while ($null -ne ($line = $entry.Reader.ReadLine())) { Write-Host $line -ForegroundColor $entry.Color }
    } catch {}
  }
}

try {
  $mutex = [System.Threading.Mutex]::new($false, (Get-InstanceName))
  try { $ownsMutex = $mutex.WaitOne(0, $false) } catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
  if (-not $ownsMutex) { throw 'Streak Studio is already running from another start.bat window. Close that original CMD window to stop it; no second instance was started.' }

  $tools = Find-Node
  if (-not $tools) { $tools = Install-PortableNode }
  $env:PATH = "$($tools.Directory);$env:PATH"
  Write-Step "Using Node.js $((& $tools.Node --version).Trim())"

  $needed = @('react', 'express', 'mongoose', 'vite', 'mongodb-memory-server-core', 'web-push')
  $missing = $false
  foreach ($name in $needed) { if (-not (Test-Path (Join-Path 'node_modules' "$name/package.json"))) { $missing = $true } }
  if ($missing) {
    Write-Step 'Installing app dependencies (first run only; internet required)...'
    & $tools.Npm install '--include=dev' --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed. Check your internet connection and try again.' }
  }

  $preferred = Get-PreferredPort
  $port = $preferred
  $health = Get-Health $port
  if ($health -and $health.ok -and $health.app -eq 'matiks-streak-studio') { throw "A Streak Studio server is already listening on port $port. Close its original CMD window (or end that old server in Task Manager) before starting this copy." }
  if (Test-Port $port) {
    $found = $false
    for ($candidate = $preferred + 1; $candidate -le [Math]::Min(65535, $preferred + 20); $candidate++) {
      $health = Get-Health $candidate
      if ($health -and $health.ok -and $health.app -eq 'matiks-streak-studio') { throw "A Streak Studio server is already listening on port $candidate. Close its original CMD window (or end that old server in Task Manager) before starting this copy." }
      if (-not (Test-Port $candidate)) { $port = $candidate; $found = $true; break }
    }
    if (-not $found) { throw "Ports $preferred through $($preferred + 20) are busy. Close another app or set PORT in .env." }
  }

  $env:PORT = [string]$port
  $env:NODE_ENV = 'development'
  $env:MATIKS_LAUNCHER_PID = [string]$PID
  $readyFile = Join-Path $runtimeDir "launcher-$PID.ready"
  Remove-Item -LiteralPath $readyFile -Force -ErrorAction SilentlyContinue
  $env:MATIKS_LAUNCHER_READY_FILE = $readyFile
  $out = Join-Path $runtimeDir 'server.out.log'
  $err = Join-Path $runtimeDir 'server.err.log'
  Write-Step "Starting the app on http://localhost:$port ..."
  Write-Step 'The first MongoDB download may take a few minutes. Keep this window open.'
  try {
    Add-JobType
    $job = New-Object MatiksStudio.WindowsJob
  } catch {
    if ($job) { $job.Dispose(); $job = $null }
    Write-Warning 'Windows process-group protection is unavailable here. The foreground server will still watch this launcher; keep this CMD window open.'
  }
  $server = Start-Process -FilePath $tools.Node -ArgumentList 'server.js' -WorkingDirectory $AppDir -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
  if ($job) {
    try { $job.Assign($server.Id) } catch {
      $job.Dispose(); $job = $null
      Write-Warning 'Windows could not assign the server to a process group. The foreground server will still watch this launcher; keep this CMD window open.'
    }
  }
  Set-Content -LiteralPath $readyFile -Value 'ready' -Encoding ASCII
  Open-LogReader $out 'Gray'
  Open-LogReader $err 'Yellow'

  $ready = $false
  $deadline = [DateTime]::UtcNow.AddMinutes(10)
  while (-not $server.HasExited) {
    Show-Logs
    if (-not $ready) {
      $health = Get-Health $port
      if ($health -and $health.ok -and $health.app -eq 'matiks-streak-studio') {
        $ready = $true
        Write-Step "Ready! Opening http://localhost:$port"
        try { Start-Process "http://localhost:$port/" | Out-Null } catch { Write-Warning "Open http://localhost:$port manually if your browser did not open." }
        Write-Host ''
        Write-Host 'Keep this CMD window open while using the app. Close it to stop the web app.' -ForegroundColor Green
        Write-Host 'You can also press Ctrl+C. Closing the browser tab alone does not stop the server.' -ForegroundColor Green
        Write-Host ''
      } elseif ([DateTime]::UtcNow -gt $deadline) { throw 'The app did not become ready within 10 minutes. See .runtime/server.out.log and .runtime/server.err.log.' }
    }
    if ($server.WaitForExit(1000)) { break }
  }
  Show-Logs
  if (-not $ready) { throw 'The app exited before it became ready. See .runtime/server.out.log and .runtime/server.err.log.' }
  $exitCode = $server.ExitCode
  if ($exitCode -ne 0) { Write-Warning "The server exited with code $exitCode. See .runtime/server.err.log." }
} catch {
  $exitCode = 1
  Write-Host "[Streak Studio] $($_.Exception.Message)" -ForegroundColor Red
} finally {
  if ($server -and -not $server.HasExited) {
    if ($job) { $job.Dispose(); $job = $null }
    else { try { & taskkill.exe /PID $server.Id /T /F | Out-Null } catch {} }
  }
  if ($job) { $job.Dispose(); $job = $null }
  if ($server) { $server.Dispose() }
  if ($readyFile) { Remove-Item -LiteralPath $readyFile -Force -ErrorAction SilentlyContinue }
  foreach ($entry in $readers) { try { $entry.Reader.Dispose() } catch {} }
  if ($ownsMutex -and $mutex) { try { $mutex.ReleaseMutex() } catch {} }
  if ($mutex) { $mutex.Dispose() }
  if ($server) { Write-Step 'Server stopped.' }
}
exit $exitCode

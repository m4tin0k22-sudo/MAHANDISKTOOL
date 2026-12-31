# Runs the helper against a throwaway virtual disk on the CI runner. Never run this on a personal computer.
if (-not $env:CI) { throw 'CI only' }
$ErrorActionPreference = 'Stop'
$helper = Join-Path $PSScriptRoot '..\native-helper\publish\MdtHelper.exe'
$vhd = Join-Path $env:RUNNER_TEMP 'mdt-test.vhd'

@"
create vdisk file="$vhd" maximum=1200 type=expandable
attach vdisk
convert gpt
create partition primary size=600
format fs=fat32 label=MDTTEST quick
assign letter=T
"@ | Set-Content "$env:RUNNER_TEMP\dp.txt" -Encoding ascii
diskpart /s "$env:RUNNER_TEMP\dp.txt"
Start-Sleep 5

function Invoke-Helper([string]$command, $arguments, [switch]$ExpectError) {
  $lines = ($arguments | ConvertTo-Json -Compress) | & $helper $command
  $last = $lines | Select-Object -Last 1 | ConvertFrom-Json
  Write-Host "== $command -> $($last.type) $($last.message)"
  if ($ExpectError) { if ($last.type -ne 'error') { throw "$command should have been refused" }; return }
  if ($last.type -ne 'result') { throw "$command failed: $($last.message)" }
  return $last.data
}

$number = (Get-Partition -DriveLetter T).DiskNumber
$inv = Invoke-Helper inventory @{}
$disk = $inv.disks | Where-Object number -eq $number
if (-not $disk) { throw 'test disk not listed' }
$system = $inv.disks | Where-Object isSystem -eq $true | Select-Object -First 1
if (-not $system) { throw 'system disk not detected' }
$t = @{ disk = $number; id = $disk.id }
$v = $t + @{ letter = 'T' }
$fmt = @{ fileSystem = 'NTFS'; label = 'MDT'; allocationUnit = 0; full = $false }

# Safety guards
$winLetter = $env:SystemDrive.Substring(0, 1)
Invoke-Helper format (@{ disk = $system.number; id = $system.id; letter = $winLetter } + $fmt) -ExpectError
Invoke-Helper format (@{ disk = $number; id = 'wrong'; letter = 'T' } + $fmt) -ExpectError
Invoke-Helper format ($t + @{ letter = $winLetter } + $fmt) -ExpectError

Invoke-Helper smart @{ disk = $number } | Out-Null
Invoke-Helper activity @{} | Out-Null
Invoke-Helper events @{} | Out-Null
$scan = Invoke-Helper scan ($t + @{ blockKb = 1024; maxMbps = 0; slowMs = 2000; mode = 'full'; keepAlive = $true })
if ($scan.errors -ne 0 -or $scan.done -ne $scan.total) { throw 'scan incomplete' }
Invoke-Helper bench $t | Out-Null
Invoke-Helper check ($v + @{ fix = $false }) | Out-Null
Invoke-Helper convert $v | Out-Null
if ((Get-Volume -DriveLetter T).FileSystem -ne 'NTFS') { throw 'convert did not produce NTFS' }
Invoke-Helper check ($v + @{ fix = $false }) | Out-Null
Invoke-Helper writebench $v | Out-Null
Invoke-Helper format ($v + @{ fileSystem = 'exFAT'; label = 'NEW'; allocationUnit = 0; full = $false }) | Out-Null
if ((Get-Volume -DriveLetter T).FileSystem -ne 'exFAT') { throw 'format did not produce exFAT' }
Invoke-Helper createPartition ($t + @{ sizeMb = 200 } + $fmt) | Out-Null
$after = (Invoke-Helper inventory @{}).disks | Where-Object number -eq $number
$data = @($after.partitions | Where-Object driveLetter)
if ($data.Count -ne 2) { throw "expected 2 volumes, got $($data.Count)" }
$new = $data | Where-Object driveLetter -ne 'T'
Invoke-Helper deletePartition ($t + @{ offset = $new.offsetBytes }) | Out-Null
"select vdisk file=`"$vhd`"`ndetach vdisk" | Set-Content "$env:RUNNER_TEMP\dp.txt" -Encoding ascii
diskpart /s "$env:RUNNER_TEMP\dp.txt"
Write-Host 'Integration tests passed'

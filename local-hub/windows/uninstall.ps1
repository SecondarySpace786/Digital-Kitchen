# Removes the program. The data stays, because it may hold sales that the cloud does not have.
param([switch]$Quiet, [string]$Folder = (Split-Path $PSScriptRoot))
$ErrorActionPreference = 'Stop'
# Started from PowerShell 7, this would look for its commands in modules that Windows PowerShell cannot load.
$env:PSModulePath = "$PSHOME\Modules"
$data = Join-Path $Folder 'data'
$env:TABLEOS_HUB_DATA = $data
$app = Join-Path $Folder 'app'
$node = Join-Path $app 'node.exe'
$hub = Join-Path $app 'hub.cjs'

function Ask([string]$Question, [bool]$Otherwise = $true) {
  if ($Quiet) { return $Otherwise }
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($Question, 'TableOS Local Hub', 'YesNo', 'Warning') -eq 'Yes'
}
function Say([string]$Text) {
  if ($Quiet) { Write-Output $Text; return }
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show($Text, 'TableOS Local Hub')
}
function Get-HubProcess { Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq $node } }
function Invoke-Hub([string]$Command) {
  $ErrorActionPreference = 'Continue'
  (& $node --no-warnings $hub $Command 2>$null | Out-String).Trim()
}

if (-not (Test-Path $hub)) { Say 'The Local Hub is not installed here.'; exit 1 }

$state = Invoke-Hub 'status'
$waiting = if ($state -match 'waiting: (\d+), to review: (\d+)') { [int]$Matches[1] + [int]$Matches[2] } else { -1 }
$warning = if ($waiting -gt 0) { "$waiting entries have NOT reached the cloud yet. " } elseif ($waiting -lt 0) { 'The Hub is not running, so it is unknown whether everything reached the cloud. ' } else { '' }
if (-not (Ask "${warning}Remove the TableOS Local Hub? Its data and backups stay in $data.")) { exit 0 }

[void](Invoke-Hub 'stop')
for ($i = 0; $i -lt 40 -and (Get-HubProcess); $i++) { Start-Sleep -Milliseconds 500 }
Get-HubProcess | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 500

foreach ($name in 'node.exe', 'hub.cjs', 'TableOS Local Hub.cmd', 'README.txt', 'LICENSE-node.txt') {
  $file = Join-Path $app $name
  for ($i = 0; $i -lt 10 -and (Test-Path $file); $i++) { Remove-Item -Force $file -ErrorAction SilentlyContinue; if (Test-Path $file) { Start-Sleep -Milliseconds 300 } }
  if (Test-Path $file) { Say "The Local Hub was not removed completely: Windows still uses $file. Restart this computer and run the uninstaller again. The data was kept in $data."; exit 1 }
}

$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'TableOS Local Hub.vbs'
if ((Test-Path $startup) -and (Get-Content $startup -Raw).Contains($app)) { Remove-Item $startup }
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'TableOS Local Hub'
$mine = Join-Path $menu 'TableOS Local Hub.lnk'
if ((Test-Path $mine) -and (New-Object -ComObject WScript.Shell).CreateShortcut($mine).TargetPath.StartsWith($app)) { Remove-Item -Recurse $menu }
$listed = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\TableOS Local Hub'
if ((Test-Path $listed) -and (Get-ItemProperty $listed).InstallLocation -eq $Folder) { Remove-Item -Recurse $listed }

$rule = Get-NetFirewallRule -DisplayName 'TableOS Local Hub' -ErrorAction SilentlyContinue | Where-Object { ($_ | Get-NetFirewallApplicationFilter).Program -eq $node }
if ($rule) {
  if (Ask 'Remove the Windows firewall rule of the Local Hub too? Windows asks for an administrator.' $false) {
    $names = ($rule | ForEach-Object { "'$($_.Name)'" }) -join ','
    try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("Remove-NetFirewallRule -Name $names"))) } catch { Say 'The firewall rule was not removed.' }
  } else { Say 'The Windows firewall rule "TableOS Local Hub" was kept. It allows nothing now, because its program is gone.' }
}
Remove-Item -Force (Join-Path $app 'uninstall.ps1') -ErrorAction SilentlyContinue
if (-not (Get-ChildItem $app)) { Remove-Item $app }
Say "The Local Hub was removed. Its data was kept in $data."
exit 0

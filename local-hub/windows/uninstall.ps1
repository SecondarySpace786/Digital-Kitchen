# Removes the program. The data stays unless the person decides otherwise, because it may hold sales the cloud does not have.
param([switch]$Quiet, [string]$Folder = (Split-Path $PSScriptRoot))
$ErrorActionPreference = 'Stop'
$env:TABLEOS_HUB_DATA = Join-Path $Folder 'data'
$app = Join-Path $Folder 'app'
$node = Join-Path $app 'node.exe'
if (-not (Test-Path (Join-Path $app 'hub.cjs'))) { Write-Output 'The Local Hub is not installed here.'; exit 1 }

function Ask([string]$Question) {
  if ($Quiet) { return $true }
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($Question, 'TableOS Local Hub', 'YesNo', 'Warning') -eq 'Yes'
}

$state = & $node (Join-Path $app 'hub.cjs') status | Out-String
$waiting = if ($state -match 'waiting: (\d+), to review: (\d+)') { [int]$Matches[1] + [int]$Matches[2] } else { -1 }
$warning = if ($waiting -gt 0) { "$waiting entries have NOT reached the cloud yet. " } elseif ($waiting -lt 0) { 'The Hub is not running, so it is unknown whether everything reached the cloud. ' } else { '' }
if (-not (Ask "${warning}Remove the TableOS Local Hub? Its data and backups stay in $(Join-Path $Folder 'data').")) { exit 0 }

& $node (Join-Path $app 'hub.cjs') stop | Out-Null
for ($i = 0; $i -lt 40 -and (Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq $node }); $i++) { Start-Sleep -Milliseconds 500 }
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'TableOS Local Hub.vbs'
if ((Test-Path $startup) -and ((Get-Content $startup -Raw) -like "*$app*")) { Remove-Item $startup }
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'TableOS Local Hub'
$mine = Join-Path $menu 'TableOS Local Hub.lnk'
if ((Test-Path $mine) -and ((New-Object -ComObject WScript.Shell).CreateShortcut($mine).TargetPath -like "$app*")) { Remove-Item -Recurse $menu }
foreach ($name in 'node.exe', 'hub.cjs', 'TableOS Local Hub.cmd', 'README.txt', 'LICENSE-node.txt', 'uninstall.ps1') { Remove-Item (Join-Path $app $name) -ErrorAction SilentlyContinue }
if (-not (Get-ChildItem $app)) { Remove-Item $app }
Write-Output 'The Local Hub was removed. Its data was kept.'

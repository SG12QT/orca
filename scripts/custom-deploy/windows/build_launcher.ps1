[CmdletBinding()]
param([switch]$InstallShortcut)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath "$PSScriptRoot\..\..\..").Path
if ((Split-Path -Leaf $repo) -ne 'orca') { throw 'Expected the source checkout to be named orca.' }
$runtime = Join-Path (Split-Path -Parent $repo) 'orca_local'
$null = [IO.Directory]::CreateDirectory($runtime)
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$source = Join-Path $PSScriptRoot 'OrcaLauncher.cs'
$launcher = Join-Path $runtime 'OrcaLauncher.exe'
$icon = (Resolve-Path -LiteralPath "$repo\resources\build\icon.ico").Path

& $compiler /nologo /target:winexe /optimize+ /codepage:65001 /reference:System.Windows.Forms.dll "/win32icon:$icon" "/out:$launcher" $source
if ($LASTEXITCODE -ne 0) { throw 'Failed to build OrcaLauncher.exe' }
Write-Output "Built $launcher"
if (!$InstallShortcut) { return }

$desktop = [Environment]::GetFolderPath('DesktopDirectory')
$link = Join-Path $desktop 'Orca.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
if (Test-Path -LiteralPath $link) {
    $oldScript = Join-Path $runtime 'start_orca.cmd'
    $oldTarget = $shortcut.TargetPath -eq "$env:WINDIR\System32\cmd.exe" -and
        $shortcut.Arguments -eq ('/d /c ""' + $oldScript + '""')
    if (!$oldTarget -and $shortcut.TargetPath -ne $launcher -and $shortcut.TargetPath -ne $oldScript) {
        throw 'Orca.lnk points to another installation. The shortcut was not changed.'
    }
}
$shortcut.TargetPath = $launcher
$shortcut.Arguments = ''
$shortcut.WorkingDirectory = $runtime
$shortcut.IconLocation = "$icon,0"
$shortcut.WindowStyle = 1
$shortcut.Save()
Write-Output "Updated $link"

# Compatibility entry points only. The implementation stays in the Orca checkout.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath "$PSScriptRoot\..\..\..").Path
if ((Split-Path -Leaf $repo) -ne 'orca') { throw 'Expected the source checkout to be named orca.' }
$runtime = Join-Path (Split-Path -Parent $repo) 'orca_local'
$null = [IO.Directory]::CreateDirectory($runtime)
$entries = @{}
foreach ($name in 'build_orca.cmd', 'orca_cli.cmd', 'start_orca.cmd', 'start_orca_web.cmd') {
    # Transfer control directly. CALL would parse and expand CLI arguments twice.
    $entries[$name] = '@echo off' + [Environment]::NewLine +
        '"%~dp0..\orca\scripts\custom-deploy\windows\' + $name + '" %*'
}
$entries['build_launcher.ps1'] = @'
param([switch]$InstallShortcut)
& "$PSScriptRoot\..\orca\scripts\custom-deploy\windows\build_launcher.ps1" @PSBoundParameters
'@
foreach ($name in $entries.Keys) {
    $file = Join-Path $runtime $name
    if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot $name) -PathType Leaf)) {
        throw "Missing source script: $name"
    }
    if ((Test-Path -LiteralPath $file) -and
        [IO.File]::ReadAllText($file).TrimEnd() -cne $entries[$name].TrimEnd()) {
        throw "Existing file differs. Back it up before installing: $file"
    }
}
foreach ($name in $entries.Keys) {
    $file = Join-Path $runtime $name
    if (!(Test-Path -LiteralPath $file)) {
        [IO.File]::WriteAllText($file, $entries[$name] + [Environment]::NewLine, [Text.Encoding]::ASCII)
    }
}
Write-Output "Verified launch scripts in $runtime"

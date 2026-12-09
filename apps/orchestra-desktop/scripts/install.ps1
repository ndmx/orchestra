param([string]$Prefix = (Join-Path $env:LOCALAPPDATA 'Orchestra'))

$ErrorActionPreference = 'Stop'
$architecture = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
if ($architecture -notin @('x64', 'arm64')) {
    throw 'Orchestra publishes ARM64 and x86-64 binaries for Windows.'
}

$directory = Join-Path $Prefix 'bin'
$null = New-Item -ItemType Directory -Path $directory -Force
$target = Join-Path $directory 'Orchestra.exe'
$staged = Join-Path $directory ('.orchestra-' + [guid]::NewGuid() + '.exe')
try {
    $url = "https://github.com/ndmx/orchestra/releases/latest/download/Orchestra-windows-$architecture.exe"
    Invoke-WebRequest -Uri $url -OutFile $staged -UseBasicParsing
    Move-Item -Path $staged -Destination $target -Force
    Write-Output "Installed Orchestra. Run $target"
} finally {
    if (Test-Path -LiteralPath $staged) {
        Remove-Item -LiteralPath $staged
    }
}

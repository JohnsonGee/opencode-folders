#requires -Version 5.1
[CmdletBinding()]
param(
    [string]$DesktopDir = (Join-Path $env:LOCALAPPDATA 'Programs\@opencode-aidesktop'),
    [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 3.0
$baseDir = if ($env:XDG_CONFIG_HOME) { $env:XDG_CONFIG_HOME } else { Join-Path $env:USERPROFILE '.config' }
if ($baseDir -notmatch '^(?:[A-Za-z]:[\\/]|\\\\[^?\\.][^\\]+\\[^\\]+)') {
    throw 'Expected an absolute Windows configuration directory.'
}
$base = [IO.Path]::GetFullPath((Join-Path $baseDir 'opencode'))
$plugins = Join-Path $base 'plugins'
$packageId = 'opencode-folders'
$runtime = 'package.json', 'server.mjs', 'LICENSE', 'LICENSE-jsonc-parser.md', 'gui/init.js', 'gui/plugin.toml'
function Assert-FoldersPath([string]$Path) {
    $current = [IO.Path]::GetFullPath($Path)
    while ($current) {
        try {
            $item = Get-Item -LiteralPath $current -Force -ErrorAction Stop
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "Directory links are not supported: $current"
            }
        } catch [System.Management.Automation.ItemNotFoundException] {
            # A new installation may not have its destination yet.
        }
        $current = [IO.Path]::GetDirectoryName($current)
    }
}

# This optional installer only provisions a local directory. OpenCode itself
# manages discovery, approval, permissions and package updates.
$version = (Get-Content -LiteralPath (Join-Path $DesktopDir 'opencode-cli.version') -Raw).Trim()
if ($version -notmatch '^2\.([67])\.\d+$' -or
    -not (Test-Path -LiteralPath (Join-Path $DesktopDir 'opencode-desktop.exe') -PathType Leaf)) {
    throw 'Expected OpenCode Desktop 2.6 or 2.7 for Windows.'
}
$edition = '2.' + ([version]$version).Minor
$source = Join-Path $PSScriptRoot "$edition\$packageId"
$dest = Join-Path $plugins $packageId
$checks = @{}
$manifest = Join-Path $PSScriptRoot 'SHA256SUMS.txt'
foreach ($path in @($manifest, $source, $plugins, $dest)) { Assert-FoldersPath $path }
foreach ($line in (Get-Content -LiteralPath $manifest -Encoding UTF8)) {
    if ($line -cnotmatch '^([0-9a-fA-F]{64})  (2\.[67])/opencode-folders/([a-zA-Z0-9._/-]+)$') {
        throw 'Invalid checksum manifest.'
    }
    if ($Matches[2] -ne $edition) { continue }
    if ($Matches[3] -cnotin $runtime) { throw 'Unexpected file in manifest.' }
    $checks.Add($Matches[3], $Matches[1])
}
if ($checks.Count -ne $runtime.Count) { throw 'Incomplete checksum list.' }
# The distribution root carries the same license as each installed plugin.
$licensePath = Join-Path $PSScriptRoot 'LICENSE'
Assert-FoldersPath $licensePath
if (-not (Test-Path -LiteralPath $licensePath -PathType Leaf) -or
    (Get-FileHash -Algorithm SHA256 -LiteralPath $licensePath).Hash -ne $checks['LICENSE']) {
    throw 'The distribution license is missing or differs from the verified plugin license.'
}
function Assert-PackageFiles([string]$Path) {
    foreach ($file in $runtime) {
        $item = Join-Path $Path $file
        Assert-FoldersPath $item
        if (-not (Test-Path -LiteralPath $item -PathType Leaf) -or
            (Get-FileHash -Algorithm SHA256 -LiteralPath $item).Hash -ne $checks[$file]) {
            throw "Package differs from the verified distribution. No files overwritten: $item"
        }
    }
}
Assert-PackageFiles $source
if (Test-Path -LiteralPath $dest) {
    Assert-PackageFiles $dest
    Write-Output "Already installed and verified: $dest"
    return
}
if ($CheckOnly) {
    Write-Output "Verified $edition. Target: $dest"
    return
}
[IO.Directory]::CreateDirectory($plugins) | Out-Null
$stage = Join-Path $base ('.folders-stage-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
[IO.Directory]::CreateDirectory((Join-Path $stage 'gui')) | Out-Null
foreach ($file in $runtime) {
    Copy-Item -LiteralPath (Join-Path $source $file) -Destination (Join-Path $stage $file)
}
Assert-PackageFiles $stage
foreach ($path in @($stage, $plugins, $dest)) { Assert-FoldersPath $path }
if ((Resolve-Path -LiteralPath $stage).Path -ne $stage -or
    (Resolve-Path -LiteralPath $plugins).Path -ne $plugins -or
    (Split-Path -Parent $stage) -ne $base -or (Split-Path -Parent $dest) -ne $plugins -or
    (Test-Path -LiteralPath $dest)) { throw 'Unexpected path or concurrent installation.' }
[IO.Directory]::Move($stage, $dest)
Assert-PackageFiles $dest
Write-Output "Installed and verified: $dest"

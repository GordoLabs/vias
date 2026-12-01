# Installs an app's CLI from its GitHub release, on Windows, after checking
# the archive against the release's checksum (ADR-0010).
#
#   & ([scriptblock]::Create((irm https://raw.githubusercontent.com/GordoLabs/vias/<platform tag>/core/agent/install/install.ps1))) GordoLabs/issue-tracker issues
#
# Installs into $env:INSTALL_DIR, or %LOCALAPPDATA%\Programs\<binary>, and
# adds that folder to the user's PATH.
param(
    [Parameter(Mandatory = $true)][string]$Repo,
    [Parameter(Mandatory = $true)][string]$Binary,
    [string]$Tag = ""
)
$ErrorActionPreference = "Stop"

if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64") {
    throw "There is no Windows build of $Binary for $($env:PROCESSOR_ARCHITECTURE) yet."
}
if (-not $Tag) {
    $latest = Invoke-WebRequest -Uri "https://github.com/$Repo/releases/latest" -MaximumRedirection 5 -UseBasicParsing
    # Windows PowerShell 5.1 and PowerShell 7 report the final address differently.
    $uri = $latest.BaseResponse.ResponseUri
    if (-not $uri) { $uri = $latest.BaseResponse.RequestMessage.RequestUri }
    $Tag = $uri.Segments[-1]
}

$name = "$Binary-$Tag-x86_64-pc-windows-msvc"
$base = "https://github.com/$Repo/releases/download/$Tag"
$work = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid())
New-Item -ItemType Directory -Path $work | Out-Null
try {
    Invoke-WebRequest -Uri "$base/$name.zip" -OutFile "$work\$name.zip" -UseBasicParsing
    Invoke-WebRequest -Uri "$base/SHA256SUMS" -OutFile "$work\SHA256SUMS" -UseBasicParsing
    $expected = (Select-String -Path "$work\SHA256SUMS" -Pattern "[ *]$([regex]::Escape("$name.zip"))$").Line -split " " | Select-Object -First 1
    $actual = (Get-FileHash -Algorithm SHA256 "$work\$name.zip").Hash.ToLower()
    if (-not $expected -or $expected -ne $actual) {
        throw "$name.zip does not match the release's checksum. Nothing was installed."
    }
    Expand-Archive -Path "$work\$name.zip" -DestinationPath $work
    $dir = if ($env:INSTALL_DIR) { $env:INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA "Programs\$Binary" }
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    Copy-Item "$work\$name\$Binary.exe" "$dir\$Binary.exe" -Force
    $path = [Environment]::GetEnvironmentVariable("Path", "User")
    if (-not ($path -split ";" -contains $dir)) {
        [Environment]::SetEnvironmentVariable("Path", "$path;$dir", "User")
        Write-Host "Added $dir to your PATH. Open a new terminal to run $Binary."
    }
    Write-Host "Installed $(& "$dir\$Binary.exe" --version) in $dir"
} finally {
    Remove-Item -Recurse -Force $work
}

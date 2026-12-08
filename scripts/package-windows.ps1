param([string]$Wix = "wix")
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
$windows = Join-Path $root "windows"
$build = Join-Path $root "build\windows"
$dist = Join-Path $root "dist"
New-Item -ItemType Directory -Force $build, $dist | Out-Null
$framework = Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319"
$wpf = Join-Path $framework "WPF"
$exe = Join-Path $build "TabSweepHelper.exe"
& "$framework\csc.exe" /nologo /target:exe /platform:anycpu /optimize+ /codepage:65001 "/out:$exe" "/reference:$wpf\UIAutomationClient.dll" "/reference:$wpf\UIAutomationTypes.dll" "/reference:$wpf\WindowsBase.dll" "/reference:$framework\System.Web.Extensions.dll" "$windows\Helper.cs"
if ($LASTEXITCODE) { throw "Could not compile the Windows helper." }
$version = (Get-Content "$root\extension\manifest.json" -Raw | ConvertFrom-Json).version
$msi = Join-Path $dist "Tab-Sweep-Helper.msi"
& $Wix build -arch x86 -d "Version=$version" -d "BuildDir=$build" -d "SourceDir=$windows" -intermediateFolder $build -pdbtype none -o $msi "$windows\Installer.wxs"
if ($LASTEXITCODE) { throw "Could not build the Windows installer." }
$archive = Join-Path $dist "Tab-Sweep-Windows.zip"
Compress-Archive -Path $msi, "$root\extension", "$windows\INSTALL.txt", "$root\LICENSE" -DestinationPath $archive -Force
Write-Output $archive

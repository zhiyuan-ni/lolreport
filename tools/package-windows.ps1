# Package the committed, tested Windows version from a clean Git export.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
$commit = git -C $root rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve HEAD.' }
$cli = git -C $root show "$($commit):desktop/cli.go"
$version = [regex]::Match(($cli -join [Environment]::NewLine), '(?m)^const version = "(\d+\.\d+\.\d+)"').Groups[1].Value
if (!$version) { throw 'Cannot read the committed desktop version.' }

$name = "LOLReport-$version"
$dist = Join-Path $root 'dist'
$preview = Join-Path $dist "$name/LOLReport.exe"
$zip = Join-Path $dist "$name-Windows-x64.zip"
foreach ($path in @($zip, "$zip.sha256")) {
    if (Test-Path -LiteralPath $path) { throw "Release file already exists at $path" }
}
$work = Join-Path $root "output/release-$version"
New-Item -ItemType Directory -Force -Path $work, $dist | Out-Null
$stage = Join-Path $work ([guid]::NewGuid().ToString('N'))
$package = Join-Path $stage $name
$source = Join-Path $package 'source'
$exe = Join-Path $package 'LOLReport.exe'
$licenses = Join-Path $package 'licenses'
New-Item -ItemType Directory -Path $licenses | Out-Null
git -C $root archive --format=zip --output="$stage/source.zip" $commit
if ($LASTEXITCODE -ne 0) { throw 'Cannot export committed source.' }
[IO.Compression.ZipFile]::ExtractToDirectory("$stage/source.zip", $source)

$originalCgo = $env:CGO_ENABLED
Push-Location -LiteralPath $source
try {
    $env:CGO_ENABLED = '0'
    if ((go env GOOS) -ne 'windows' -or (go env GOARCH) -ne 'amd64') { throw 'Use Windows x64.' }
    go mod verify
    if ($LASTEXITCODE -ne 0) { throw 'Go module verification failed.' }
    go build -mod=readonly -buildvcs=false -trimpath -ldflags="-s -w" -o $exe .
    if ($LASTEXITCODE -ne 0) { throw 'Release build failed.' }
    $modules = go list -mod=readonly -deps -f '{{with .Module}}{{if not .Main}}{{.Path}}|{{.Version}}|{{.Dir}}{{end}}{{end}}' .
    if ($LASTEXITCODE -ne 0) { throw 'Cannot identify dependencies.' }
} finally {
    $env:CGO_ENABLED = $originalCgo
    Pop-Location
}

if ((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -ne $version) {
    throw 'Regenerate Windows resources and commit the version update.'
}
$hash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
if ((Test-Path -LiteralPath $preview) -and (Get-FileHash -LiteralPath $preview).Hash -ne $hash) {
    throw 'The packaged build differs from the preview used for screenshots.'
}
foreach ($module in ($modules | Sort-Object -Unique)) {
    $id, $revision, $directory = $module.Split('|')
    if (!$directory -or !(Test-Path -LiteralPath "$directory/LICENSE")) { throw "Review license for $id" }
    $prefix = ($id.Split('/')[-1]) + '@' + $revision
    foreach ($notice in @('LICENSE', 'NOTICE', 'PATENTS')) {
        $file = Join-Path $directory $notice
        if (Test-Path -LiteralPath $file) { [IO.File]::Copy($file, "$licenses/$prefix-$notice.txt") }
    }
}

Copy-Item -LiteralPath "$source/QuickScan.cmd", "$source/History.cmd", "$source/docs/requirements/history-probe/COMPARISON.md" -Destination $package
$utf8 = New-Object System.Text.UTF8Encoding($false)
$guide = [IO.File]::ReadAllText("$source/tools/windows-readme.txt").Replace('{{VERSION}}', $version).Replace('{{COMMIT}}', $commit)
[IO.File]::WriteAllText("$package/README.txt", $guide, $utf8)
[IO.File]::WriteAllText("$package/SHA256.txt", "$hash  LOLReport.exe" + [Environment]::NewLine, $utf8)
[IO.Compression.ZipFile]::CreateFromDirectory($package, $zip, [IO.Compression.CompressionLevel]::Optimal, $true)
$digest = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
$line = "$digest  " + [IO.Path]::GetFileName($zip)
[IO.File]::WriteAllText("$zip.sha256", $line + [Environment]::NewLine, $utf8)
Write-Output "Packaged $commit from $package"
Write-Output $line

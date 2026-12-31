# Install Python Coding Gauntlet Legend on Windows 10 or 11.
#
#   irm https://joseantoniopau.github.io/Python-Coding-Gauntlet-Legend/install.ps1 | iex
#
# It needs nothing installed first and no administrator rights. The game brings
# its own private copy of Python and never touches yours.
#
#   $env:GAUNTLET_SOURCE = 'C:\path'   install from a folder instead of downloading
#   $env:GAUNTLET_NO_LAUNCH = '1'      do not open the game afterwards

function Install-GauntletLegend {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    $name = 'Python Coding Gauntlet Legend'
    $site = 'https://github.com/joseantoniopau/Python-Coding-Gauntlet-Legend'
    $uvUrl = 'https://files.pythonhosted.org/packages/bf/58/06a44d31faa6c149eb8ff52b5f8788a1a7ab49a99600d648c49c96d0f53d/uv-0.14.0-py3-none-win_amd64.whl'
    $uvSum = 'bf2aa77b0798ddc74520593c4a89f37deca603761eec08a792587a934f42ecb3'
    if (-not $env:LOCALAPPDATA) { throw 'Windows did not say where this account keeps its programs.' }
    $root = Join-Path $env:LOCALAPPDATA 'Programs\GauntletLegend'
    $work = Join-Path ([IO.Path]::GetTempPath()) ('gauntlet-' + [Guid]::NewGuid().ToString('N'))
    function Say($text) { Write-Host '==> ' -ForegroundColor Yellow -NoNewline; Write-Host $text }

    if (-not [Environment]::Is64BitOperatingSystem) { throw 'The game needs 64-bit Windows.' }
    function Get-Game {
        @(Get-CimInstance Win32_Process -Filter "Name='pythonw.exe' OR Name='python.exe'" |
            Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) })
    }
    $running = @(Get-Game)
    if ($running.Count) {
        Say 'The game is open. Closing it to update; your progress is saved.'
        foreach ($game in $running) {
            # Close its window as a person would. The game goes when the window does.
            Get-CimInstance Win32_Process -Filter "ParentProcessId=$($game.ProcessId)" | ForEach-Object {
                $window = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue
                if ($window) { [void]$window.CloseMainWindow() }
            }
        }
        for ($i = 0; $i -lt 20 -and @(Get-Game).Count; $i++) { Start-Sleep -Milliseconds 500 }
        foreach ($game in @(Get-Game)) { Stop-Process -Id $game.ProcessId -Force -ErrorAction SilentlyContinue }
        Start-Sleep -Milliseconds 500
        if (@(Get-Game).Count) { throw 'The game would not close. Close its window, then run this again.' }
    }

    New-Item -ItemType Directory -Force -Path $work | Out-Null
    Say "Installing $name"
    if ($env:GAUNTLET_SOURCE) {
        $source = (Resolve-Path $env:GAUNTLET_SOURCE).Path
    } else {
        Say 'Downloading the game'
        Invoke-WebRequest -UseBasicParsing "$site/archive/refs/heads/main.zip" -OutFile "$work\game.zip"
        [IO.Compression.ZipFile]::ExtractToDirectory("$work\game.zip", "$work\game")
        $source = (Get-ChildItem "$work\game" -Directory | Select-Object -First 1).FullName
    }

    # uv is a small tool that fetches a checksummed build of Python. It is used
    # once, from the temporary folder, and is not installed.
    Say 'Fetching a private copy of Python'
    Invoke-WebRequest -UseBasicParsing $uvUrl -OutFile "$work\uv.zip"
    if ((Get-FileHash "$work\uv.zip" -Algorithm SHA256).Hash -ne $uvSum) { throw 'A download did not match its checksum, so it was not used.' }
    [IO.Compression.ZipFile]::ExtractToDirectory("$work\uv.zip", "$work\uv")
    $uv = (Get-ChildItem "$work\uv" -Recurse -Filter uv.exe | Select-Object -First 1).FullName
    & $uv python install 3.13 --install-dir "$work\python" --cache-dir "$work\cache" --no-bin --no-registry --no-config
    if ($LASTEXITCODE -ne 0) { throw 'Could not download Python. Check your connection and try again.' }
    $python = Get-ChildItem "$work\python" -Directory -Filter 'cpython-3.*' |
        Where-Object { -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -and (Test-Path (Join-Path $_.FullName 'pythonw.exe')) } |
        Select-Object -First 1
    if (-not $python) { throw 'The Python that was downloaded does not run here.' }

    # The new copy is complete and working before the shortcuts move to it. The
    # previous copy is left beside it until the next time this runs.
    $here = Join-Path $root (Get-Date -Format 'yyyy-MM-dd_HH-mm-ss')
    New-Item -ItemType Directory -Force -Path "$here\app" | Out-Null
    Copy-Item $python.FullName "$here\python" -Recurse
    foreach ($part in 'gauntlet', 'web', 'run.py') { Copy-Item (Join-Path $source $part) "$here\app" -Recurse }

    Say 'Preparing the problems (about a minute, once)'
    Push-Location "$here\app"
    try {
        & "$here\python\python.exe" -c "from gauntlet.corpus import ensure; print('   ', len(ensure()), 'problems ready')"
        if ($LASTEXITCODE -ne 0) { throw 'The game could not prepare its problems.' }
    } finally { Pop-Location }

    $icon = "$here\app\web\art\icon\GauntletLegend.ico"
    $desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk"
    $menu = Join-Path ([Environment]::GetFolderPath('Programs')) "$name.lnk"
    $shell = New-Object -ComObject WScript.Shell
    foreach ($path in $desktop, $menu) {
        $link = $shell.CreateShortcut($path)
        $link.TargetPath = "$here\python\pythonw.exe"
        $link.Arguments = '"' + "$here\app\run.py" + '"'
        $link.WorkingDirectory = "$here\app"
        $link.IconLocation = "$icon,0"
        $link.Description = 'Learn Python by casting it'
        $link.Save()
    }

    Say "Installed. `"$name`" is on your desktop and in the Start menu."
    if (-not $env:GAUNTLET_NO_LAUNCH) { Start-Process $desktop }
}

Install-GauntletLegend

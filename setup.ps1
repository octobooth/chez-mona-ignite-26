# Windows booth setup. Run as the Windows user who will staff the booth.
param(
    [string]$RepoPath = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'chez-mona-ignite-26')
)

function Invoke-CheckedCommand {
    param(
        [string]$Command,
        [string[]]$Arguments
    )
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Command failed (exit $LASTEXITCODE). Fix the error above and rerun setup."
    }
}

function Install-BoothTool {
    param([string]$Command, [string]$Package)

    if (-not (Get-Command $Command -ErrorAction SilentlyContinue)) {
        if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
            throw 'winget was not found. Update App Installer in Microsoft Store, reopen PowerShell, and rerun setup.'
        }
        Invoke-CheckedCommand winget @('--version')
        Write-Host "Installing $Package..."
        & winget install --exact --id $Package --source winget --accept-package-agreements --accept-source-agreements --disable-interactivity
        $status = $LASTEXITCODE
        if ($status -in @(3010, 1641)) {
            throw "$Package requires a Windows restart. Restart the laptop, then rerun setup."
        }
        if ($status -notin @(0, -1978335189, -1978335135)) {
            throw "Installing $Package failed (exit $status). Fix the installer error above and rerun setup."
        }
        $env:Path = $env:Path + ';' + [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
        if (-not (Get-Command $Command -ErrorAction SilentlyContinue)) {
            throw "$Package was installed but $Command is not on PATH. Reopen PowerShell and rerun setup."
        }
    }
    Invoke-CheckedCommand $Command @('--version')
}

function Invoke-BoothSetup {
    param([string]$RepoPath)

    $ErrorActionPreference = 'Stop'
    $PSNativeCommandUseErrorActionPreference = $false
    if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
        throw 'This setup script supports Windows only.'
    }
    foreach ($name in @('GH_TOKEN', 'GITHUB_TOKEN', 'COPILOT_GITHUB_TOKEN', 'GITHUB_COPILOT_API_TOKEN')) {
        if ([Environment]::GetEnvironmentVariable($name)) {
            throw "$name overrides stored sign-ins. Use a booth PowerShell session without token overrides; see launcher/docs/setup.md#authentication. Setup did not change it."
        }
    }

    Install-BoothTool gh GitHub.cli
    Install-BoothTool git Git.Git
    & gh auth status --active --hostname github.com
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Sign in with this laptop''s booth account. Check the browser account before approving.'
        Invoke-CheckedCommand gh @('auth', 'login', '--web', '--git-protocol', 'https', '--hostname', 'github.com')
    }
    Invoke-CheckedCommand gh @('auth', 'status', '--active', '--hostname', 'github.com')
    Write-Host 'Using GitHub CLI account:'
    Invoke-CheckedCommand gh @('api', 'user', '--jq', '.login')
    Invoke-CheckedCommand gh @('api', 'repos/octobooth/chez-mona-ignite-26', '--jq', '.full_name')

    Install-BoothTool uv astral-sh.uv
    Install-BoothTool code Microsoft.VisualStudioCode

    $RepoPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($RepoPath)
    if (Test-Path -LiteralPath $RepoPath) {
        $root = Invoke-CheckedCommand git @('-C', $RepoPath, 'rev-parse', '--show-toplevel')
        if ([IO.Path]::GetFullPath($root).TrimEnd('\', '/') -ne $RepoPath.TrimEnd('\', '/')) {
            throw "$RepoPath is not the root of a Git checkout. Choose an empty destination with -RepoPath."
        }
        $remote = Invoke-CheckedCommand git @('-C', $RepoPath, 'remote', 'get-url', 'origin')
        if ($remote -notmatch '^(https://github\.com/|git@github\.com:)(octobooth|madebygps)/chez-mona-ignite-26(\.git)?/?$') {
            throw "$RepoPath is not a Chez Mona checkout. Choose another destination with -RepoPath."
        }
        Write-Host "Reusing $RepoPath without pulling, switching branches, or discarding changes."
    } else {
        Invoke-CheckedCommand gh @('auth', 'setup-git', '--hostname', 'github.com')
        Invoke-CheckedCommand git @('clone', 'https://github.com/octobooth/chez-mona-ignite-26.git', $RepoPath)
    }

    Invoke-CheckedCommand code @('--install-extension', 'GitHub.copilot-chat')
    $launcher = Join-Path $RepoPath 'launcher'
    $sample = Join-Path $RepoPath 'copilot-sdk'
    Invoke-CheckedCommand uv @('sync', '--locked', '--project', $launcher)
    Invoke-CheckedCommand uv @('sync', '--project', $sample)
    $runtime = @(Invoke-CheckedCommand uv @('run', '--project', $sample, 'python', '-m', 'copilot', 'download-runtime'))
    $runtime | ForEach-Object { Write-Host $_ }
    if (-not ($runtime -match '^Runtime cached at: .+')) {
        throw 'The SDK did not confirm a cached runtime. Fix the download problem and rerun setup.'
    }

    Write-Host 'Checking the SDK credentials (this does not make a model request)...'
    Invoke-CheckedCommand uv @('run', '--project', $sample, 'python', (Join-Path $sample 'check_auth.py'))

    Write-Host ''
    Write-Host "Automated setup finished in $RepoPath."
    Write-Host 'Still required: compare the SDK and gh accounts, install/sign in to the Copilot app, sign in to Edge and VS Code, connect the printer, and allow camera access.'
    Write-Host 'Restart existing terminals and apps to pick up PATH changes. Complete launcher/docs/setup.md and launcher/docs/run-booth.md before guests arrive.'
}

if ($MyInvocation.InvocationName -ne '.') {
    Invoke-BoothSetup -RepoPath $RepoPath
}

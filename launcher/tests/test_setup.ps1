# Dependency-free mocks: no packages, credentials, or host settings are changed.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path $repo 'setup.ps1') -RepoPath $repo

function Assert-Equal($Actual, $Expected) {
    if ($Actual -cne $Expected) {
        throw "Expected '$Expected', got '$Actual'."
    }
}

function Assert-Fails([scriptblock]$Action, [string]$Message) {
    try {
        & $Action | Out-Null
    } catch {
        if ($_.Exception.Message -notlike "*$Message*") { throw }
        return
    }
    throw "Expected failure containing '$Message'."
}

function Invoke-FakeNative {
    $script:received = @($args)
    $global:LASTEXITCODE = $script:nativeStatus
    'native output'
}

function Get-Command {
    param([string]$Name, [string]$ErrorAction)
    if ($Name -eq 'Invoke-FakeNative') {
        if ($script:toolAvailable) { return @{ Name = $Name } }
        return
    }
    if ($Name -eq 'winget') {
        if ($script:wingetAvailable) { return @{ Name = $Name } }
        return
    }
    throw "Unexpected command lookup: $Name"
}

function winget {
    if ($args[0] -eq '--version') {
        $global:LASTEXITCODE = 0
        return 'mock winget'
    }
    Assert-Equal $args[0] 'install'
    $script:installCalls++
    $script:toolAvailable = $script:toolAvailableAfterInstall
    $global:LASTEXITCODE = $script:installStatus
}

$savedPath = $env:Path
$savedExitCode = $global:LASTEXITCODE
try {
    $script:nativeStatus = 0
    Assert-Equal (Invoke-CheckedCommand Invoke-FakeNative @('path with spaces', '--flag')) 'native output'
    Assert-Equal $script:received.Count 2
    Assert-Equal $script:received[0] 'path with spaces'
    $script:nativeStatus = 7
    Assert-Fails { Invoke-CheckedCommand Invoke-FakeNative @('--flag') } 'failed (exit 7)'

    $script:nativeStatus = 0
    $script:toolAvailable = $true
    $script:wingetAvailable = $false
    $script:installCalls = 0
    Install-BoothTool Invoke-FakeNative Test.Package | Out-Null
    Assert-Equal $script:installCalls 0
    $script:toolAvailable = $false
    Assert-Fails { Install-BoothTool Invoke-FakeNative Test.Package } 'winget was not found'

    $script:wingetAvailable = $true
    $script:toolAvailableAfterInstall = $true
    foreach ($status in @(0, -1978335189, -1978335135)) {
        $script:toolAvailable = $false
        $script:installStatus = $status
        Install-BoothTool Invoke-FakeNative Test.Package | Out-Null
    }
    Assert-Equal $script:installCalls 3
    foreach ($status in @(3010, 1641, 42)) {
        $script:toolAvailable = $false
        $script:installStatus = $status
        $message = if ($status -eq 42) { 'failed (exit 42)' } else { 'requires a Windows restart' }
        Assert-Fails { Install-BoothTool Invoke-FakeNative Test.Package } $message
    }
    $script:toolAvailable = $false
    $script:toolAvailableAfterInstall = $false
    $script:installStatus = 0
    Assert-Fails { Install-BoothTool Invoke-FakeNative Test.Package } 'not on PATH'

    # Execute the documented one-liner with a mocked download, not the installer.
    $docs = Get-Content (Join-Path $repo 'launcher/docs/setup.md') -Raw
    $line = ($docs -split "`n" | Where-Object { $_.StartsWith('& { $source = gh api ') })
    if (-not $line) { throw 'Setup one-liner not found in documentation.' }
    function gh {
        $global:LASTEXITCODE = $script:downloadStatus
        '$script:downloadExecuted = $true'
    }
    $script:downloadExecuted = $false
    $script:downloadStatus = 1
    Assert-Fails { & ([scriptblock]::Create($line)) } 'Could not download Chez Mona setup'
    Assert-Equal $script:downloadExecuted $false
    $script:downloadStatus = 0
    & ([scriptblock]::Create($line))
    Assert-Equal $script:downloadExecuted $true
    Write-Host 'PowerShell command, installer, and documented bootstrap mocks passed.'
} finally {
    $env:Path = $savedPath
    $global:LASTEXITCODE = $savedExitCode
}

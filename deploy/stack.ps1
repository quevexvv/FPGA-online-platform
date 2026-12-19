#requires -Version 7.2
param(
    [Parameter(Position = 0)]
    [ValidateSet('up', 'status', 'logs', 'grant-admin', 'seed-demo', 'down', 'reset', 'help')]
    [string]$Command = 'help',

    [Parameter(Position = 1, ValueFromRemainingArguments)]
    [string[]]$Details = @(),

    [switch]$WebOnly,
    [switch]$Revoke
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

if ($Command -eq 'help') {
    @'
Usage:
  ./deploy/stack.ps1 up [-WebOnly]
  ./deploy/stack.ps1 status
  ./deploy/stack.ps1 logs [service ...]
  ./deploy/stack.ps1 grant-admin <account-email> [-Revoke]
  ./deploy/stack.ps1 seed-demo
  ./deploy/stack.ps1 down
  ./deploy/stack.ps1 reset

Use Docker Linux containers. The admin service needs host networking.
Use -WebOnly for the site, API and database without the admin service.
Use deploy/stack.sh on the Linux FPGA host for hardware runs and worker logs.
Optional settings: FPGA_STACK_DIR, FPGA_WEB_PORT, FPGA_ADMIN_PORT, FPGA_DB_PORT.
Reset removes the database and local data for this PowerShell stack.
'@
    return
}

if (($WebOnly -and $Command -ne 'up') -or ($Revoke -and $Command -ne 'grant-admin')) {
    throw 'Use -WebOnly with up and -Revoke with grant-admin.'
}
if ($Command -eq 'grant-admin' -and $Details.Count -ne 1) {
    throw 'Expected grant-admin <account-email> [-Revoke].'
}
if ($Command -notin @('grant-admin', 'logs') -and $Details.Count -ne 0) {
    throw "Unexpected arguments for $Command. Run stack.ps1 help."
}
if ($Command -eq 'logs' -and 'worker' -in $Details) {
    throw 'Use bash deploy/stack.sh logs worker on the Linux FPGA host.'
}

$repo = Split-Path -Parent $PSScriptRoot
$defaultState = if ($IsWindows) {
    Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'fpga-platform-powershell'
} else {
    Join-Path $HOME '.local/state/fpga-platform-powershell'
}
$statePath = if ($env:FPGA_STACK_DIR) { $env:FPGA_STACK_DIR } else { $defaultState }
$state = [IO.Path]::TrimEndingDirectorySeparator(
    [IO.Path]::GetFullPath($statePath, (Get-Location).ProviderPath)
)
if ($state -eq [IO.Path]::GetPathRoot($state)) {
    throw 'Set FPGA_STACK_DIR to a dedicated directory.'
}
$stateKey = if ($IsWindows) { $state.ToUpperInvariant() } else { $state }
$hash = [Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($stateKey))
$project = "fpga-platform-ps-$([Convert]::ToHexString($hash).Substring(0, 12).ToLowerInvariant())"
$catalog = Join-Path $state 'catalog'
$passwordFile = Join-Path $state 'postgres-password'
$bindingsFile = Join-Path $state 'demo-bindings.json'
$marker = Join-Path $state '.powershell-stack'
$lockPath = Join-Path $state '.powershell-stack.lock'

function Assert-StatePath([string]$Path, [bool]$Directory) {
    $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
    if ($item -and ($item.PSIsContainer -ne $Directory -or ($item.Attributes -band 'ReparsePoint'))) {
        throw "Unexpected type or link in stack state: $Path"
    }
}

function Write-StackFile([string]$Path, [string]$Value) {
    $tempPath = Join-Path $state ([IO.Path]::GetRandomFileName())
    try {
        [IO.File]::WriteAllText($tempPath, $Value)
        if (-not $IsWindows) {
            & chmod 600 -- $tempPath
            if ($LASTEXITCODE -ne 0) { throw 'Could not set private stack file permissions.' }
        }
        [IO.File]::Move($tempPath, $Path)
    } finally {
        [IO.File]::Delete($tempPath)
    }
}

function Invoke-Compose {
    & docker @composeOptions @args
    if ($LASTEXITCODE -ne 0) {
        throw "Docker Compose exited with code $LASTEXITCODE."
    }
}

$uid = '1000'
$gid = '1000'
if (-not $IsWindows) {
    $uid = & id -u
    $gid = & id -g
    if ($LASTEXITCODE -ne 0 -or $uid -notmatch '^\d+$' -or $gid -notmatch '^\d+$' -or $uid -eq '0') {
        throw 'Run this script under a non-root account with access to Docker.'
    }
}

$composeEnvironment = @{
    FPGA_STACK_DIR = $state
    FPGA_STACK_PROJECT = $project
    FPGA_STACK_UID = $uid
    FPGA_STACK_GID = $gid
}
$previousEnvironment = @{}
$stackLock = $null
$emptyEnvFile = [IO.Path]::GetTempFileName()
$composeOptions = @('compose', '--env-file', $emptyEnvFile, '--project-name', $project,
    '--file', (Join-Path $repo 'compose.yaml'))

try {
    foreach ($name in $composeEnvironment.Keys) {
        $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name)
        [Environment]::SetEnvironmentVariable($name, $composeEnvironment[$name])
    }

    if ($Command -in @('up', 'down', 'reset', 'seed-demo', 'grant-admin')) {
        Assert-StatePath $state $true
        [void][IO.Directory]::CreateDirectory($state)
        Assert-StatePath $lockPath $false
        $stackLock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None')
        Assert-StatePath $marker $false
        if (-not [IO.File]::Exists($marker)) {
            $existing = Get-ChildItem -LiteralPath $state -Force | Where-Object Name -ne '.powershell-stack.lock'
            if ($Command -ne 'up' -or $existing) {
                throw 'Expected a PowerShell stack directory. Start with up and choose an empty FPGA_STACK_DIR.'
            }
            if (-not $IsWindows) {
                & chmod 700 -- $state
                if ($LASTEXITCODE -ne 0) { throw 'Could not set private stack directory permissions.' }
            }
            Write-StackFile $marker $project
        }
        if ([IO.File]::ReadAllText($marker) -cne $project) {
            throw 'The state directory belongs to a different PowerShell stack.'
        }
    }

    switch ($Command) {
        'up' {
            Assert-StatePath $catalog $true
            Assert-StatePath $passwordFile $false
            if (-not [IO.File]::Exists($passwordFile)) {
                $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
                Write-StackFile $passwordFile $password.ToLowerInvariant()
            }
            if ((Get-Item -LiteralPath $passwordFile).Length -eq 0) {
                throw 'The stack database password file is empty.'
            }
            [void][IO.Directory]::CreateDirectory($catalog)
            $upArgs = @('up', '--build', '--wait', '--wait-timeout', '120')
            if ($WebOnly) {
                Invoke-Compose stop admin
                $upArgs += 'web'
            }
            Invoke-Compose @upArgs
            $webPort = if ($env:FPGA_WEB_PORT) { $env:FPGA_WEB_PORT } else { '5173' }
            "Web: http://127.0.0.1:$webPort/"
            if (-not $WebOnly) {
                $adminPort = if ($env:FPGA_ADMIN_PORT) { $env:FPGA_ADMIN_PORT } else { '8001' }
                "Admin: http://127.0.0.1:$adminPort/admin/"
            }
        }
        'status' { Invoke-Compose ps -a }
        'logs' { Invoke-Compose logs --follow @Details }
        'down' { Invoke-Compose down }
        'grant-admin' {
            $grantArgs = @('exec', '-T', '--interactive=false', 'api', '/bin/sh', '/usr/local/bin/with-database',
                'python', '-m', 'app.modules.admin.grant', $Details[0])
            if ($Revoke) { $grantArgs += '--revoke' }
            Invoke-Compose @grantArgs
        }
        'seed-demo' {
            Assert-StatePath $bindingsFile $false
            $seedArgs = @('exec', '-T', '--interactive=false', 'api', '/bin/sh', '/usr/local/bin/with-database',
                'python', '-m', 'app.modules.bookings.demo', '--labs-only')
            $lines = Invoke-Compose @seedArgs
            $bindings = ($lines -join "`n") + "`n"
            if ([IO.File]::Exists($bindingsFile)) {
                if ([IO.File]::ReadAllText($bindingsFile) -cne $bindings) {
                    throw 'Existing demo-bindings.json differs. Review the saved file before retrying.'
                }
            } else {
                Write-StackFile $bindingsFile $bindings
            }
            'Demo laboratories are ready.'
        }
        'reset' {
            Assert-StatePath $catalog $true
            Assert-StatePath $bindingsFile $false
            Assert-StatePath $passwordFile $false
            if (-not [IO.File]::Exists($passwordFile) -or (Get-Item -LiteralPath $passwordFile).Length -eq 0) {
                throw 'The stack database password file is missing or empty.'
            }
            Invoke-Compose down --volumes
            if ([IO.Directory]::Exists($catalog)) { [IO.Directory]::Delete($catalog, $true) }
            [IO.File]::Delete($bindingsFile)
            [IO.File]::Delete($passwordFile)
            'Stack data reset. Run up to create a fresh database.'
        }
    }
} finally {
    if ($stackLock) { $stackLock.Dispose() }
    [IO.File]::Delete($emptyEnvFile)
    foreach ($name in $previousEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name])
    }
}

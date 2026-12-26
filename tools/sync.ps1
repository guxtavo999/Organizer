# Baixa as atualizacoes do GitHub (somente fast-forward, nunca sobrescreve trabalho local).
# Executado automaticamente pela tarefa agendada criada por install-sync.ps1.
# -Repo permite rodar uma copia do script de fora do repositorio (ver "Destravar" no README).
param([string]$Repo = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Continue'
$log  = Join-Path $repo '.git\auto-sync.log'

function Write-Log($msg) {
    $line = "{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
    Write-Host $msg
    Add-Content -Path $log -Value $line -Encoding utf8
    # Mantem o log pequeno (ultimas 500 linhas)
    $all = Get-Content $log
    if ($all.Count -gt 500) { $all | Select-Object -Last 500 | Set-Content $log -Encoding utf8 }
}

Set-Location $repo
$before = (git rev-parse HEAD).Trim()

git fetch --all --prune --quiet
if ($LASTEXITCODE -ne 0) { Write-Log 'ERRO: git fetch falhou (sem internet?)'; exit 1 }

$upstream = git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>$null
if (-not $upstream) { Write-Log 'Branch atual sem upstream; nada a fazer.'; exit 0 }

$behind = [int](git rev-list --count "HEAD..$upstream")
$ahead  = [int](git rev-list --count "$upstream..HEAD")
if ($behind -eq 0) { Write-Host 'Ja esta atualizado.'; exit 0 }  # nao polui o log

if ($ahead -gt 0) {
    # Se o historico do GitHub foi refeito (force push), commits ja enviados parecem locais.
    # Um commit so conta como ja enviado se existe no GitHub outro com exatamente os mesmos
    # arquivos (tree) e a mesma data de autoria.
    $published = @{}
    foreach ($line in @(git log '--format=%H %T %at' "HEAD..$upstream")) {
        $hash, $key = $line -split ' ', 2
        $published[$key] = $hash
    }
    $unsent = 0
    $lastSent = $null
    $twin = $null
    foreach ($line in @(git log --topo-order '--format=%H %T %at' "$upstream..HEAD")) {
        $hash, $key = $line -split ' ', 2
        if (-not $published.ContainsKey($key)) { $unsent++ }
        elseif (-not $lastSent) { $lastSent = $hash; $twin = $published[$key] }
    }

    if ($unsent -gt 0) {
        $fix = 'git pull'
        if ($lastSent) { $fix = "git rebase --onto $upstream $($lastSent.Substring(0,12))" }
        Write-Log "AVISO: $unsent commit(s) local(is) nao enviados e novidades no GitHub. Nada foi alterado. Para juntar os dois, rode '$fix'."
        exit 1
    }

    # Tudo ja esta no GitHub: aponta a branch para o commit equivalente. Como os arquivos sao
    # identicos, --soft nao toca em nada do disco nem no que estiver preparado para commit.
    git reset --soft --quiet $twin
    if ($LASTEXITCODE -ne 0) { Write-Log 'ERRO: nao foi possivel trocar para o historico novo.'; exit 1 }
    Write-Log ("Historico do GitHub foi refeito; branch trocada de {0} para o equivalente {1}." -f $before.Substring(0,12), $twin.Substring(0,12))
    $behind = [int](git rev-list --count "HEAD..$upstream")
    if ($behind -eq 0) { exit 0 }
    $before = $twin
}

git merge --ff-only --quiet $upstream
if ($LASTEXITCODE -ne 0) {
    Write-Log 'AVISO: alteracoes locais nao commitadas impedem a atualizacao. Faca commit ou descarte e rode git pull.'
    exit 1
}
$after = (git rev-parse HEAD).Trim()
Write-Log ("Atualizado {0} -> {1} ({2} commit(s))" -f $before.Substring(0,7), $after.Substring(0,7), $behind)

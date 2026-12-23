# Installe Filou, l'ouvre par son raccourci, le ferme et le désinstalle, comme le
# ferait une famille. Retire donc le jeu s'il est déjà installé sur cet ordinateur ;
# les progrès, eux, restent.
#   pwsh outils/essai-msi.ps1 filou.msi 0.1.12
param([Parameter(Mandatory)][string]$Msi, [Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = 'Stop'

$jeu = "$env:LOCALAPPDATA\Programs\Filou\Filou.exe"
$maison = "$env:LOCALAPPDATA\Filou"
$raccourcis = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')) | ForEach-Object { "$_\Filou.lnk" }
$rapport = Join-Path ([IO.Path]::GetTempPath()) 'filou-msi.log'

function Exiger($condition, $message) {
    if (-not $condition) {
        if (Test-Path "$maison\journal.txt") { Get-Content "$maison\journal.txt" }
        throw $message
    }
}
function Attendre($secondes, $message, $essai) {
    $fin = (Get-Date).AddSeconds($secondes)
    while (-not (& $essai)) {
        Exiger ((Get-Date) -lt $fin) $message
        Start-Sleep -Milliseconds 300
    }
}
function Msiexec($option, $fichier = $Msi) {
    $fin = Start-Process msiexec -ArgumentList "$option `"$(Resolve-Path $fichier)`" /qn /l*v `"$rapport`"" -Wait -PassThru
    if ($fin.ExitCode) { Get-Content $rapport -Tail 80 }
    Exiger ($fin.ExitCode -eq 0) "msiexec $option a échoué : $($fin.ExitCode)"
}

Msiexec '/i'
foreach ($fichier in @($jeu) + $raccourcis) { Exiger (Test-Path $fichier) "il manque $fichier" }
Exiger ((& $jeu --version | Out-String).Trim() -eq $Version) 'ce n''est pas la bonne version'

# WebView2 choisit un port libre, le note dans ce fichier, et y dit quelle page il affiche.
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=0'
$port = "$maison\navigateur\EBWebView\DevToolsActivePort"
Remove-Item $port -ErrorAction Ignore
Start-Process $raccourcis[0]
Attendre 90 'la page du jeu ne s''affiche pas' {
    try { (Invoke-RestMethod "http://127.0.0.1:$((Get-Content $port)[0])/json") | Where-Object { $_.title -eq 'Filou' -and $_.url -like 'http://127.0.0.1:3717/*' } } catch { $false }
}
Exiger ((Invoke-RestMethod 'http://127.0.0.1:3717/api/version').version -eq $Version) 'le serveur n''est pas à la bonne version'
1..4 | ForEach-Object { Start-Process $raccourcis[0] }
Start-Sleep 5
Exiger (@(Get-Process Filou).Count -eq 2) 'cliquer encore sur l''icône a lancé un deuxième jeu'

$fenetre = Get-Process Filou | Where-Object MainWindowTitle -eq 'Filou'
Exiger ($fenetre -and $fenetre.CloseMainWindow()) 'la fenêtre ne répond pas'
Attendre 20 'le jeu ne se ferme pas' { -not (Get-Process Filou -ErrorAction Ignore) }
$journal = Get-Content "$maison\journal.txt"
$journal
# La toute première version n'a rien à trouver.
Exiger (-not ($journal | Where-Object { $_ -match 'ERROR|WARN' -and $_ -notmatch 'status: 404' })) 'le journal contient une erreur'

# Téléchargé deux fois, le fichier change de nom : l'ouvrir ne doit rien casser.
$copie = Join-Path ([IO.Path]::GetTempPath()) 'filou (1).msi'
Copy-Item $Msi $copie
Msiexec '/i' $copie
Remove-Item $copie

Msiexec '/x'
foreach ($fichier in @(Split-Path $jeu) + $raccourcis) { Exiger (-not (Test-Path $fichier)) "$fichier est resté" }
Exiger (Test-Path "$maison\donnees\filou.db") 'les progrès ont été effacés'
"Installé, ouvert, fermé et désinstallé : Filou $Version"

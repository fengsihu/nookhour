#requires -Version 5.1
<#
.SYNOPSIS
    给时隅安装包做 Authenticode 签名。

.DESCRIPTION
    需要一个受信任的代码签名证书（PFX）。自签名证书不会消除 SmartScreen
    “未知发布者”提示；正式发布请购买/申请 OV 或 EV 代码签名证书。

    证书私钥只从参数或环境变量传入，不要提交到 Git。

.EXAMPLE
    $env:TIMETRACE_PFX_PATH = "D:\certs\timetrace.pfx"
    $env:TIMETRACE_PFX_PASSWORD = "***"
    .\sign_installer.ps1 -SetupPath "D:\time\安装包\Nookhour-Setup-1.4.0.exe"

.EXAMPLE
    .\sign_installer.ps1 -SetupPath .\安装包\Nookhour-Setup-1.4.0.exe `
        -PfxPath D:\certs\timetrace.pfx -TimestampServer http://timestamp.digicert.com
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$SetupPath,

    [string]$PfxPath = $env:TIMETRACE_PFX_PATH,

    [string]$PfxPassword = $env:TIMETRACE_PFX_PASSWORD,

    [string]$TimestampServer = "http://timestamp.digicert.com",

    [string]$ExpectedSubject = ""
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $SetupPath -PathType Leaf)) {
    throw "找不到安装包：$SetupPath"
}
if (-not $PfxPath -or -not (Test-Path -LiteralPath $PfxPath -PathType Leaf)) {
    throw "没有提供代码签名证书。设置 TIMETRACE_PFX_PATH 或传 -PfxPath。`n受信任的证书无法由脚本生成，请先购买/申请代码签名证书。"
}
if (-not $PfxPassword) {
    throw "没有提供 PFX 密码。设置 TIMETRACE_PFX_PASSWORD 或传 -PfxPassword。"
}

$resolved = (Resolve-Path -LiteralPath $SetupPath).Path
$password = ConvertTo-SecureString $PfxPassword -AsPlainText -Force
$cert = Import-PfxCertificate -FilePath $PfxPath -CertStoreLocation Cert:\CurrentUser\My -Password $password

try {
    if ($ExpectedSubject -and $cert.Subject -notlike "*$ExpectedSubject*") {
        throw "证书主题不匹配：$($cert.Subject)；期望包含：$ExpectedSubject"
    }

    Write-Host "正在签名：$resolved"
    Write-Host "证书：$($cert.Subject)"
    Write-Host "指纹：$($cert.Thumbprint)"
    Write-Host "时间戳：$TimestampServer"

    $result = Set-AuthenticodeSignature `
        -FilePath $resolved `
        -Certificate $cert `
        -TimestampServer $TimestampServer `
        -HashAlgorithm SHA256

    if ($result.Status -ne "Valid") {
        throw "签名失败：$($result.Status) $($result.StatusMessage)"
    }

    $check = Get-AuthenticodeSignature -FilePath $resolved
    if ($check.Status -ne "Valid") {
        throw "签名校验未通过：$($check.Status)"
    }

    $hash = (Get-FileHash -LiteralPath $resolved -Algorithm SHA256).Hash
    Write-Host ""
    Write-Host "签名成功。"
    Write-Host "SHA256: $hash"
    Write-Host "注意：只有受信任的证书才会改善 SmartScreen 的发布者显示；新证书仍可能需要积累下载信誉。"
}
finally {
    # 只移除本次导入的证书，不删除用户的 PFX。
    Remove-Item -LiteralPath ("Cert:\CurrentUser\My\" + $cert.Thumbprint) -Force -ErrorAction SilentlyContinue
}

# 发布与签名

时隅的安装包**不进 Git**。源码提交到 GitHub，安装包作为 Release 附件分发。

## 1. 首次建仓前检查

```powershell
git init
git add .
git status
```

确认 `git status` 中没有以下内容：

- `data/`、`*.db`、`*.log`
- `安装包/`、`installer_build/`、`*.exe`
- `python_path.txt`、`start.vbs`、`*.lnk`
- `background.jpg`、`preview.png`
- `*.pfx`、`*.cer`、私钥

这些路径已经写进 `.gitignore`。如果 `data/` 曾被提交过，必须从历史中彻底移除后再推送；不要只删除工作区文件。

```powershell
git add .
git commit -m "Initial open-source release"
git branch -M main
git remote add origin https://github.com/<你的账号>/Nookhour.git
git push -u origin main
```

## 2. 版本号

发布前确保这三处一致：

- 安装包文件名和 Inno `AppVersion`（例如 `1.5`）
- `APP_VERSION`（`app.py` 或桌面入口）
- GitHub Release 的 tag（例如 `v1.5`）

## 3. 安装包签名

SmartScreen 的“未知发布者”**只能**通过受信任的代码签名证书解决。脚本不能凭空生成受信任身份。

1. 购买或申请 OV/EV 代码签名证书（个人/组织需通过 CA 身份审核）。
2. 将 PFX 放在仓库外，例如 `D:\certs\timetrace.pfx`。
3. 编译安装包。
4. 运行：

```powershell
$env:TIMETRACE_PFX_PATH = "D:\certs\timetrace.pfx"
$env:TIMETRACE_PFX_PASSWORD = "你的PFX密码"
.\sign_installer.ps1 -SetupPath ".\安装包\Nookhour-Setup-1.5.2.exe"
```

5. 验证：

```powershell
Get-AuthenticodeSignature ".\安装包\Nookhour-Setup-1.5.exe" | Format-List *
```

状态应为 `Valid`。即使签名有效，新证书仍可能需要一段时间积累 SmartScreen 信誉；EV 证书通常更快建立信誉。**不要**把私钥、PFX 或密码提交到 GitHub。

没有证书时，应在 Release 说明和下载页明确写出 SHA256，并说明可能触发 SmartScreen。当前安装包未做受信任签名，SHA256 见 `安装包说明.txt`。

## 4. 创建 GitHub Release

1. 在 GitHub 仓库右侧点击 **Releases → Draft a new release**。
2. Tag 选择/创建 `v1.5`。
3. 标题写 `时隅 1.5`。
4. 附件上传 `Nookhour-Setup-1.5.exe`（不要通过 Git 提交）。
5. 说明中写：
   - 更新内容
   - SHA256
   - 系统要求（Windows 10/11 x64 + WebView2）
   - 未签名/已签名状态
   - 数据位置和卸载保留数据说明
6. 发布后把 Release 页面地址写进 README 的下载入口。

## 5. 更新入口

当前应用不自动联网更新。发布页创建后，在 README 和 Release 页面提供固定下载入口；如果以后加入自动更新，应：

- 只检查签名过的更新包
- 使用 HTTPS 和版本清单
- 默认关闭自动下载，至少让用户确认
- 在 `PRIVACY.md` 中说明联网行为
- 绝不把用户的使用记录上传

## 6. 发布检查清单

- [ ] 数据目录、数据库、背景图没有进入 Git
- [ ] 安装包在 Release，不在仓库文件或历史中
- [ ] `LICENSE`、`PRIVACY.md`、`THIRD_PARTY_NOTICES.md`、`licenses/` 已提交
- [ ] pystray 的 LGPL 文本和源码可获取性说明已保留
- [ ] 安装包 SHA256 已写入 Release 和安装说明
- [ ] 安装包已用受信任证书签名（如已购买）
- [ ] 在干净的 Windows 虚拟机测试安装、首次隐私说明、卸载保留/删除数据

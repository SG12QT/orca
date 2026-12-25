# Orca 定制版 Windows 部署

部署脚本随 Orca 开发分支维护。源码目录命名为 `orca`，同级的 `orca_local` 只存放本机运行数据、依赖和兼容入口。All-in-One 单独维护。

## 本机布局

- `orca/scripts/custom-deploy/windows/` 存放本目录的脚本和启动器源码。请在这里修改部署逻辑。
- `orca_local/electron/` 存放 Windows Electron 运行时，`tooling/` 和 `store/` 存放 pnpm 工具及缓存。
- `orca_local/profile/` 用于桌面，`web-profile/` 用于独立 Web 服务。保留这两个目录以保留各自的配对、工作区和会话。不要把运行目录、二进制、日志或配对信息加入源码仓库。

## 安装和更新

在 Orca 根目录打开 PowerShell。以下命令适用于已准备好依赖的本机开发版。它们不会下载运行时或安装依赖。

```powershell
$deploy = '.\scripts\custom-deploy\windows'
& "$deploy\install_entries.ps1"
& "$deploy\build_orca.cmd" --check
```

第一条脚本在运行目录生成五个兼容入口，重复执行会检查现有内容，遇到不同的同名脚本会停止。原有调用方仍可使用 `orca_local` 下的同名命令。若切换到不含部署脚本的分支，请先切回定制开发分支再使用这些入口。

需要重建时，请先正常退出要更新的实例。以下命令分别构建 CLI、桌面及 Web 资源，以及无控制台启动器和桌面快捷方式。

```powershell
& "$deploy\build_orca.cmd"
& "$deploy\build_launcher.ps1" -InstallShortcut
```

构建启动器使用 Windows 自带的 .NET Framework C# 编译器。省略 `-InstallShortcut` 只编译启动器。运行中的启动器会锁定可执行文件。开发版 Orca 每秒检查父进程，启动器必须在后台等待 Electron 退出。

本机基线使用 Node 24、pnpm 12.18.0 和 Electron 45.6.1。增量构建依赖 `orca_local/tooling/node_modules/@pnpm/exe.win32-x64/pnpm.exe` 和已准备好的 `orca/node_modules`。原部署在缺少 MSVC 的环境下复用了匹配版本的官方 Windows 原生模块。重装依赖、升级 Electron 或更改原生代码后，请重新核对模块和 ABI。

## 运行与核验

双击桌面 Orca 或 `orca_local/OrcaLauncher.exe`。直接运行兼容批处理 `start_orca.cmd` 可能短暂显示命令行窗口。

```powershell
& "$deploy\orca_cli.cmd" status --json
```

检查 `app.running`、`runtime.reachable` 和 `graph.state`。首次验证启动器时需从桌面完全退出的状态启动，并确认数秒后窗口仍有响应。

运行 `start_orca_web.cmd` 可启动独立 Web 服务，运行期间保留该窗口。已配对的浏览器访问 <http://127.0.0.1:6768/web-index.html>。服务仅监听本机，其他浏览器需单独配对。CLI 默认使用桌面配置。

脚本迁自 `orca_local` 的 `46eb0e4`。原仓库的历史已在本机单独归档。

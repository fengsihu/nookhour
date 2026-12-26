# 第三方组件与许可

时隅使用以下开源组件。安装包内的 Python 运行时和第三方包保持原样，未修改其源代码。

| 组件 | 版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| Python | 3.12 | PSF-2.0 | 运行时 |
| pywebview | 6.2.1 | BSD-3-Clause | 原生窗口 |
| pystray | 0.19.5 | LGPL-3.0 | 系统托盘 |
| Pillow | 12.3.0 | MIT-CMU | 图标和图片处理 |
| pythonnet | 3.2.1 | MIT | WebView2/.NET 互操作 |
| cffi | 2.1.1 | MIT-0 | pythonnet 依赖 |
| pycparser | 3.12 | BSD-3-Clause | cffi 依赖 |
| bottle | 0.13.4 | MIT | 本地 HTTP 服务 |
| proxy-tools | 0.1.0 | MIT | pywebview 依赖 |
| typing_extensions | 4.16.0 | PSF-2.0 | pywebview 依赖 |
| Inno Setup | 6.x | Inno Setup License | 安装包制作（不随程序运行） |

## pystray / LGPL-3.0

时隅通过 Python 的普通 import 使用未修改的 **pystray 0.19.5**，没有静态链接或修改其源代码。许可证全文见：

- `licenses/LGPL-3.0.txt`
- `licenses/GPL-3.0.txt`

pystray 上游源码：<https://github.com/moses-palmer/pystray>

安装版在 `runtime/Lib/site-packages/pystray/` 中保留了 pystray 的 Python 源码和 `pystray-0.19.5.dist-info/` 中的许可证文件。你可以用兼容版本的 pystray 替换该目录中的实现；时隅不限制这种替换。

## 其他许可证文本

- Python：<https://docs.python.org/3/license.html>
- pywebview：<https://github.com/r0x0r/pywebview/blob/master/LICENSE>
- Pillow：<https://github.com/python-pillow/Pillow/blob/main/LICENSE>
- pythonnet：<https://github.com/pythonnet/pythonnet/blob/master/LICENSE>
- cffi：<https://github.com/python-cffi/cffi/blob/main/LICENSE>
- pycparser：<https://github.com/eliben/pycparser/blob/main/LICENSE>
- bottle：<https://github.com/bottlepy/bottle/blob/master/LICENSE>
- proxy-tools：<https://github.com/jtushman/proxy_tools/blob/master/LICENSE>
- typing_extensions：<https://github.com/python/typing_extensions/blob/main/LICENSE>
- Inno Setup：<https://jrsoftware.org/files/is/license.txt>

## Microsoft WebView2

时隅使用系统已安装的 Microsoft Edge WebView2 Runtime，不随安装包分发 WebView2 二进制文件。WebView2 的使用受 Microsoft 软件许可条款约束。

## 版权声明

各组件版权归其各自作者所有。时隅自身的代码以 MIT License 发布，见 `LICENSE`。

如果你重新分发时隅安装包，请保留本文件、`LICENSE` 和 `licenses/` 目录。

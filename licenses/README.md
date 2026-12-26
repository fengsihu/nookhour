# 许可证副本

本目录保存时隅分发的开源组件许可证全文，供安装包和源码仓库共同遵守。

| 文件 | 组件 | 许可证 |
| --- | --- | --- |
| `Python-PSF-2.0.txt` | Python 3.12 | PSF-2.0 |
| `pywebview-BSD-3-Clause.txt` | pywebview 6.2.1 | BSD-3-Clause |
| `LGPL-3.0.txt` / `GPL-3.0.txt` | pystray 0.19.5 | LGPL-3.0 |
| `Pillow-MIT-CMU.txt` | Pillow 12.3.0 | MIT-CMU |
| `pythonnet-MIT.txt` | pythonnet 3.2.1 | MIT |
| `cffi-MIT-0.txt` | cffi 2.1.1 | MIT-0 |
| `pycparser-BSD-3-Clause.txt` | pycparser 3.12 | BSD-3-Clause |
| `bottle-MIT.txt` | bottle 0.13.4 | MIT |
| `typing_extensions-PSF-2.0.txt` | typing_extensions 4.16.0 | PSF-2.0 |

`pystray` 使用 LGPL-3.0。时隅通过普通 Python import 使用未修改的 pystray；
安装版把 pystray 的 Python 源码保留在 `runtime/Lib/site-packages/pystray/`，
用户可自行替换兼容实现，以符合 LGPL 的替换要求。详见 `../THIRD_PARTY_NOTICES.md`。

`proxy-tools` 和 `Inno Setup` 的许可证链接见 `../THIRD_PARTY_NOTICES.md`。

# 网络渗透测试脚本编程 · 第 1 篇：Python 环境搭建

---

## 一、环境配置要解决什么问题

进入 Socket 编程、多线程编程和渗透测试常用库之前，先把 Python 环境定下来，是因为后续所有脚本都依赖它。环境配置的目标不是"装上了"，而是能回答四个问题：装的是什么、装在哪里、怎么验证、出错了怎么退回去。

具体拆开有三层要求。

**可信**：解释器和第三方库的来源、版本，决定脚本的可信度。一个来路不明的 pip 包，可能在 import 阶段就执行额外操作。安全实验用的工具链，本身就是攻击面的一部分。

**隔离**：不同实验项目需要的库版本经常冲突。全部装进系统 Python，轻则报 `ModuleNotFoundError`，重则影响系统自带工具。流量解析和二进制分析这两类任务混装依赖，很容易互相干扰。

**可复现**：实验结束后要能按记录重现结果。版本、路径、命令和输出都需要留档，这是整理实验笔记和排查问题的基础。同一段脚本在两台机器上表现不同，多半是环境差异而不是代码问题。

## 二、动手之前：先把边界划清楚

### 2.1 实验范围

安装环境本身不是测试行为，但后续脚本会在这里运行，边界要先定清楚：只在自己的虚拟机、靶场或拿到授权的目标上操作；不在共享网络里随意探测；宿主系统保持干净，实验系统单独维护。

### 2.2 快照与权限

编译安装会写入 `/usr/local` 和 `/usr/bin`。动手前给虚拟机打一个快照，路径配置出错时可以直接回滚。

`sudo` 只用于确实需要写系统目录的步骤（安装依赖、`make install`）。日常编辑代码和运行脚本使用普通用户。不建议以 root 身份运行 IDE 或脚本：部分插件不支持 root，而且脚本行为一旦异常，root 权限会放大影响范围。

### 2.3 来源与版本

源码从 `python.org` 官方域名获取，浏览器下载时核对域名，避免点进推广链接。下载完成后可以校验哈希（在 Linux 下执行 `sha256sum Python-3.8.0.tgz`，与下载页公布的校验值比对），确认文件没有被替换或损坏。

以 3.8.0 为例需要单独说明：Python 官网的发布状态页显示，**Python 3.8 系列已于 2024-10-07 结束维护（end of life）**，最后的 3.8.20 是安全维护版，之后不再接收安全更新。在当前时间点继续使用 3.8，存在安全补丁缺失的问题。

如果是在自己的实验环境里长期练习，可以另外安装官网"Active Python Releases"中仍处于维护状态的版本（具体版本以页面当时的标注为准），通过虚拟环境切换。选择原则是：过旧的版本没有安全维护，过新的版本可能与配套库不兼容。

## 三、Linux 实验环境：源码编译安装

下面以 Kali 一类 Debian 系环境为例，走完整条源码编译路线。

### 3.1 目录准备与路径陷阱

先规划安装目录，再进入源码存放位置：

```bash
cd /usr/local/
mkdir -p /usr/local/python3
cd /usr/local/python3
```

### 3.2 下载与校验

```bash
wget https://www.python.org/ftp/python/3.8.0/Python-3.8.0.tgz
```

网络受限时，可以直接打开 `https://www.python.org/ftp/python/` 选择版本，用浏览器下载后拷入虚拟机。无论哪种方式，都要核对域名和文件名。

常见失败：

| 现象 | 可能原因 | 排查方法 |
| --- | --- | --- |
| `unable to resolve host address` | DNS 或网络不通 | `ping www.python.org`；检查虚拟机网络模式和代理设置 |
| `Connection timed out` | 网络限制或防火墙 | 换网络环境；用浏览器访问同一 HTTPS 地址确认 |
| 下载中断或极慢 | 链路不稳定 | 浏览器下载后拷入，核对域名和文件名 |
| 文件只有几 KB | 实际下到的是错误页 | `ls -lh Python-3.8.0.tgz`，正常源码包约二十多 MB |

### 3.3 解压

```bash
tar -zxvf Python-3.8.0.tgz
```

参数含义：`z` 处理 gzip 压缩，`x` 解包，`v` 显示过程，`f` 指定文件名。

报 `tar: Error is not recoverable: exiting now` 通常说明压缩包不完整，需要重新下载并校验，而不是反复解压。解压后确认出现 `Python-3.8.0/` 目录，再 `cd Python-3.8.0` 进入。

### 3.4 配置、编译与安装

```bash
./configure --enable-optimizations --prefix=/usr/local/Python3/ && make && make install
```

- `./configure`：检查系统环境并生成编译配置。`--prefix` 指定安装目录，与系统自带的 `/usr/bin/python3` 分开，避免互相覆盖。
- `--enable-optimizations`：启用优化，会显著增加编译时间。
- `&&`：前一条命令成功（退出码为 0）才执行下一条。三条命令构成一条链：配置成功才编译，编译成功才安装。
- `make install` 需要写 `/usr/local/`。权限不足时提示 `Permission denied`，可采用 `sudo make install`，具体权限配置以实际环境为准。

源码编译依赖 C 编译器和头文件。精简安装的环境可能缺少这些依赖，表现为 `no acceptable C compiler found`、`zlib not available`、`_ssl` 模块缺失等错误。Debian/Kali 系可先安装：

```bash
sudo apt update
sudo apt install build-essential libssl-dev zlib1g-dev libffi-dev
```

包名是否适用，以 `apt` 的实际返回为准。安装依赖后执行 `make clean`，再重新 `./configure && make`，避免沿用之前失败的中间产物。

### 3.5 链接与验证

```bash
mv /usr/bin/python /usr/bin/python.bak
ln -s /usr/local/Python3/bin/python3.8 /usr/bin/python
```

`ln -s 目标 链接名` 创建符号链接，使输入 `python` 时指向新编译的解释器。

这一步涉及系统级路径，需要谨慎处理：

- 先执行 `ls -l /usr/bin/python` 确认它是否存在、指向哪里。部分环境里该路径不存在，或指向 `python2`。如果文件不存在，`mv` 会报 `cannot stat`；此时不必强行创建，直接使用 `python3` 即可。
- 如果该文件存在且被系统脚本依赖，替换后可能导致 `apt` 等工具异常。优先用 `python3` 明确指定解释器，或使用虚拟环境；确实要修改时，先在快照状态下进行，并用 `mv /usr/bin/python.bak /usr/bin/python` 作为恢复手段。
- 创建软链接前确认目标真实存在：`ls -l /usr/local/Python3/bin/python3.8`。路径大小写写错会生成悬空链接，执行 `python` 时报 `No such file or directory`。

验证是否安装成功：

```bash
python3 --version
# 示例输出：Python 3.8.0

python3 -c "import sys; print(sys.executable); print(sys.version)"
# 示例输出：
# /usr/local/Python3/bin/python3.8
# 3.8.0 (default, ..., ...) [GCC ...]

python3 -m pip --version
# 示例输出：pip 20.1.1 from /usr/local/Python3/lib/python3.8/site-packages/pip (python 3.8)

which -a python python3
echo $PATH
```

判断标准：版本号一致；`sys.executable` 指向 `--prefix` 指定的目录；`pip` 可用。如果 `python --version` 仍显示旧版本，通常是 PATH 顺序或命令缓存问题，执行 `hash -r` 或重新打开终端再试。

验证应当成为固定动作。后续脚本行为异常，有时不是代码问题，而是运行在了另一个解释器上。

### 3.6 失败速查表

| 现象 | 可能原因 | 处理 |
| --- | --- | --- |
| `wget` 解析失败 / 超时 | DNS、代理、网络限制 | `ping` 测试；浏览器下载官方包后拷入 |
| 压缩包只有几 KB | 下到错误页 | 查看 `ls -lh`，重新下载 |
| `tar: Error is not recoverable` | 包不完整 | 重新下载并校验哈希 |
| `no acceptable C compiler` | 缺编译工具 | 安装 `build-essential` 等依赖后重试 |
| `_ssl` / `zlib` 相关错误 | 缺开发头文件 | 安装 `libssl-dev`、`zlib1g-dev` 后 `make clean` 重编 |
| `make install: Permission denied` | 无 `/usr/local` 写权限 | 使用 `sudo make install` 或改 `--prefix` 到用户目录 |
| `mv: cannot stat '/usr/bin/python'` | 系统本来没有该命令 | 直接使用 `python3` |
| `ln -s` 后执行 python 报找不到文件 | 目标路径大小写/拼写错误，或编译失败 | `ls -l /usr/local/Python3/bin/` 核实 |
| `python --version` 仍是旧版 | PATH 顺序、终端缓存 | `which -a python`、`hash -r`、重开终端 |
| `pip` 不可用 / SSL 报错 | 模块未安装或编译缺少 SSL 支持 | `python3 -m pip --version` 检查；必要时重编 |

## 四、Windows 本机：安装器路线

实验在 Linux 虚拟机里做，本机也需要一套 Python 用来看代码、写脚本。Windows 下走安装器路线更省事。

从 `python.org/downloads/` 下载对应系统的安装包，运行安装程序时勾选 **Add Python to PATH**，否则安装完成后终端里输入 `python` 会提示"不是内部或外部命令"。版本选择同样避开已停止维护的分支。

验证：

```powershell
python --version
where python
python -m pip --version
python -m pip list
```

![image-20261130123427711](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261130123427711.png)

环境变量可以用 `echo %PATH%` 查看；PATH 修改后需要重新打开终端和编辑器才能生效。如果机器上装有多个版本，`py -0p` 可以列出所有已安装版本，`py -3.11` 这类命令可指定版本启动。

常见情况：安装包被安全软件拦截时，保留防护开启，只对确认来自官方的安装包做放行，不关闭整个防护；PATH 未生效时重开终端；`pip` 安装失败时先看报错是网络、证书还是权限问题，再决定换源还是使用虚拟环境。

## 五、虚拟环境：让项目依赖互不干扰

虚拟环境本质是一个文件夹，里面包含完整的 Python 软件包和额外安装的第三方包。不同项目各用一套环境，互不干扰。流量解析和二进制分析这两类任务需要的库差异大，混装容易产生依赖冲突。

Linux 下先安装 venv 组件，再创建和激活：

```bash
sudo apt-get install python3-venv
python3 -m venv ~/venvs/sec-lab
source ~/venvs/sec-lab/bin/activate
```

Windows 下：

```powershell
py -m venv venv
venv\Scripts\activate
```

激活后提示符前出现环境名。验证是否进入隔离环境：

```bash
which python          # Windows 用 where python
python --version
python -m pip list
```

解释器路径应指向虚拟环境目录，`pip list` 只显示该环境自己的包。退出使用 `deactivate`。

创建失败的常见情况：`ensurepip is not available`，说明 venv 组件未安装或版本不匹配，回到安装步骤；`apt` 提示找不到包时，先执行 `sudo apt update` 更新索引。

虚拟环境对应的是隔离原则：安全脚本常依赖用途特殊、更新频繁的库，独立环境避免污染系统 Python，也便于实验结束后整体删除重建。建议每个项目维护一份 `requirements.txt` 并记录版本，方便复现。

## 六、编辑器与代码规范：从能跑到可审计

代码量上来之后，需要一个编辑器。Linux 下可以直接安装 VS Code：

```bash
sudo apt-get install code
```

部分环境会提示找不到包，原因是尚未配置官方 apt 源。处理方式是从官网下载官方 `.deb` 包安装，或按官方说明添加软件源后再装。不使用论坛或第三方提供的改装安装包。插件也要确认发布者可信，避免名称近似的仿冒插件——IDE 和插件会读取代码与凭据，来源必须可靠。验证方式：执行 `code --version` 能输出版本号。

代码规范方面，PEP 8 不只是排版规矩，它和代码可审计性直接相关。

**导入顺序**：`from XXX import YYY` 形式放前面，每行按字母顺序排列；整包导入放后面，也按字母顺序。这样能快速看出某个包是否被导入、是否重复导入。安全脚本的 import 列表直接反映程序具备哪些能力（例如 `socket`、`subprocess`），保持清晰便于审查。

**函数与类**：不必强制使用类，但出现用全局变量记录状态、或把相同数据结构传给多个函数的情况时，用类重构会更清晰。全局变量过多会让脚本行为难以预测，增加调试和审查难度。

**`if __name__ == '__main__'`**：放在结尾，使程序既能从命令行启动（此时模块内部名是 `__main__`），也能被其他程序 import 而不产生副作用。"import 时不产生副作用"有安全意义：部分恶意库正是在 import 阶段执行网络请求或文件操作。自己写的模块守住这条边界，既是代码习惯，也是防御意识。

**变量命名**：避免含义过宽的名字，命名越具体越易读。

按这些要求写的最小示例（只检查本机环境，不访问外部目标）：

```python
"""检查本机 Python 环境是否可用（教学示例，不访问任何外部目标）。"""

import platform
import sys


def show_environment() -> None:
    print("Python 版本:", sys.version.splitlines()[0])
    print("解释器路径:", sys.executable)
    print("操作系统:", platform.platform())


if __name__ == "__main__":
    show_environment()
```

存为 `check_env.py`，先执行 `python check_env.py`，再在交互解释器里 `import check_env` 观察没有输出的效果，验证"无副作用导入"。

审查陌生脚本时，重点看 import 列表、`__main__` 之外是否存在顶层执行代码，以及是否用 `eval`/`exec` 处理外部输入。这几处最容易出现意料之外的行为。



## 七、查看信息速查表

| 想看什么 | Linux / Kali 命令 | Windows 命令 |
| --- | --- | --- |
| Python 版本 | `python3 --version` / `python -V` | `python --version` / `py -0p` |
| 解释器路径 | `which python3`、`python3 -c "import sys; print(sys.executable)"` | `where python` |
| pip 版本 | `python3 -m pip --version` | `python -m pip --version` |
| 已装包 | `python3 -m pip list` | `python -m pip list` |
| 某个包信息 | `python3 -m pip show 包名` | `python -m pip show 包名` |
| PATH 环境变量 | `echo $PATH` | `echo %PATH%` |
| 模块搜索路径 | `python3 -c "import sys; print(sys.path)"` | `python -c "import sys; print(sys.path)"` |
| 系统/平台信息 | `python3 -c "import platform; print(platform.platform())"` | `python -c "import platform; print(platform.platform())"` |
| 命令缓存 | `hash -r` | 重开终端 |


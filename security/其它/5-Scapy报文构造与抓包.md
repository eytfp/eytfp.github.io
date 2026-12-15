# 网络渗透测试脚本编程 · 第 5 篇：Scapy 数据包构造与抓包过滤

## 一、为什么信息收集阶段要上 Scapy

在第 2 篇里，我们用 Python 标准库 `socket` 实现了 TCP 和 UDP 的收发。`socket` 足够应付应用层通信，但到了信息收集阶段很快会碰到天花板：操作系统内核接管了 IP 头、TCP 标志位、TTL、源端口和三次握手流程，脚本能控制的往往只有“目标 IP、端口和载荷”。

很多扫描技术恰恰依赖“打破常规握手”：比如只发一个 `SYN` 包看对端回不回 `SYN+ACK`（半开扫描），或者发一个突兀的 `ACK` 包看对端回不回 `RST`，再或者构造一个二层 `ARP` 广播去问局域网里谁在线。这些操作都需要直接拼装协议头，这正是 **Scapy** 解决的问题。

Scapy 把“协议”抽象成 Python 类，把“协议字段”抽象成类的属性，再通过斜杠 `/` 把不同层级像搭积木一样叠在一起。你可以把它当成“可编程的 Wireshark + 发包器”：既能当交互式命令行临时调试，也能 `import` 进自己的扫描脚本里复用。

在进入后续的 ICMP、ARP、TCP/UDP 主机发现和端口扫描之前，先把 Scapy 的环境、分层构造、字段查看、保存读取以及抓包过滤跑通，后面的脚本才不会变成黑盒复制粘贴。

## 二、环境安装与权限边界

Scapy 在不同系统上的运行条件不太一样，动手前先把依赖和权限确认清楚，能省掉后面一大半报错排查时间。

| 运行环境 | 安装方式 | 额外依赖与权限要求 |
| :--- | :--- | :--- |
| Kali Linux | 系统通常已预装 | 发原始包与抓包需要 `sudo` 或 `CAP_NET_RAW` 权限 |
| Debian / Ubuntu | `python3 -m pip install scapy` | 同样需要 `sudo`；推荐装在第 1 篇的 `venv` 虚拟环境中 |
| Windows 10/11 | `python -m pip install scapy` | **必须安装 Npcap**（勾选 WinPcap API-compatible Mode），否则无法抓包或发二层包 |

![image-20261215202142989](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215202142989.png)

课程资料里常见到 `pip install PyX matplotlib scapy` 这种组合命令。如果你暂时不需要用 Scapy 画协议结构图（`pdfdump`），只装 `scapy` 即可，没必要一口气塞进图形库增加依赖体积。

### 动手验证 1：确认环境与网卡识别

先在终端跑下面这条验证命令（Linux 记得在虚拟环境里用 `sudo $(which python3)`，否则 `sudo python3` 可能会切回系统默认解释器导致 `ModuleNotFoundError`）：

```bash
# Linux / Kali（在已激活 venv 的终端下）
sudo $(which python3) -c "from scapy.all import conf, IP; print('Scapy版本:', conf.version); print('默认网卡:', conf.iface); print(IP().summary())"
```

```powershell
# Windows（建议以管理员身份打开 PowerShell）
python -c "from scapy.all import conf, IP; print('Scapy版本:', conf.version); print('默认网卡:', conf.iface); print(IP().summary())"
```

![image-20261215202238029](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215202238029.png)

## 三、数据包是怎么“拼”出来的：分层与常用查看方法

Scapy 构造报文遵循 TCP/IP 协议栈从底层到高层的顺序，用 `/` 连接：

```text
Ether（二层以太网帧） / IP（三层网络层） / TCP 或 UDP（四层传输层） / Raw（应用层载荷）
```

每一层都是一个类，不传参数时 Scapy 会自动填默认值；传了关键字参数就覆盖对应字段。比如 `IP(dst="127.0.0.1", ttl=64)` 会生成一个目的地址为本机回环、TTL 为 64 的 IP 报文。

刚开始写脚本时，最常遇到的问题是“记不住某个协议的字段名怎么拼”。完全不需要死背，Scapy 自带 5 个高频查看函数，把它们用熟就够了：

| 函数 / 方法 | 作用 | 常见使用场景 |
| :--- | :--- | :--- |
| `ls(IP)` 或 `ls(pkt)` | 列出协议类或实例的所有字段、类型与默认值 | 查字段名（例如查 TCP 的 `flags`、`dport`、`seq`） |
| `pkt.summary()` | 一行摘要输出报文概况 | 批量抓包或循环发包时快速打印日志 |
| `pkt.show()` | 分层展开显示所有字段的当前值 | 调试发包参数是否填错、对比请求与响应差异 |
| `raw(pkt)` | 返回报文序列化后的原始 `bytes` 字节流 | 排查编码、长度或与其他底层工具对接 |
| `hexdump(pkt)` | 以十六进制 + ASCII 对照格式打印字节 | 协议逆向、查看不可见字符和载荷边界 |

### 动手实验 2：构造分层报文并对比 5 种输出

把下面这段脚本保存为 `scapy_build_demo.py`，它只在本机内存中构造报文，不对外发任何网络流量，适合用来熟悉字段和分层结构：

```python
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""实验 5-2：Scapy 分层报文构造与字段查看对比"""

from scapy.all import Ether, IP, TCP, Raw, ls, raw, hexdump


def inspect_packet() -> None:
    # 1. 查看 IP 协议支持的字段名与默认值（可改成 TCP 或 ICMP 观察）
    print("=== [1] IP 协议字段列表 ls(IP) ===")
    ls(IP)

    # 2. 按“二层 -> 三层 -> 四层 -> 应用层载荷”叠出一个 HTTP 探测报文
    payload = b"GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n"
    pkt = (
        Ether()
        / IP(dst="127.0.0.1", ttl=64)
        / TCP(dport=80, flags="S")
        / Raw(load=payload)
    )

    print("\n=== [2] summary() 一行摘要 ===")
    print(pkt.summary())

    print("\n=== [3] show() 分层展开详情 ===")
    pkt.show()

    print("\n=== [4] raw() 原始字节流长度与前 32 字节 ===")
    raw_bytes = raw(pkt)
    print(f"总长度: {len(raw_bytes)} 字节")
    print(raw_bytes[:32])

    print("\n=== [5] hexdump() 十六进制与 ASCII 视图 ===")
    hexdump(pkt)


if __name__ == "__main__":
    inspect_packet()
```

![image-20261215204250029](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215204250029.png)

![image-20261215204308344](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215204308344.png)

![image-20261215204321542](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215204321542.png)

运行它之后，建议顺手做两次小改动，加深对分层和字段的理解：

1. 把 `TCP(dport=80, flags="S")` 里的 `flags` 改成 `"SA"` 或 `"A"`，再看 `show()` 里的 `flags` 字段变化。
2. 去掉最前面的 `Ether() /`，对比 `raw_bytes` 的总长度少了多少字节（以太网头部固定占多少字节？）。

![image-20261215204642822](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215204642822.png)

> - 带 `Ether()` 时总长度：`[89]` 字节；去掉 `Ether()` 后总长度：`[75]` 字节（差值即以太网帧头长度）。

## 四、收发包函数选型：send、sr 与 srp 别混用

构造好报文只是第一步，真正做探测必须把它发出去并收回响应。Scapy 的发包函数按“工作在几层”和“要不要等回包”分成两组，新手最容易在这里用错导致死等或发不出去：

| 函数 | 工作层级 | 是否接收应答 | 返回值结构 | 典型用途 |
| :--- | :--- | :--- | :--- | :--- |
| `send(pkt)` | 三层（IP） | 否（只发不收） | `None` | 发 ICMP/TCP/UDP 包且不关心回包 |
| `sendp(pkt)` | 二层（Ether） | 否（只发不收） | `None` | 指定 MAC 或自定义以太网帧发送 |
| `sr(pkt)` | 三层（IP） | 是（收多个） | `(ans, unans)` 两个列表 | 批量探测网段或端口列表 |
| `sr1(pkt)` | 三层（IP） | 是（只收第 1 个） | 单个应答包或 `None` | 单次 ping、单端口探测 |
| `srp(pkt)` | 二层（Ether） | 是（收多个） | `(ans, unans)` 两个列表 | ARP 局域网主机发现（第 6 篇会用到） |

有三个实战细节必须在写脚本时养成习惯：

1. **永远显式加 `timeout`**：不加 `timeout` 时，只要目标丢包或防火墙静默拦截，`sr1()` 和 `sr()` 就会一直阻塞卡死。
2. **批量扫描加 `verbose=0`**：否则每发一个包终端都会刷出一堆 `Begin emission... Finished sending...`，把真正的结果淹没掉。
3. **本机回环地址发包注意路由**：在 Linux 上对 `127.0.0.1` 用 `sr1()` 发包时，Scapy 默认可能走物理网卡而不是 `lo`，需要配置 `conf.L3socket = L3RawSocket`（Windows 本机回环则建议改测局域网内的虚拟机或网关）。

## 五、抓包过滤（sniff）与数据包存取（pcap）

除了主动发包，很多时候我们需要在脚本里抓包分析，或者把抓到的流量存成 `.pcap` 文件，后续丢进 Wireshark 复盘。

Scapy 的抓包核心函数是 `sniff()`，最常用的 4 个参数如下：

```python
sniff(filter="icmp", iface="eth0", prn=lambda x: x.summary(), count=5, timeout=15)
```

- **`filter`**：使用 **BPF（Berkeley Packet Filter，伯克利包过滤）** 语法，在底层先筛掉无关流量，比在 Python 回调函数里用 `if` 判断高效得多。
- **`iface`**：指定监听网卡名（例如 Linux 的 `eth0`/`ens33`/`lo`，Windows 可通过 `get_if_list()` 查看）。
- **`prn`**：每抓到一个包就触发一次的回调函数，简单打印用 `lambda x: x.summary()`，复杂解析单独写函数。
- **`count` 与 `timeout`**：同时加上这两个参数，既保证抓够数量就停，也避免一直没流量时脚本永远挂着。

常用 BPF 过滤原语速查：

| BPF 表达式 | 含义 |
| :--- | :--- |
| `host 192.168.1.1` | 源地址或目的地址为 `192.168.1.1` 的包 |
| `src host 192.168.1.1` / `dst host ...` | 仅限源地址或仅限目的地址匹配 |
| `net 192.168.1.0/24` | 整个 `/24` 网段的流量 |
| `tcp port 80` / `udp port 53` | 指定协议和端口 |
| `icmp and host 192.168.1.1` | 逻辑组合（支持 `and`、`or`、`not`） |

抓到的包列表可以直接用 `wrpcap("capture.pcap", pkts)` 落盘保存，后续用 `rdpcap("capture.pcap")` 读回内存继续分析，非常适合做渗透测试留证和协议排错。

### 动手实验 3：边 Ping 边抓包，存成 pcap 再回读分析

把下面的脚本保存为 `scapy_sniff_demo.py`。运行它之后，**另开一个终端**去 `ping` 你的本机虚拟机或局域网网关（例如 `ping -c 4 <目标IP>`），让脚本抓满 4 个 ICMP 包自动停止并写入 `icmp_lab.pcap`。

```python
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""实验 5-3：抓取指定目标的 ICMP 报文并保存/回读 pcap"""

import argparse
from scapy.all import sniff, wrpcap, rdpcap, ICMP, IP


def handle_packet(pkt) -> None:
    """实时打印抓到的 ICMP 报文关键字段"""
    if pkt.haslayer(IP) and pkt.haslayer(ICMP):
        print(
            f"[捕获] {pkt[IP].src} -> {pkt[IP].dst} | "
            f"TTL={pkt[IP].ttl} | ICMP type={pkt[ICMP].type} code={pkt[ICMP].code}"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Scapy ICMP 抓包与 pcap 存取实验")
    parser.add_argument("-t", "--target", required=True, help="实验目标 IP（仅限本机或私有实验网段）")
    parser.add_argument("-i", "--iface", default=None, help="指定网卡名，不填则使用默认网卡")
    parser.add_argument("-c", "--count", type=int, default=4, help="抓包数量上限（默认 4）")
    parser.add_argument("-o", "--output", default="icmp_lab.pcap", help="保存的 pcap 文件名")
    args = parser.parse_args()

    bpf_filter = f"icmp and host {args.target}"
    print(f"[*] 开始监听，BPF 过滤条件: '{bpf_filter}'，最多抓取 {args.count} 个包（超时 20 秒）...")

    pkts = sniff(
        filter=bpf_filter,
        iface=args.iface,
        prn=handle_packet,
        count=args.count,
        timeout=20,
    )

    print(f"[*] 抓包结束，共捕获 {len(pkts)} 个数据包。")
    if len(pkts) == 0:
        print("[!] 未捕获到任何报文，请检查网卡名(-i)、权限或另一终端是否已发起 ping。")
        return

    wrpcap(args.output, pkts)
    print(f"[+] 已保存到 {args.output}，下面重新读取验证：")

    loaded = rdpcap(args.output)
    for idx, p in enumerate(loaded, start=1):
        print(f"    #{idx}: {p.summary()}")


if __name__ == "__main__":
    main()
```

**推荐你顺手完成的两个对照实验**：

1. **实验 A（正常抓包）**：终端 1 运行 `sudo $(which python3) scapy_sniff_demo.py -t <你的实验机IP> -c 4`，终端 2 执行 `ping -c 2 <你的实验机IP>`（2 次 ping 会产生 2 个 `type=8` 请求 + 2 个 `type=0` 应答，刚好 4 个包）。

   ![image-20261215212832752](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215212832752.png)

   ![image-20261215212819561](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215212819561.png)

2. **实验 B（改过滤条件）**：把脚本里的 `bpf_filter` 改成 `f"icmp and dst host {args.target}"` 再跑一次，观察为什么抓到的包里只剩下 `type=8` 而没有 `type=0`。

   ![image-20261215214201036](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215214201036.png)

   ![image-20261215214242807](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215214242807.png)

3. **实验 C（Wireshark 交叉验证）**：把生成的 `icmp_lab.pcap` 拖进 Wireshark 打开，核对时间戳、TTL 和 Scapy 打印出来的字段是否完全一致。

   ![image-20261215214524935](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215214524935.png)

## 六、常见报错排查表

| 报错现象 | 常见原因 | 排查与处理方式 |
| :--- | :--- | :--- |
| `PermissionError: [Errno 1] Operation not permitted` | Linux 下普通用户无权打开原始套接字 | 使用 `sudo $(which python3) script.py`，或给对应解释器按需配置能力后在实验完回收 |
| `RuntimeError: Sniffing and sending packets is not available at layer 2: winpcap is not installed` | Windows 缺少抓包驱动 | 安装最新 Npcap，安装时勾选 `Install Npcap in WinPcap API-compatible Mode` 并重启终端 |
| `sniff()` 超时返回 0 个包 | 监听网卡选错（如宿主机有多张虚拟网卡） | 先打印 `conf.ifaces` 或 `get_if_list()` 确认流量经过的网卡，再用 `-i` 显式指定 |
| `sr1(IP(dst="127.0.0.1")/ICMP())` 收不到回包 | Linux 三层发包默认不走 `lo` 回环接口 | 在脚本开头设置 `from scapy.all import conf, L3RawSocket; conf.L3socket = L3RawSocket`，或改用局域网靶机测试 |
| `ModuleNotFoundError: No module named 'scapy'` | `sudo python3` 脱离了当前的 `venv` 虚拟环境 | 用 `sudo $(which python3)` 或指定虚拟环境内 Python 的绝对路径 |

## 七、安全边界与小结

Scapy 给了脚本“伪造任意协议字段”的能力，但**能发包不等于可以随便发**：

- 所有自定义发包与抓包实验，务必限定在本机回环或自己搭建的隔离实验网段内（例如虚拟机 Host-Only / NAT 内网）。
- 抓包生成的 `.pcap` 文件可能包含同网段其他明文协议内容，分享博客截图或仓库提交前一定要先过滤敏感 IP、MAC 和载荷，不要把 `.pcap` 原文件误推到公开 Git 仓库。

这一篇我们把 Scapy 的安装验证、分层构造、5 个核心查看函数、三层/二层收发差异，以及 `sniff + BPF + wrpcap/rdpcap` 串成了一条线。下一篇开始正式进入主动信息收集的第一关：**用 Scapy 写 ICMP 与 ARP 主机发现脚本**，并把第 3 篇的线程池和第 4 篇的 `ipaddress`/`argparse` 真正整合进来。

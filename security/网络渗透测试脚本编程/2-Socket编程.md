# 2-Socket 编程

[TOC]

## 一、Socket 是什么，为什么渗透测试脚本绕不开它

Socket（套接字）是操作系统提供的一组网络编程接口，位于应用层和 TCP/IP 协议栈之间。应用程序把数据交给 Socket，Socket 调用下层协议完成封装、寻址和发送；接收方向则相反。它把协议栈的细节隐藏在一组函数调用后面，使程序不必直接操作 IP 头和 TCP 段。

对安全测试来说，Socket 是很多工具的底层：

- 端口探测的本质是向目标端口发起连接或发送特定报文，根据响应判断端口状态。
- Banner 抓取是与服务建立连接后读取首屏数据。
- 反弹 Shell、C2 通信、协议模糊测试，都建立在 Socket 收发数据之上。
- 后面要写的多线程脚本，最常见的用途就是并发处理多个 Socket 连接。

这一篇的目标是把"连接建立—数据收发—连接关闭"的完整链路和每一步的失败模式讲清楚。

## 二、三个关键参数决定通信行为

创建 Socket 时需要指定地址族、类型和协议：

```python
socket.socket(family=AF_INET, type=SOCK_STREAM, proto=0)
```

| 参数 | 常见取值 | 含义 |
| --- | --- | --- |
| `family` | `AF_INET` / `AF_INET6` | IPv4 / IPv6 地址族 |
| `type` | `SOCK_STREAM` / `SOCK_DGRAM` | 面向连接的字节流（TCP）/ 无连接数据报（UDP） |
| `proto` | `0` | 通常省略，由前两个参数自动确定协议 |

`AF_INET` 对应 IPv4 地址，`AF_INET6` 对应 IPv6。写错地址族时，绑定 IPv6 地址会直接报错。`SOCK_STREAM` 提供可靠、有序、面向连接的字节流；`SOCK_DGRAM` 提供无连接的数据报，不保证送达和顺序。

这两个类型决定了后面能调用的方法：TCP 用 `connect`/`accept`/`send`/`recv`，UDP 用 `sendto`/`recvfrom`。混用会报 `AttributeError` 或直接收不到数据。

## 三、TCP 通信：服务端与客户端的完整调用链

### 3.1 服务端流程

```text
socket() → bind() → listen() → accept() → recv()/send() → close()
```

每个环节的作用和参数：

**`socket.socket(AF_INET, SOCK_STREAM)`**：创建一个套接字对象。此时还没有绑定任何地址和端口。

**`bind((ip, port))`**：绑定本机 IP 和端口，参数是一个二元组。IP 写 `127.0.0.1` 只接受本机连接；写本机网卡地址接受访问该地址的连接；写 `0.0.0.0` 接受所有网卡的连接。端口取值范围 1～65535，其中 1024 以下的特权端口在 Linux 下需要 root 权限。绑定失败常见报错是 `OSError: [Errno 98] Address already in use`，原因通常是端口被占用或上一次连接处于 `TIME_WAIT` 状态。

**`listen(backlog)`**：进入监听状态。参数是最多排队的连接数，不是最大连接总数。超出 backlog 的连接可能被拒绝或超时。

**`accept()`**：阻塞等待客户端连接，返回 `(conn, addr)`。`conn` 是新的套接字对象，专门用于和这个客户端收发数据；`addr` 是客户端的 `(IP, port)`。原来的监听套接字继续接受其他连接，不能拿它收发数据。

**`recv(bufsize)`**：一次最多接收 `bufsize` 字节，返回 `bytes` 类型。关键点是：**TCP 是字节流，不保留消息边界**。`recv(1024)` 可能收到半条消息，也可能收到多条消息粘在一起。做协议解析时必须自己定义边界（长度前缀、固定长度或分隔符），不能假设一次 `recv` 对应一次 `send`。返回 `b''` 表示对端已关闭连接，这是判断客户端下线的正确方式。

**`send(data)` 与 `sendall(data)`**：都要求 `bytes` 类型。`send` 返回实际发送的字节数，**可能小于请求发送的长度**；`sendall` 会一直发送直到全部发出或抛异常。除非有明确的分批发送需求，否则应使用 `sendall`。字符串需要先 `encode()`。

**`close()`**：`conn.close()` 关闭当前连接，`server.close()` 关闭监听套接字。少关一个不会立刻报错，但会占用文件描述符。

一个 TCP 回显程序（服务端）：

```
#encoding:utf-8
import socket


def start_server(server_ip, server_port):
    """TCP 服务端：与 tcp_5555_client.py 配套，循环收发，输入 exit 结束。"""
    # 1. 创建 socket 对象，指定 IPv4 与 TCP 协议
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as server:
        # 地址复用，避免重启时端口处于 TIME_WAIT 导致绑定失败
        server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

        # 2. 绑定地址并监听
        server.bind((server_ip, server_port))
        server.listen(5)
        print(f"服务端监听 {server_ip}:{server_port}，等待客户端连接")

        # 3. 接受客户端连接
        conn, addr = server.accept()
        with conn:
            print(f"客户端 {addr} 已连接")
            # 4. 循环收发数据
            while True:
                recv_data = conn.recv(1024)
                if not recv_data:
                    print("客户端已断开")
                    break
                text = recv_data.decode("utf-8")
                print(f"接收：{text}")
                if text == "exit":
                    break

                send_data = input("发送：")
                conn.sendall(send_data.encode("utf-8"))
                if send_data == "exit":
                    break

    # 5. with 语句退出时自动关闭 socket


if __name__ == "__main__":
    # 本机回环地址，与 tcp_5555_client.py 配套
    start_server("127.0.0.1", 5555)

```

![image-20261201160524871](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201160524871.png)

### 3.2 客户端流程

```text
socket() → connect((ip, port)) → send()/recv() → close()
```

客户端不需要 `bind`、`listen` 和 `accept`。`connect` 的参数同样是二元组，指向服务端地址。失败时抛 `ConnectionRefusedError`（目标端口未监听）、`TimeoutError`（网络不可达）或 `OSError`（地址格式错误）。

对应的客户端：

```python
#encoding:utf-8
import socket


def start_client(server_ip, server_port):
    """TCP 客户端：连接服务端，循环收发，输入 exit 结束。"""
    # 1. 创建 socket 对象，指定 IPv4 与 TCP 协议
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as client:
        # 2. 连接服务端（地址写在元组里）
        client.connect((server_ip, server_port))
        print(f"已连接服务端 {server_ip}:{server_port}，输入 exit 退出")

        # 3. 循环收发数据
        while True:
            send_data = input("发送：")
            client.sendall(send_data.encode("utf-8"))
            if send_data == "exit":
                break

            recv_data = client.recv(1024)
            if not recv_data:
                print("服务端已断开连接")
                break
            print(f"接收：{recv_data.decode('utf-8')}")
            if recv_data.decode("utf-8") == "exit":
                break

    # 4. with 语句退出时自动关闭 socket


if __name__ == "__main__":
    # 本机回环地址，服务端与客户端在同一台机器上运行
    start_client("127.0.0.1", 5555)

```

![image-20261201160536387](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201160536387.png)

![image-20261201160556080](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201160556080.png)

运行顺序必须是**先服务端、后客户端**。反过来会直接 `ConnectionRefusedError`。

`SO_REUSEADDR` 允许在连接进入 `TIME_WAIT` 后立刻重新绑定同一端口，调试时很有用。它不解决端口被其他进程占用的情况。

## 四、UDP 通信：无连接的收发

UDP 的调用链更短：

- 服务端：`socket(AF_INET, SOCK_DGRAM) → bind() → recvfrom() → sendto() → close()`
- 客户端：`socket(AF_INET, SOCK_DGRAM) → sendto() → recvfrom() → close()`

`recvfrom(bufsize)` 返回 `(data, addr)`，其中 `addr` 是发送方的地址元组。`sendto(data, addr)` 每次发送都要带上目标地址。客户端可以不 `bind`，操作系统会在第一次发送时自动分配临时端口。

最小示例：

```python
from socket import *
 
ip_port = ('127.0.0.1', 8000)
buffer_size = 1024
 
# 创建socket连接 SOCK_DGRAM->udp协议
udp_client = socket(AF_INET, SOCK_DGRAM)
while True:
    # 发送消息给服务端
    msg = input('>>:')  # 阻塞
    if not msg:
        continue
    udp_client.sendto(msg.encode('utf-8'), ip_port)
    # 接收服务端消息
    data, addr = udp_client.recvfrom(buffer_size)
    if 'exit' == data.decode('utf-8'):
        udp_client.sendto(data, addr)
        break
    print(data.decode('utf-8'), addr)
# 关闭连接
udp_client.close()
 

```

UDP 与 TCP 的差别直接影响测试脚本的设计：

| 维度 | TCP | UDP |
| --- | --- | --- |
| 连接 | 需要先建立连接 | 无连接，直接发送 |
| 可靠性 | 保证送达和顺序 | 不保证，可能丢包、乱序、重复 |
| 边界 | 字节流，无消息边界 | 数据报，保留边界 |
| 服务端方法 | `accept` + `recv`/`send` | `recvfrom` + `sendto` |
| 端口状态判断 | 连接成功通常说明端口开放 | 无连接，ICMP 不可达才是明确信号 |
| 典型协议 | HTTP、SSH、FTP | DNS、SNMP、NTP |

源码包中的 `udp_server1.py` / `udp_client1.py` 是基础版，`udp_Server.py` / `udp_Client.py` 是封装成函数的版本（端口 9999），`udp_Server.py`（端口 8000）则使用 `socketserver.ThreadingUDPServer`，在 `handle` 中通过 `self.request[0]` 取数据、`self.request[1]` 取套接字对象，并调用 `sendto` 回包。UDP 的 `socketserver` 把请求表示成 `(data, socket)` 元组，和 TCP 的 `self.request` 直接是套接字对象不同，这一点容易混淆。

UDP 服务端的 `recvfrom` 是阻塞的。如果客户端发了包但不接收回包，服务端 `sendto` 通常不会阻塞，但客户端会卡在 `recvfrom`。做 UDP 探测时必须设置超时，否则脚本可能永久挂起：

```python
client.settimeout(2.0)
try:
    data, addr = client.recvfrom(1024)
except socket.timeout:
    print("超时，未收到响应")
```

## 五、验证与排错

验证一个 Socket 程序是否正常工作，按下面的顺序做效率最高。

**第一步：确认服务端真的在监听**

```bash
# Linux
ss -lntp | grep 9000
netstat -lntp | grep 9000

# Windows
netstat -ano | findstr 9000
```

看不到监听记录，说明 `bind` 或 `listen` 没执行到，或者进程已经退出。

**第二步：用简单客户端连通**

先用最小客户端发固定数据，确认收发链路，再加入业务逻辑。复杂的输入解析会让网络问题更难定位。

**第三步：检查数据实际内容**

`recv` 返回的是 `bytes`。打印时用 `repr(data)` 能看到不可见字符，比直接 `print(data)` 更容易发现多余换行、空字节或编码问题。中文数据需要统一 `encode('utf-8')` / `decode('utf-8')`，两端编码不一致会抛 `UnicodeDecodeError`。

**第四步：检查退出路径**

客户端强退、网络中断、超时都要能正常结束服务端循环。判断标准是 `recv` 返回空 bytes 时退出，而不是依赖固定次数。

常见报错对照：

| 报错 | 原因 | 处理 |
| --- | --- | --- |
| `Address already in use` | 端口被占用或处于 `TIME_WAIT` | 换端口；设置 `SO_REUSEADDR`；查占用进程 |
| `Cannot assign requested address` | 绑定了不属于本机的 IP | 改用 `127.0.0.1` 或 `0.0.0.0` |
| `ConnectionRefusedError` | 目标端口未监听 | 先启动服务端；检查 IP 和端口 |
| `TimeoutError` | 网络不通或防火墙丢弃 | `ping` 测试；检查防火墙规则 |
| `UnicodeDecodeError` | 收发两端编码不一致 | 统一 UTF-8 |
| `OSError: [WinError 10054]` | 对端强制断开 | 捕获异常并退出循环 |
| 服务端卡在 `recv` | 对端未关闭且未发送 | 设置 `settimeout` |

## 六、小结

Socket 编程的主线可以压缩成四句话：先确定地址族和传输类型，再按 TCP 或 UDP 的调用链建立通信，然后按字节流或数据报的规则处理收发，最后完整关闭连接。

这一篇里最需要记住的技术点是：`send` 可能未发完要用 `sendall`，`recv` 返回空表示对端关闭，TCP 没有消息边界要自己定义帧格式，UDP 无连接必须设超时。

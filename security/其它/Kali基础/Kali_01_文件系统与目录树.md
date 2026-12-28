# Kali Linux 文件系统与目录结构详解：从根目录到工具路径

[TOC]

刚装好 Kali 的人常有一种错觉：目录结构背下来就行。真正开始用才发现，找不到配置、找不到日志、找不到字典，根源都在同一个地方——不知道文件被放在哪个目录，以及为什么放在那里。这篇从根目录讲起，把每个目录的职责、Kali 自己的工具路径、挂载关系和隐藏文件串一遍，命令都带可执行的例子。

---

## 一、FHS 的分类逻辑

Linux 发行版众多，目录布局却基本一致，原因是大家都遵循 FHS（Filesystem Hierarchy Standard）。它不规定具体文件名，只规定"哪类文件该放哪个目录"。理解 FHS，可以抓住三组对立关系。

**静态与动态。** 安装完就不再变的程序、库、文档属于静态数据，放在 `/usr`，比如 `sqlmap` 就在 `/usr/share/sqlmap/`；运行中不断写入的日志、缓存、数据库属于动态数据，放在 `/var`，比如 `/var/www/html/`。这条线决定了一个目录是否可写、是否需要备份。

**系统级与用户级。** 所有用户共用的配置在 `/etc`，单个用户私有的数据在 `/home/用户名`，默认普通用户 `kali` 的主目录就是 `/home/kali`（Linux 路径严格区分大小写）。同一个程序，系统级配置和用户级配置经常同时存在，加载顺序是系统级先、用户级后，用户级覆盖系统级。

**可共享与本机专属。** `/usr` 在历史上允许挂载为只读并被多台机器共享，所以它不能存放任何与主机相关的信息；主机名、IP、密钥这类内容必须落在 `/etc` 或 `/var`。

Kali 基于 Debian，完全遵守这套标准，同时还做了一次目录合并（usrmerge）：`/bin`、`/sbin`、`/lib`、`/lib64` 现在都是指向 `/usr` 下对应目录的符号链接。老教程里写 `/bin/ls`，新系统里实际执行的是 `/usr/bin/ls`，两者是同一个文件。验证方法：

```bash
ls -ld /bin /sbin /lib /lib64
```

![image-20261207135240317](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207135240317.png)

输出类似下面这样，第一列的 `l` 表示链接，箭头指向真实位置：

```text
lrwxrwxrwx 1 root root 7 11月 20 09:12 /bin -> usr/bin
lrwxrwxrwx 1 root root 8 11月 20 09:12 /sbin -> usr/sbin
lrwxrwxrwx 1 root root 7 11月 20 09:12 /lib -> usr/lib
lrwxrwxrwx 1 root root 9 11月 20 09:12 /lib64 -> usr/lib64
```

合并的原因很实际：早期系统在没有挂载 `/usr` 时需要靠 `/bin` 里的命令救急，现在启动阶段由 initramfs 承担这个职责，拆分失去了意义。

---

## 二、根目录逐项说明

登录后执行 `ls /` 看到的目录，大致是这些：

![image-20261207135857904](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207135857904.png)

| 目录 | 存放内容 | 是否可写 |
| --- | --- | --- |
| `/bin` | 基础用户命令，如 `ls`、`cp`、`cat` | 链接到 `/usr/bin` |
| `/sbin` | 系统管理命令，如 `fdisk`、`iptables` | 链接到 `/usr/sbin` |
| `/boot` | 内核、initramfs、GRUB 配置 | 静态，谨慎改动 |
| `/dev` | 设备文件 | 由内核和 udev 维护 |
| `/etc` | 全系统配置 | 可写，需 root |
| `/home` | 普通用户主目录 | 可写 |
| `/root` | root 的主目录 | 仅 root |
| `/usr` | 程序、库、共享数据 | 由包管理器维护 |
| `/var` | 日志、缓存、队列、数据库 | 持续写入 |
| `/tmp` | 临时文件 | 所有人可写 |
| `/opt` | 第三方整套软件 | 手工维护 |
| `/proc` | 内核与进程状态的虚拟文件 | 部分可写 |
| `/sys` | 设备与内核对象的虚拟文件 | 部分可写 |
| `/run` | 运行时数据，重启清空 | 可写 |
| `/media`、`/mnt` | 可移动介质与临时挂载点 | 可写 |
| `/srv` | 对外服务的数据 | 视配置而定 |
| `/lost+found` | 文件系统检查后找回的碎片 | 仅 root |

### 2.1 /etc：配置的第一站

改服务行为基本都在这里。几个高频文件：

```bash
cat /etc/os-release        # 发行版与版本号
cat /etc/hostname          # 主机名
cat /etc/hosts             # 静态域名解析，优先于 DNS
cat /etc/resolv.conf       # DNS 服务器地址
cat /etc/fstab             # 开机挂载表
```

![image-20261207140252236](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207140252236.png)

用户账户相关的是三个文件，字段含义要能读出来：

```bash
head -n 1 /etc/passwd
```

![image-20261207140705203](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207140705203.png)

```text
root:x:0:0:root:/root:/bin/bash
```

七个字段依次是用户名、密码占位符、UID、GID、描述、主目录、登录 Shell。UID 为 0 就是 root，这是提权检查里最基础的一条。真正的密码哈希在 `/etc/shadow`：

```bash
sudo ls -l /etc/shadow
sudo grep '^kali:' /etc/shadow | cut -d: -f1,2
```

![image-20261207141056127](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207141056127.png)

哈希字段以 `$6$` 开头是 SHA-512，以 `$y$` 开头是 yescrypt，老系统还能见到 `$1$`（MD5）和 `$5$`（SHA-256）。字段为 `!` 或 `*` 表示该账户没有可用密码。

软件源配置在 `/etc/apt/`：

```bash
cat /etc/apt/sources.list
ls /etc/apt/sources.list.d/
```

![image-20261207141726811](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207141726811.png)

`apt update` 报 404 或签名错误时，先看这两个位置有没有过期或冲突的源（Kali 2026 默认使用 `/etc/apt/sources.list.d/kali.sources` 的 deb822 格式配置，`/etc/apt/sources.list` 通常只留注释或为空）。

### 2.2 /usr：程序与共享数据

`/usr` 是整棵树里最大的一块，内部按内容类型再分层：

| 子目录 | 内容 |
| --- | --- |
| `/usr/bin` | 绝大多数用户命令，Kali 的安全工具也在这里 |
| `/usr/sbin` | 需要管理权限的系统命令 |
| `/usr/lib` | 共享库、内核模块、程序私有数据 |
| `/usr/include` | C 头文件 |
| `/usr/share` | 与架构无关的数据：文档、字典、图标、脚本 |
| `/usr/src` | 源码，例如内核头文件 |
| `/usr/local` | 管理员手工编译安装的软件 |

`/usr/local`、`/opt`、`/usr/bin` 的区分容易混。判断标准是来源：

- `apt install` 装的包落在 `/usr`，由包管理器负责升级和卸载，不要手工往里塞文件；
- 自己 `./configure && make install` 的软件，加 `--prefix=/usr/local`，这样系统升级不会覆盖；
- 下载的整套商业软件或自带运行环境的工具（Burp Suite、独立 JDK）放 `/opt`，卸载时整目录删掉即可。

验证一个命令来自哪里，用 `which` 和 `dpkg -S`：

```bash
which nmap
dpkg -S "$(which nmap)"
```

### 2.3 /var：会不断长大的目录

`/var` 的名字来自 variable。子目录按生命周期划分：

| 子目录 | 内容 | 能否随意删 |
| --- | --- | --- |
| `/var/log` | 系统与应用日志 | 可以清空，别删目录 |
| `/var/cache` | 可重建的缓存，如 `apt` 包缓存 | 可以删 |
| `/var/lib` | 程序状态，如 `dpkg` 数据库、数据库文件 | 不能删 |
| `/var/spool` | 队列数据，邮件、打印、定时任务 | 视情况 |
| `/var/tmp` | 重启后仍保留的临时文件 | 可以删 |
| `/var/www` | Web 服务根目录，装 Apache 后出现 | 视站点而定 |

日志是排查问题的主要入口。需要注意 Kali 2026（基于新版 Debian）默认不再预装 `rsyslog`，系统与 SSH 认证日志统一由 `systemd-journald` 接管，`/var/log` 下主要存放 `apt`、`dpkg.log`、`apache2` 等应用自身的文本日志：

```bash
ls -lh /var/log/
sudo journalctl -f                      # 实时查看系统全局日志（替代传统 /var/log/syslog）
sudo journalctl -u ssh -n 10 --no-pager # 查看 SSH 登录与认证记录
```

在装有 `rsyslog` 的靶机或旧系统上，认证记录会落盘到 `/var/log/auth.log`（登录失败、`sudo` 提权、`su` 切换都会写进去），可直接用 `grep` 检索；Kali 2026 本机则直接过滤 `journalctl`：

```bash
sudo journalctl -u ssh --no-pager | grep "Failed password" | tail -n 5
sudo journalctl _COMM=sudo -n 5 --no-pager
```

`/var/log` 下的文本日志由 `logrotate` 按天或按大小轮转，所以常会看到 `.1`、`.2.gz` 这类历史文件。查看压缩的历史日志无需先解压，直接用 `zcat` 或 `zgrep`：

```bash
zgrep "install " /var/log/dpkg.log.*.gz 2>/dev/null | tail -n 5
```

`/var/www/html` 是 Apache 的默认站点根目录。装靶场时把源码解压到这里，浏览器访问 `http://127.0.0.1/` 就能打开。这个目录也常被当作文件上传的落地位置，排查 webshell 时优先看它：

```bash
find /var/www/html -type f -newermt "-2 days" -ls
```

### 2.4 /tmp：所有人可写，但有粘滞位

```bash
ls -ld /tmp
```

![image-20261207164902154](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207164902154.png)

```text
drwxrwxrwt 1 root root 4096 12月  7 10:02 /tmp
```

权限末尾的 `t` 是粘滞位（sticky bit），对应八进制 `1777`。它允许任何人在这里建文件，但只允许文件所有者、目录所有者或 root 删除。没有这一位，任何用户都能删掉别人正在用的临时文件。

`/tmp` 在重启时会被清空，重要数据不能放这里。systemd 服务可以开启 `PrivateTmp=`，让服务看到独立的 `/tmp`，这时你在 shell 里往 `/tmp` 放脚本，服务进程是读不到的——靶场里遇到"文件明明传上去了但利用不了"，先确认这一点。

### 2.5 /proc 与 /sys：内核状态的文件视图

这两个目录不占磁盘，内容由内核实时填充。常用读取点：

```bash
cat /proc/cpuinfo | grep "model name" | head -n 1
grep MemTotal /proc/meminfo
cat /proc/version
cat /proc/loadavg
```

进程相关的信息按 PID 分目录。知道某个进程打开了哪些文件，直接看它的 fd 目录：

```bash
ls -l /proc/$$/fd
sudo ls -l /proc/1/fd | head
```

`/proc/net/` 下是网络栈的表格，`ss`、`netstat` 的老实现就是解析这些文件：

```bash
cat /proc/net/tcp | head
```

`/sys` 面向设备和内核对象。查网卡 MAC 地址、链路状态，都能在这里读到：

```bash
cat /sys/class/net/eth0/address
cat /sys/class/net/eth0/operstate
ls /sys/class/net/
```

虚拟网卡名不再固定是 `eth0`，虚拟机里可能是 `ens33`、`enp0s3`，无线网卡是 `wlan0`。先 `ls /sys/class/net/` 或 `ip link` 看清真实名字，再操作。

### 2.6 符号链接与真实路径

目录树里大量存在符号链接，`ls -l` 第一列是 `l` 就表示它是链接而非实体文件。这种设计让同一个程序可以有多个入口，也让系统能在不移动文件的前提下改变默认版本。判断链接指向哪里、最终落到哪个文件，用两条命令：

```bash
readlink /usr/bin/python3
readlink -f /usr/bin/python3
realpath /etc/localtime
```

`readlink` 只解一层，`-f` 会一路解到最终的实体路径，路径中不存在的部分也会被拼出来。`realpath` 的效果接近 `readlink -f`，输出更干净。

Debian 系用 `/etc/alternatives/` 管理"同一功能多个实现"的选择，比如 `awk`、`java`、`editor`：

```bash
ls -l /etc/alternatives/ | head
update-alternatives --display editor
```

排查"命令装上了但版本不对"时，这条链要看完整：`which` 给出的是第一层链接，`readlink -f` 才是真正执行的二进制。

链接断了不会报错，只会在访问时提示文件不存在。找出所有断链：

```bash
find /usr/bin -xtype l 2>/dev/null | head
```

`-xtype l` 的语义是"目标类型为链接"，配合 `-type l` 的差别在于它检查的是链接解析之后的状态，专门用来筛失效链接。

### 2.7 其余目录

`/boot` 里是 `vmlinuz-*`（压缩内核）和 `initrd.img-*`（启动用临时根文件系统），加上 `/boot/grub/grub.cfg`。这个分区通常只有几百 MB，内核升级几次就可能满，`df -h /boot` 是常见检查项。

`/dev` 把设备映射成文件。`/dev/sda` 是第一块硬盘，`/dev/sda1` 是它的第一个分区，`/dev/null` 丢弃一切写入，`/dev/zero` 产出无限空字节，`/dev/urandom` 提供随机数：

```bash
lsblk                      # 设备名与分区、挂载点的对应关系
head -c 16 /dev/urandom | xxd
```

用 `dd` 操作设备前必须先用 `lsblk` 核对设备名，写错一个字母就可能覆盖整块磁盘。

`/run` 放 PID 文件、socket 和锁文件，重启后清空；现代系统里 `/var/run` 是指向它的链接。`/media` 用于自动挂载 U 盘、光盘，`/mnt` 留给手工临时挂载。`/srv` 放对外服务的数据，`/lost+found` 只在 ext 系列文件系统上出现，是 `fsck` 找回的碎片。

---

## 三、Kali 专属的工具路径

Kali 和普通 Debian 的差别，主要在这几个目录里。它们不在 FHS 的强制规定内，但日常使用频率极高。

```text
/usr/share/wordlists/                字典
/usr/share/seclists/                 分类字典集合
/usr/share/nmap/scripts/             Nmap NSE 脚本
/usr/share/metasploit-framework/     Metasploit 框架
/usr/share/webshells/                各类 WebShell 样本
/usr/share/windows-binaries/         Windows 常用工具
/usr/share/sqlmap/                   sqlmap 的 payload 与字典
/usr/share/exploitdb/                本地漏洞库
/usr/share/doc/                      软件包文档
```

![image-20261207165501151](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207165501151.png)

### 3.1 字典

RockYou 默认是压缩状态，用之前要解开：

```bash
sudo gunzip /usr/share/wordlists/rockyou.txt.gz
wc -l /usr/share/wordlists/rockyou.txt
```

解压后约 1400 万行、130 MB 左右。`wc -l` 既用来确认解压完成，也用来判断字典有没有被截断。

SecLists 的分类更细，做 Web 测试时基本都从这里取：

```bash
ls /usr/share/seclists/
ls /usr/share/seclists/Discovery/Web-Content/ | head
```

![image-20261207173206062](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207173206062.png)

| 路径 | 用途 |
| --- | --- |
| `Passwords/Common-Credentials/` | 常见弱口令，按长度和流行度分组 |
| `Discovery/Web-Content/` | 目录与文件爆破 |
| `Discovery/DNS/` | 子域名枚举 |
| `Fuzzing/` | SQLi、XSS、LFI 等测试串 |
| `Usernames/` | 用户名列表 |

```bash
gobuster dir -u http://target -w /usr/share/seclists/Discovery/Web-Content/common.txt
ffuf -u "http://target/FUZZ" -w /usr/share/seclists/Discovery/Web-Content/common.txt
```

### 3.2 脚本、模块与样本

```bash
ls /usr/share/nmap/scripts/ | head
ls /usr/share/nmap/scripts/ | wc -l
grep -l "smb" /usr/share/nmap/scripts/*.nse | head
```

Nmap 的 `--script` 参数直接对应这里的文件名，写 `--script smb-vuln-ms17-010` 时不用带路径和 `.nse` 后缀。

Metasploit 的模块目录结构对应 `msfconsole` 里的路径，找不到某个 exploit 时可以直接在文件系统里 `find`：

```bash
find /usr/share/metasploit-framework -name "*ms17_010*"
```

![image-20261207172236694](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207172236694.png)

`/usr/share/webshells/` 下按语言分了 `php`、`jsp`、`asp`、`aspx` 等目录，做上传漏洞验证时会用到，注意这些文件默认可能被杀软或 WAF 识别，实际测试前先看清目标环境。

![image-20261207172324831](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207172324831.png)

`/usr/share/exploitdb/` 配 `searchsploit` 使用。它检索的是本地库，断网也能查：

```bash
searchsploit samba 3.0
searchsploit -m 42315          # 把对应的 exp 复制到当前目录
```

### 3.3 用一条命令定位到文件

不想记路径时，让 `find` 帮忙。限制深度能明显加快速度：

```bash
find /usr/share -maxdepth 2 -iname "*wordlist*"
find /usr/share -maxdepth 3 -iname "rockyou*"
find / -name "*.nse" 2>/dev/null | head
```

![image-20261207172404813](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207172404813.png)

### 3.4 手册、文档与示例配置

`/usr/share/man` 存的是 `man` 读取的手册，按章节分目录：`man1` 是用户命令，`man5` 是配置文件格式，`man8` 是系统管理命令。查某个配置文件怎么写，直接看第五类：

```bash
man 5 fstab
man 5 sudoers
man 5 crontab
```

`/usr/share/doc/包名/` 放的是上游文档，编译安装的软件常在这里留 `README`、`examples`、默认配置模板。拿一份可直接改的模板，比从零写快得多：

```bash
ls /usr/share/doc/nmap/
zcat /usr/share/doc/nmap/changelog.Debian.gz | head
dpkg -L openssh-server | grep -E "examples|README"
```

`dpkg -L` 列出某个已安装包释放的所有文件，是"这个包到底装到哪了"的权威答案：

```bash
dpkg -L sqlmap | head -n 20
```

反查用 `dpkg -S`，给一个文件路径，找出它属于哪个包：

```bash
dpkg -S /usr/bin/nmap
```

这两个命令配合 `find`，能把"某个配置项该改哪个文件"的问题缩到很小范围。

---

## 四、挂载：目录树怎么接上设备

Linux 只有一棵目录树，磁盘、分区、U 盘都要挂到某个空目录上才能访问。查看当前挂载关系：

```bash
df -hT                 # 文件系统、类型、容量、挂载点
lsblk -f               # 块设备、文件系统类型、UUID、挂载点
mount | column -t      # 内核视角的挂载表
```

插上 U 盘后，先确认内核认到了设备：

```bash
dmesg | tail -n 15
lsblk
```

假设出现 `/dev/sdb1`，手工挂载：

```bash
sudo mkdir -p /mnt/usb
sudo mount /dev/sdb1 /mnt/usb
ls /mnt/usb
```

用完必须卸载，否则数据可能还在缓存里没落盘：

```bash
sudo umount /mnt/usb
```

提示 `target is busy` 说明还有进程在该目录里，用 `lsof +f -- /mnt/usb` 或 `fuser -vm /mnt/usb` 找出占用者，退出后再卸。实在退不出，可以 `umount -l` 延迟卸载，但这只是把目录从树上摘下来，不解决占用。

开机自动挂载写在 `/etc/fstab`，六个字段依次是设备、挂载点、文件系统类型、挂载选项、dump 标志、fsck 顺序。用 UUID 比用 `/dev/sdX` 稳，因为设备名可能变化：

```bash
sudo blkid /dev/sdb1
```

```text
/dev/sdb1: UUID="a1b2c3d4-..." TYPE="ext4" PARTUUID="..."
```

改 `fstab` 后先用 `sudo mount -a` 验证，不报错再重启。写错一行可能导致系统进入紧急模式，这是新手最容易踩的坑之一。

### 4.1 常见文件系统类型

`df -hT` 的第二列会显示类型，认几个就够用：

| 类型 | 出现在哪 | 特点 |
| --- | --- | --- |
| `ext4` | 常规分区、虚拟机系统盘 | 兼容性最好，日志式，支持 `lost+found` |
| `xfs` | 部分服务器与云盘 | 大文件性能好，不能缩小 |
| `vfat` / `exfat` | U 盘、SD 卡 | 跨平台，不保存 Linux 权限位 |
| `ntfs` | Windows 分区 | 需 `ntfs-3g` 支持，权限由挂载选项映射 |
| `overlay` | Docker 容器 | 分层叠加，容器镜像的读写层 |
| `tmpfs` | `/run`、`/dev/shm` | 驻留内存，重启即失 |
| `squashfs` | 部分 Live 镜像、AppImage | 只读压缩 |

U 盘若是 `vfat`，拷贝过去的脚本会丢掉可执行位，`chmod +x` 也无效，挂载时需要加参数：

```bash
sudo mount -o uid=$(id -u),gid=$(id -g),umask=022 /dev/sdb1 /mnt/usb
```

拷贝到这类分区上的文件，属主由挂载参数统一决定，不是原文件的属主。这一点在做 U 盘搬运时经常会遇到，脚本"明明拷过去了却跑不起来"，原因就在这里。

## 五、主目录里的隐藏文件

主目录下以点开头的文件默认隐藏，它们决定了 shell 的行为、保存了操作痕迹，也放着 ssh 密钥。这一节按加载顺序和使用频率讲。

### 5.1 配置文件的加载顺序

Kali 2026 默认的交互式 Shell 是 `zsh`，而许多靶机和服务器仍默认用 `bash`。同一个别名写在不同配置文件里效果不同，根源在于加载时机和所属 Shell 不一样：

| 文件 | 何时读取 | 典型用途 |
| --- | --- | --- |
| `/etc/profile` | 登录 shell 启动 | 全系统环境变量、PATH |
| `/etc/zsh/zshrc`、`/etc/bash.bashrc` | 交互式 zsh / bash 启动 | 全系统别名、提示符 |
| `~/.zprofile`、`~/.profile` | 登录 shell，读一次 | 用户级环境变量 |
| `~/.zshrc`（zsh）/ `~/.bashrc`（bash） | 每个交互式终端窗口 | 别名、函数、提示符、补全 |
| `~/.zlogout`、`~/.bash_logout` | 退出登录 shell | 清理临时文件 |

先确认当前终端运行的是哪个 Shell，以及是否为登录 shell：

```bash
echo $SHELL
[[ -o login ]] && echo "登录 shell" || echo "非登录 shell"
```

`ssh 主机 '命令'` 这种非交互执行不会加载交互式配置文件，写在 `~/.zshrc` 或 `~/.bashrc` 里的别名都不会生效。脚本里因此要写命令原名或绝对路径，这是"终端里手动能跑、放进脚本就报 command not found"的常见原因。

变量要传给子进程必须 `export`，只在当前 shell 有效的赋值不需要：

```bash
TARGET=192.168.1.10          # 仅当前 shell
export TARGET                # 传给子进程
env | grep TARGET
```

### 5.2 主目录里的隐藏文件清单

`ls` 不加 `-a` 看不到以点开头的文件，这些大多是配置：

```bash
ls -la ~
```

![image-20261207172644832](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261207172644832.png)

| 文件或目录 | 作用 |
| --- | --- |
| `~/.zshrc` / `~/.bashrc` | 交互式 zsh（Kali 默认）与 bash 的配置：别名、提示符、环境变量 |
| `~/.profile` | 登录时加载，图形会话也会读 |
| `~/.zsh_history` / `~/.bash_history` | 历史命令记录 |
| `~/.ssh/` | 密钥、`known_hosts`、客户端配置 |
| `~/.config/` | 遵循 XDG 规范的程序配置 |
| `~/.local/` | 用户级程序数据，`~/.local/bin` 常在 PATH 里 |
| `~/.nanorc`、`~/.vimrc` | 编辑器配置 |

`~/.ssh` 的权限有硬要求，过松会被拒绝使用：

```bash
chmod 700 ~/.ssh
chmod 600 ~/.ssh/id_rsa
chmod 644 ~/.ssh/id_rsa.pub ~/.ssh/known_hosts
```

在 Kali 默认的 `zsh` 下，自定义别名要写进 `~/.zshrc` 才长期有效（若切到 `bash` 则写 `~/.bashrc`）：

```bash
echo "alias ll='ls -lah'" >> ~/.zshrc
source ~/.zshrc
```

历史命令默认可能等会话退出才集中落盘，异常断开的终端会漏记。在 `zsh` 里确认开启实时追加写入，可在 `~/.zshrc` 中加入：

```bash
setopt INC_APPEND_HISTORY
```

（在 `bash` 靶机上对应的写法则是 `shopt -s histappend` 配合 `PROMPT_COMMAND="history -a; $PROMPT_COMMAND"`。）`HISTSIZE` 和 `SAVEHIST`（bash 中为 `HISTFILESIZE`）控制内存与文件保留的条数，排查操作痕迹时这两个值决定了能看到多少历史。

---

## 六、从目录出发的三个排查场景

**服务起不来。** 顺序是配置、状态、日志：先看 `/etc/服务名/` 下的配置有没有改错，再 `systemctl status 服务名` 看退出码，最后 `journalctl -u 服务名 -n 50 --no-pager` 看具体报错。日志里出现 `Permission denied` 时，接着查 `/var/log/` 对应文件的所有者和权限。

**找不到字典或脚本。** 不要全盘 `find`。先确认包是否安装（`dpkg -l | grep seclists`），再用 `find /usr/share -maxdepth 2 -iname "*关键字*"` 缩小范围。Kali 的共享数据几乎都在 `/usr/share` 下，从根目录搜是浪费时间。

**磁盘满了。** 先 `df -h` 找到哪个挂载点满，再在该分区上找大户：

```bash
sudo du -h --max-depth=1 /var | sort -h | tail
sudo find /var/log -type f -size +100M -ls
```

`df` 和 `du` 数字对不上，通常是删了文件但进程还持有句柄：

```bash
sudo lsof +L1 | head
```

---

## 最后

目录结构真正有用的地方，不是能背出二十个目录名，而是遇到问题时知道去哪找。配置在 `/etc`，状态和日志在 `/var`，工具和字典在 `/usr/share`，这三个判断能覆盖日常八成的定位需求。

FHS 那套分类逻辑也值得多想一步：一个目录可不可写、要不要备份、能不能共享，往往在文件放进去之前就由标准决定了。把这层想通，看新系统时不用逐个目录去猜。

下一篇开始拆命令本身，从文件与目录的增删改查、`find` 定位开始，每个命令都给能直接跑的例子，也会把常见的误操作单独拎出来说。
# Kali Linux 权限、用户、sudo 与本地提权排查指南

在 Kali 里，很多「命令写法没错却执行失败」的问题，追到底都落在权限上：脚本忘了加执行位、SSH 私钥权限过宽被直接拒绝、服务账户读不到目录、或者 `sudo` 提示当前用户不在授权列表里。站在安全视角看，权限体系同时也是 Linux 本地提权的核心检查面——绝大多数基础提权路径，本质上都在利用配置失误的权限位、过宽的 `sudoers` 规则或可写的高权限任务。

本文以 **Kali Linux 2026 + 默认 zsh** 为基准，写文件演示统一放在 `~/kali-lab/perm` 下（用完即删，不新建永久系统用户，也不修改真实 `/etc/sudoers`）。提权命令统一写 `sudo`（在 `root` 下带 `sudo` 亦可直接运行）。需要注意：**`root` 会绕过常规文件读写权限位，演示 `Permission denied` 现象时建议以普通用户 `kali` 执行**。

---

## 一、权限机制：先读懂那十个字符

### 1.1 十位权限串与八进制表示

直接看系统里三个最具代表性的路径：

```zsh
ls -ld /etc/passwd /usr/bin/passwd /tmp
```

![image-20261228172917662](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228172917662.png)

典型权限串类似 `-rw-r--r--`、`-rwsr-xr-x`、`drwxrwxrwt`。第一位表示文件类型（`-` 普通文件、`d` 目录、`l` 软链接），后九位每三位一组，依次对应**所有者（u）**、**所属组（g）**、**其他人（o）**，每组内固定为 `r`（读=4）、`w`（写=2）、`x`（执行=1）。

| 八进制 | 符号表示 | 典型场景 |
| --- | --- | --- |
| `600` | `rw-------` | SSH 私钥（`id_rsa`、`id_ed25519`）、含凭据的配置文件 |
| `644` | `rw-r--r--` | 常规配置文件、普通文本 |
| `700` | `rwx------` | `~/.ssh` 目录、私有工作目录 |
| `755` | `rwxr-xr-x` | 可执行脚本、常规共享目录 |

### 1.2 目录的 rwx 和文件完全不同

很多权限排障卡壳，都是把文件权限的直觉直接套到了目录上：

| 权限位 | 对普通文件 | 对目录 |
| --- | --- | --- |
| `r` | 读取文件内容 | 列出目录内的文件名（`ls`） |
| `w` | 修改文件内容 | 在目录内新建、删除、重命名文件 |
| `x` | 作为程序执行 | 进入目录（`cd`）以及访问目录内已知名称的文件 |

关键推论有两条：第一，**能不能删一个文件，取决于它所在目录有没有 `w` 权限**，而不是文件本身是否只读；第二，目录有 `x` 没 `r` 时，虽然 `ls` 报拒绝，但只要知道文件名依然能读取里面的文件。在普通用户 `kali` 下可以两步验证：

```zsh
mkdir -p ~/kali-lab/perm/dir_test && echo "ok" > ~/kali-lab/perm/dir_test/a.txt
chmod 100 ~/kali-lab/perm/dir_test
ls ~/kali-lab/perm/dir_test          # 无 r 权限，列不出文件名
cat ~/kali-lab/perm/dir_test/a.txt   # 有 x 权限且文件名已知，依然能读出 ok
chmod 755 ~/kali-lab/perm/dir_test   # 恢复正常权限方便后续清理
```

![image-20261228173542855](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228173542855.png)

### 1.3 匹配顺序与进程有效身份

内核判断访问权限时按 **所有者 → 所属组 → 其他人** 顺序检查，命中即停止，不会把多组权限取并集。如果某文件属主是 `kali`、权限为 `044`（所有者无权限、同组可读），`kali` 即使在属组里也会被拒绝，因为第一步匹配所有者时已经判定无权。

查看当前账户身份、所属组以及当前 Shell 进程的真实/有效 UID：

```zsh
id
groups
grep -E '^(Uid|Gid):' /proc/$$/status
```

`/proc/<PID>/status` 中 `Uid` 后面的四个数字依次是真实（Real）、有效（Effective）、保存（Saved）和文件系统（FS）UID。内核真正校验的是**有效 UID**，这也是 SUID 程序能临时以高权限运行的原因。

![image-20261228173756864](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228173756864.png)

---

## 二、chmod、chown 与 umask

### 2.1 chmod：数字法与符号法

在 `~/kali-lab/perm` 现建几个样本，走一遍最常用的改权动作：

```zsh
mkdir -p ~/kali-lab/perm/web && cd ~/kali-lab/perm
printf '#!/usr/bin/env bash\necho "hello"\n' > run.sh
printf 'demo-private-key\n' > demo_key
printf '<?php echo 1;\n' > web/index.php

chmod 755 run.sh                     # 数字法：赋予可执行权限
chmod 600 demo_key                   # 私钥必须仅所有者可读写，否则 ssh 会拒用
chmod u+x,go-w run.sh                # 符号法：精准增减位
chmod -R u+rwX,go+rX web/            # 大写 X：只给目录或已有执行位的文件加 x
ls -l run.sh demo_key web/index.php
```

目录递归赋权时，尽量用 `u+rwX,go+rX` 替代粗暴的 `chmod -R 755`——前者保证目录可以进入，同时不会把 `.php`、`.conf` 这类普通文件都加上多余的执行位。

![image-20261228174143483](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228174143483.png)

### 2.2 chown 与 chgrp

修改文件属主需要 `root` 权限，常用于把网站目录交回给 `www-data` 这类服务账户：

```zsh
sudo chown www-data:www-data ~/kali-lab/perm/web/index.php
ls -l ~/kali-lab/perm/web/index.php
sudo chown "$(id -un):$(id -gn)" ~/kali-lab/perm/web/index.php   # 改回当前用户
```

![image-20261228174450033](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228174450033.png)

### 2.3 umask：新文件的默认权限掩码

新建文件的初始权限由基准权限按位清除 `umask` 得到：普通文件基准为 `666`（默认不给执行位），目录基准为 `777`。

```zsh
umask               # 常见默认值为 0022（新文件 644，新目录 755）
umask -S            # 符号形式查看
```

可以临时收紧到 `077` 观察效果（只影响之后新建的文件，不改已有文件）：

```zsh
cd ~/kali-lab/perm
(umask 077 && touch private.txt && ls -l private.txt)   # 子 Shell 内测试，不影响当前会话
```

使用括号放进子 Shell 执行，验证完 `private.txt` 是 `-rw-------` 后，当前终端的 `umask` 仍保持原状。如果希望长期收紧默认权限（如设为 `027`，同组只读、其他人无权），在 Kali 2026 下写入 `~/.zshrc` 并重载：

```zsh
echo 'umask 027' >> ~/.zshrc
source ~/.zshrc
```

---

## 三、特殊权限位：SUID、SGID 与 Sticky Bit

常规九位之外，前面还有三位特殊权限，既是系统正常运转的支柱，也是本地提权排查的高频入口。

| 特殊位 | 八进制 | 符号位置 | 对文件的作用 | 对目录的作用 |
| --- | --- | --- | --- | --- |
| SUID | `4000` | 所有者 `x` 位显示 `s`/`S` | 运行时有效 UID 临时变为文件所有者 | 无实际作用 |
| SGID | `2000` | 属组 `x` 位显示 `s`/`S` | 运行时有效 GID 临时变为文件属组 | 目录下新建文件自动继承目录属组 |
| Sticky | `1000` | 其他人 `x` 位显示 `t`/`T` | 现代 Linux 多忽略 | 公共目录中仅文件所有者或 root 可删除对应文件 |

`s`/`t` 小写表示原本有 `x` 执行位，大写 `S`/`T` 表示设了特殊位但缺少 `x`。Linux 内核出于安全考虑会忽略解释型脚本（`#!/bin/bash` 等）上的 SUID，只对真正的 ELF 二进制生效。`/usr/bin/passwd` 权限为 `-rwsr-xr-x`，正是依靠 SUID 让普通用户能改写 `/etc/shadow` 里属于自己的密码行。

在 `~/kali-lab/perm` 下快速观察 SGID 和 Sticky 位的外观：

```zsh
cd ~/kali-lab/perm
mkdir -p shared sticky_dir
chmod 2775 shared
chmod 1777 sticky_dir
ls -ld shared sticky_dir
```

![image-20261228180058419](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228180058419.png)

在系统里检索带 SUID/SGID 位的可执行文件，是安全检查的标准起点：

```zsh
find / -xdev -perm -4000 -type f 2>/dev/null
find / -xdev -perm -2000 -type f 2>/dev/null
```

`-xdev` 限制在当前文件系统内检索，避免跨进虚拟文件系统或网络挂载点拖慢速度。正常系统里 `passwd`、`sudo`、`su`、`mount`、`pkexec` 带 SUID 属于常见配置；一旦看到 `find`、`vim`、`python3`、`nmap`、`cp` 等通用工具带了 SUID，就属于高危异常。

---

## 四、ACL 与文件系统属性

### 4.1 ACL：突破三组权限的细粒度授权

当需求变成「只允许某个特定服务账户读这份报告，其他人一律无权」时，传统 `u/g/o` 三组不够用，需要用到 POSIX ACL（ext4 默认启用）：

```zsh
cd ~/kali-lab/perm
echo "audit report" > report.txt
getfacl report.txt
setfacl -m u:www-data:r report.txt      # 单独给 www-data 读权限
ls -l report.txt                        # 权限串末尾出现 + 号，表示存在扩展 ACL
getfacl report.txt
setfacl -b report.txt                   # 清空所有扩展 ACL
```

排查「明明用 `setfacl` 给了权限却依然报拒绝」时，重点看 `getfacl` 输出里的 `mask` 行——`mask` 决定扩展 ACL 条目的最高有效权限上限，一旦被常规 `chmod` 压低，即使条目写着 `rwx`，实际生效权限也会被截断。

![image-20261228180355586](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228180355586.png)

### 4.2 chattr 与 lsattr：连 root 都能拦截的属性

`chattr` 设置的是文件系统底层属性，独立于权限位：

```zsh
cd ~/kali-lab/perm
echo "line 1" > lock.log
sudo chattr +a lock.log                 # 仅允许追加，禁止清空、改写或删除
echo "line 2" >> lock.log               # 追加成功
sudo chattr -a lock.log                 # 解除追加限制

sudo chattr +i lock.log                 # 不可变属性：root 也不能改写或删除
lsattr lock.log
sudo chattr -i lock.log                 # 恢复可删状态
```

在应急响应里如果遇到「权限全满、连 root 也删不掉的异常脚本或计划任务」，第一时间用 `lsattr` 查有没有被挂上 `+i` 或 `+a` 属性。

---

## 五、用户、组与 sudoers 规则

### 5.1 账户文件字段与异常核查

三个核心账户文件构成了 Linux 本地认证的基础：

- `/etc/passwd`：7 段冒号分隔，依次为 `用户名:密码占位:UID:GID:描述:主目录:登录Shell`；
- `/etc/shadow`：9 段，第 2 段存放加盐密码哈希（`$y$` 为 yescrypt、`$6$` 为 SHA-512，`!` 或 `*` 表示禁止密码登录），默认仅 `root` 和 `shadow` 组可读；
- `/etc/group`：记录组名、GID 及附加成员列表（用户的主组由 `/etc/passwd` 的 GID 决定，不重复列在这里）。

安全巡检时常用下面几条只读命令快速核查账户基线：

```zsh
awk -F: '$3 == 0 {print $1}' /etc/passwd                        # 检查 UID 为 0 的高权账户（正常应仅 root）
awk -F: '$7 !~ /(nologin|false)$/ {print $1, $7}' /etc/passwd   # 列出允许交互登录的账户
sudo awk -F: '$2 == "" {print $1}' /etc/shadow                  # 排查空密码账户
getent group sudo                                               # 查看拥有 sudo 权限的组成员
```

日常管理用户组时有一个高频易错点：把用户加入新附加组必须写 `sudo usermod -aG 组名 用户名`，漏掉 `-a`（append）会覆盖掉该用户原本所在的所有附加组（包括 `sudo` 组）。

![image-20261228180747615](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228180747615.png)

除了交互用户，系统里还有大量不能登录的服务账户（如 `www-data`、`mysql`、`postgres`），它们的默认 Shell 通常是 `/usr/sbin/nologin` 或 `/bin/false`，目的就是把 Web 或数据库进程限制在最小权限边界内。排查某个服务以什么身份运行、当前谁登录过主机，可以用这组只读命令：

```zsh
getent passwd www-data                          # 查询服务账户配置
systemctl show ssh -p User -p Group             # 查看 systemd 服务的运行身份（留空通常为 root）
who                                             # 当前已登录会话
w                                               # 已登录用户及正在执行的命令
last -n 10                                      # 最近 10 条成功登录记录
sudo lastb -n 10                                # 最近 10 条失败登录记录（读 /var/log/btmp）
```

新建普通用户时，系统会自动把 `/etc/skel/` 里的默认配置文件复制到新用户主目录。如果要在多用户环境统一默认 Shell 配置或 `umask`，调整 `/etc/skel/` 比逐个账户手工改更规范。

### 5.2 su、sudo 与 sudoers 语法

`su` 和 `su -` 的核心差异在于环境切换：不带 `-` 保留原用户的 `PATH` 和 `HOME`，带 `-` 才会完整加载目标用户的登录环境。`sudo` 则默认开启 `env_reset` 并启用固定的 `secure_path`，避免普通用户通过篡改自己的 `PATH` 劫持 root 执行的命令。

`sudo -l` 用于查看当前账户被授权的提权条目，是排查提权面时的核心命令。`sudo` 默认会缓存认证凭证 15 分钟，在多人共享终端或演练机器上离开前，顺手执行 `sudo -k` 可以立即清空缓存凭证，避免后续被顺手提权。

修改授权规则时**必须通过 `visudo` 或在 `/etc/sudoers.d/` 下建独立文件**，不要直接用编辑器硬改 `/etc/sudoers`——语法只要错一个字符，整台机器的 `sudo` 都会拒绝工作。`/etc/sudoers.d/` 下的子文件按字典序加载（常用 `10-ops`、`20-deploy` 这类带前缀序号的命名），文件名不能包含点号 `.` 或以 `~` 结尾，否则会被静默忽略；且文件权限须为 `440`。

查看 `sudo` 默认使用的安全路径与当前 Shell 路径差异：

```zsh
sudo env | grep '^PATH='
echo "PATH=$PATH"
```

如果 `secure_path` 被误改成包含 `.` 或 `/tmp` 这类低权限可写目录，本身就构成严重配置缺陷。

在不碰真实 `/etc/sudoers` 的前提下，可以在 `~/kali-lab/perm` 写一份样例文件用 `visudo -c -f` 验证语法：

```zsh
cat > ~/kali-lab/perm/sudoers.sample <<'EOF'
# 格式：用户/组  主机=(可切换身份) [NOPASSWD:] 命令绝对路径列表
kali ALL=(root) NOPASSWD: /usr/bin/systemctl status ssh ""
%ops ALL=(ALL:ALL) /usr/bin/journalctl -u ssh
EOF

sudo visudo -c -f ~/kali-lab/perm/sudoers.sample
```

返回 `parsed OK` 表示语法合法。上面第一行末尾的空引号 `""` 很关键：`sudo` 对命令参数默认是前缀放行，不加 `""` 往往还能追加额外参数；加上 `""` 则锁死不允许传入任何额外参数。

几种典型的高危 `sudoers` 配置：

| 危险写法 | 风险说明 |
| --- | --- |
| `ALL=(ALL) NOPASSWD: ALL` | 等价于免密完全 root |
| 授权 `vim`、`less`、`find`、`awk`、`python3`、`tar`、`env` | 这些程序支持内部起 Shell 或执行命令，授权即失守 |
| 末尾带通配符 `*`（如 `/usr/bin/cat /var/log/*`） | 可能通过 `../` 路径穿越读取 `/etc/shadow` 等敏感文件 |
| `env_keep+=LD_PRELOAD` | 允许普通用户注入自定义动态链接库以 root 身份加载 |

### 5.3 在 Kali 2026 下查看 sudo 与 SSH 认证日志

新版 Kali 默认使用 `systemd-journald` 记录系统与认证日志，很多镜像默认不再提供传统的 `/var/log/auth.log`。排查 `sudo` 执行记录或 SSH 登录日志时，优先用 `journalctl`：

```zsh
sudo journalctl _COMM=sudo -n 20 --no-pager      # 查看最近 20 条 sudo 调用记录
sudo journalctl -u ssh -n 20 --no-pager          # 查看最近 20 条 SSH 服务日志
```

---

## 六、Linux 本地提权信息收集清单

在本地授权靶场拿到一个普通用户 Shell 后，不要盲目跑脚本，先按顺序把核心权限面手动摸一遍，往往几条命令就能定位突破口：

```zsh
# 1. 确认当前身份、所属组（留意 docker、lxd、adm、disk 等高危组）
id

# 2. 查看当前用户可执行的 sudo 规则
sudo -l

# 3. 枚举 SUID 二进制文件
find / -xdev -perm -4000 -type f 2>/dev/null

# 4. 枚举带 Linux Capabilities 能力位的二进制（重点关注 cap_setuid、cap_dac_override）
getcap -r / 2>/dev/null

# 5. 检查关键账户文件是否错误开放了写权限
ls -l /etc/passwd /etc/shadow /etc/sudoers

# 6. 检查系统定时任务及对应脚本是否对当前用户可写
cat /etc/crontab
ls -la /etc/cron.* /var/spool/cron/crontabs 2>/dev/null

# 7. 检查 PATH 环境变量是否包含当前目录 . 或普通用户可写目录（PATH 劫持排查）
echo "$PATH"
find / -xdev -writable -type d 2>/dev/null | grep -Ev '^/(proc|sys|dev|run)' | head -n 20
```

拿到 `sudo -l`、SUID 或 `getcap` 的清单后，不要靠记忆硬猜哪些二进制具备越权能力，可以直接对照公开的 **GTFOBins**（https://gtfobins.github.io/）按二进制名称和权限类型（Sudo / SUID / Capabilities）检索对应机制与加固依据。

![image-20261228180933063](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228180933063.png)

### 6.1 高危 Capabilities 能力位速查

传统的 SUID 一旦授予就等于把整个 `root` 权限交给程序，Linux 引入 Capabilities（能力位）本意是把超级权限拆成细粒度的单项特权（如仅允许发原始数据包）。但如果分配对象是通用脚本解释器或文件工具，风险同样极高：

| 能力位 | 含义 | 安全评估要点 |
| --- | --- | --- |
| `cap_setuid` | 允许进程切换任意 UID | 赋给 `python3`、`perl`、`node` 等解释器时，等同于完全 root 权限 |
| `cap_dac_override` | 绕过文件读、写、执行权限校验 | 可直接读写 `/etc/shadow`、`/etc/sudoers` 等受保护文件 |
| `cap_dac_read_search` | 绕过文件读权限与目录遍历校验 | 赋给 `tar`、`cat` 等工具时可读取全盘敏感文件 |
| `cap_chown` | 允许修改任意文件属主 | 可将关键系统文件属主改为当前用户进而篡改 |
| `cap_net_raw` | 允许使用原始套接字 | 常用于 `ping` 或抓包工具，本身不等价于提权，但可嗅探本机流量 |

### 6.2 实战排查优先级与加固对照

把排查结果按风险高低排个序，同时对照防御侧的收敛方式，既方便靶场复盘也方便面试回答权限加固问题：

- **`sudo -l` 异常条目**：出现非标准工具、`NOPASSWD` 或通配符路径时优先核查；防御侧应坚持最小授权、写死绝对路径、用空引号 `""` 锁死参数，禁止保留 `LD_PRELOAD`、`LD_LIBRARY_PATH` 等环境变量。
- **冗余 SUID 与能力位**：对比发行版默认基线，凡是人工给 `find`、`vim`、`python3`、`tar` 添加的 SUID 或 `cap_setuid+ep` 都属于高危项；防御侧通过 `chmod u-s` 或 `setcap -r` 及时收回。
- **计划任务与可写脚本**：`root` 定时任务调用了相对路径命令、或指向普通用户可写的脚本目录，就构成典型的任务劫持面；防御侧确保定时脚本及所有父目录仅 `root` 可写，并在 crontab 中写明绝对路径与安全 `PATH`。
- **高危附加组**：若账户属于 `docker`、`lxd` 或 `disk` 组，实质上通常能通过挂载宿主机磁盘或直接读块设备拿到高权限；防御侧应把这类组的成员管控等同于 `root` 级别。

---

## 七、常见权限报错排查顺序

遇到莫名其妙的权限报错时，按从外到内的顺序逐层排除，比盲试 `chmod 777` 稳得多：

1. **查路径上每一级目录的 `x` 权限**：`namei -l ~/kali-lab/perm/web/index.php`，一次把整条路径每一段的属主和权限列清楚；
2. **查是否命中 ACL 或 `chattr`**：用 `getfacl` 看 `mask`，用 `lsattr` 看有没有 `i`/`a` 属性；
3. **查文件系统挂载选项**：`mount | grep -E ' /tmp | /dev/shm '` 看是否挂载了 `noexec`（禁止直接执行二进制）或 `ro`（只读）；
4. **查 `sudo: command not found`**：这通常是 `sudo` 的 `secure_path` 不包含自己手工安装的目录（如 `~/.local/bin`），改写绝对路径即可；
5. **查脚本报 `bad interpreter`**：往往不是缺执行位，而是脚本带了 Windows 的 CRLF 换行符，用 `file` 确认后转成 Unix 格式。

练完本篇示例后清理临时目录：

```zsh
rm -rf ~/kali-lab/perm
```

---

## 写在最后

Linux 权限体系的底层逻辑并不复杂，把「十位权限串 + 目录 `r/w/x` 差异 + SUID/Capabilities + `sudoers` 规则」四块拼在一起，日常排障和靶场提权信息收集基本都能串成闭环。动手查一台靶机时，按 `id` → `sudo -l` → SUID → `getcap` → 定时任务与可写文件这条顺序走下来，既不容易漏点，也能反过来帮自己理解生产环境里该怎么收敛最小权限。下一篇转向进程、服务管理与定时任务。


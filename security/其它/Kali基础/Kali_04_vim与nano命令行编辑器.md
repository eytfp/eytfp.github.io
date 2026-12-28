# Kali Linux 命令行编辑器实战：vim 与 nano 常用操作

远程连上一台机器，改两行配置，结果终端里只有 `vi` 和 `nano` 可用，这是靶场和服务器运维里的常态。`nano` 零门槛、看底部提示就能上手，`vim` 模式多但批量改写效率高，两者按场景选比硬争优劣实在得多。这篇结合 Kali Linux 2026（默认 zsh）的实际环境，把两个编辑器的核心改法、配置要点和网安高频编辑动作理一遍。

全文需要写文件的示例统一放在 `~/tmp` 下（兼容 `kali` 与 `root` 账户，改坏了重跑建档命令即可，不碰系统真实配置），需要提权的命令统一加 `sudo`（在 `root` 下带 `sudo` 同样可以直接执行）。

---

## 一、建立最小练习环境

先建好 `~/tmp` 和五个贯穿全文的样本文件，数量不多，但足够覆盖配置修改、跳转、块注释和宏录制：

```zsh
mkdir -p ~/tmp && cd ~/tmp
pwd
```

```zsh
# demo.conf：8 行，含注释、空行、TODO、引号值和路径
cat > demo.conf <<'EOF'
# demo config
ServerName old.example.com
ServerAdmin "admin@example.com"
DocumentRoot /var/www/old
Listen 80
# TODO: 换域名
Port 8080

EOF

# sshd_demo.conf：6 行，模拟 sshd_config
cat > sshd_demo.conf <<'EOF'
#Port 22
#PermitRootLogin prohibit-password
PermitRootLogin yes
PasswordAuthentication yes
X11Forwarding yes
#MaxAuthTries 6
EOF

# script.sh：53 行，带 Shebang、注释与空行
printf '#!/bin/bash\n\n# demo script\n' > script.sh
for i in $(seq 1 50); do printf 'echo "step %d"\n' "$i"; done >> script.sh

# big.log：200 行，练习行号跳转与块选择批量注释
for i in $(seq 1 200); do printf '10.0.0.%d GET /item/%d 200\n' $((i % 20 + 1)) "$i"; done > big.log

# block.conf：20 行，练习宏录制
for i in $(seq 1 20); do printf 'key%d=value%d\n' "$i" "$i"; done > block.conf
```

核对行数：

```zsh
ls -l
wc -l demo.conf sshd_demo.conf script.sh big.log block.conf
```

![image-20261228143010976](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228143010976.png)

五个文件行数分别为 `8`、`6`、`53`、`200`、`20` 即准备完成。后面个别小节用到的短文件（如 CRLF 脚本或主机清单）会在当节用 1-2 行现建现练。

---

## 二、先看系统里装的是哪个版本

Kali 默认带了 `vim` 和 `nano`，`vi` 通常是指向完整版 `vim` 的符号链接：

```zsh
which vi vim nano
readlink -f "$(which vi)"
vim --version | head -n 3
```

![image-20261228144940429](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228144940429.png)

如果在其他精简靶机上看到 `Small version` 或 `vim.tiny`，说明语法高亮、可视块等功能会被裁剪，需要时在自有环境可执行 `sudo apt install -y vim` 补齐。

`sudo visudo`、`crontab -e`、`git commit` 调用哪个编辑器，由 `$EDITOR` 和系统备选项决定：

```zsh
echo "$EDITOR"
sudo update-alternatives --config editor
```

想在 Kali 2026 的默认 `zsh` 里固定个人习惯，把下面任选一行写入 `~/.zshrc` 并重载即可：

```zsh
echo 'export EDITOR=vim' >> ~/.zshrc     # 习惯 nano 则改成 export EDITOR=nano
source ~/.zshrc
```

初次接触 `vim` 时，终端里自带的交互教程 `vimtutor` 跟着敲一遍大约半小时，比死背按键表有效得多。

---

## 三、nano：十分钟改完常规配置

改动只有零星几处时，直接用 `nano` 最省心：

```zsh
nano demo.conf          # 打开配置
nano +120 big.log       # 直接定位到第 120 行
nano -w script.sh       # 关闭自动折行，避免长命令被硬切行
nano -v demo.conf       # 只读查看，防止误改
```

底部快捷键记号很统一：`^` 表示 `Ctrl`，`M-` 表示 `Alt`（终端不支持 Alt 时先按 `Esc` 再按字母）。

### 3.1 高频按键速查

| 按键 | 作用 |
| --- | --- |
| `^O` | 写入保存（回车确认文件名，改名即另存为） |
| `^X` | 退出，有改动时会询问 `Y/N` |
| `^W` / `M-W` | 搜索 / 跳到下一处匹配 |
| `^\` | 查找并替换（提示 `Y` 替换、`N` 跳过、`A` 全部替换） |
| `^K` / `^U` | 剪切当前行 / 粘贴 |
| `M-6` | 复制当前行 |
| `M-U` / `M-E` | 撤销 / 重做 |
| `^_` | 跳到指定行号 |
| `^A` / `^E` | 行首 / 行尾 |

注意终端里的 `Ctrl+S` 不是保存，而是流控暂停，按下去屏幕会像卡死一样不再刷新，按 `Ctrl+Q` 即可解除。这个特性在 `nano`、`vim` 和 `less` 中都存在。

### 3.2 Kali 2026 下的 ~/.nanorc 配置

在 Kali 2026（GNU nano 8.x）下配置 `~/.nanorc` 时需要注意：**早期旧版教程里常用的部分滚动选项在 GNU nano 5.7+ 已经移除并转为默认行为**，照抄旧配置会导致 nano 启动报错。直接使用当前版本合法的精简配置即可：

```zsh
cat > ~/.nanorc <<'EOF'
set linenumbers
set autoindent
set tabsize 4
set tabstospaces
set mouse
set historylog
include "/usr/share/nano/*.nanorc"
EOF
```

- `linenumbers` 显示行号，对照服务报错行很直观；
- `tabsize 4` 配合 `tabstospaces` 把 Tab 转为 4 个空格，写 Python 或 YAML 少踩缩进问题；
- `historylog` 保留搜索历史，下次 `^W` 后按上箭头可直接复用上次关键字；
- 如果 `~/.nanorc` 写错导致启动报错，用 `nano -I ~/.nanorc` 跳过配置打开修正。

### 3.3 标准改配置流程：先备份，再校验

拿 `sshd_demo.conf` 走一遍规范流程，先保留原权限备份，再编辑：

```zsh
cd ~/tmp
cp -a sshd_demo.conf sshd_demo.conf.bak
nano sshd_demo.conf
```

按 `^W` 搜 `PermitRootLogin`，把 `yes` 改为 `no`，`^O` 保存、`^X` 退出。改完后用 `-t` 做语法校验（`-f` 指定测试文件，不触碰真实配置）：

```zsh
sudo sshd -t -f ~/tmp/sshd_demo.conf
```

如果提示 `Missing privilege separation directory: /run/sshd`，不是配置写错，先执行 `sudo mkdir -p /run/sshd` 再校验一次即可。真实环境改 `/etc/ssh/sshd_config` 时，同样务必先 `sudo sshd -t` 无报错后再执行 `sudo systemctl restart ssh`，否则写错一行重启后可能直接丢掉远程连接。

---

## 四、vim 核心操作：模式、跳转与文本对象

`vim` 初学时「敲字符没反应」，几乎全是因为没分清模式：

| 模式 | 进入方式 | 主要用途 |
| --- | --- | --- |
| 普通模式 | 启动默认进入，任何模式按 `Esc`（或 `Ctrl-[`）返回 | 移动、删除、复制、撤销、重复 |
| 插入模式 | `i`/`a`（光标前/后）、`I`/`A`（行首/行尾）、`o`/`O`（下/上方新开行） | 输入正文 |
| 命令模式 | 普通模式按 `:` | 保存、退出、全局替换、分屏、设置选项 |
| 可视模式 | `v`（字符）、`V`（行）、`Ctrl-v`（矩形块） | 选中区域后批量操作 |

### 4.1 移动与编辑高频组合

不用一次记几十个快捷键，先把最常用的十几个练顺就够覆盖日常绝大多数编辑：

| 类别 | 按键 | 作用 |
| --- | --- | --- |
| 移动 | `h` `j` `k` `l` / `w` `b` | 左下上右 / 下一个词首、上一个词首 |
| 定位 | `0` / `^` / `$` / `gg` / `G` / `:42` | 行首 / 首个非空字符 / 行尾 / 文件头 / 文件尾 / 第 42 行 |
| 跳转 | `%` / `Ctrl-o` / `Ctrl-i` | 括号配对跳转 / 返回上一跳转点 / 前进 |
| 编辑 | `dd` / `yy` / `p` / `x` / `r` | 删整行 / 复制整行 / 粘贴 / 删单字符 / 替换单字符 |
| 撤销与重复 | `u` / `Ctrl-r` / `.` | 撤销 / 重做 / 重复上一次修改 |

命令前加数字可重复执行，例如 `3dd` 删三行、`5j` 向下跳五行。`.` 是提速关键：改完一处后跳到下一处直接按 `.` 复放即可。

### 4.2 文本对象：精准改配置值

`vim` 的动词（`d` 删、`c` 改、`y` 复制）配合文本对象（`i` 内部、`a` 含边界）能把修改边界卡得很死：

```text
ciw     修改光标所在的整个单词
ci"     清空双引号内的内容并进入插入模式，保留引号本身
di(     删除小括号里的内容
yi}     复制大括号内的整块内容
```

改配置文件里的字符串值时，`ci"` 比退格键稳得多。打开 `vim ~/tmp/demo.conf`，把光标移到 `ServerAdmin "admin@example.com"` 的引号中间，按 `ci"` 后引号内的原值会立刻清空并切到插入模式，直接输入新邮箱即可，不会误删引号导致配置语法错误：

![image-20261228152921059](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228152921059.png)

![image-20261228153035077](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228153035077.png)

---

## 五、搜索、替换与批量编辑

### 5.1 搜索与替换

普通模式下 `/关键词` 向下搜、`?关键词` 向上搜，`n`/`N` 切下一个/上一个；光标停在某个变量名上按 `*` 会直接向后搜索该词，`:noh` 取消高亮。

命令模式替换语法为 `:[范围]s/旧/新/标志`：

```vim
:%s/old/new/g                       " 全文替换
:%s/old/new/gc                      " 全文替换且逐处确认
:1,20s/old/new/g                    " 仅替换第 1 到 20 行
:%s#/var/www/old#/var/www/new#g     " 路径含斜杠时换 # 作分隔符，免转义
```

按条件批量删行比手工 `dd` 快得多（以 `demo.conf` 和 `script.sh` 为例）：

```vim
:g/^$/d             " 删除全部空行
:g/TODO/d           " 删除含 TODO 的行
:v/Server/d         " 仅保留含 Server 的行，其余删除
```

需要调换两列顺序时可以用分组 `\(...\)` 与 `\1`、`\2`。在 `~/tmp` 现建一个两行主机清单试一下：

```zsh
printf '10.10.10.11 web01\n10.10.10.12 db01\n' > ~/tmp/hosts.txt
```

用 `vim ~/tmp/hosts.txt` 打开后执行：

```vim
:%s/^\([0-9.]\+\) \(\S\+\)/\2 \1/
```

两行会直接变成 `web01 10.10.10.11` 与 `db01 10.10.10.12`。

### 5.2 块选择：批量注释一百行

面对 `~/tmp/big.log` 的 200 行记录，要把前 100 行统一加上 `#` 注释，用可视块模式只需几下按键。先 `vim ~/tmp/big.log` 打开，按顺序执行：

1. `gg`：确保光标停在第 1 行第 1 列；
2. `Ctrl-v`：进入块选择，左下角出现 `-- VISUAL BLOCK --`；
3. `99j`：向下选 99 行，加上第 1 行共框住第 1 到 100 行；
4. `Shift+i`（大写 `I`）：进入块首插入状态。**此时只有第 1 行显示你敲的内容，其余 99 行暂不变化，属于正常现象**；
5. 输入 `# `；
6. 按 `Esc` 稍等一秒，剩下 99 行的 `# ` 会同时补齐。

保存退出后回到终端核对边界：

```zsh
grep -c '^#' ~/tmp/big.log          # 预期为 100
sed -n '99,102p' ~/tmp/big.log      # 第 100 行带 #，第 101 行不带
```

三个高频失误点：按完 `Esc` 没等一秒以为失败、误按了小写 `i`（只改当前行）、在外部终端而非 vim 内按了 `Ctrl-v`。

### 5.3 宏录制与 :normal 批量执行

当每行要做多个动作时，用宏比多次替换更直观。打开 `vim ~/tmp/block.conf`（共 20 行 `key=value`），给每行前面加 `# ` 并在末尾加 `;`：

1. 光标停在第 1 行第 1 列，按 `qa` 开始录到寄存器 `a`；
2. 按 `I# ` 后按 `Esc`（行首加注释）；
3. 按 `A;` 后按 `Esc`（行尾加分号）；
4. 按 `j` 下移一行，再按 `q` 结束录制；
5. 输入 `19@a`，剩余 19 行一次性完成。

若只需在指定范围重复同一串普通模式命令，`:normal` 甚至不用录宏，例如在 `script.sh` 中对前 50 行批量加注释：

```vim
:1,50normal I# 
```

---

## 六、分屏对照、保存权限与网安高频排障

### 6.1 分屏对照改配置

改关键配置前先备份，再在 `vim` 里垂直分屏左右对照：

```zsh
cp -a ~/tmp/sshd_demo.conf ~/tmp/sshd_demo.conf.bak
vim ~/tmp/sshd_demo.conf
```

在 vim 里输入 `:vs ~/tmp/sshd_demo.conf.bak` 即可左右并排查看，常用窗口键：`Ctrl-w` 加 `h`/`l` 切窗口、`Ctrl-w =` 等宽、`:q` 关当前窗口。

### 6.2 忘记加 sudo 时直接写回

以普通用户身份打开 `/etc/...` 这类只读文件、改了半天才发现 `:w` 报错 `E45: 'readonly' option is set`，不必放弃修改重来，直接把缓冲区交给 `sudo tee`：

```vim
:w !sudo tee %
```

`%` 代表当前文件路径。输入密码写回后，vim 会提示文件已被外部修改，按 `L` 重新加载，再 `:q` 退出即可。

### 6.3 清理 Windows 脚本的 CRLF（^M）换行

从 Windows 拷贝或下载的 Shell 脚本常带 `\r\n` 换行符，在 Linux 上执行会报 `bad interpreter: /bin/bash^M`。在 `~/tmp` 现建一个复现样本：

```zsh
printf '#!/bin/bash\r\necho hello\r\n' > ~/tmp/crlf.sh
chmod +x ~/tmp/crlf.sh
~/tmp/crlf.sh
```

![image-20261228170655404](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261228170655404.png)

用 `vim ~/tmp/crlf.sh` 打开后查看并转换格式：

```vim
:set ff?        " 显示 fileformat=dos
:set ff=unix    " 转为 Unix 换行
:wq
```

退出后再执行 `~/tmp/crlf.sh` 和 `file ~/tmp/crlf.sh`，脚本正常输出 `hello`，且 `file` 不再提示 `with CRLF line terminators`。

### 6.4 粘贴防缩进错乱与 .swp 交换文件

- **粘贴大段脚本/EXP 缩进越贴越歪**：这是因为 `autoindent` 在逐行累加缩进。粘贴前输入 `:set paste`，粘完后切回 `:set nopaste`。
- **异常断连后打开提示 swap 文件**：终端强退会留下隐藏的 `.文件名.swp`。先用 `ps aux | grep vim` 确认没有其他活跃编辑会话，需要恢复内容用 `vim -r 文件名`，确认不需要则删掉对应 `.swp` 文件。

### 6.5 一份顺手的 ~/.vimrc 精简配置

```vim
set number              " 显示绝对行号
set relativenumber      " 相对行号，方便配合 5j、10k 跳转
set tabstop=4
set shiftwidth=4
set expandtab           " Tab 转空格
set autoindent
set hlsearch            " 搜索高亮
set incsearch           " 输入时实时定位匹配
set ignorecase          " 默认忽略大小写
set smartcase           " 搜索词含大写字母时精确匹配
set mouse=a
set encoding=utf-8
set scrolloff=5
syntax on
```

想排查某项设置是否生效、被哪个配置文件覆盖，在 vim 里敲 `:verbose set tabstop?` 即可看到来源文件；若 `~/.vimrc` 写错，用 `vim -u NONE` 跳过所有配置启动排查。

---

## 七、常见问题速查

| 现象 | 常见原因 | 处理方式 |
| --- | --- | --- |
| 按字母没反应或页面乱跳 | 处于普通模式 | 按 `i`/`a` 进插入模式，误改后按 `Esc` 再 `u` 撤销 |
| 终端假死、敲键盘无输出 | 误按 `Ctrl+S` 触发流控 | 按 `Ctrl+Q` 解除暂停 |
| `:q` 报 E37 | 缓冲区有未保存改动 | `:wq` 保存退出，或 `:q!` 放弃改动退出 |
| 保存提示只读 | 打开时忘了加 `sudo` | `:w !sudo tee %` |
| 粘贴代码缩进台阶状错乱 | 自动缩进干预 | 粘贴前 `:set paste`，完成后 `:set nopaste` |
| nano 启动报未知配置项错误 | 沿用了旧版已废弃的 `.nanorc` 选项 | 用 `nano -I ~/.nanorc` 跳过配置打开，删掉报错行即可 |

练完后按需清理本次临时文件：

```zsh
rm -f ~/tmp/hosts.txt ~/tmp/crlf.sh ~/tmp/sshd_demo.conf.bak
```

---

## 写在最后

把两个编辑器放在一起练过一遍后，分工其实很清晰：零星改几行配置直接开 `nano`，涉及批量注释、多行替换、改引号值或分屏对照时切到 `vim`。日常写靶场笔记和改脚本时，刻意把 `ci"`、`:%s###g`、`Ctrl-v` 块注释和 `:w !sudo tee %` 多用几次，手感很快就会稳下来。下一篇会拆解 Linux 的权限位、`sudoers` 规则以及本地提权排查清单。


# Kali Linux 文件与目录操作命令详解：查看、增删、复制与定位

渗透测试里绝大多数操作最终都落到文件上：改配置、放脚本、找字典、翻日志、清理现场。这些动作看着简单，真正出错的地方却集中在几处——删错目录、覆盖了原文件、`find` 语法写反、通配符没匹配到隐藏文件。这篇把文件与目录的常用命令按操作顺序过一遍，每个都给能直接跑的例子，最后单独整理误操作。

---

## 一、先确认位置：pwd、ls、cd

### 1.1 pwd 与两种路径视角

`pwd` 打印当前工作目录。它有一个容易被忽略的细节：默认输出的是逻辑路径，可能包含符号链接；加 `-P` 才解析成物理路径。

```bash
cd /usr/bin
pwd            # /usr/bin（逻辑路径）
pwd -P         # /usr/bin 物理路径，若 /usr/bin 是链接则会显示真实位置
```

脚本里需要真实路径时用 `pwd -P`，否则 `cd ..` 的行为可能和预期不同——在逻辑路径下，`..` 回到的是链接所在目录的上级，而不是实体目录的上级。这个差别在 `cd` 进入软链接目录后执行 `cd ..` 时最明显。

### 1.2 ls：参数组合与输出解读

```bash
ls                    # 当前目录，按名称排序
ls /etc               # 指定目录
ls -l                 # 长格式
ls -a                 # 含隐藏文件，包含 . 和 ..
ls -A                 # 含隐藏文件，但不含 . 和 ..
ls -lh                # 大小用 K/M/G 显示
ls -lS                # 按大小排序，大的在前
ls -lt                # 按修改时间排序，新的在前
ls -ltr               # 时间正序，最新的在最后一行
ls -lR                # 递归列出
ls -ld /etc           # 只显示目录本身，不展开内容
ls -li                # 显示 inode 号
ls -l --time-style=long-iso   # 时间格式固定，便于比对
ls -1                 # 一行一个，适合管道
```

![image-20261209205056982](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261209205056982.png)

`ls -l` 的一行拆开看：

```text
-rwxr-xr-x 1 root root 1.4M 12月  5 21:10 nmap
```

第一列十个字符：第一位是文件类型（`-` 普通文件、`d` 目录、`l` 链接、`c` 字符设备、`b` 块设备、`s` socket、`p` 命名管道），后九位每三位一组，对应所有者、所属组、其他人的读 `r`、写 `w`、执行 `x`。第二列是硬链接数，接着是所有者、所属组、字节大小、修改时间、文件名。

`ls -li` 里的 inode 号是判断"两个路径是不是同一个文件"的可靠依据。硬链接的两个文件名 inode 相同，软链接的 inode 不同：

```bash
ls -li /bin/ls /usr/bin/ls
```

两行 inode 一样，说明经过 usrmerge 后它们指向同一个文件。

`ls` 默认不给目录加区分标记，`-F` 会给目录加 `/`、给可执行文件加 `*`、给链接加 `@`，快速浏览时很实用：

```bash
ls -F /usr/share/wordlists/
```

![image-20261209205152535](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261209205152535.png)

### 1.3 cd 与目录栈

```bash
cd /var/log        # 绝对路径
cd ../apache2      # 相对路径
cd                 # 回主目录
cd ~/labs          # 展开为 /home/kali/labs
cd -               # 回上一个目录，并打印路径
cd ..              # 上一级
```

`cd -` 在两个目录之间来回切换时省事，它依赖 `OLDPWD` 变量。需要更长的历史时用目录栈：

```bash
pushd /etc/ssh     # 进入并把当前目录压栈
pushd /var/log
dirs -v            # 查看栈
popd               # 弹出，回到上一个
```

`CDPATH` 可以让 `cd` 在多个固定根目录下查找子目录，适合把常用项目集中管理：

```bash
export CDPATH=~/labs:/opt
cd target01        # 会依次在 ~/labs、/opt 下找 target01
```

副作用是 `cd` 的输出会变多，脚本里依赖 `cd` 静默执行的逻辑可能被打断，所以 `CDPATH` 只建议交互式使用。

---

## 二、创建：mkdir 与 touch

```bash
mkdir test                      # 建单层目录
mkdir -p /tmp/a/b/c             # 递归创建，已存在不报错
mkdir -p ~/labs/target01/{scan,logs,exploit}   # 花括号展开，一次建三个
mkdir -m 700 private            # 建的同时指定权限
mkdir -v dir1 dir2              # 显示创建过程
```

花括号展开由当前 Shell（zsh 或 bash）完成，会在命令执行前展开成三个独立参数，比循环写 `mkdir` 简洁。注意它和通配符不是一回事：`{}` 里面的内容不要求已存在。

`touch` 有两个用途，创建空文件和更新时间戳：

```bash
touch note.txt                       # 不存在则创建，存在则更新三个时间
touch -a note.txt                    # 只更新访问时间
touch -m note.txt                    # 只更新修改时间
touch -d "2026-12-01 09:00" note.txt # 指定时间
touch -t 202612010900 note.txt       # 紧凑格式
touch -r ref.txt note.txt            # 与参考文件时间一致
```

`touch -r` 在伪造文件时间时会用到，取证时也应该知道它可以被这样改，所以单看 mtime 不足以证明文件真实改动时间。

---

## 三、删除：rm 与 rmdir

```bash
rmdir empty_dir          # 只能删空目录
rm file.txt              # 删文件
rm -i file.txt           # 删前确认
rm -f file.txt           # 强制，不存在的文件也不报错
rm -r dir/               # 递归删除
rm -rf dir/              # 递归且强制
rm -v file.txt           # 显示删了什么
```

`rm` 不进回收站，删除即释放目录项。常规文件系统上用 `extundelete`、`testdisk` 还有机会恢复，但成功率取决于后续写入量，正确做法是删之前确认。

三条需要额外注意的写法：

第一，变量为空。`rm -rf "$DIR"/*` 在 `DIR` 为空时会变成 `rm -rf /*`。防护办法是脚本开头加 `set -u`，让未定义变量直接报错；或者在删除前判断：

```bash
set -u
: "${DIR:?DIR 未设置}"
rm -rf -- "$DIR"/*
```

第二，路径写错。多敲一个空格就变成删另一个目录，所以执行前习惯性 `ls` 一下目标，或用 `echo rm -rf 目标` 先看展开结果。

第三，通配符匹配过头。`rm *.log` 只删当前目录，`rm -r *` 会连隐藏文件之外的所有内容一起删。确实要清空目录时，用 `find` 加条件比通配符可控。

删除大量小文件时，`rm -rf` 可能报 `Argument list too long`，改用：

```bash
find /tmp/cache -type f -delete
```

---

## 四、复制与移动：cp 与 mv

### 4.1 cp

```bash
cp file.txt /tmp/               # 拷到目录，同名
cp file.txt backup.txt          # 拷贝并改名
cp -r dir/ /tmp/                # 递归复制目录
cp -a dir/ /tmp/                # 归档模式：递归并保留权限、时间、链接
cp -p file.txt /tmp/            # 保留权限与时间戳
cp -i file.txt /tmp/            # 覆盖前询问
cp -n file.txt /tmp/            # 不覆盖已存在文件
cp -u file.txt /tmp/            # 仅当源更新时才覆盖
cp -v file.txt /tmp/            # 显示过程
cp --parents src/a/b.txt /tmp/  # 连目录结构一起复制
```

备份配置文件时用 `-a`，它能保住所有者和权限。用 `-r` 复制出来的文件，属主会变成执行者，`/etc` 下某些配置因此会失效：

```bash
sudo cp -a /etc/ssh/sshd_config /etc/ssh/sshd_config.bak
```

更短的写法用花括号展开：

```bash
sudo cp -a /etc/ssh/sshd_config{,.bak}
```

`{,.bak}` 会展开成两个参数：原路径和加了后缀的路径，等于原地备份一份。

复制目录时源路径结尾有没有 `/` 会影响结果，这个差异值得记牢：

```bash
cp -r src /tmp/     # 结果是 /tmp/src
cp -r src/ /tmp/    # 同样得到 /tmp/src，内容一致
```

GNU `cp` 在这两种写法下结果相同，真正的差异出现在 `rsync` 里，后面讲传输时会再提。

### 4.2 mv

```bash
mv file.txt /tmp/          # 移动
mv old.txt new.txt         # 重命名
mv -i file.txt /tmp/       # 覆盖前询问
mv -n file.txt /tmp/       # 不覆盖
mv -v dir/ /opt/           # 显示过程
```

同一文件系统内，`mv` 只改目录项，inode 不变，速度极快；跨文件系统时，实际是"复制 + 删除"，inode 会变，大文件会明显变慢。判断两个路径是否同一分区：

```bash
df /home /tmp
```

两行的 `Filesystem` 相同就是同一分区。

`mv` 默认静默覆盖同名文件，而且不提示。交互式使用时可以在 `~/.zshrc`（bash 环境为 `~/.bashrc`）里给常用的危险命令加保护：

```bash
alias cp='cp -i'
alias mv='mv -i'
alias rm='rm -i'
```

代价是批量操作时会被问很多次，所以别名只适合交互，脚本里要显式加 `-f`。

---

## 五、链接：ln 的两种形态

```bash
ln target hard_link        # 硬链接
ln -s /opt/tools/run.sh ~/bin/run   # 符号链接
ln -sfn /opt/app/v2 /opt/app/current # 强制更新指向目录的软链接
```

硬链接和符号链接的差别，用 `ls -li` 和 `stat` 就能看清：

```bash
echo hello > a.txt
ln a.txt b.txt
ln -s a.txt c.txt
ls -li a.txt b.txt c.txt
```

`a.txt` 和 `b.txt` 的 inode 相同、链接计数为 2，内容是同一份数据；`c.txt` 是独立 inode，内容是字符串 `a.txt`。删掉 `a.txt`，`b.txt` 仍能读到内容，`c.txt` 变成断链。

几条限制：硬链接不能跨文件系统，不能指向目录（`.` 和 `..` 除外）；符号链接可以跨分区、可以指向目录，但目标被删后会失效。相对路径的软链接是相对链接所在目录解析的，移动链接位置容易断，所以跨目录引用优先写绝对路径。

`ln -sfn` 的三个参数各有作用：`-s` 建软链，`-f` 覆盖已存在链接，`-n` 在目标是目录链接时把它当文件处理而不是进去建链接。更新"当前版本"这类指向目录的链接时，少一个 `-n` 就会在目标目录里面建出一个同名链接。

---

## 六、看清一个文件：file、stat、du

文件后缀在 Linux 里只是名字的一部分，判断类型要看内容：

```bash
file /usr/bin/nmap
file -i shell.php           # 输出 MIME 类型
file *                      # 批量判断
```

`file -i` 在判断一个无后缀文件到底是图片、压缩包还是脚本时有用，做上传漏洞验证时经常需要确认服务端把文件当成了什么类型。

`stat` 给出三个时间戳，取证和排查都依赖它们：

```bash
stat note.txt
```

| 字段 | 含义 | 什么时候变 |
| --- | --- | --- |
| `Access` | 最后访问 | 读文件内容 |
| `Modify` | 最后修改 | 写文件内容 |
| `Change` | 元数据变更 | 改权限、属主、改名、写内容 |

![image-20261209205526240](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261209205526240.png)

注意没有"创建时间"，Linux 传统上不保存。`Change` 常被误认为创建时间，实际上改一次权限它就会更新。

`du` 统计目录实际占用，和 `df` 的视角不同：

```bash
du -sh /var/log
du -h --max-depth=1 /home | sort -h
du -ah /tmp | sort -h | tail
```

`du -sh` 遇到硬链接会去重，`du -l` 则按每个链接分别计数。`df` 显示的是文件系统层面剩余空间，两者对不上时先查被删除但仍被进程占用的文件，用 `lsof +L1`。

路径处理还有两个小工具，脚本里常用：

```bash
basename /opt/tools/run.sh     # run.sh
dirname /opt/tools/run.sh      # /opt/tools
basename /opt/tools/run.sh .sh # run
```

---

![image-20261209205618871](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261209205618871.png)

## 七、目录树：tree

```bash
tree                       # 树形展示
tree -L 2                  # 只展开两层
tree -d                    # 只看目录
tree -a                    # 含隐藏文件
tree -h                    # 显示大小
tree -I "node_modules|.git"  # 排除指定模式
tree -f                    # 显示完整路径
```

`tree` 默认可能没装，`sudo apt install tree` 即可。浏览一个陌生 Web 源码目录时，`tree -L 2 -d` 能快速看清结构，比反复 `cd` 高效。

---

## 八、定位文件：find

`find` 是这批命令里语法最复杂、也最值得花时间的一个。它的结构是：

```text
find [起始路径] [条件表达式] [动作]
```

条件之间默认是"与"，`-o` 表示"或"，`!` 或 `-not` 表示"非"。多个条件按从左到右求值，写反顺序会导致结果不符预期。

### 8.1 按名称与路径

```bash
find /etc -name "*.conf"                 # 精确匹配，区分大小写
find /etc -iname "*.conf"                # 忽略大小写
find / -name "flag*" -type f 2>/dev/null # 只要普通文件，丢弃报错
find /var/www -path "*/uploads/*"        # 按完整路径匹配
find /home -regex ".*\.(sh|py)$"         # 正则匹配整条路径
find . -maxdepth 2 -name "*.md"          # 限制深度
find . -mindepth 2 -name "*.md"          # 跳过当前层
```

`-name` 只匹配文件名，`-path` 匹配从起始路径开始的整条路径，用通配符时别忘了前后的 `*`。`-regex` 默认匹配整条路径，不是只匹配文件名，这是最容易写错的一处。

![image-20261209205902089](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261209205902089.png)

### 8.2 按类型、大小、时间

```bash
find / -type f            # 普通文件
find / -type d            # 目录
find / -type l            # 符号链接
find /tmp -size +100M     # 大于 100MB
find /tmp -size -1k       # 小于 1KB
find /tmp -size 512c      # 正好 512 字节
find /var/log -mtime -1   # 一天内修改过
find /var/log -mtime +30  # 30 天以前修改
find /var/log -mmin -30   # 30 分钟内修改
find / -newermt "2026-12-01" ! -newermt "2026-12-08"   # 指定区间
find / -newer /etc/passwd # 比参考文件更新
```

`-size` 的单位：`c` 字节、`k`、`M`、`G`，不带单位时按 512 字节块计算。`-mtime` 的数字是"天"，`-mmin` 是"分钟"，加减号表示方向，`-mtime -7` 是七天以内，`-mtime +7` 是七天以前，`-mtime 7` 是正好第七天，这个精确匹配基本用不上。

### 8.3 按权限与属主

```bash
find / -perm -4000 -type f 2>/dev/null    # SUID
find / -perm -2000 -type f 2>/dev/null    # SGID
find / -perm -0002 -type f 2>/dev/null    # 其他人可写
find /home -user kali                     # 属主
find / -group www-data -type d            # 属组
find / -nouser -o -nogroup 2>/dev/null    # 无主文件
```

`-perm` 前面的 `-` 表示"包含这些位即可"，不带减号是"权限完全等于"。查 SUID 时用 `-4000`，查"权限正好是 4000"几乎没意义。

`-nouser` 和 `-nogroup` 用于找出已删除账户留下的文件，清理系统或做取证检查时会用到。多个条件用 `-o` 时，`2>/dev/null` 要放在整个表达式之后，否则只对前半段生效。

### 8.4 对结果执行动作

```bash
find /tmp -name "*.log" -delete
find /home -name "*.sh" -exec ls -l {} \;
find /home -name "*.sh" -exec chmod +x {} +
find /etc -type f -print0 2>/dev/null | xargs -0 grep -l "kali" 2>/dev/null | head
```

`-exec` 结尾的 `\;` 表示每个结果执行一次，`+` 表示把结果攒起来一次执行，后者在结果很多时明显更快。`{}` 是占位符，表示当前文件路径。

`-delete` 隐含 `-depth`，会先处理子目录再处理父目录，不能和 `-prune` 一起用。执行前先去掉 `-delete` 跑一遍，确认列表没错再加，这是最省事的防护。

文件名可能含空格和换行，用 `-print0` 配合 `xargs -0` 才不会切错：

```bash
find /tmp/test_clean -type f -print0 | xargs -0 rm -f
```

### 8.5 几个常用组合

```bash
# 最近两天被改过的 Web 文件，排查 webshell
find /var/www -type f -mtime -2 -ls

# 全盘找 SUID，提权检查第一步
find / -xdev -perm -4000 -type f -ls 2>/dev/null

# 找大文件占空间
find / -xdev -type f -size +500M -ls 2>/dev/null

# 找所有人可写的目录
find / -xdev -type d -perm -0002 ! -perm -1000 2>/dev/null
```

`-xdev` 表示不跨文件系统，检查根分区时能避开 `/proc`、`/sys` 和挂载进来的其他磁盘。

![image-20261209210258280](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261209210258280.png)

### 8.6 排除目录：-prune

在源码目录或系统目录里搜索，最耗时的是进 `.git`、`node_modules`、`/proc` 这类不该看的地方。`-prune` 用来跳过整棵子树：

```bash
find /var/www -name ".git" -prune -o -type f -name "*.php" -print
```

这条命令的读法是：遇到 `.git` 就剪掉并返回真，`-o` 之后的 `-type f -name "*.php" -print` 才会对剩下的路径生效。末尾的 `-print` 不能省，因为前面的 `-prune` 已经消耗掉默认输出。

多个排除项写成括号表达式，括号在 shell 里有特殊含义，必须转义：

```bash
find /var/www -type d \( -name ".git" -o -name "node_modules" -o -name "vendor" \) -prune \
  -o -type f -name "*.conf" -print
```

`-prune` 只对目录有效，且必须在遍历到该目录之前命中。把它写在 `-name` 之后、其他条件之前，是这类命令能正常工作的前提。

### 8.7 执行前先看列表

涉及删除或修改权限的 `find`，建议分两步。第一步只打印：

```bash
find /var/www -type f -name "*.php" -mtime -3 -print
```

确认列表里没有不该动的文件，再把 `-print` 换成 `-delete`，或者补上 `-exec`。多花十秒，能避免一次不可逆的误操作。

---

## 九、快速索引：locate、which、whereis、type

`locate`（Kali 2026 由 `plocate` 提供，若未预装可执行 `sudo apt install -y plocate`）读预先建好的数据库，速度极快，但刚新建的文件需更新索引后才能查到：

```bash
sudo updatedb                # 先刷新索引数据库
locate passwd | head
locate -i rockyou.txt
locate -b '\rockyou.txt'     # 只匹配文件名部分
```

`-b` 只匹配路径最后一段，`\` 是防止通配符被 shell 处理。数据库更新默认每天跑一次，急用就手动 `updatedb`。

`which`、`whereis`、`type` 回答的是不同问题：

```bash
which python3          # PATH 中第一个匹配
which -a python3       # 所有匹配
whereis python3        # 二进制、源码、手册位置
type ls                # 是别名、函数还是外部命令
type -a ls             # 所有形态
command -v nmap        # 脚本里推荐，不依赖别名
```

`type` 是 shell 内建，能识别别名和函数，`which` 只查 PATH，所以给 `ls` 这类被别名覆盖的命令做判断时，`type` 的答案才准。

装了两个版本却总调用旧的，常见原因是 Shell 缓存了命令路径：

```bash
hash -r        # 清空路径缓存（zsh 与 bash 通用；zsh 中也可用 rehash）
```

---

## 十、通配符与特殊文件名

```bash
ls *.txt          # 任意字符，不含开头的点
ls ?.txt          # 单个字符
ls [abc]*.txt     # 以 a、b 或 c 开头
ls [^a]*.txt      # 不以 a 开头（zsh 与 bash 通用；zsh 下直接写 [!a] 会触发历史展开报错）
ls {a,b,c}.txt    # 花括号展开，列三个名字
ls **/*.md        # 递归匹配各级子目录（Kali 默认 zsh 直接支持，bash 需开启 globstar）
```

`*` 不匹配以点开头的隐藏文件，这是"备份时漏掉 `.env`"的常见原因。要包含隐藏文件，得显式写 `.*`（同时会匹配 `.` 和 `..`，注意副作用），或者用 `find`。

文件名里有空格、引号、`$` 时，一律加引号：

```bash
cat "my report.txt"
rm -- "-weird-name"
```

`--` 告诉命令后面的内容不再是选项，处理以减号开头的文件名必须用它。

### 10.1 批量改名

改一批文件的扩展名，三种写法按场景选。`rename` 最直接，Debian 系装的是 perl 版本，语法是 `s/原/新/`：

```bash
rename 's/\.txt$/.md/' *.txt
rename -n 's/\.txt$/.md/' *.txt     # 只打印将要发生的改动
```

`-n` 是预演，批量操作前先跑一遍，确认替换范围。系统里可能同时存在另一个叫 `rename` 的工具，参数完全不同，用 `rename --version` 先确认。

不想依赖额外工具，用 shell 的参数展开：

```bash
for f in *.txt; do mv -- "$f" "${f%.txt}.md"; done
```

`${f%.txt}` 表示从右端去掉最短匹配的 `.txt`，`${f#前缀}` 则是从左端去掉。这两个写法不用调外部命令，处理几千个文件也很快。

文件名带空格时，循环里的 `"$f"` 必须加引号，否则会被拆成多个参数。这类逐文件操作也可以交给 `find`：

```bash
find . -maxdepth 1 -name "*.txt" -exec sh -c 'mv -- "$1" "${1%.txt}.md"' _ {} \;
```

---

## 十一、常见误操作

| 操作 | 后果 | 更稳的做法 |
| --- | --- | --- |
| `rm -rf $DIR/*`，`$DIR` 为空 | 删除根目录内容 | `set -u`，先 `echo` 展开结果 |
| `cp -r` 覆盖配置 | 属主和权限被改 | 备份用 `cp -a` |
| `mv` 覆盖同名文件 | 原文件丢失且无提示 | 交互加 `-i`，脚本用 `-n` 判断 |
| `find ... -delete` 条件写错 | 批量误删 | 先去 `-delete` 跑一遍看列表 |
| 通配符漏掉隐藏文件 | 备份不完整 | 用 `find` 或显式 `.*` |
| `ln -sf` 指向目录 | 在目录内建了同名链接 | 加 `-n` |
| 在 `/tmp` 放脚本给服务用 | 服务看不到（PrivateTmp） | 换成服务可访问的路径 |

---

## 写在最后

这批命令的共同点是"操作不可逆"。创建、复制、移动出错还能重来，删除和覆盖不行，所以真正需要练的不是参数记忆，而是动手前的确认习惯：`pwd` 看位置，`ls` 看目标，`echo` 看展开结果。

`find` 值得单独花时间。它把"按什么条件找"和"找到后做什么"拆成两段，理解这个结构之后，查 SUID、找最近改动、清理大文件都是同一条命令换个条件。下一篇进入文件内容，讲查看、过滤和文本处理的组合用法。
# Kali Linux 文本查看与处理命令详解：查看、过滤、统计与改写

日志、配置、扫描结果、字典，Kali 上绝大部分工作产出都是文本。真正拉开效率差距的，不是记住多少参数，而是能不能把几条简单命令拼成一条流水线，让它在几秒内回答"谁访问最多""哪一行报错""配置改对没有"。这篇从查看文件开始，一路讲到 `grep`、`sed`、`awk` 的组合用法。

所有例子都跑在同一个工作目录里，所以先讲怎么把目录、样例文件造出来，以及输出到底落到哪里，再进入查看和过滤。

---

## 一、开工前：目录、文件和样例数据怎么造

文中每条命令都要有文件可跑，第一步是把工作目录和样例数据准备好。这一节只写和文本处理直接相关的部分，`cp`、`mv`、`ln`、`find` 的完整用法在上一篇。

### 1.1 目录：mkdir -p 一次建到位

```bash
mkdir textlab                        # 建单个目录
mkdir -p textlab/{data,out,bak}      # 一次建三层，已存在不报错
mkdir -p -v textlab/logs             # -v 打印每一步
mkdir -m 700 private                 # 建目录的同时定权限
```

![image-20261227213209261](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227213209261.png)

`-p` 有两个作用：父目录不存在时一并创建，目标已存在时静默通过。脚本里反复执行 `mkdir -p` 是安全的，所以它比 `mkdir` 更常出现在自动化流程里，少了"先判断目录在不在"的分支。

花括号由当前 Shell 在调用 `mkdir` 之前展开，`textlab/{data,out,bak}` 会变成三个独立参数。它不要求这些目录已经存在，和通配符不是同一回事。

目录的默认权限受 `umask` 影响，通常是 `755`。要固定结果就用 `-m`，或者在这一段脚本开头先 `umask 077`。建完直接进目录接着干活：

```bash
mkdir -p ~/textlab && cd ~/textlab && pwd
```

### 1.2 空文件：touch 与 truncate

```bash
touch access.log                       # 不存在则建 0 字节文件
touch note.txt                         # 已存在则只更新三个时间戳
touch a.txt b.txt c.txt                # 一次建多个
touch -d "2026-12-27 09:00" note.txt   # 指定时间
touch -r ref.txt note.txt              # 时间跟参考文件一致
```

![image-20261227213644924](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227213644924.png)

`touch` 建出来的是 0 字节文件，`ls -l` 里大小就是 0。想造一个占位的"大文件"去看 `du`、`sort -h` 的效果，得换 `truncate` 或 `fallocate`：

```bash
truncate -s 1M medium.bin     # 稀疏文件，不实际写 1MB 数据
fallocate -l 1G large.img     # 立即分配，占用真实磁盘
```

两者的差别在 `du` 上最直观：`truncate` 出来的文件 `ls -l` 显示 1M，`du -h` 可能只有 0。这正好说明"文件大小"和"实际占用"是两回事，排查磁盘时不能只看 `ls`。

### 1.3 写内容：echo、printf 与 heredoc

```bash
echo "hello" > a.txt              # 覆盖写入，文件不存在则创建
echo "second line" >> a.txt       # 追加一行
printf "line1\nline2\n" > b.txt   # printf 会解释 \n
seq 1 5 > nums.txt                # 1 到 5 各占一行
```

![image-20261227213749013](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227213749013.png)

`>` 和 `>>` 的差别只有一点：`>` 先把文件清空再写，`>>` 从末尾接着写。第一次写入用 `>`，后续补充用 `>>`；反过来写，前面写好的内容会先被清掉。

`echo` 是否解释 `\n` 取决于实现：Kali 默认的 `zsh` 内建 `echo` 会直接把 `\n` 解释为换行，而 `bash` 内建的 `echo` 默认原样输出（要加 `-e` 才生效）；`printf` 的转义行为则在各 shell 里完全一致。写脚本、造测试数据时统一用 `printf`，能少一类"在终端里对、放进 bash 脚本就不对"的问题。

多行内容用 heredoc，比连写几条 `echo` 清楚：

```bash
cat > hosts.txt <<'EOF'
10.10.10.11 web01
10.10.10.12 db01
EOF
```

![image-20261227213915793](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227213915793.png)

`'EOF'` 加了引号，表示内容按字面写入，`$HOME`、`$(date)` 这类既不展开也不替换；去掉引号就会做变量替换和命令替换。追加用 `cat >> hosts.txt <<EOF`。

heredoc 还有一个必须用上的场景：带 `sudo` 往系统文件里写多行内容。

```bash
sudo tee /etc/apt/sources.list.d/lab.list > /dev/null <<'EOF'
deb http://mirror.example.com/kali kali-rolling main
EOF
```

原因是 `sudo echo "..." > /etc/xxx` 里的 `>` 由当前 shell 执行，重定向这一步并没有拿到 root 权限，只有 `echo` 那一半有。换成 `sudo tee` 之后，写文件这个动作本身就带权限。`tee` 顺手会把内容回显到屏幕，不想看就接到 `/dev/null`。

### 1.4 批量造样例日志

后面的统计例子都建立在 `access.log` 上，造一份字段固定的样例比等真实日志省事：

```bash
for i in $(seq 1 500); do
  ip="10.0.0.$((RANDOM % 20 + 1))"
  code=$(( RANDOM % 6 == 0 ? 404 : 200 ))
  printf '%s - - [27/Dec/2026:10:%02d:00 +0800] "GET /item/%d HTTP/1.1" %d %d\n' \
    "$ip" $((RANDOM % 60)) "$i" "$code" $((RANDOM % 2000 + 100))
done > access.log

head -n 2 access.log
```

这份样例的字段位置是：`$1` 客户端 IP、`$4` 时间（`$4` 是带 `[` 的日期时间，`$5` 是 `+0800]` 时区，两者被空格拆成了两列）、`$6` 请求方法（带引号）、`$7` URL、`$9` 状态码、`$10` 字节数。后文的 `awk` 示例都按这几个位置取列，`substr($4, 2, 14)` 那种写法也正好和 `$4` 开头的方括号对上。

真实的 Apache combined 日志在状态码、字节数后面还跟着 referer 和 UA，字段不止十个；配置文件改过 `LogFormat` 之后，列的位置也会变。拿到一份陌生日志时，先 `head -n 1` 看一行、`awk '{print NF}'` 数一下字段数，再决定取第几列，比凭记忆写 `$9` 稳。

造数据常用的两个工具是 `seq` 和 `shuf`：前者出数字序列，后者打乱顺序或随机抽样。

```bash
seq 1 1000 | shuf -n 20 > sample.txt   # 从 1 到 1000 里随机取 20 个
openssl rand -hex 8 >> ids.txt         # 随机十六进制串，适合当 ID
```

`$RANDOM` 是 zsh 与 bash 都支持的内置变量，范围 0 到 32767，做演示够用，不适用于需要真正不可预测性的场景。

### 1.5 用完清理

```bash
rm access.log        # 删文件
rm -rf textlab       # 删目录及其内容
rmdir empty_dir      # 只能删空目录，非空会报错
```

`rm` 不进回收站，删掉就没有反悔余地。在 `~/textlab` 这种自建目录里操作风险可控；命令里一旦带变量或通配符，先把 `rm -rf` 换成 `echo` 跑一遍看展开结果，确认路径对了再加回去。`rm -rf "$DIR"/*` 在 `DIR` 为空时会变成 `rm -rf /*`，这类事故的处理办法在上一篇里写过。

---

## 二、输出去哪：重定向、管道与回写

`grep`、`sed`、`awk` 都遵循同一条规则：结果打到标准输出，不改动输入文件。真正决定"结果落在哪"的是重定向和管道。这两个符号不弄清楚，后面所有命令都只能靠背。

### 2.1 四个符号和它们的顺序

```bash
cmd > out.txt             # 覆盖 stdout
cmd >> out.txt            # 追加 stdout
cmd 2> err.txt            # 只把 stderr 写进文件
cmd > all.txt 2>&1        # stdout 与 stderr 合并进一个文件
cmd &> all.txt            # zsh / bash 简写，等价于上一行
cmd > /dev/null 2>&1      # 全部丢弃
```

`2>&1` 读作"让文件描述符 2 指向文件描述符 1 当前指向的位置"，它复制的是"位置"，不是"文件"。所以顺序决定结果：

```bash
cmd > out.txt 2>&1        # 两者都进 out.txt
cmd 2>&1 > out.txt        # stderr 仍留在终端，只有 stdout 进文件
```

第二种写法里，`2>&1` 先把 stderr 绑到终端，`> out.txt` 再把 stdout 改到文件，两者就此分开。写日志重定向后出现"文件里有正常输出、却没有报错"，基本都能追到这个顺序上。

`set -o noclobber` 打开后，`>` 遇到已存在文件会拒绝写入，要覆盖得用 `>|`。这是防误覆盖的一种手段，适合放在处理重要配置的脚本开头。

### 2.2 管道只传 stdout

```bash
ls -l | wc -l
grep -r "password" /etc | head
```

管道连接的是前一条命令的标准输出和后一条命令的标准输入，`stderr` 不参与，仍然直接打在终端上。这就是 `grep -r /etc` 会刷出一屏 `Permission denied` 却又能正常出结果的原因，也是它必须配 `2>/dev/null` 的原因。

管道各段在子进程里执行，需要注意 `zsh` 和 `bash` 的一处行为差异：Kali 默认的 `zsh` 会把管道**最后一段**放在当前 shell 执行，而 `bash` 会把最后一段也放进子进程（导致父 shell 读不到变量）。要写跨 shell 稳妥的脚本，统一用 here-string：

```bash
bash -c 'echo hello | read v; echo "v=$v"'   # bash 下 v 是空的（zsh 交互终端下会有值）
read v <<< "hello"; echo "v=$v"              # here-string，zsh 与 bash 下 v 都有值
```

`cmd1 | cmd2` 的退出码默认取最后一段 `cmd2` 的，`cmd1` 失败会被吞掉。脚本里要判断整条流水线，开头加 `set -o pipefail`；只想取第一段的退出码，在 `zsh` 里用 `${pipestatus[1]}`，在 `bash` 脚本里用 `${PIPESTATUS[0]}`。

### 2.3 回写原文件：临时文件加 mv

`sort file > file` 得到的是一份空文件。原因在 `>` 的动作顺序：shell 先创建并清空目标文件，再启动 `sort`，此时 `sort` 读到的已经是空文件了。

正确做法是先写临时文件，成功后再改名：

```bash
sort access.log > access.log.tmp && mv access.log.tmp access.log
```

`&&` 保证只有排序成功才替换，中途失败原文件还在。手边装了 `moreutils` 的话，`sponge` 能直接接在管道后面，省掉手动起名：

```bash
sort access.log | sponge access.log
```

`sed -i` 内部走的就是这条流程，所以它同样会新建文件再改名，inode 可能变化、硬链接会断开，这一点在第十三节还会提一次。

同理，`> out.txt` 对已存在的文件不会有任何提示。批量脚本里要格外小心，能用 `>>` 追加就别用 `>`，或者用 `set -o noclobber` 把它挡下来。

---

## 三、整体查看：cat、tac、nl

### 3.1 cat

```bash
cat file.txt              # 输出全部内容
cat -n file.txt           # 带行号
cat -b file.txt           # 非空行才编号
cat -s file.txt           # 连续空行压成一行
cat -A file.txt           # 显示不可见字符
cat a.txt b.txt > c.txt   # 拼接
cat >> c.txt              # 从标准输入追加，Ctrl+D 结束
```

![image-20261227214909729](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227214909729.png)

`cat` 的本义是 concatenate，拼接才是主业，显示内容只是顺带的用法。

`-A` 在排查配置问题时很有用，它会把制表符显示成 `^I`、行尾显示成 `$`、Windows 的回车显示成 `^M`。脚本报 `bad interpreter: /bin/bash^M`，用它一照就能看到多出来的回车：

```bash
cat -A deploy.sh | head -n 3
```

大文件不要用 `cat`。几个 GB 的日志直接 `cat` 会刷屏几十分钟，还占满终端缓冲。这类文件用 `less`、`head`，或者直接上 `grep`。

### 3.2 tac 与 nl

```bash
tac file.txt        # 按行倒序输出
nl file.txt         # 带行号，默认只给非空行编号
nl -ba file.txt     # 所有行都编号
nl -w 3 -s ": " file.txt   # 宽度与分隔符
```

![image-20261227215124247](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227215124247.png)

`tac` 在"最新记录在文件末尾"的日志里很好用，倒过来看第一条就是最新的。`nl` 和 `cat -n` 的差别在于 `nl` 可以按段落、按正则控制编号范围，做文档处理时更灵活。

### 3.3 二进制里的文本：strings

```bash
strings /usr/bin/nmap | head
strings -n 8 binary | grep -i "flag"
strings -e l file.bin        # 按 16 位小端解析
```

`strings` 抽出可打印字符，默认长度阈值是 4。CTF 里找隐藏提示、分析恶意样本里的域名和路径，都从这一步开始。加 `-n 8` 能过滤掉大量短碎片，输出更干净。

`strings` 回答的是"有没有可打印字符串"，要确认字节位置、判断编码和换行，得看原始字节：

```bash
od -c header.bin | head          # 按字符显示，\n \t \0 都能看见
od -A d -t x1 file.bin | head    # 十进制地址 + 十六进制字节
hexdump -C file.bin | head -n 5  # 十六进制与 ASCII 双列对照
xxd file.bin | head              # 排版和 hexdump -C 基本一致
```

`od -c` 适合确认文件开头是不是被塞了 BOM、换行到底是 `\n` 还是 `\r\n`；`hexdump -C` 和 `xxd` 更适合看文件头，凭前几个字节就能判断它是压缩包、图片还是被改过后缀的脚本。

---

## 四、按行取：head 与 tail

```bash
head file.txt                # 前 10 行
head -n 20 file.txt          # 前 20 行
head -c 200 file.txt         # 前 200 字节
tail file.txt                # 后 10 行
tail -n 50 file.txt          # 后 50 行
tail -n +100 file.txt        # 从第 100 行到末尾
tail -c 1K file.txt          # 最后 1KB
```

`tail -n +100` 常被忽略，它在"跳过表头、从正文开始处理"时很省事，比 `sed '1,99d'` 直观。

实时跟踪日志有三个层次（Kali 2026 默认无 `/var/log/syslog`，可直接拿上面建好的 `access.log` 或 `/var/log/dpkg.log` 试）：

```bash
tail -f access.log             # 跟踪，但文件被轮转替换后会失效
tail -F access.log             # 跟踪并自动重开，日志轮转后仍有效
less +F access.log             # 跟踪模式，Ctrl+C 暂停后可翻页搜索
```

`-F` 等价于 `--follow=name --retry`，服务日志按天切割时用它才不断流。`less +F` 的优势是能随时回到浏览模式，往上翻找上下文，再按 `F` 回到跟踪。

同时看多个文件，`tail` 会加标题分隔：

```bash
tail -n 5 -f /var/log/apache2/access.log /var/log/apache2/error.log
```

---

## 五、分页浏览：less 与 more

`more` 只能向下翻，功能少。日常用 `less`：

```bash
less file.txt
less -N file.txt        # 显示行号
less -S file.txt        # 长行不折行，左右滚动
less +G file.txt        # 打开后直接跳到末尾
less +F file.txt        # 进入跟踪模式
```

`less` 里的常用按键：

| 按键 | 作用 |
| --- | --- |
| 空格 / `b` | 下一页 / 上一页 |
| `d` / `u` | 半页 |
| `g` / `G` | 文件头 / 文件尾 |
| `/关键词` | 向下搜索 |
| `?关键词` | 向上搜索 |
| `n` / `N` | 下一个 / 上一个匹配 |
| `&关键词` | 只显示包含关键词的行 |
| `-N` | 临时切换行号 |
| `F` | 跟踪模式，类似 `tail -f` |
| `v` | 用默认编辑器打开当前文件 |
| `q` | 退出 |

`&` 过滤是 `less` 里被低估的功能：先打开一个大日志，按 `&error` 只留下含 error 的行，再在结果里搜，比退出重跑 `grep` 快。

打开的文件被外部修改时，`less` 会在底部提示；按 `r` 或 `R` 重新加载。`R` 会丢弃当前搜索状态，`r` 尽量保留。

---

## 六、检索：grep

`grep` 的定位是"按行过滤"，它不改变内容，只决定哪些行留下来。

### 6.1 常用参数

```bash
grep "error" app.log              # 基本匹配
grep -i "error" app.log           # 忽略大小写
grep -v "error" app.log           # 反向，留下不含 error 的行
grep -n "error" app.log           # 带行号
grep -c "error" app.log           # 统计匹配行数
grep -l "password" *.conf         # 只输出文件名
grep -L "password" *.conf         # 输出不含匹配的文件名
grep -o "uid=[0-9]*" app.log      # 只输出匹配的部分
grep -w "root" /etc/passwd        # 整词匹配
grep -x "root" list.txt           # 整行匹配
grep -A 3 "error" app.log         # 匹配行及后 3 行
grep -B 3 "error" app.log         # 及前 3 行
grep -C 2 "error" app.log         # 前后各 2 行
grep -m 5 "error" app.log         # 最多输出 5 条
grep -e "error" -e "warn" app.log # 多个模式，满足任一即匹配
grep -f patterns.txt app.log      # 从文件读模式，一行一个
```

`-e` 和 `-f` 在安全场景里用得很多：要同时捞报错和警告，`-e` 把几个模式写进一条命令；要按一长串关键字过滤（扫描器特征、危险函数名、常见后门路径），把词表放在文件里用 `-f`，加词删词都不用改命令。

`-o` 在做提取时特别顺手，比如从日志里捞出所有 IP：

```bash
grep -oE "([0-9]{1,3}\.){3}[0-9]{1,3}" access.log | sort | uniq -c | sort -nr | head
```

### 6.2 正则的三档

```bash
grep "a.b" file            # 基本正则，. 匹配任意单字符
grep -E "error|warn" file  # 扩展正则，支持 | + ? ()
grep -F "a.b" file         # 固定字符串，不解释正则
grep -P "\d{3}-\d{4}" file # Perl 兼容正则，支持 \d \s 环视
```

写 `grep "192.168.1.1"` 时 `.` 会匹配任意字符，虽然结果通常没错，但严格来说应写成 `grep -F "192.168.1.1"` 或转义成 `192\.168\.1\.1`。搜索带 `[`、`(`、`$` 的字符串时同理，`-F` 是最省心的选择。

### 6.3 递归搜索目录

```bash
grep -r "password" /etc/ 2>/dev/null
grep -rn "DB_PASS" /var/www --include="*.php"
grep -r "mysql" /etc --exclude-dir="*.d" --exclude="*.bak"
grep -rl "eval(" /var/www          # 只列文件
```

`--include` / `--exclude` 按文件名过滤，`--exclude-dir` 按目录过滤，比先 `find` 再 `xargs grep` 简单。搜源码找危险函数时，先 `-l` 拿到文件清单，再逐个看，比一次输出几百行可读。

### 6.4 几个容易踩的点

第一，`grep` 遇到二进制文件只输出一行 `Binary file matches`，内容看不到。加 `-a` 强制按文本处理：

```bash
grep -a "password" firmware.bin | head
```

第二，递归搜索时权限报错会污染输出，`2>/dev/null` 要加在命令末尾。想同时保留错误信息，先重定向到文件再看。

第三，`-r` 和 `-R` 的差别在于是否跟随符号链接。搜 `/etc` 时用 `-r` 就够，用 `-R` 可能顺着链接绕进别的目录，甚至形成循环。

第四，`-c` 统计的是匹配的行数，不是匹配次数。一行里出现三个 `error`，`-c` 只算一行。要按次数统计得用 `-o` 再 `wc -l`：

```bash
grep -o "error" app.log | wc -l
```

第五，颜色输出只在终端里生效，重定向到文件后 `--color=auto` 不会带控制字符。如果有人为了"好看"写成 `--color=always`，后续 `awk` 取列就会把转义序列一起取进去，排查起来很费时间。

### 6.5 与管道配合

```bash
ps aux | grep nginx
ps aux | grep -v grep | grep sshd
cat /var/log/auth.log | grep "Failed password" | wc -l
```

![image-20261227215446141](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227215446141.png)

`grep -v grep` 是为了去掉 `grep` 自己那一行。更干净的做法是用 `pgrep -af nginx`，或者 `ps aux | grep "[n]ginx"`，用方括号让匹配串本身不匹配自己。（若在未装 `rsyslog` 的 Kali 2026 上统计 SSH 失败次数，第三条可换为 `sudo journalctl -u ssh --no-pager | grep "Failed password" | wc -l`。）

`grep -q` 不输出内容，只用退出码表示是否匹配，脚本里判断条件用它：

```bash
if grep -q "PermitRootLogin yes" /etc/ssh/sshd_config; then
  echo "root 登录是开着的"
fi
```

---

## 七、统计与排序：wc、sort、uniq

```bash
wc -l file.txt      # 行数
wc -w file.txt      # 词数
wc -c file.txt      # 字节数
wc -m file.txt      # 字符数，多字节字符按字符算
wc -L file.txt      # 最长行的长度
```

![image-20261227215547562](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227215547562.png)

一组值统计的固定套路是"排序、计数、再排序"：

```bash
sort ips.txt | uniq -c | sort -nr | head
```

`sort` 的参数：

```bash
sort file                 # 字典序
sort -n file              # 按数值
sort -nr file             # 数值倒序
sort -h sizes.txt         # 按 1K、2M 这类人类可读大小
sort -u file              # 排序并去重
sort -k2 file             # 按第二列
sort -t: -k3 -n /etc/passwd   # 冒号分隔，按第三列数值
sort -V versions.txt      # 版本号排序
sort -f file              # 忽略大小写
sort -b file              # 忽略行首空白
```

`-k2` 默认从第二列开头比到行尾，要精确到某一列得写 `-k2,2`。`-V` 处理 `v1.9` 和 `v1.10` 这类版本号时不会排错。

修饰符可以直接跟在 key 后面，`-k3,3n` 表示"只拿第三列这一个字段做数值比较"，比全局 `-n` 再配 `-k` 更可控：

```bash
sort -t: -k3,3n /etc/passwd     # 只按 UID 一列做数值排序
sort -t, -k2,2r -k1,1 data.csv  # 先按第二列倒序，再按第一列
```

`uniq` 只能处理相邻重复行，所以必须先 `sort`：

```bash
sort file | uniq           # 去重
sort file | uniq -c        # 计数
sort file | uniq -d        # 只输出重复的行
sort file | uniq -u        # 只输出不重复的行
```

统计访问量最高的 IP，是这几个命令最典型的用法：

```bash
awk '{print $1}' access.log | sort | uniq -c | sort -nr | head -n 10
```

### 7.1 三个常见统计需求

**字典去重。** 合并多份字典时先排序去重，能显著减少后续爆破的无效请求：

```bash
cat a.txt b.txt | sort -u > merged.txt
wc -l merged.txt
```

**统计某个参数出现次数。** URL 里的参数名分布在各不相同的位置，用 `-o` 先抽出来：

```bash
grep -oE "[?&][a-zA-Z0-9_]+=" access.log | tr -d "?&=" | sort | uniq -c | sort -nr | head
```

**按大小排序找大文件。** `du` 的输出带单位，普通 `sort -n` 会把 `2G` 排在 `100M` 前面，用 `-h`：

```bash
du -ah /var | sort -rh | head -n 15
```

`sort -h` 认识 `K`、`M`、`G` 后缀，`-r` 反向。两者组合是磁盘排查里最短的一条命令。

---

## 八、切分与替换：cut、tr、paste

```bash
cut -d: -f1 /etc/passwd          # 冒号分隔取第一列
cut -d: -f1,3 /etc/passwd        # 取第一、三列
cut -d: -f3- /etc/passwd         # 第三列到末尾
cut -c1-10 file                  # 按字符位置切
cut -d: -f1 --complement /etc/passwd   # 取反，除第一列之外
```

`cut` 只认单个字符作分隔符，遇到"多个空格对齐"的 `ps`、`ls` 输出会切错。这时要么先用 `tr -s ' '` 压缩空格，要么直接用 `awk`：

```bash
ps aux | tr -s ' ' | cut -d' ' -f1,11
ps aux | awk '{print $1, $11}'
```

`tr` 做字符级替换和删除，不认字符串：

```bash
tr 'a-z' 'A-Z' < file        # 转大写
tr -d '\r' < win.txt > unix.txt   # 删掉回车
tr -s ' ' < file             # 连续空格压成一个
tr -cd '0-9' < file          # 只保留数字
```

`tr -d '\r'` 是处理 Windows 换行最常用的写法，比 `sed` 简洁。`tr -cd` 的 `-c` 是取反，`-d` 是删除，合起来就是"删掉所有非数字字符"。

```bash
paste a.txt b.txt            # 按行并排，Tab 分隔
paste -d, a.txt b.txt        # 逗号分隔
paste -s a.txt               # 所有行合并成一行
```

`paste` 是按行号硬拼，两边行数不一致时短的那边留空。要按某个字段把两份数据合起来，用 `join`，前提是两个文件都按那个字段排过序：

```bash
sort -t: -k1,1 users.txt > u.sorted
sort -t: -k1,1 roles.txt > r.sorted
join -t: u.sorted r.sorted        # 按第一列做内连接
join -t: -a1 u.sorted r.sorted    # 左连接，左表没匹配的也留着
```

收尾把结果排成表格，`column -t` 比逐列调 `printf` 宽度省事：

```bash
awk '{print $1, $9}' access.log | column -t | head
cut -d: -f1 /etc/passwd | column -c 100   # 按 100 字符宽排成多列
```

---

## 九、行级改写：sed

`sed` 按行处理，默认把结果打到标准输出，不改原文件。

```bash
sed 's/old/new/' file        # 每行替换第一处
sed 's/old/new/g' file       # 每行替换所有
sed -n '5,10p' file          # 只打印 5 到 10 行
sed -n '/error/p' file       # 打印含 error 的行
sed '/^#/d' file             # 删除注释行
sed '/^$/d' file             # 删除空行
sed -i 's/old/new/g' file    # 原地修改
sed -i.bak 's/old/new/g' file  # 原地修改并留备份
```

地址可以组合，`!` 取反：

```bash
sed -n '1,5p' file           # 前 5 行
sed -n '$p' file             # 最后一行
sed '1,3d' file              # 删除前 3 行
sed '/start/,/end/d' file    # 删除两个标记之间的行
sed -n '/^Listen/p' /etc/apache2/ports.conf
```

反引用用于调整字段顺序，`\(` `\)` 分组，`\1` 引用：

```bash
echo "2026-12-07" | sed 's/\([0-9]\{4\}\)-\([0-9]\{2\}\)-\([0-9]\{2\}\)/\3.\2.\1/'
```

`&` 表示整个匹配内容，在匹配前后加东西时用：

```bash
sed 's/^/# /' config.txt          # 每行前加注释符
sed -n 's/^ServerName \(.*\)/域名是 \1/p' /etc/apache2/sites-enabled/*.conf
```

几个实际场景：

```bash
# 改配置项，只改生效行，保留注释
sudo sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config

# 批量替换目录下所有 php 文件里的旧域名
grep -rl "old.example.com" /var/www --include="*.php" | xargs sed -i 's/old\.example\.com/new.example.com/g'

# 去掉行尾空白
sed -i 's/[[:space:]]*$//' file
```

`-i` 的坑在于它直接覆盖原文件，写错正则就没有回退余地。养成 `-i.bak` 的习惯，改完 `diff` 一下确认改动范围：

```bash
diff file file.bak
```

---

## 十、字段处理：awk

`awk` 把每行按分隔符切成字段，适合做统计和条件筛选。

```bash
awk '{print $1}' file              # 第一列（默认空格/Tab 分隔）
awk -F: '{print $1, $3}' /etc/passwd   # 指定冒号分隔
awk -F, '{print $2}' data.csv
awk '{print NF}' file              # 每行字段数
awk 'NR==1' file                   # 第一行
awk 'NR>1' file                    # 跳过表头
awk '$3 > 100' file                # 第三列大于 100 的行
awk '/error/ {print $0}' file      # 含 error 的行
```

内置变量：`$0` 整行，`$1` 到 `$n` 各字段，`NF` 字段数，`NR` 当前行号，`FS` 输入分隔符，`OFS` 输出分隔符。

求和与统计在 `END` 块里完成：

```bash
awk '{sum += $10} END {print sum}' access.log        # 流量总和
awk '{n++} END {print n}' file                       # 行数
awk '$9 >= 500 {c++} END {print c+0}' access.log     # 5xx 次数
```

按条件汇总更接近实际需求：

```bash
# 每个状态码出现次数
awk '{print $9}' access.log | sort | uniq -c | sort -nr

# 每个 IP 的总流量，倒序取前十
awk '{a[$1] += $10} END {for (i in a) print a[i], i}' access.log | sort -nr | head

# 打印访问量最大的 URL
awk '{print $7}' access.log | sort | uniq -c | sort -nr | head
```

`awk` 的数组是关联数组，`a[$1]` 以 IP 为键累加流量，`for (i in a)` 遍历输出。这段写法在处理日志时几乎通用，换成 `$9` 就是按状态码汇总，换成 `$6` 就是按请求方法汇总。

`BEGIN` 块在读取第一行之前执行，用来设分隔符、打表头；`END` 在读完所有行之后执行，用来汇总：

```bash
awk 'BEGIN {FS=":"; OFS="\t"; print "用户", "UID"} {print $1, $3}' /etc/passwd | head
awk 'BEGIN {max=0} {if ($10+0 > max) max=$10+0} END {print max}' access.log
```

第二段里的 `+0` 不能省。`awk` 比较时会根据上下文推断类型，日志字段全是字符串，直接写 `$10 > max` 会按字典序比，`9` 会被判成大于 `100`。加 `0` 强制转成数值，是比较大小、求和之前都应该做的动作。

输出对齐用 `printf`，比 `print` 可控：

```bash
awk '{printf "%-15s %5d\n", $1, $10}' access.log | head
```

`%-15s` 左对齐占十五个字符，`%5d` 右对齐占五位。整理成表格给人看时，这一行比后面接 `column -t` 更省事。

---

## 十一、比较与分流：diff、tee、xargs

```bash
diff a.txt b.txt             # 差异
diff -u a.txt b.txt          # 统一格式，类似补丁
diff -q a.txt b.txt          # 只报告是否不同
diff -r dir1 dir2            # 递归比较目录
diff -y a.txt b.txt          # 并排显示
comm -12 <(sort a) <(sort b) # 两文件共有行
comm -23 <(sort a) <(sort b) # 只在 a 中的行
```

`comm` 要求输入已排序，配合进程替换 `<(...)` 就不用先落临时文件。做"两份字典取交集"或"两个扫描结果找差异"时很实用。

```bash
command | tee out.log            # 同时写文件与屏幕
command | tee -a out.log         # 追加
```

`tee` 在跑长任务时是标配，输出既留档又能实时看。`set -o pipefail` 配合它在脚本里能保住退出码。

```bash
find . -name "*.log" | xargs grep -l "error"
find . -name "*.log" -print0 | xargs -0 rm
cat urls.txt | xargs -n 1 -P 4 curl -s -o /dev/null -w "%{http_code}\n"
cat list.txt | xargs -I{} echo "处理 {}"
```

`xargs` 默认把输入拼成一条命令的参数，`-n 1` 每次一个，`-P 4` 开四个并发，`-I {}` 指定占位符。输入可能含空格时必须用 `-0` 配 `-print0`，否则会被切碎。

---

## 十二、一条完整流水线

以 Apache 的 `access.log` 为例，日志格式的常见字段是：客户端 IP、时间、请求方法、URL、状态码、字节数。

```bash
# 访问量前 10 的 IP
awk '{print $1}' access.log | sort | uniq -c | sort -nr | head -n 10

# 状态码分布
awk '{print $9}' access.log | sort | uniq -c | sort -nr

# 404 最多的路径
awk '$9 == 404 {print $7}' access.log | sort | uniq -c | sort -nr | head

# 5xx 请求按小时统计
awk '$9 ~ /^5/ {print substr($4, 2, 14)}' access.log | sort | uniq -c

# 找出扫描器特征
grep -iE "sqlmap|nikto|nmap|masscan" access.log | awk '{print $1}' | sort -u
```

![image-20261227220134574](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227220134574.png)

最后一条在做自查时有用：确认自己的扫描流量在日志里留下了什么特征，反过来也能理解蓝队是怎么发现异常的。

---

## 十三、容易误判的几处

**排序结果和想象不一样。** `sort` 受 locale 影响，数字和符号的顺序可能与预期不同。做数据处理时固定环境变量，结果才可复现：

```bash
LC_ALL=C sort file
```

**`uniq -c` 统计出重复项。** 只可能是一个原因：没先排序。`uniq` 只比较相邻行，输入乱序就会重复计数。

**`wc -l` 数出来少一行。** `wc -l` 数的是换行符，不是"行"。文件最后一行没有换行符时，这一行不会被算进去：

```bash
printf "a\nb" | wc -l      # 输出 1，但内容实际有两行
grep -c "" file            # 按行计数，不依赖结尾换行
```

从 Windows 拷来的文件、被 `truncate` 截断的文件、用 `printf "%s"` 拼出来忘了补 `\n` 的文件，都会撞上这个差异。拿 `wc -l` 做行数校验时，先 `tail -c 1 file | od -c` 看一眼结尾是不是 `\n`。

**`cut` 切出来的列错位。** 多空格对齐的输出（`ps`、`ls -l`、`df`）用单字符分隔会切出空字段。先 `tr -s ' '` 压缩，或者换 `awk`。

**`sed -i` 改完文件权限变了。** `-i` 的实现是新建临时文件再替换，某些版本会改变 inode，硬链接会断开，属主可能变成当前用户。用 `sed -i.bak` 至少留了副本，改 `/etc` 下的文件前先 `cp -a` 更稳。

**`grep` 搜不到明明存在的内容。** 检查三点：是否区分大小写（`-i`）、是否把正则元字符当字面量（`-F`）、文件是不是 UTF-16 或带 BOM（`file -i` 确认编码，必要时先 `iconv`）。

**管道中间的退出码被吞掉。** `cmd | grep xxx` 的退出码是 `grep` 的，不是 `cmd` 的。脚本里要判断前一条是否失败，用 `set -o pipefail`，或读取管道状态数组（zsh 用 `${pipestatus[1]}`，bash 用 `${PIPESTATUS[0]}`）。

---

## 十四、大文件与编码

```bash
ls -lh big.log              # 先看大小
less +F big.log             # 浏览而不载入全部
head -c 1M big.log | less   # 只看开头一段
split -b 500M big.log part_ # 按大小切分
split -l 100000 big.log part_   # 按行切分
```

判断编码和换行：

```bash
file -i data.txt            # charset
file big.log                # 是否含 CRLF
iconv -f GBK -t UTF-8 in.txt -o out.txt   # 转编码
dos2unix script.sh          # 去掉 CRLF
```

`iconv` 转换失败时加 `-c` 会丢弃无法转换的字符，代价是可能丢内容，先在小样本上试。中文乱码常见于 Windows 导出的 GBK 文件，`file -i` 一般能给出判断。

### 14.1 压缩日志

轮转过的日志大多是 `.gz`，解压再查是浪费。`z` 系列命令直接读压缩文件（本机可拿 `/var/log/dpkg.log.*.gz` 或归档的 `access.log` 测试，装有 `rsyslog` 的机器同理可查 `auth.log.*.gz`）：

```bash
zgrep "install " /var/log/dpkg.log.*.gz 2>/dev/null | tail -n 5
zcat /var/log/dpkg.log.1.gz 2>/dev/null | tail -n 20
zless /var/log/dpkg.log.1.gz
zcat access.log.*.gz | awk '{print $1}' | sort | uniq -c | sort -nr | head
```

`zgrep` 支持 `grep` 的大多数参数，`zcat` 可以接到任何管道里。最后一条把一周的轮转日志合起来统计，比逐个解压再拼快得多。

### 14.2 处理顺序会影响结果

同一条流水线，步骤顺序不同，输出可能完全不同：

```bash
awk '{print $1}' access.log | sort | uniq -c | sort -nr | head   # 先聚合再排序
grep "404" access.log | awk '{print $1}' | sort -u | wc -l       # 先过滤再聚合
```

原则是"先缩小数据量，再做重操作"。把 `grep` 放在最前面，后面的 `sort` 处理的行数会少几个数量级；反过来，先 `sort` 全量再过滤，机器会白跑很久。几十 MB 的日志差别不明显，上 GB 之后就是分钟级的差距。

---

## 写在最后

这批命令里，`cat`、`head`、`less` 解决"看"，`grep` 解决"筛"，`sort`、`uniq`、`wc` 解决"数"，`sed`、`awk` 解决"改"和"算"。单独用都不难，价值在组合：一条 `awk | sort | uniq -c | sort -nr | head` 就能把几万行日志压成十行结论。

往前追一步，还有两个动作决定了这些命令能不能跑起来：文件要自己造（`mkdir`、`printf`、heredoc），结果要自己收（`>`、`>>`、`tee`、临时文件加 `mv`）。写进文件时被截断、追加时多出空行、重定向顺序把报错留在终端，这几类问题占"命令明明写对、结果就是不对"的绝大多数，也是查错时最该先排除的地方。

写这类命令时有个习惯值得保持：先在少量数据上验证。拿 `head -n 100` 的样本跑通，再接全量文件，比直接对几十万行试错快得多，也不容易因为一条写错的正则把结果带偏。文中涉及扫描、日志自查的命令，只在自有或已获授权的环境里跑。下一篇单独讲两个编辑器，`vim` 和 `nano`，把模式、寄存器、宏和配置文件的改法一次说清。
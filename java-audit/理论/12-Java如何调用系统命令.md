# 12-Java如何调用系统命令

运维平台跑巡检脚本、后台调 `ffmpeg` 转码视频、用 `libreoffice` 把 Word 转成 PDF——Java 业务一旦需要借用外部工具，就要向操作系统申请创建子进程。JDK 里用来拉起外部进程的 API 看起来有好几种，其实翻开源码会发现它们是一层套一层的。

---

## 一、一层包一层的底层调用栈

JDK 原生与系统进程相关的类主要有三个：`java.lang.Runtime`、`java.lang.ProcessBuilder` 和 `java.lang.ProcessImpl`（JDK 8 及以前在类 Unix 平台上叫 `UNIXProcess`，JDK 9 起统一合并进了 `ProcessImpl`）。

它们并不是平级并列的三种实现，而是一条向下的封装链路：

```mermaid
flowchart LR
    A["Runtime.getRuntime().exec(...)"] --> B["new ProcessBuilder(...).start()"]
    B --> C["ProcessImpl.start(...)"]
    C --> D["操作系统底层调用（CreateProcess / forkAndExec）"]
```

- **`Runtime`**：最早期的单例入口，`exec()` 提供了 6 个重载版本（单字符串 / 字符串数组，再分别叠加可选的环境变量 `envp` 和工作目录 `dir`）。
- **`ProcessBuilder`**：JDK 5 新增的进程构造器，把命令列表、工作目录、环境变量、标准流重定向拆成了独立配置方法，清晰得多。
- **`ProcessImpl`**：包级私有内部类，不对外开放公共构造或静态 API，真正通过 `native` 方法拉起系统进程。日常开发几乎不会直接碰它，只有在底层研究或结合反射绕过常规封装时才会见到。

---

## 二、`Runtime.exec(String)` 的一个常见误解

很多人第一次看 `Runtime.getRuntime().exec("echo hello")` 时，会下意识以为它和在终端里敲命令一样——其实**不是**。

`Runtime.exec(String command)` 底层并不会自动启动系统的 Shell（既不启 `/bin/sh`，也不启 `cmd.exe`）。它内部只是用 `StringTokenizer` 简单按空白符把字符串切成 `String[]`，然后把第 0 个元素当作可执行程序路径直接交给操作系统。

这直接导致两个现象：
1. 如果命令里包含管道（`|`）、重定向（`>`）、环境变量或 Shell 内置命令（比如 Windows 下的 `dir`），直接写 `exec("dir")` 会报错找不到程序。
2. 为了让 Shell 语法生效，开发者通常会显式用数组把命令包进 Shell 里执行：
   - Windows：`{"cmd.exe", "/c", "..."}`
   - Linux：`{"/bin/sh", "-c", "..."}`

也正是这种「显式套一层 Shell 再拼字符串」的写法，成了绝大多数命令注入问题的直接导火索。

---

## 三、`ProcessBuilder` 与容易被忽略的缓冲区死锁

相比 `Runtime.exec()`，现代 Java 项目更常用 `ProcessBuilder`。看一段标准写法（以读取 `java -version` 为例）：

```java
ProcessBuilder pb = new ProcessBuilder("java", "-version");
// 将标准错误流合并到标准输出流，统一读取
pb.redirectErrorStream(true);
Process process = pb.start();

// Windows 中文环境控制台常为 GBK，Linux 一般为 UTF-8
try (BufferedReader reader = new BufferedReader(
        new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
    String line;
    while ((line = reader.readLine()) != null) {
        System.out.println(line);
    }
}
int exitCode = process.waitFor();
```

这里藏着一个写 Java 进程调用时特别容易踩的工程坑——**缓冲区写满导致 `waitFor()` 永久卡死**：
操作系统给子进程的 `stdout` 和 `stderr` 分配的管道缓冲区大小有限。如果主线程先调 `process.waitFor()` 等子进程结束，而子进程在运行期间往标准输出或标准错误里吐了大量日志没人读走，缓冲区一满子进程就会阻塞等待读取，主线程又在等子进程退出，两边就互相死锁了。加上 `pb.redirectErrorStream(true)` 并在 `waitFor()` 之前先把流读完，就能稳稳避开这个问题。

---

## 四、审到系统命令调用时的排查重点与防线

看源码排查命令执行入口时，除了原生关键字 `Runtime.getRuntime`、`.exec(`、`ProcessBuilder`、`ProcessImpl`，还要顺带搜一下常见的第三方封装和脚本引擎：Apache Commons Exec 的 `DefaultExecutor` / `CommandLine.parse(`、Hutool 的 `RuntimeUtil.exec`、以及 `ScriptEngineManager` / `GroovyShell`。

定位到调用点后，重点核对三件事：

1. **是否把外部输入拼进了 `sh -c` 或 `cmd /c` 字符串**
   一旦经过 Shell 解析，参数里的 `;`、`&&`、`||`、`|`、换行符 `\n`、反引号等元字符就会改变原命令结构。哪怕手写了黑名单过滤，也极易漏掉换行符或跨平台特殊字符。
2. **就算用了数组没走 Shell，也要防「参数注入（Argument Injection）」**
   比如 `new ProcessBuilder("git", "clone", repoUrl)` 虽然不经过 Shell，但如果 `repoUrl` 允许以 `-` 或 `--` 开头，目标可执行程序自身依然会把它们当成命令行选项来解析（例如传入某些工具的配置文件或外部钩子选项）。
3. **能不调外部进程就不调**
   查文件、压缩解压、网络连通性检测、图片缩放这些需求，优先用纯 Java API 或成熟库完成。确实绕不开外部程序时，**禁止套 `sh -c` / `cmd /c`**，必须用 `ProcessBuilder(List<String>)` 把可执行程序和参数拆成数组，对外部传入的每一个参数做严格白名单正则校验（如仅允许字母数字点号短横线 `^[a-zA-Z0-9.-]+$`），并在支持的工具命令后加 `--` 显式截断选项解析。

---


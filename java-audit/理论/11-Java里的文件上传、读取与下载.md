# 11-Java里的文件上传、读取与下载

头像上传、附件导入、报表导出、日志查看——几乎每个 JavaWeb 系统都绕不开和服务器磁盘打交道。Java 生态里读写文件的 API 五花八门，上传组件也有老有新，但剥开外壳看，核心都围绕两样东西：**二进制流怎么搬运**，以及**目标文件路径怎么拼出来**。

---

## 一、文件上传的两套常见写法

浏览器通过表单上传文件时，请求方式为 `POST`，`Content-Type` 设为 `multipart/form-data`，把普通文本字段和文件二进制段拼在同一个请求体里。Java 后端解析这种多段请求，项目里最常见两种实现：

### 1. Spring 体系：`MultipartFile`

SpringMVC / Spring Boot 会通过内置的 `MultipartResolver` 把上传的文件段自动封装成 `MultipartFile` 注入 Controller。几个最常用的方法：
- `getOriginalFilename()`：拿客户端传过来的原始文件名（**完全不可信，来自 HTTP 报文**）。
- `getContentType()`：拿报文里声明的 MIME 类型（同样可被抓包改写）。
- `getInputStream()` / `getBytes()`：读取文件字节内容。
- `transferTo(File dest)`：把上传文件直接落盘。

```java
@PostMapping("/upload")
@ResponseBody
public String upload(@RequestPart("file") MultipartFile file) throws IOException {
    String fileName = file.getOriginalFilename();
    File dest = new File("/data/uploads/" + fileName);
    Files.copy(file.getInputStream(), dest.toPath());
    return "ok";
}
```

顺手提一个工程里常踩的小坑：`MultipartFile.transferTo(new File("uploads/a.png"))` 如果传的是**相对路径**，在不同版本的 Tomcat / Spring Boot 下，它有时会拼到容器的临时工作目录（`tomcat/work/...`）下面，而不是项目根目录，导致找不到文件；因此 `transferTo()` 最好始终传入规范化后的绝对路径。

### 2. 传统 Servlet 体系：`commons-fileupload`

在没用 Spring 的老系统或部分传统 CMS 里，主流方案是 Apache `commons-fileupload`（依赖 `commons-io`），按 RFC 1867 规范把请求拆成一个个 `FileItem`：

```mermaid
flowchart LR
    A["HttpServletRequest"] --> B["ServletFileUpload.isMultipartContent()"]
    B --> C["DiskFileItemFactory（内存/临时磁盘阈值）"]
    C --> D["upload.parseRequest(req) -> List&lt;FileItem&gt;"]
    D --> E{"item.isFormField()?"}
    E -->|"true 文本域"| F["getFieldName() / getString()"]
    E -->|"false 文件域"| G["getName() + write(file) / getInputStream()"]
```

另外，Servlet 3.0 之后原生支持 `@MultipartConfig` + `request.getPart("file")`，底层思路与上面两套一致。

---

## 二、读文件和下载文件，后端其实干的是同一件事

刚学 Web 开发时容易以为「在线预览文本」和「点击下载文件」是两套后端逻辑。实际上服务端干的活一模一样：**根据路径打开磁盘文件，把字节流写进 `HttpServletResponse.getOutputStream()`**。

真正控制浏览器行为的，是服务端塞进响应里的两个 HTTP Header：
- **`Content-Disposition`**：设为 `inline`（或不设）时，浏览器尽量直接展示内容；设为 `attachment; filename="report.txt"` 时，浏览器会弹出保存框把文件下到本地。
- **`Content-Type` 与 `X-Content-Type-Options`**：下载或预览用户上传的文件时，如果直接按原始后缀回显 `text/html` 或 `image/svg+xml`，浏览器就会当成网页脚本渲染；对于纯下载接口，通常设为 `application/octet-stream` 并加上 `X-Content-Type-Options: nosniff`，防止浏览器自行嗅探内容类型。

---

## 三、JDK 与第三方库常见的 7 种文件读取 API 横向对比

翻不同年代的 Java 源码，会遇到各种风格迥异的读文件写法。按场景归类后其实很好认：

| 实现方式 | 代表类 / 方法 | 特点与适用场景 |
| :--- | :--- | :--- |
| NIO 整文件读取 | `Files.readAllBytes(Path)` / `Files.readAllLines(Path, Charset)` | Java 7 引入，代码简洁，一次性加载进内存，仅适合小文件 |
| NIO 字符串直读 | `Files.readString(Path, Charset)` | Java 11 新增，一行代码把小文本读成 `String` |
| 传统字符流 | `FileReader` | 强制使用 JVM 默认编码，无法显式指定字符集，老代码里常见 |
| 缓冲字符流 | `BufferedReader` + `InputStreamReader` + `FileInputStream` | 默认 8KB 缓冲，支持指定编码和逐行读取，适合大文本 |
| 正则扫描器 | `Scanner(Path)` | 支持按行或正则分隔符拆分内容，非线程安全 |
| 随机访问文件 | `RandomAccessFile(path, "r")` + `seek(pos)` | 不属于传统 IO 流，支持移动文件指针，常用于大文件分片和**断点续传** |
| Apache 工具库 | `FileUtils.readFileToString` / `readFileToByteArray`（`commons-io`） | 封装度高，一行搞定读写与流拷贝，业务项目里出镜率极高 |

除了文本读取，二进制附件下载最常见的还是 `FileInputStream` 配 `byte[]` 缓冲循环写出，或者在 Spring 里直接返回 `ResponseEntity<Resource>`（`FileSystemResource` / `ClassPathResource`）。

---

## 四、路径拼接与落盘校验里最容易疏漏的细节

在翻文件模块源码时，全局搜 `MultipartFile`、`ServletFileUpload`、`transferTo(`、`FileOutputStream`、`Files.copy`、`Files.read`、`FileInputStream`、`RandomAccessFile`、`FileUtils.` 和 `new File(`，基本能把所有读写落点找全。找出来之后，重点看四个容易出岔子的地方：

1. **用字符串替换防目录穿越，而不是做路径规范化**
   像 `fileName.replace("../", "")` 这种写法，只要只替一次，双写变形后又会还原出 `../`；而且 Windows 下反斜杠 `\` 同样是路径分隔符，跨平台一换环境就可能漏网。
2. **只做 `normalize()`，忽略了软链接（Symlink）差异**
   校验下载或读取路径是否落在基准目录内，推荐使用 NIO 的 `Path` 或 `File.getCanonicalPath()`：
   ```java
   Path baseDir = Paths.get("/data/exports").toRealPath();
   Path target = baseDir.resolve(userInput).normalize();
   // 如果目标文件必须已存在，使用 toRealPath() 还能一并解析掉符号链接
   Path realTarget = target.toRealPath();
   if (!realTarget.startsWith(baseDir) || !Files.isRegularFile(realTarget)) {
       throw new IllegalArgumentException("非法文件路径");
   }
   ```
   `normalize()` 只做纯词法上的 `.` 和 `..` 折叠，不访问文件系统；而 `toRealPath()`（或 `getCanonicalPath()`）会真正解析磁盘上的软链接，能防住通过软链跳出基准目录的情况。
3. **文件上传校验只卡了「前端 + Content-Type + 黑名单」**
   前端 `accept` 和请求头 `Content-Type` 都是客户端可控的；后缀黑名单也容易漏掉 `.jspx`、大小写变体或容器特殊解析后缀。稳妥的上传防线需要三步配合：**后缀白名单**（取最后一个 `.` 后转小写精确比对）+ **服务端 UUID 重命名**（原文件名仅存数据库）+ **存储隔离**（放对象存储或 Web 根目录之外，禁止容器当作脚本解析）。
4. **下载接口防住了穿越，却忘了查数据归属**
   很多导出/附件接口按自增 ID 或可猜测文件名取文件（如 `/download?name=order_2026_102.pdf`），哪怕路径完全规范，如果没核对当前登录用户有没有权限看这份附件，依然是水平越权。

---


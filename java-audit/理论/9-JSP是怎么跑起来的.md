# 9-JSP是怎么跑起来的

现在新起的 Java 项目几乎清一色是前后端分离，或者用 Thymeleaf、Freemarker 渲染页面，但只要去维护老系统、看传统 SSM/SSH 项目，或者审计一些老牌 CMS，`.jsp` 文件依然随处可见。了解 JSP 背后是怎么被翻译成字节码跑起来的，既能看懂老项目的视图层逻辑，也能明白为什么文件上传模块对 `.jsp` 后缀如此敏感。

---

## 一、JSP 翻译成 Servlet 的幕后过程

JVM 本身并不认识 `.jsp` 文件，它只认 `.class` 字节码。所谓 JSP（Java Server Pages），本质上是**披着 HTML 外皮的 Servlet**——让开发者以 HTML 为骨架，只在需要动态输出的地方嵌几行 Java 代码，省去在 Servlet 里用 `out.println("<html>...")` 拼字符串的痛苦。

当客户端第一次访问 `login.jsp` 时，Tomcat 内置的 **Jasper 引擎**会自动接管，走完「翻译 → 编译 → 运行」整套流程：

```mermaid
flowchart LR
    A["首次请求 login.jsp"] --> B["Jasper 解析 JSP 语法"]
    B --> C["翻译为 login_jsp.java（继承 HttpJspBase）"]
    C --> D["javac 编译为 login_jsp.class"]
    D --> E["加载并执行 jspInit() / _jspService()"]
```

Tomcat 翻译出来的 `.java` 和 `.class` 文件默认落在容器的 `work/Catalina/localhost/<应用名>/org/apache/jsp/` 目录下。之后再有请求进来，只要 `.jsp` 的修改时间戳没变，容器就直接复用已经编译好的类调用 `_jspService()`，不再重复编译；一旦磁盘上的 `.jsp` 内容有变动，容器会自动重新翻译编译。

### 为什么 Spring Boot 默认不解析 JSP

很多刚接触 Spring Boot 的人会奇怪，把 `.jsp` 扔进 Spring Boot 工程的目录里，访问时要么 404，要么直接把源码当文本下载下来了。原因很简单：
- Spring Boot 默认内嵌的 Tomcat 依赖（`spring-boot-starter-tomcat`）**不包含** JSP 编译引擎 `tomcat-embed-jasper`。
- 可执行 Fat JAR 的打包结构本身也不适合 JSP 运行期动态定位和编译；官方也明确不推荐在 Spring Boot 里使用 JSP。

所以看一个项目有没有 JSP 解析能力，直接翻 `pom.xml` 里有没有 `tomcat-embed-jasper`、或者看它是不是独立部署在外部 Tomcat / WebLogic / Jetty 里的 WAR 包，一眼就能判断。

---

## 二、读老项目够用的 JSP 语法速览

看老项目里的 JSP 代码，核心就三块：脚本元素、指令标签和九大内置对象。

### 1. 脚本与表达式

- `<% ... %>`：普通 Java 代码片段，翻译后会原样塞进 `_jspService()` 方法体里。
- `<%= ... %>`：表达式输出，等价于 `out.print(...)`，**默认不做任何 HTML 转义**。
- `<%! ... %>`：声明翻译后 Servlet 类的成员变量或方法（同样要注意单例多线程安全问题）。
- XML 风格变体：在 `.jspx` 文档中，上述标签对应 `<jsp:scriptlet>`、`<jsp:expression>` 和 `<jsp:declaration>`。

### 2. 三种指令标签与动/静态包含的区别

指令以 `<%@ ... %>` 开头，用来控制页面级的编译属性：

| 指令 | 常见用途 | 示例 |
| :--- | :--- | :--- |
| `<%@ page ... %>` | 设置编码、导包、指定错误页、控制是否开启 Session | `<%@ page import="java.util.*" contentType="text/html;charset=UTF-8" %>` |
| `<%@ include ... %>` | **静态包含**：翻译期把目标文件文本原样拼进来，合编成一个 Servlet | `<%@ include file="common/header.jsp" %>` |
| `<%@ taglib ... %>` | 引入 JSTL 或框架自定义标签库 | `<%@ taglib prefix="c" uri="http://java.sun.com/jsp/jstl/core" %>` |

这里要特别区分 **`<%@ include file="..." %>`** 和 **`<jsp:include page="..." />`**：
- 前者是编译期静态拼接，`file` 只能写死常量路径。
- 后者是运行期动态包含，两个 JSP 各自编译执行后再合并输出，它的 `page` 属性支持传入动态变量——如果这个变量来自外部请求且没做限制，就容易引发非预期的内部文件包含。

### 3. 九大内置对象

JSP 翻译成 `_jspService()` 时，容器已经预先定义好了 9 个局部变量，在脚本里可以直接拿来用：

| 变量名 | 类型 | 作用 |
| :--- | :--- | :--- |
| `request` | `HttpServletRequest` | 读取请求参数、Header、Cookie、URI |
| `response` | `HttpServletResponse` | 设置响应头、状态码、输出流、重定向 |
| `out` | `JspWriter` | 向页面写入字符流 |
| `session` | `HttpSession` | 存取用户会话状态 |
| `application` | `ServletContext` | 全局应用共享上下文 |
| `config` | `ServletConfig` | 读取当前 JSP/Servlet 初始化参数 |
| `pageContext` | `PageContext` | 页面级容器，可访问其余内置对象及四大作用域 |
| `page` | `Object` | 当前 JSP 实例本身（即 `this`） |
| `exception` | `Throwable` | 异常对象，仅在 `isErrorPage="true"` 的页面生效 |

---

## 三、审老项目遇到 JSP 要留神哪些边界

因为 JSP 兼具「动态编译执行」和「直接拼 HTML 输出」两重特性，在老项目排查中通常重点核对四个面：

1. **可控文件落盘与容器脚本解析叠加**
   由于外部 Tomcat 这类容器会自动把 Web 目录下的 `.jsp` / `.jspx` 翻译成 Java 代码执行，只要系统存在文件上传校验疏漏、路径穿越写文件或压缩包解压覆盖，且目标目录落在 Web 可访问路径内，原本的文件写入缺陷就会直接升级为服务端任意代码执行。工程防护上，除了严格的后缀白名单和随机重命名，更根本的做法是把上传目录彻底隔离在 Web 根目录之外（或交由独立对象存储托管），不给容器解析上传文件的机会。
2. **裸输出带来的前端脚本注入（XSS）**
   老代码里随处可见 `<%= request.getParameter("q") %>`、`out.print(msg)` 或未转义的 EL 表达式 `${param.name}`。这类输出不会把 `<`、`>`、`"` 转成 HTML 实体，用户输入里带入标签或事件属性就会在浏览器执行。排查时可以全局搜 `<%=`、`out.print`、`${`，修复上统一改用 JSTL 的 `<c:out value="${msg}" escapeXml="true" />` 或借助编码工具库输出。
3. **动态包含与内部转发路径失控**
   搜索 `<jsp:include`、`<jsp:forward` 和 `getRequestDispatcher(`，确认传入的路径参数是否受客户端控制。如果未做白名单约束，外部可能借机包含或转发到原本受保护的内部视图（包括 `WEB-INF` 下的页面）。
4. **业务逻辑直接写在公开目录的 JSP 里**
   Servlet 规范规定 `WEB-INF` 目录禁止浏览器直接通过 URL 访问，只能由服务端内部 `forward` 转发过去。但不少早期项目习惯把 `do_login.jsp`、`user_manage.jsp` 直接丢在 `webapp` 根目录，里面甚至直接写了 `java.sql.*` 查库逻辑；如果全局 Filter 又漏配了该路径，就会直接暴露未授权接口。规范做法是所有受保护的 JSP 统一放进 `WEB-INF/views/`，只允许走受控的 Controller/Servlet 转发。

---


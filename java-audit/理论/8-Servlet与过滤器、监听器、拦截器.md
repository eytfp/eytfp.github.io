# 8-Servlet与过滤器、监听器、拦截器

拿到一套传统 JavaWeb 或老版本 SpringMVC 源码，最先要搞明白的往往不是业务写了什么，而是「一个 HTTP 请求发过来，到底先经过了哪些类，最后怎么落到具体方法上的」。这一整条入站链条里，唱主角的就是 Servlet 规范的三大组件（Servlet、Filter、Listener）以及框架层的 Interceptor。

---

## 一、请求怎么找到对应的 Servlet

Servlet 本质上是一个实现了 `javax.servlet.Servlet` 接口（Jakarta EE 9+ 改包名为 `jakarta.servlet.Servlet`）的 Java 类，运行在 Tomcat、Jetty 这类 Web 容器里。平时写业务不会直接去实现顶层接口，而是继承 `HttpServlet`，按需重写 `doGet()`、`doPost()` 等方法。

容器管理 Servlet 实例采用的是**单例多线程**模式——整个应用里通常只有一个实例，多个并发请求共享它。也正因为这个特性，在 Servlet 类里声明成员变量存用户态数据非常危险，并发一高就会出现不同用户的数据串读，请求级数据只能放方法局部变量或 `HttpServletRequest` 属性里。

一个 Servlet 从加载到退出，会按顺序走完四个节点：

```mermaid
flowchart LR
    A["首次请求或启动时实例化"] --> B["init() 执行一次"]
    B --> C["service() 按 HTTP Method 分发"]
    C --> D["doGet() / doPost() 处理业务"]
    D --> E["容器关闭时 destroy() 执行一次"]
```

### 两种路由注册方式与一个隐藏开关

容器靠映射配置决定把哪个 URL 交给哪个 Servlet：

1. **`web.xml` 显式声明**（传统项目最常见）：通过 `<servlet>` 和 `<servlet-mapping>` 里的 `<servlet-name>` 两段关联。
2. **`@WebServlet("/user/info")` 注解**（Servlet 3.0+ 支持）：直接标在类上即可生效。

这里有个排查路由时经常忽略的配置：如果 `web.xml` 根节点的 `<web-app>` 标签里带了 `metadata-complete="true"`，容器就会彻底跳过注解扫描，哪怕代码里写了 `@WebServlet` 或 `@WebFilter` 也不会注册。

---

## 二、Filter、Listener 与 Interceptor 的分工和顺序

实际项目里，鉴权、编码统一、参数清洗、日志记录这些横切逻辑不会塞进每个 Servlet，而是交给过滤器、监听器和拦截器。

### 1. Listener：最早启动的「事件订阅者」

Listener 实现 `ServletContextListener`、`HttpSessionListener` 或 `ServletRequestListener` 等接口，负责监听容器、会话或请求的生老病死。容器启动阶段，**Listener 的初始化早于 Filter，Filter 又早于 Servlet**。传统 SSM 项目里常见的 `ContextLoaderListener`，就是借这个时机把 Spring 根容器拉起来的。

### 2. Filter：守在容器入口的「安检门」

Filter 实现 `javax.servlet.Filter` 接口，靠 `doFilter(request, response, chain)` 拦截请求。调用 `chain.doFilter()` 才会把请求继续往下放行；不调用并直接 `return`，请求就会被挡在门外。

在现代 Spring Boot 项目里，注册 Filter 常见有三种写法，各自行为略有区别：
- `@WebFilter` 配合启动类上的 `@ServletComponentScan`：简单直接，但多个 Filter 的执行顺序不好精确控制。
- `@Bean` 返回 `FilterRegistrationBean`：可以显式设置拦截路径和 `setOrder()` 优先级，工程里最稳妥。
- 继承 Spring 提供的 **`OncePerRequestFilter`**：能保证在一次请求的内部转发（`forward`）过程中，同一个过滤器只执行一次，避免重复鉴权或重复解析流。

### 3. Interceptor：框架内部的「细粒度切面」

Interceptor 不归 Servlet 规范管，而是 SpringMVC 等 Web 框架自己的组件（`HandlerInterceptor`）。它工作在 `DispatcherServlet` 内部，直接受 Spring 容器管理，能方便地 `@Autowired` 注入 Service，还把拦截拆成了 `preHandle`（Controller 执行前）、`postHandle`（执行后视图渲染前）、`afterCompletion`（请求彻底结束，适合清理 `ThreadLocal`）三个时机。

一次完整的请求流转顺序如下：

```mermaid
sequenceDiagram
    participant C as 客户端
    participant F as Filter 链
    participant D as DispatcherServlet
    participant I as Interceptor 链
    participant B as Controller / Servlet

    C->>F: 发起 HTTP 请求
    F->>D: chain.doFilter() 放行
    D->>I: preHandle()
    I->>B: 执行业务方法
    B-->>I: 返回数据或视图
    I-->>D: postHandle() / afterCompletion()
    D-->>F: 响应回流
    F-->>C: 输出 HTTP 响应
```

| 维度 | Filter（过滤器） | Interceptor（拦截器） |
| :--- | :--- | :--- |
| 依赖环境 | Servlet 容器（Tomcat 等） | Web 框架（如 SpringMVC） |
| 拦截覆盖面 | 几乎所有请求（含静态资源、JSP、原生 Servlet） | 仅覆盖进入 `DispatcherServlet` 的请求 |
| 底层实现 | 函数回调（`FilterChain`） | 动态代理 / 反射 |
| 拿 Spring Bean | 传统配置需手动取上下文 | 原生托管，直接注入 |

---

## 三、看老项目入口与鉴权时常盯的几个点

阅读陌生项目源码时，先全局搜 `web.xml`、`<filter-mapping>`、`implements Filter`、`OncePerRequestFilter`、`implements HandlerInterceptor` 和 `addInterceptors`，基本十分钟就能摸清整套系统的入口和权限防线。实际排查中，最容易出问题的地方集中在四处：

1. **鉴权过滤器的路径判断过于粗糙**
   比如用 `request.getRequestURI().contains("/login")` 或 `endsWith(".css")` 来决定是否跳过登录校验。`getRequestURI()` 拿到的是未经容器规范化处理的原始路径，而 Tomcat 等容器在路由分发时会剥离 `;` 路径参数（如 `/admin/list;jsessionid=1` 或 `/admin/..;/login`）并对路径做折叠，前后端对同一个 URL 的理解一旦错位，鉴权就可能被绕过。相比之下，`getServletPath()` 会经过容器规范化，但最稳妥的做法仍是交给成熟安全框架（Spring Security / Shiro）统一做路径匹配。
2. **拦截后忘了 `return`**
   在 `doFilter()` 里做完 `resp.sendRedirect("/login")` 或写完 401 响应体后，如果漏写 `return`，代码会顺着往下执行 `chain.doFilter(request, response)`，等于白拦了一场。
3. **只配了 Interceptor，却留着原生 Servlet 或公开 JSP**
   拦截器只管 `DispatcherServlet` 里面的 Controller。如果老系统迁移不彻底，还保留着直接映射的 `HttpServlet` 或放在 `webapp` 根目录下的 `.jsp`，这些请求压根不走 SpringMVC，自然也不会经过 `HandlerInterceptor`。
4. **多 Filter 顺序错位**
   `web.xml` 里按 `<filter-mapping>` 的声明顺序执行；全用 `@WebFilter` 注解时默认按类名字母序排列。如果编码过滤器或路径清洗过滤器排在了鉴权过滤器后面，往往会导致校验逻辑拿到的参数状态和预期不一致。

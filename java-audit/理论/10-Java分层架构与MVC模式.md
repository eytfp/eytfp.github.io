# 10-Java分层架构与MVC模式

刚把一个开源 Java 项目拉进 IDEA 时，最让人头大的往往不是某行代码看不懂，而是点开 `src/main/java` 之后冒出十几个包，不知道请求从哪进、数据往哪流。其实绝大多数商业或开源 JavaWeb 项目都遵循着同一套工程约定——**分层架构 + MVC 模式**。把这套「项目地形图」装进脑子里，不管面对多大的源码库，五分钟内就能摸清骨架。

---

## 一、先看包结构：拿到陌生源码的常规落脚点

一个标准的 Spring Boot + MyBatis 项目，`src/main` 下面固定分成 `java`（源码）和 `resources`（配置与资源）两块。看陌生项目时，可以按下面的顺序扫一遍目录：

1. **先翻根目录 `pom.xml` 和 `resources/application.yml`**：摸清用了什么框架、什么版本依赖、数据源和文件上传路径配在哪、有没有开奇怪的调试开关。
2. **再看 `filter/`、`interceptor/`、`aspect/`、`config/`**：搞清楚全局鉴权是怎么做的、哪些路由放行了、有没有自定义权限注解（`annotation/`）配合 AOP 切面生效。
3. **最后顺着业务目录往下读**：

| 目录 / 包名 | 职责定位 | 读码时重点看什么 |
| :--- | :--- | :--- |
| `controller/` | 表现层入口，映射 HTTP 路由 | 接收了哪些外部参数、有没有挂权限注解 |
| `service/` & `service/impl/` | 业务编排与事务边界（`@Transactional`） | 业务规则、数据归属校验（防越权） |
| `dao/` 或 `mapper/` | 持久层接口 | 与数据库交互的方法签名 |
| `resources/mapper/*.xml` | MyBatis SQL 映射文件 | 具体 SQL 语句、有没有 `${}` 拼接 |
| `entity/`（或 `pojo/`、`domain/`） | 与数据库表字段对应的实体 | 表结构里有哪些敏感字段（角色、余额、密码） |
| `dto/`、`vo/` | 入参传输对象 / 出参展示对象 | 有没有和 `entity` 混用 |
| `utils/`、`constant/` | 通用工具类与常量 | 文件、HTTP、加解密、反射等公共封装 |
| `resources/static/` & `templates/` | 静态文件与服务端模板 | 前端页面、Thymeleaf/Freemarker 模板 |

---

## 二、三层架构和 MVC 到底怎么对应

初学者经常把「三层架构」和「MVC」混在一起，其实它们是两个不同维度的划分：

- **三层架构**是从整个服务端工程的职责切分：**表现层（Controller / Servlet） → 业务层（Service） → 持久层（DAO / Mapper）**。
- **MVC（Model-View-Controller）**是围绕 Web 交互流程拆出的三个角色：**Controller** 接请求做调度，**Model** 管数据和业务逻辑，**View** 管页面展示（前后端分离后，View 移到了前端框架，后端只吐 JSON）。

把两张图叠在一起看就非常直观：**MVC 的 C 对应表现层，V 对应前端视图，而 M 实际上把三层里的业务层（Service）和持久层（DAO/Entity）打包在了里面**。SpringMVC 就是把这套模式落地到 Java 里的代表框架。

---

## 三、Entity、DTO、VO 混用会惹出什么麻烦

《阿里巴巴 Java 开发手册》里特意强调过不同分层对象要隔离，这不只是代码洁癖，也直接关系到数据安全。

最典型的反面案例是**批量赋值（Mass Assignment）**和**敏感字段透出**：
- 假如用户表实体 `User` 里有 `id`、`username`、`nickname`、`password`、`role` 五个字段。
- 开发图省事，在「修改个人资料」接口里直接拿 `User` 实体接前端提交的 JSON，Service 层拿到后直接 `userMapper.updateById(user)`。原本页面表单只让改 `nickname`，但如果请求包里多塞一个 `"role": "ADMIN"`，Spring 参数绑定就会老老实实把它填进 `User` 对象并写进库里。
- 同样地，查询接口如果直接把 `User` 实体序列化成 JSON 返回给前端，而不是转成只含公开字段的 `UserVO`，数据库里的 `password` 哈希、内部状态位就很可能一并泄露出去。

所以规范的工程写法里，入参用专属的 `UpdateProfileDTO`（只留允许改的字段），出参用 `UserVO`（只留允许看的字段），实体 `Entity` 只在 Service 和 DAO 之间流转。

---

## 四、借分层做正向追码和逆向溯源

理解分层后，看源码排查问题就会形成两条非常清晰的路线：

```mermaid
flowchart LR
    S["Source 入口（Controller / Filter）"] -->|"正向追踪：盯参数怎么流转与校验"| M["Service / Utils"]
    M --> K["Sink 敏感操作（Mapper XML / 文件 IO / 命令 / 反射）"]
    K -.->|"逆向溯源：查谁调了它，外部能否触达"| M
    M -.-> S
```

- **正向追踪（Source → Sink）**：从 `controller/` 或功能点抓包对应的路由出发，顺着方法调用一路跟进 `service/`、`utils/` 和 `mapper/`，重点观察两件事：一是外部参数在流转过程中经过了哪些清洗或转换；二是跨层调用有没有出现「推诿型漏校验」——比如 Controller 以为 Service 查了订单归属权，Service 以为 Controller 拦过了，结果两头都没查，直接留下水平越权。
- **逆向溯源（Sink → Source）**：全局搜危险操作（比如 XML 里的 `${`、文件读写、HTTP 客户端、反序列化），在 IDEA 里用 `Alt + F7`（Find Usages）一层层往上找调用方，看有没有路径能一直连回对外暴露的 Controller。

这里还要特别留意 `utils/` 目录：公共工具类通常不感知业务上下文，一个写得不够严谨的文件下载或网络请求工具方法，只要被项目里任意一个 Controller 传了不可控参数进去，就会把局部缺陷放大成全站风险。把安全兜底（如路径规范化校验、安全解析配置）尽量下沉到工具层和 Service 层，比寄希望于每个 Controller 自己记得做校验靠谱得多。

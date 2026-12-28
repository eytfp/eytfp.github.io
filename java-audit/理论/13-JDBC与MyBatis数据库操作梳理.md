# 13-JDBC与MyBatis数据库操作梳理

不管是老派的纯 Servlet 项目，还是现在遍地开花的 Spring Boot 微服务，只要后端连关系型数据库，最底下跑的都是 **JDBC**；只不过为了摆脱手写连接释放、逐列取 `ResultSet` 的体力活，工程里大多会在上面包一层 **MyBatis**（或 MyBatis-Plus）。看懂这两层是怎么拼 SQL、怎么传参的，基本就能把 SQL 注入的成因看透八成。

---

## 一、原生 JDBC 六步曲与驱动自动注册

JDBC 是 JDK 在 `java.sql` 包下定好的统一规范，MySQL、PostgreSQL、Oracle 各自提供驱动 JAR 包去实现它。一次完整的原生查询固定走六步：

1. 加载驱动（JDBC 4.0 起，驱动包通过 `META-INF/services/java.sql.Driver` 的 SPI 机制自动注册，老代码里常见的 `Class.forName("com.mysql.cj.jdbc.Driver")` 现在已非必需）。
2. 通过 `DriverManager.getConnection(url, user, password)` 拿到数据库连接 `Connection`（生产项目通常由 HikariCP、Druid 这类连接池托管）。
3. 创建执行器 `Statement` 或 `PreparedStatement`。
4. 执行 SQL（查询走 `executeQuery()`，增删改走 `executeUpdate()`）。
5. 遍历 `ResultSet` 取出字段。
6. 按先开后关顺序释放 `ResultSet` → `Statement` → `Connection`（现代写法直接放进 `try-with-resources` 自动关闭）。

---

## 二、`Statement`、`PreparedStatement` 与 MySQL 预编译细节

JDBC 安全的分水岭就在第三步——选了 `Statement` 还是 `PreparedStatement`：

```java
// 拼接写法：输入直接改变 SQL 语法树
Statement stmt = conn.createStatement();
ResultSet rs1 = stmt.executeQuery("SELECT id, username FROM user WHERE username = '" + username + "'");

// 参数化写法：模板固定，参数独立绑定
PreparedStatement pstmt = conn.prepareStatement("SELECT id, username FROM user WHERE username = ?");
pstmt.setString(1, username);
ResultSet rs2 = pstmt.executeQuery();
```

`PreparedStatement` 的核心思想是**代码与数据分离**：SQL 骨架先用 `?` 占好坑，外部变量只作为纯数据值填进去，不会再被当成 SQL 关键字或引号闭合符解析。

这里顺便补一个很多人没留意的 MySQL 驱动底层细节：**MySQL Connector/J 默认开启的是「客户端模拟预编译」**（`useServerPrepStmts=false`），也就是驱动在 Java 客户端本地对参数做严格转义后再发给 MySQL，而不是发真正的服务端 `PREPARE / EXECUTE` 协议包；只有显式在 JDBC URL 里加上 `useServerPrepStmts=true` 才会启用真正的服务端预编译。无论哪种模式，只要严格遵守 `?` 占位符，常规 SQL 注入都能防住；但如果开发自己把变量直接拼进了 `conn.prepareStatement("... " + input)` 的模板里，那就算用了 `PreparedStatement` 也是「假预编译」，照样有注入。

---

## 三、MyBatis 怎么把 Java 接口和 XML 串起来

MyBatis 属于半自动 ORM：它不替你凭空写 SQL，而是把 SQL 集中写在 XML（或注解）里，框架负责连接调度、参数绑定以及把查询结果自动映射成 Java 实体。

在 Spring Boot 项目里，通常靠三处配置把接口和 SQL 绑在一起：
- 启动类加 `@MapperScan("com.example.demo.mapper")`（或在接口上标 `@Mapper`），让框架为接口创建动态代理 Bean。
- `application.yml` 里通过 `mybatis.mapper-locations=classpath:mapper/*.xml` 指定 XML 路径。
- XML 根标签 `<mapper namespace="com.example.demo.mapper.UserMapper">` 对应接口全限定名，里面每个 `<select id="getUserById">` 的 `id` 对应接口里的方法名。

```mermaid
flowchart LR
    A["Controller / Service"] --> B["UserMapper 接口代理"]
    B -->|"namespace + id 精准绑定"| C["UserMapper.xml SQL 标签"]
    C -->|"底层转为 JDBC 执行"| D["数据库"]
```

---

## 四、`#{}` 与 `${}` 的分水岭，以及动态 SQL 的正确写法

MyBatis 里有两种取值语法，差别一目了然：
- **`#{param}`**：编译成 JDBC 的 `?` 占位符并走参数绑定，安全。
- **`${param}`**：解析 SQL 前直接做纯文本字符串替换，等价于 `Statement` 拼接，高危。

审代码排查 SQL 注入时，全局搜 `${`、`createStatement(`、`JdbcTemplate`、`createNativeQuery(` 是基本动作；用 MyBatis-Plus 的项目还要额外搜 `.apply(`、`.last(`、`.inSql(` 和 `.orderBySql(` 这几个允许塞原始 SQL 片段的 Wrapper 方法。

为什么开发明明知道 `#{}` 安全，项目里还是经常冒出 `${}`？因为下面四个业务场景用 `?` 占位符直接写会报错或失效，不少人就图省事改成了 `${}`：

| 高发业务场景 | 常见错误写法（存在注入） | 推荐安全写法 |
| :--- | :--- | :--- |
| `LIKE` 模糊查询 | `WHERE name LIKE '%${kw}%'` | `WHERE name LIKE CONCAT('%', #{kw}, '%')` |
| `IN` 集合查询 | `WHERE id IN (${ids})` | 使用 `<foreach collection="ids" item="id" open="(" separator="," close=")">#{id}</foreach>` |
| `ORDER BY` 排序 | `ORDER BY ${field} ${dir}` | Java 层用白名单 `Map` / `switch` 把前端入参映射为写死的列名与 `ASC`/`DESC` |
| 动态分表/动态列 | `SELECT * FROM ${tableName}` | 同样在 Java 层做严格白名单表名校验，绝不直拼外部入参 |

最后再顺带提一条容易被忽略的边缘风险：**可控 JDBC URL**。部分低代码平台、BI 报表系统或数据源管理后台允许用户自行填写数据库连接串。如果未对连接协议和附加参数做严格限制，部分数据库驱动（例如旧版 MySQL 驱动的特定参数组合或 H2、PostgreSQL 驱动特性）在建立连接阶段就可能触发意料之外的本地文件读取或反序列化行为，因此数据源配置接口务必严格限制访问权限并校验允许的连接协议与参数白名单。

---

## 免责声明

本文仅用于本地授权环境下的 Java 数据库访问机制与代码审计学习，严禁对未授权目标进行任何测试行为，请严格遵守相关法律法规。

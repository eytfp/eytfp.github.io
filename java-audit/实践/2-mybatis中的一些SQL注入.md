# 2-mybatis中的一些SQL注入

[TOC]

继续看sqlidemo,这个项目里面有简单的JDBC和mybatis的漏洞示范代码，我们看到本次的主要代码

![image-20261130140201787](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261130140201787.png)

## 1 先理清思路

按照一般的Java项目，也会有多个层级，按照我在6-Java 项目目录学习笔记.md中所写，一般是**Controller → Service → Mapper → 数据库**。但是这里好像少了一个service，因为太简单了。



**同时本文由于只是一个demo，所以只有Controller → Mapper → 数据库。**



## 2 开始

我们审计代码需要逆向审计，从编写SQL语句的地方进行反向审计，那么mybatis的SQL语句编写在哪里，一般是在mapper层，既可以是直接定义SQL语句，也有概率用注解的方式。**先看mapper层**。

![image-20261130155418704](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261130155418704.png)

```
    <select id="orderbyInjection" parameterType="String" resultMap="User">
        select * from users order by ${sort} asc
    </select>
    

    <select id="likeInjection" parameterType="String" resultMap="User">
        select * from users where username like '%${username}%'
    </select>
```

第一段代码：接收一个字符串参数 `sort`，拼到 `order by` 后面，动态指定排序字段。 业务场景：前端传 `sort="id"` / `sort="username"`，实现按不同字段升序排序。

第二段代码：模糊查询用户名，在用户名前后拼接 `%`，实现包含匹配（搜索用户名包含传入关键词的用户）。

这里面最主要还是因为用了$进行占位，不如#安全，具体原因如下：

`${变量}`：MyBatis 的**字符串直接替换**，不会加引号、不做预编译，就是把传入的内容原样拼到 SQL 字符串里；

`#{变量}`：**预编译占位符**（?），JDBC 预编译，自动转义，防止 SQL 注入；

所以这里很清晰了，原因以及找到，可以确定这两段代码存在SQL注入，那我们开始一层一层跳转

**可以摁住Ctrl在点击likeInjection跳转，也可以直接点击旁边这个都可以跳转上一层**

![image-20261130161008943](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261130161008943.png)

然后我们进入了UserMapper 类中，先看下面这段代码，这是 MyBatis 注解写法，**典型 in 场景 SQL 注入**。

![image-20261130161317130](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261130161317130.png)

同理，下面这段注解也有不少的问题，本意是根据用户名精确匹配查询用户。但是 `${username}` 是 MyBatis 字符串直接替换，把传入的内容原样拼进 SQL，SQL注入产生了。

![image-20261130161553135](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261130161553135.png)

我们继续往上找，摁住Ctrl，点击likeInjection，直接到了MybitsController.java，这里算是最高层了

![image-20261130162237066](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261130162237066.png)

我大概描述一下Controller和Mapper作用，有此其实也能理解大致思路

**controller（控制层）**

接 HTTP 请求的。前端访问一个 URL，先到对应 controller 的方法，接收参数、做基本校验，然后调 service，最后把结果返回成 JSON。常用注解 `@RestController`（返回值直接写成 JSON）、`@GetMapping`/`@PostMapping`（声明接口路径）。

规矩：controller 里别写复杂业务，只做"接请求 → 调 service → 返回"。



**mapper（数据访问层）**

只负责和数据库打交道，增删改查（CRUD：Create 增、Read 查、Update 改、Delete 删）。MyBatis 系叫 mapper，JPA 叫 repository，老 JDBC 项目叫 dao，本质一回事。注解 `@Mapper` 或 `@Repository`。

这一层不写业务判断，只提供数据读写。SQL 要么写在接口注解里，要么写在 resources/mapper 下对应的 XML 里。



## 3 逻辑思路

本段src/main/java/com/example/demo/mybatisinjection的业务逻辑为下

1. 前端请求到 MybitsController的对应方法，收到数据，做基本校验。
2. Controller 调 UserMapper，然后调 mapper。
3. UserMapper 按 XML 里的 SQL 查 user 表，，返回给 controller。
4. Controller 将响应给前端。



这里就不再调试了，因为一招鲜吃遍天，原理和上一篇文章一模一样，不继续扩充文字了。



## 4 修复阶段

（1）in 在查询某个范围数据是会用到多个参数，在 Mybtis中如果直接使用占位符`#{}`进行查询会将这些参数看做一个整体，查询会报错。

常见错误代码

```
select * from users where id in (${params})
```

正确代码

```
<!-- where in 查询场景 -->
<select id="select" parameterType="java.util.List" resultMap="BaseResultMap">
    SELECT *
    FROM user
    WHERE name IN
    <foreach collection="names" item="name" open="(" close=")" separator=",">
      #{name}
    </foreach>
</select>
```

（2）使用like语句进行查询时如果使用占位符`#{}`查询时程序会报错，比如下面

```
select * from users where username like '%#{username}%'
```

但是使用拼接符`${}`对参数进行查询，会造成了SQL注入漏洞。如下

```
select * from users where username like '%${username}%'
```

正确的做法

```
SELECT * FROM users WHERE name like CONCAT("%", #{name}, "%")
```

（3）对表,字段名称应该采取白名单

```
// 插入数据用户可控时，应使用白名单处理
// example for order by

String orderBy = "{user input}";
String orderByField;
switch (orderBy) {
    case "name":
        orderByField = "name";break;
    case "age":
        orderByField = "age"; break;
    default:
        orderByField = "id";
}
```

（4）在原生JDBC下采取如下此类代码或许可以更好

```
// 一般查询场景
String sql = "SELECT * FROM users WHERE name = ?";
PreparedStatement pre = conn.prepareStatement(sql);
pre.setString(1, name);
ResultSet rs = pre.executeQuery();

// like 模糊查询场景
String sql = "SELECT * FROM users WHERE name like ?";
PreparedStatement pre = conn.prepareStatement(sql);
pre.setString(1, "%"+name+"%");
ResultSet rs = pre.executeQuery();

// where in 查询场景
String sql = "select * from user where id in (";
Integer[] ids = new Integer[]{1,2,3};
```

（5）在使用了Mybatis XML Mapper采取如下此类代码或许可以更好

```
<!-- 一般查询场景 -->
<select id="select" parameterType="java.lang.String" resultMap="BaseResultMap">
    SELECT *
    FROM user
    WHERE name = #{name}
</select>

<!-- like 查询场景 -->
<select id="select" parameterType="java.lang.String" resultMap="BaseResultMap">
    SELECT *
    FROM user
    WHERE name like CONCAT("%", #{name}, "%")
</select>

<!-- where in 查询场景 -->
<select id="select" parameterType="java.util.List" resultMap="BaseResultMap">
    SELECT *
    FROM user
    WHERE name IN
    <foreach collection="names" item="name" open="(" close=")" separator=",">
      #{name}
    </foreach>
</select>
```

（6）在Mybatis Criteria情形下采取如下此类代码或许可以更好

```
public class UserDO {
    private Integer id;
    private String name;
    private Integer age;
}

public class UserDOExample {
    // auto generate by Mybatis
}

UserDOMapper userMapper = session.getMapper(UserDOMapper.class);
UserDOExample userExample = new UserDOExample();
UserDOExample.Criteria criteria = userExample.createCriteria();

// 一般查询场景
criteria.andNameEqualTo("foo");

// like 模糊查询场景
criteria.andNameLike("%foo%");

// where in 查询场景
criteria.andIdIn(Arrays.asList(1,2));

List<UserDO> users = userMapper.selectByExample(userExample);
```


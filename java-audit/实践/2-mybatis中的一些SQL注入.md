# 2-mybatis中的一些SQL注入

[TOC]

## 1 sqlidemo

### （1）理清思路

继续看sqlidemo,这个项目里面有简单的JDBC和mybatis的漏洞示范代码，我们看到本次的主要代码

![image-20261130140201787](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261130140201787.png)



按照一般的Java项目，也会有多个层级，按照我在6-Java 项目目录学习笔记.md中所写，一般是**Controller → Service → Mapper → 数据库**。但是这里好像少了一个service，因为太简单了。



**同时本文由于只是一个demo，所以只有Controller → Mapper → 数据库。**



### （2） 开始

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



### （3） 逻辑思路

本段src/main/java/com/example/demo/mybatisinjection的业务逻辑为下

1. 前端请求到 MybitsController的对应方法，收到数据，做基本校验。
2. Controller 调 UserMapper，然后调 mapper。
3. UserMapper 按 XML 里的 SQL 查 user 表，，返回给 controller。
4. Controller 将响应给前端。



这里就不再调试了，因为一招鲜吃遍天，原理和上一篇文章一模一样，不继续扩充文字了。



### （4） 修复阶段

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

## 2 java-sec-code-master

代码在https://github.com/eytfp/daima有，这是我得一个仓库专门用来放这代码资料的，也可以网上下载

![image-20261201085257429](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201085257429.png)

### （1）开始前准备

这些都是要配置，不然概率启动不了

| 工具                 | 版本                     | 怎么确认 / 注意啥                                            |
| :------------------- | :----------------------- | :----------------------------------------------------------- |
| **Tomcat**           | **8.5.x / 9.0.x**        | 解压配 `CATALINA_HOME`，跑 `bin/startup.bat`，访问 `localhost:8080` 看到猫页就对了；**WAR 包项目必备** |
| JDK（也就是 Java 8） | Oracle/OpenJDK 1.8.0_161 | 命令行敲 `java -version`，显示 1.8 就对了                    |
| Java 版本            | Java 8                   | 装好 JDK 就自带，不用单独装；别用 Java 11/17                 |
| Maven                | apache-maven-3.8.8       | 敲 `mvn -v` 能看到版本号就行                                 |
| Maven 镜像           | 阿里云镜像               | 配一下 `settings.xml`，下依赖快很多                          |
| MySQL                | 5.7.26                   | 建个专门给审计用的账号，别用 root                            |
| IDEA                 | 2021 以后都行            | 记得把编码设成 UTF-8                                         |

然后就是数据库配置，我这边如果碰到sql文件，一般是phpMyAdmin4.8.5或者Navicat

![image-20261201091132439](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201091132439.png)



不过如果sql文件里面没有创建数据库的操作还得手动创建一个数据库

![image-20261201091455906](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201091455906.png)

![image-20261201091553592](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201091553592.png)

那我这边直接启动了

![image-20261201092510857](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201092510857.png)

### （2）开始审计，逻辑同sqlidemo里面一样

我们主要看SQL注入的漏洞，又因为这是mybatis，我们直接看mapper层，而且这里就一个mapper文件，注意到src/main/resources/mapper/UserMapper.xml

![image-20261201093056791](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201093056791.png)

![image-20261201093324353](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201093324353.png)

我们这边注意到有两处使用了$进行直接拼接，我们先看上面findByUserNameVuln02，如下

```
    <select id="findByUserNameVuln02" parameterType="String" resultMap="User">
        select * from users where username like '%${_parameter}%'
    </select>
```

这段代码业务意图是用户名模糊搜索，说明传入参数类型是字符串； 然后将查询结果映射到 User 实体。那总会有参数传入，我们跟踪一下findByUserNameVuln02，



我们摁住Ctrl，再点击findByUserNameVuln02，跳转到UserMapper.java，

![image-20261201094036295](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201094036295.png)

这边传入的是username，我们可以继续跟踪到Controller层看一下，摁住Ctrl，点击findByUserNameVuln02，选择SQLI.java

![image-20261201094859538](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201094859538.png)

好的，跟踪到这，我们已经可以看到前端接口了，是/mybatis/vuln02，前端传入的变量是username

![image-20261201095112628](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201095112628.png)

那我们再返回去看到UserMapper.xml,既然是这样的，可以构造payload了

```
    <select id="findByUserNameVuln02" parameterType="String" resultMap="User">
        select * from users where username like '%${_parameter}%'
    </select>
```

*http://localhost:8080/sqli/mybatis/vuln02?username=joychou' or '1'='1*--+

不过这里似乎有逻辑问题，你不登录就无法注入，应该是我这里某个工具版本太高导致的，那我暂时没有办法了，我登录后注入成功

![image-20261201100253971](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201100253971.png)

其余的都不太好测试，问题有点多，调试的话就一步也不再展示了



## 3 sqlilab-Jsp-master

### （1）开始前准备同上

代码在https://github.com/eytfp/daima，可自行寻找

![image-20261201100647167](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201100647167.png)

### （2）开始审计源码

具体情况可以看Readme

![image-20261201101657459](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201101657459.png)

其它的不多说了都同上，这里数据库可以不用提前创建，可以直接导入SQL文件

![image-20261201102101987](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201102101987.png)

再配置一下tomcat，启动这个项目看看效果

![image-20261201102336344](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201102336344.png)

![image-20261201102353183](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201102353183.png)

**这个有点像sqli-labs靶场，不过这个是Java版本的，真不错，不过关卡太多大部分估计只能看看了**

先看src/main/webapp/less1.jsp，这个jsp前面是HTML，中间才是可以审计的jsp 代码，

![image-20261201133606173](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201133606173.png)

我们看看这些核心代码，开始解读一下

![image-20261201133813803](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201133813803.png)

这个靶场还是太明显了，一眼看出来哪里有点问题，这里居然用“+”号，那估计十有八九是拼接，不过追踪一下看一下前端接口

```
<%
    String id = request.getParameter("id");
    ResultSet rs = null;
    SqlConnection con = new SqlConnection();
    if(id != null) {
        String sql ="SELECT * FROM users WHERE id='" + id + "' LIMIT 0,1";
        try {
            rs = con.select(sql);
            if(rs.next()) {
%>
```

摁住Ctrl，点击select，发现直接来到SqlConnection.java，直接到Controller层了，这几个项目都是这样，有点太过有条理了

![image-20261201134514415](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201134514415.png)

![image-20261201134549043](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201134549043.png)

看一下代码，代码也是不安全，居然用了createStatement()方法，这个方法上一篇文章讲过，不安全，算是直接拼接用户输入。

```
    public ResultSet select(String sql) throws SQLException {
        con = myConnection();
        if(con!=null){
//            try {
                stmt =con.createStatement();
                rs= stmt.executeQuery(sql);
//                request.setAttribute("error",null);
//            } catch (SQLException e) {
//                request.setAttribute("error",e.getMessage());
//                e.printStackTrace();
//            }
        }
        return rs;
    }
```

这个类下面还有其他方法，比如 update呀，insert呀等等，本质上都是使用 createStatement 来执行 sql 语句的。那看来了没有一个是安全的

![image-20261201135047045](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201135047045.png)

在前端进行注入测试,这个靶场后续还可以打一下，虽然逻辑可能有些许和php写的靶场有区别，但是payload好像又没什么区别。

| 步骤       | payload                                                      | 结果                               |
| :--------- | :----------------------------------------------------------- | :--------------------------------- |
| ① 找注入点 | `?id=1'`                                                     | 报 MySQL 语法错误 → 单引号字符型   |
| ② 判断列数 | `?id=1' order by 3--+` 正常，`order by 4--+` 报 `Unknown column` | **3 列**                           |
| ③ 找回显位 | `?id=-1' union select 1,2,3--+`                              | 第 2 列回显（`Your Login name:2`） |
| ④ 查库名   | `?id=-1' union select 1,database(),version()--+`             | 库名 `security`                    |
| ⑤ 拖数据   | `?id=-1' union select 1,group_concat(concat(username,0x3a,password)),3 from users--+` | 全部账号密码                       |

![image-20261201140540316](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261201140540316.png)

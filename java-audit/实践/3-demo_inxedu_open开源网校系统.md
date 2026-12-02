# demo_inxedu_open开源网校系统

[TOC]

下载地址，直接从GitHub或者gitee下载即可

[GitHub - Guangzhan/demo_inxedu_open: 免费开源网校系统源代码轻松搭建在线教育平台 · GitHub](https://github.com/Guangzhan/demo_inxedu_open)

https://gitee.com/inxeduopen/inxedu

## 1 前期准备

这里可以看一下使用教程

![image-20261202084721323](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202084721323.png)

数据库连接密码改一下，然后不用提前创建数据库了，直接运行SQL文件即可

![image-20261202084901733](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202084901733.png)

如果修改了原始文件，记得先clean再package这个war包，最后将新的war包放在tomcat下面，启动

![image-20261202085800752](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202085800752.png)





## 2 从源码入手(依旧是找SQL注入)

**之前几个都是直接从Mapper层就到了Controller层，demo过于明显，这次找一个较真实的看看全过程。**

上一个sqlilab-Jsp-master我们直接找mapper文件查看找漏洞点，但是这里似乎不行

![image-20261202090738218](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202090738218.png)

这里mapper文件太多了，我们直接搜索${，Ctrl+Shift+F，限定一下为.xml

![image-20261202091358051](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202091358051.png)

### （1）从mapper层找到入口

我们直接看到src/main/resources/mybatis/inxedu/article/ArticleMapper.xml的第97行

![image-20261202091651345](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202091651345.png)

- `id="deleteArticleByIds"`：Mapper 接口对应的方法名
- `parameterType="java.lang.String"`：入参是字符串类型
- `${value}`：**直接字符串拼接，不是预编译占位符**
- 业务意图：传入类似 `1,2,3` 这样的字符串，实现 `IN(1,2,3)` 批量删除文章

这里也能轻易看出来，这个地方不安全，同时我们也可以通过这个方法名向上跟踪。目前的mapper层是**专门负责和数据库交互，执行 SQL，完成数据增删改查**。也常叫 DAO 层（Data Access Object，数据访问对象）

然后我们全局搜索一下deleteArticleByIds，跳转到了ArticleDao.java，它和ArticleMapper.xml大差不差，`ArticleMapper.xml` → MyBatis 映射文件，`ArticleDao.java` → 接口

![image-20261202093307291](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202093307291.png)

### （2）到ServiceImpl层

摁住Ctrl，点击deleteArticleByIds，跳转到ArticleServiceImpl.java

![image-20261202093737801](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202093737801.png)

`erviceImpl` 是 **Service 接口的实现类**，属于业务层（Service 层）。主要职责是**编排业务逻辑**，**事务控制**，**调用 Mapper（DAO）**，这里也可以清晰看到有判断逻辑，作用如下

![image-20261202094131187](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202094131187.png)

1. 判断数组非空
2. for 循环拼接逗号分隔字符串
3. 把拼接好的字符串传给 Dao，先后执行两条删除 SQL：
   - 删除文章主表：`articleDao.deleteArticleByIds(ids)`
   - 删除文章内容附表：`articleDao.deleteArticleContentByArticleIds(ids)`

最终删除的文章的值是Ids，这个来自articleIds，我们继续跟踪这个方法

### （3）到Controller层

我们摁住Ctrl，点击deleteArticleByIds，直接跳转到了AdminArticleController.java

Controller 层，也叫控制层，是整个后端接口的入口。 它负责接收前端发送过来的 HTTP 请求，获取请求里的参数，调用对应的 Service 层方法去处理业务，最后把处理结果封装成响应返回给前端。

![image-20261202095150793](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202095150793.png)

注解 `@RequestMapping("/delete")`，代表访问路径是 `/delete`。 返回值类型是 `ModelAndView`，这是 SpringMVC 用于视图跳转的对象，里面可以设置要跳转的页面地址。

方法接收 `HttpServletRequest request`，用来获取请求里的参数。

1. 先新建一个 `ModelAndView` 对象 `model`。
2. `model.setViewName(this.getRequestUri(request));`：设置默认跳转地址，调用方法拿到当前请求的 URI 作为视图名。
3. `request.getParameterValues("articelId")`：获取请求中名字为 `articelId` 的一组参数，存入字符串数组 `aridArr`。
4. 判断数组不为空、长度大于 0 时，调用本类的私有方法 `deleteArticle(aridArr)`。
5. 如果代码执行抛出异常，进入 catch 块：调用 `setExceptionRequest` 设置异常对应的跳转视图，同时打印错误日志。
6. 最后返回这个 `ModelAndView` 对象，交给 SpringMVC 去跳转页面。

这里也可以看出似乎并没有什么过滤操作，还有一个service层



### （4）到service层

摁住Ctrl点击deleteArticleByIds，来到了ArticleService.java

Service 层也就是业务层，处在 Controller 层和 Dao（Mapper）层中间。它负责封装业务流程，接收 Controller 传过来的数据，编排一整套业务动作，再去调用 Dao 层和数据库交互。

- `ArticleService.java`：**Service 接口**，定义对外提供的业务方法（只声明，不写实现）
- `ArticleServiceImpl.java`：**Service 实现类**，实现上面这个接口，写业务代码

![image-20261202100141565](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202100141565.png)

这是 Service 接口里声明的一个抽象方法。 注释说明方法功能：删除文章。 入参：`String[] articleIds`，文章 ID 数组。 方法只有声明，没有方法体，用来定义这个业务层对外暴露的功能。 这个方法由对应的 `ServiceImpl` 类去实现，Controller 调用的时候，面向这个接口调用。



### （5）总结

到这里几乎是清晰了，前端接口知道了是/delete，后端发现对应前端接收的数据是直接用${}进行拼接

![image-20261202100703683](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202100703683.png)

1. **ArticleMapper.xml**：MyBatis 映射文件，用来编写 SQL 语句，和 ArticleDao.java 接口绑定。
2. **ArticleDao.java**：I 标识，是接口文件，属于 DAO 层，定义数据库操作的方法声明。
3. **ArticleServiceImpl.java**：C 标识，是 Service 接口的实现类，业务逻辑写在这里，调用 Dao 层。
4. **AdminArticleController.java**：C 标识，是 Controller 控制层，接收前端请求，调用 Service 层。
5. **ArticleService.java**：I 标识，是 Service 业务接口，定义对外暴露的业务方法声明，由 ArticleServiceImpl 实现。



**完整调用顺序： AdminArticleController → ArticleService（接口） → ArticleServiceImpl（实现） → ArticleDao（接口） → ArticleMapper.xml → 数据库**



1. **AdminArticleController（控制器）** 接收这个 POST 请求 `/admin/article/delete`，拿到表单参数 `articelId`。

2. **ArticleService（Service 接口）** 只定义抽象方法：void deleteById(String articelId);

3. **ArticleServiceImpl（Service 实现类）** 实现接口里的 `deleteById`，里面调用 Dao 层：@Override public void deleteById(String articelId) {    articleDao.delete(articelId); }

4. **ArticleDao（Mapper 接口）** MyBatis 的 Mapper 接口：void delete(@Param("articelId") String articelId);

5. **ArticleMapper.xml（核心漏洞点）**：

   ```
   <delete id="delete" parameterType="String">
       delete from article where id = ${articelId}
   </delete>
   ```

   



重点：这里用 `${articelId}`，**直接字符串拼接 SQL 语句，不会预编译**。 传入正常值：`articelId=26` 拼接后 SQL：`delete from article where id = 26`

传入注入 payload，比如 `articelId=26 or 1=1` 拼接后 SQL：`delete from article where id = 26 or 1=1` 数据库就会删除全部文章数据，这就是后续 sqlmap 扫出来注入的根源。



## 3 找接口验证一下

http://127.0.0.1:8080/admin/main

用户名addmin，密码是111111

![image-20261202101036609](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202101036609.png)

然后找一下删除接口

![image-20261202101251397](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202101251397.png)

![image-20261202101345943](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202101345943.png)

http://127.0.0.1:8080/admin/article/showlist这里有delete接口，我们开BP拦截一下

![image-20261202101902764](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202101902764.png)



成功抓到数据包，可以尝试SQL注入

![image-20261202102255036](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202102255036.png)



这边将数据包保存为文档，**开始用sqlmap跑注入**

![image-20261202103918896](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202103918896.png)

执行下面这条命令

```
python sqlmap.py -r D:\桌面\1.txt -p articelId --batch
```

![image-20261202103958174](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202103958174.png)

发现有以下几种注入方式

1. boolean-based blind：布尔盲注

2. error-based：报错注入

3. time-based blind：时间盲注

   

   执行下面这条命令

```
python sqlmap.py -r D:\1桌面\1.txt -p articelId --dbs
```

这边将我的数据库名全部爆破出来了，后续就完了，到此为止，感觉不像代码审计，更像web攻击

![image-20261202104338715](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261202104338715.png)



### 一句话总结整条链的注入路径

HTTP 数据包里的恶意 articelId → Controller 接收 → Service 透传 → Dao 透传 → Mapper.xml `${}` 直接拼进 SQL → MySQL 执行恶意 SQL → 产生注入。
# 任意文件读取漏洞实战：MRCMS 与 OASYS 代码审计

[TOC]

上一篇整理了任意文件读取和下载的基础原理以及 `java-sec-code` 的靶场案例，这篇直接上两个真实开源项目的审计实战：**MRCMS-master**（传统 SSM 架构）和 **oasys-master**（Spring Boot 架构）。两者都存在任意文件读取问题，但在触发方式和绕过细节上各有特点，正好对比着看。

---

## 1 MRCMS-master（任意文件读取与目录穿越）

### （1）环境搭建与启动

1. 下载源码：从 GitHub 获取 [https://github.com/wuweiit/mushroom](https://github.com/wuweiit/mushroom)，注意选择 **MRCMS-V3.1.1** 版本。

![image-20261214111731533](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214111731533.png)

2. 配置与部署：
   - 修改项目配置文件 `config.properties`，填好本地数据库连接信息（库名建为 `db_mrcms`），并将项目自带的 SQL 文件导入数据库。
   - 确认 Maven 和 JDK 环境正常后，使用 Maven 执行 `package` 打成 `war` 包，部署到 Tomcat 中启动。

![image-20261214123452255](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214123452255.png)

![image-20261214123203963](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214123203963.png)

3. 登录后台：项目启动后，访问 `http://localhost:8080/mrcms_war/admin/index.do`，使用默认账号密码 `admin` / `1` 登录进入后台。
   > 这里之所以要提前登录，是因为项目里配置了 `LoginInterceptor` 拦截器，会拦截所有 `/admin/` 开头的请求，未登录状态会被直接重定向到登录页。

![image-20261214130308889](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214130308889.png)

---

### （2）漏洞定位

拿到一个不熟悉的系统，一般有两种思路可以定位到文件读取点：

1. **从功能点反推源码**：登录后台后逛一圈功能菜单，会发现系统自带了“文件管理”模块。点击某个文件的“编辑”按钮时，观察地址栏或抓包可以看到请求路径是 `/admin/file/edit.do?path=...&name=...`。拿着 `/admin/file` 去 IDEA 里全局搜索（`Ctrl+Shift+F`），就能直接定位到 `src/main/java/org/marker/mushroom/controller/FileController.java`。
2. **从关键字正向搜索**：如果不想点前端页面，也可以像上一篇总结的小 tip 那样，直接在源码里全局搜索 `FileInputStream`、`BufferedReader` 或者 `new File(` 等文件读取关键字，再顺着调用链往 Controller 层回溯，同样能摸到 `FileController.java`。

![image-20261214130411255](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214130411255.png)

`FileController.java` 里面的接口很多（新建文件夹、上传、重命名、编辑等），我们重点看用于读取并编辑文本文件的 `edit` 接口。

![image-20261214130638179](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214130638179.png)

---

### （3）代码逐行分析

先把 `edit` 接口的完整代码贴出来（位于 `FileController.java` 第 127~139 行）：

```java
	@RequestMapping("/edit")
	public ModelAndView edit(@RequestParam("path") String path, @RequestParam("name") String name){
		ModelAndView view = new ModelAndView(this.viewPath + "edit");
		File file = new File(WebRealPathHolder.REAL_PATH + encoding(path + File.separator + name));
		try {
			view.addObject("data", FileTools.getFileContet(file, FileTools.FILE_CHARACTER_UTF8));
		} catch (IOException e) {
			e.printStackTrace();
		}
		view.addObject("path", encoding(path));
		view.addObject("name", encoding(name));
		return view;
	}
```

我们来逐行拆解这里的逻辑：

- **接口参数可控**：
  ```java
  @RequestParam("path") String path, @RequestParam("name") String name
  ```
  `edit` 接口接收 `path` 和 `name` 两个参数，均由前端请求直接传入，用户完全可控。

- **视图路径拼接**：
  ```java
  ModelAndView view = new ModelAndView(this.viewPath + "edit");
  ```
  这里定义了一个返回的视图对象，用来渲染前端页面。按住 Ctrl 点击 `viewPath`，会跳转到父类 `org/marker/mushroom/support/SupportController.java`：

  ![image-20261214131655612](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214131655612.png)

  `FileController` 继承了 `SupportController`，并在自身的构造方法里把 `this.viewPath` 赋值为 `"/admin/file/"`，所以这里最终指向 `"/admin/file/edit"` 视图。

- **文件路径拼接（漏洞核心点）**：
  ```java
  File file = new File(WebRealPathHolder.REAL_PATH + encoding(path + File.separator + name));
  ```
  这一行有三个地方需要注意：
  1. `File.separator` 是系统路径分隔符，在 Windows 下是 `\`，在 Linux 下是 `/`。
  2. `encoding(...)` 是 `FileController` 里的私有方法，只负责把字符串从 `ISO-8859-1` 转成 `UTF-8` 防止乱码，**没有任何安全过滤**。
  3. 跟踪 `WebRealPathHolder.REAL_PATH`，会跳转到 `org/marker/mushroom/holder/WebRealPathHolder.java`：

  ![image-20261214132100912](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214132100912.png)

  `WebRealPathHolder` 实现了 `ServletContextAware` 接口，在项目启动时通过 `sc.getRealPath("")` 获取当前 Web 应用部署在服务器上的真实根目录，并保存在静态变量 `REAL_PATH` 中。

  问题就出在这里：同文件里的 `savefolder`、`savename` 等方法在拼接路径前都调用了 `fileManager.checkPath(path)` 做路径检查，唯独 `edit` 接口漏掉了任何校验，直接把用户可控的 `path` 和 `name` 拼接到 `REAL_PATH` 后面。

- **读取文件并返回给前端**：
  ```java
  view.addObject("data", FileTools.getFileContet(file, FileTools.FILE_CHARACTER_UTF8));
  ```
  `FileTools.getFileContet()` 内部通过 `FileInputStream` 和 `BufferedReader` 按 UTF-8 编码逐行读取 `file` 的内容并拼接成字符串返回。随后通过 `view.addObject("data", ...)` 存入视图模型，前端模板渲染时直接取出 `data` 显示在页面上，从而实现文件内容回显。

> **小疑问解答：为什么访问路径是 `/admin/file/edit.do`，后面多了一个 `.do`？**
> 查看 `src/main/webapp/WEB-INF/web.xml` 可以发现，项目中 Spring MVC 的 `DispatcherServlet` 配置了 `<url-pattern>*.do</url-pattern>`。因此所有 Controller 映射的接口，外部访问时都需要带上 `.do` 后缀。

---

### （4）漏洞复现与动态调试

梳理清楚接口和参数后，我们先做一个正常路径的读取测试，访问：
`http://localhost:8080/mrcms_war/admin/file/edit.do?path=/&name=/robots.txt`

![image-20261214133120628](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214133120628.png)

可以看到页面成功回显了网站根目录下的 `robots.txt` 内容。

接下来为了确认 `REAL_PATH` 在本地的真实指向，方便准确计算目录穿越的层级，我们在 `FileController.java` 第 129、130 行下断点，然后重新发请求进行动态调试：

![image-20261214141721798](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214141721798.png)

![image-20261214141903537](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214141903537.png)

查看变量值并与本地实际部署目录对比，完全吻合（指向 Tomcat 的 `webapps\mrcms_war\` 目录）：

![image-20261214142309316](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214142309316.png)

继续步过，观察拼接后的 `file` 路径，确认与预期一致：

![image-20261214142443914](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214142443914.png)

既然已经确认 `REAL_PATH` 位于 `webapps\mrcms_war\`，那么往上跳两级（`../../`）就能到达 Tomcat 根目录。构造目录穿越 Payload 读取 Tomcat 目录下的 `RUNNING.txt`：
`http://localhost:8080/mrcms_war/admin/file/edit.do?path=/&name=../../RUNNING.txt`

![image-20261214142926834](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214142926834.png)

成功读取到 `RUNNING.txt` 的内容，任意文件读取 + 目录穿越漏洞验证完成。

---

## 2 oasys-master（任意文件读取与路径穿越绕过）

看完了传统部署在 Tomcat 下的 MRCMS，下面看一个 Spring Boot 项目 `oasys-master`。这个项目里的文件读取点同样没有过滤，但直接在浏览器里用 `../` 却会踩坑。

### （1）环境搭建与启动

1. 下载源码：从 Gitee 下载 [https://gitee.com/18612450861/oa_system?skip_mobile=true](https://gitee.com/18612450861/oa_system?skip_mobile=true)。

![image-20261214152059500](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214152059500.png)

2. 配置与启动：
   - 配置好 Maven、JDK 和 MySQL 数据库，新建数据库 `oasys` 并导入 `oasys.sql`。
   - 修改 `src/main/resources/application.properties` 中的数据库连接账号密码，直接运行 `OasysApplication` 启动项目（默认监听 `80` 端口，根路径为 `/`）。
   - 启动后访问系统并登录（同样因为项目配置了 `recordInterceptor` 拦截器，且漏洞方法参数中有 `@SessionAttribute("userId")`，需要先登录获取有效的会话 Cookie）。

![image-20261214152226020](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214152226020.png)

---

### （2）漏洞定位与代码分析

这个漏洞点同样可以通过两种方式从零定位出来：

1. **按关键字搜索**：在项目里全局搜索文件读取与流输出关键字（比如 `FileInputStream`、`IOUtils.readFully`、`getOutputStream()`），或者专门搜 `getRequestURI()`（很多项目喜欢自己截取 URI 拼文件路径，最容易漏掉校验）。筛选出 Controller 层的结果，就能定位到 `src/main/java/cn/gson/oasys/controller/process/ProcedureController.java`（同项目里的 `UserpanelController.java` 也有一处一模一样的写法）。
2. **从功能点反推**：在 OA 系统的流程审批、附件预览等功能处查看图片时，抓包可以看到请求路径以 `/show/` 开头，全局搜索 `"show/**"` 也能直接跳到这里的 `image` 方法。

![image-20261214152811422](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214152811422.png)

在审计 `show/**` 接口之前，先看一眼同一个类第 120~132 行的 `rootpath` 初始化代码，这决定了我们后面计算相对路径时的起点：

![image-20261214155550270](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214155550270.png)

```java
	private String rootpath;

	@PostConstruct
	public void UserpanelController(){
		try {
			String temp= ResourceUtils.getURL("classpath:").getPath().replace("/target/classes/","/static/attachment");
			rootpath=URLDecoder.decode(temp, "utf-8");
			System.out.println(rootpath);

		}catch (IOException e){
			System.out.println("获取项目路径异常");
		}
	}
```

可以看到，`rootpath` 在项目启动时被初始化为项目根目录下的 `static/attachment` 文件夹（例如 `.../oasys-master/static/attachment`）。

接着看第 938~956 行的图片预览接口 `image`：

![image-20261214155752830](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214155752830.png)

```java
		/**
		 * 图片预览
		 * @param response
		 * @param fileid
		 */
		@RequestMapping("show/**")
		public void image(Model model, HttpServletResponse response, @SessionAttribute("userId") Long userId, HttpServletRequest request)
				throws IOException {

			String startpath = new String(URLDecoder.decode(request.getRequestURI(), "utf-8"));
			
			String path = startpath.replace("/show", "");
			
			File f = new File(rootpath, path);
			System.out.println(f.getAbsolutePath());
			ServletOutputStream sos = response.getOutputStream();
			FileInputStream input = new FileInputStream(f.getPath());
			byte[] data = new byte[(int) f.length()];
			IOUtils.readFully(input, data);
			// 将文件流输出到浏览器
			IOUtils.write(data, sos);
			input.close();
			sos.close();
		}
```

代码逻辑非常直白：
1. `@RequestMapping("show/**")`：使用 `**` 通配符，匹配 `/show/` 后面任意层级的 URL 路径。
2. `URLDecoder.decode(request.getRequestURI(), "utf-8")`：注意 `request.getRequestURI()` 获取的是**未经过 URL 解码**的原始请求路径，代码在这里手动做了一次 UTF-8 解码。
3. `String path = startpath.replace("/show", "");`：把路径中的 `"/show"` 替换成空字符串，剩下的部分直接作为子路径。
4. `File f = new File(rootpath, path);`：将 `rootpath` 和用户可控的 `path` 直接拼接，没有任何 `../` 过滤或目录限制，随后用 `FileInputStream` 读取文件并通过 `IOUtils.write` 输出到浏览器。

---

### （3）踩坑排查：为什么直接构造 `../` 不行？

在测试时，发现 `http://127.0.0.1/show/` 是可以正常路由到这个接口的，于是尝试直接构造目录穿越去读启动类：
`http://127.0.0.1/show/../show/../OasysApplication.java`
结果发现**不行**，这是为什么呢？原因主要有三个：

1. **浏览器会提前合并 `../`**：
   如果在浏览器地址栏直接输入 `/show/../show/../OasysApplication.java`，浏览器在发送 HTTP 请求前就会先做路径规范化——第一个 `/show/../` 抵消成 `/`，第二个 `/show/../` 又抵消成 `/`，最终发给服务器的请求变成了 `/OasysApplication.java`。请求根本进不去 `show/**` 接口，自然返回 404。
2. **Tomcat 容器也会对标准 `/` 路径做规范化**：
   就算用 `curl --path-as-is` 或 Burp Suite 原样把 `/show/../` 发出去，Spring Boot 内嵌的 Tomcat 在做路由匹配前同样会解析标准斜杠下的 `../`，折叠后依然无法命中 `show/**`。
3. **目标文件的相对路径层级也不对**：
   前面看到 `rootpath` 是 `<项目根目录>/static/attachment`，而 `OasysApplication.java` 实际位于 `<项目根目录>/src/main/java/cn/gson/oasys/OasysApplication.java`。从 `static/attachment` 出发，向上跳两级 `../../` 才到项目根目录，因此还需要接上 `src/main/java/cn/gson/oasys/OasysApplication.java`，只写 `../../OasysApplication.java` 即使路径没被折叠也会找不到文件。

---

### （4）解决方法：利用 `replace("/show", "")` 拼出 `../`

既然标准的 `../` 和编码后的 `%2f`、`%5c` 都会被浏览器或 Tomcat 拦截/折叠（比如用 `..%5c` 会直接返回 `HTTP 400`），那突破口就只能回到代码本身的逻辑上。

再看一遍第 944 行：
```java
String path = startpath.replace("/show", "");
```
注意：`replace` 会把整个 URI 里**所有**出现的 `"/show"` 都替换成空字符串！

如果我们把 `/show` 和 `..` 粘在一起写成 **`/show..`**：
1. **绕过浏览器和 Tomcat 的路径折叠**：在浏览器和 Tomcat 看来，`show..` 只是一个普通的目录名（不是 `..`），所以 `/show//show..//show../` 不会触发 `../` 折叠，能顺利通过路由匹配进入 `@RequestMapping("show/**")` 接口。
2. **代码替换后还原出 `../`**：进入 `image()` 方法后，`startpath.replace("/show", "")` 会把所有的 `"/show"` 删掉，原本的 `/show//show..//show../` 就会被精准地“拼”成 `//..//../`（等价于 `../../`）！

按这个思路，构造 Payload 如下：

1. **先读取项目根目录下的 `pom.xml` 验证**：
   ```text
   http://127.0.0.1/show//show..//show../pom.xml
   ```
   `replace("/show", "")` 处理后变成 `//..//../pom.xml`，`new File(rootpath, path)` 从 `static/attachment` 往上跳两级，正好读到 `<项目根目录>/pom.xml`。

   ![image-20261214160608335](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214160608335.png)
   
   ![image-20261214160649244](https://cdn.jsdelivr.net/gh/eytfp/Bed/img/image-20261214160649244.png)
   
2. **读取 `OasysApplication.java` 和数据库配置**：
   验证通过后，按实际目录结构补全路径即可读取源码或配置文件：
   
   ```text
   http://127.0.0.1/show//show..//show../src/main/java/cn/gson/oasys/OasysApplication.java
   ```
   ```text
   http://127.0.0.1/show//show..//show../src/main/resources/application.properties
   ```

---

## 3 两个案例对比与修复建议

| 对比维度 | MRCMS-master (`edit`) | oasys-master (`show/**`) |
| --- | --- | --- |
| 参数来源 | `@RequestParam` 接收 `path`、`name` | `request.getRequestURI()` 截取 URI |
| 漏洞成因 | 漏掉了同类中已有的 `fileManager.checkPath()` 校验 | 无任何路径校验，且 `replace("/show", "")` 可被 `/show..` 拼出 `../` |
| 权限前提 | 需登录后台（`LoginInterceptor` 拦截 `/admin/`） | 需登录系统（`recordInterceptor` + `@SessionAttribute`） |

**修复思路**：无论参数来自请求参数还是 URI，在拼接完 `File` 对象后，都应该通过 `file.getCanonicalPath()` 获取规范化后的绝对路径，再校验它是否以预期的根目录 `baseDir.getCanonicalPath()` 开头（注意加上分隔符判断，防止同前缀目录绕过），不符合就直接拒绝访问。

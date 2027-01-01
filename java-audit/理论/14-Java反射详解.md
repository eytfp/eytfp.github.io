# 14-Java反射详解

平时写业务代码，`new User()`、`user.getName()` 这些调用在编译阶段就已经锁死了类型和方法；但框架做不到——Spring 容器在写出来的时候，根本不知道你将来会写什么名字的 Controller，MyBatis 也不知道你的表对应哪个实体类。它们之所以能在运行期动态组装你的代码，靠的都是 **Java 反射（Reflection）**。

---

## 一、拿 `Class` 对象的四种途径，差别在「静态块跑不跑」

反射的第一步永远是拿到目标类的 `java.lang.Class` 对象。常见有四种写法：

```java
// 1. 类名.class（编译期已知类型，不触发 static 代码块）
Class<?> c1 = UserInfo.class;

// 2. 实例.getClass()（手里已经有对象了）
Class<?> c2 = new UserInfo().getClass();

// 3. Class.forName("全限定类名")（最常用，默认会立刻执行该类的 static 静态初始化块）
Class<?> c3 = Class.forName("com.example.demo.UserInfo");

// 4. ClassLoader.loadClass("全限定类名")（只加载字节码，不触发 static 静态块）
Class<?> c4 = ClassLoader.getSystemClassLoader().loadClass("com.example.demo.UserInfo");
```

这里最容易被忽略的细节在第三种和第四种之间：`Class.forName(name)` 其实是三参数重载 `Class.forName(name, true, currentLoader)` 的简写。第二个参数 `initialize` 为 `true`，意味着**哪怕后面根本没调 `newInstance()`，只要 `Class.forName()` 跑过去，目标类里的 `static { ... }` 静态代码块就已经执行完了**；如果只想要类元数据而不希望触发初始化，要么把第二个参数显式传 `false`，要么改用 `ClassLoader.loadClass()`。

---

## 二、`Field`、`Method`、`Constructor` 的两组对称 API

拿到 `Class` 对象后，剩下的操作基本集中在 `java.lang.reflect` 包的三个核心类上：`Constructor`（构造方法）、`Method`（成员方法）、`Field`（成员变量），外加用来解码访问权限位掩码的 `Modifier`。

调用时最常混淆的是带不带 `Declared` 的两套方法：

| 方法族 | 能不能查到父类继承的成员 | 能看到哪些访问权限 |
| :--- | :--- | :--- |
| `getMethod` / `getField` / `getConstructor` | 可以（构造方法除外） | 仅 `public` |
| `getDeclaredMethod` / `getDeclaredField` / `getDeclaredConstructor` | 不行，仅限当前类自己声明的 | `public`、`protected`、默认、`private` 全都能拿到 |

把「加载类 → 实例化 → 改字段 → 调方法」串起来看一个最小例子：

```java
Class<?> clazz = Class.forName("com.example.demo.UserInfo");

// 调用私有单参构造器
Constructor<?> ctor = clazz.getDeclaredConstructor(String.class);
ctor.setAccessible(true);
Object obj = ctor.newInstance("alice");

// 修改私有字段
Field field = clazz.getDeclaredField("name");
field.setAccessible(true);
field.set(obj, "bob");

// 调方法：如果是静态方法，invoke 第一个参数传 null
Method m = clazz.getMethod("sayHello");
Object ret = m.invoke(obj);
```

有两个容易报异常的细节：
- **方法重载必须给准参数类型**：比如想找 `setAge(int)`，就必须传 `int.class` 而不是 `Integer.class`，传错了会直接抛 `NoSuchMethodException`。
- **单例类的私有构造器**：像 `Runtime` 这类把构造方法设为 `private` 的单例类，反射里通常有两种拿到实例的路子——要么通过公开静态工厂方法（`getMethod("getRuntime").invoke(null)`），要么用 `getDeclaredConstructor()` 配合 `setAccessible(true)` 强行实例化。

---

## 三、`setAccessible(true)` 与 JDK 高版本的模块化收紧

`Field`、`Method`、`Constructor` 共同继承自 `AccessibleObject`，调用它的 `setAccessible(true)` 可以关闭 Java 语言级别的访问控制检查，从而直接读写 `private` 字段或调用私有方法。

不过在较新的 JDK 版本里，这招不再像 JDK 8 时代那样畅通无阻：
- 从 JDK 9 引入模块系统（JPMS）开始，到 **JDK 16+ 默认开启强封装**，业务代码如果尝试对 JDK 内部未显式开放的包（比如 `java.lang` 内部私有成员或 `sun.*` 类）执行 `setAccessible(true)`，JVM 会直接抛出 `InaccessibleObjectException`。
- 除非在启动命令里显式加上 `--add-opens java.base/java.lang=ALL-UNNAMED`，否则无法跨模块穿透私有成员。这也是很多老框架从 JDK 8 升到 JDK 17 时报错的常见原因。

---

## 四、读源码碰到动态反射调用，重点核查什么

如果业务代码里出现了 `Class.forName(`、`.getMethod(`、`.getDeclaredMethod(`、`.invoke(`、`.newInstance(`、`URLClassLoader`，或者用了第三方反射封装（如 `MethodUtils.invokeMethod`、`ReflectUtil.invoke`、`ReflectionUtils.invokeMethod`），就值得顺着参数往上追一追：

1. **类名或方法名能不能由外部输入控制**
   常见于定时任务调度平台、插件加载器、通用回调接口或 RPC 转发器。如果允许直接传任意类名和方法名，外部输入就可能跳出业务类范围，指向 `java.lang.Runtime`、`java.lang.ProcessBuilder` 或 `javax.script.ScriptEngineManager` 等系统类，把原本普通的反射分发变成任意代码执行。
2. **只暴露了 `Class.forName()` 也不能掉以轻心**
   结合第一节说的初始化机制，哪怕代码后面压根没调 `invoke()`，只要可控字符串进了默认参数的 `Class.forName(className)`，就已经具备触发目标类静态代码块的能力。
3. **怎么把动态分发写安全**
   业务上确实需要根据名称动态调度处理器时，不要把字符串直接喂给 `Class.forName()`。更稳妥的写法是维护一张写死的白名单注册表（比如 `Map<String, TaskHandler>` 或枚举分发）；如果必须按配置加载外部插件类，加载后也应校验包名前缀和父接口约束（`PluginInterface.class.isAssignableFrom(clazz)`），把可选范围死死锁在业务接口之内。

---


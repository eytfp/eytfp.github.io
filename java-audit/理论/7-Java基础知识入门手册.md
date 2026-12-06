# Java 基础知识入门手册

[TOC]

学代码审计时经常会遇到一个坎：看到漏洞代码，知道结论，却说不清底层原理。比如 `PreparedStatement` 为什么比 `Statement` 安全，反序列化漏洞为什么要从类和对象讲起。追到深处，卡住的地方往往是基础。

这份笔记把 Java 基础重新梳理了一遍，按"怎么用、为什么、容易错在哪"的顺序展开。

---

## 一、先搞清楚：Java 到底是什么

### 1.1 一句话定义

**Java 是一门面向对象的、静态类型的、跨平台的高级编程语言。**

这句话里的几个词，分开看更容易理解：

| 名词     | 含义（大白话）                                               |
| -------- | ------------------------------------------------------------ |
| 编程语言 | 人和计算机之间约定的一种"写法"，你按规则写，计算机能读懂并执行 |
| 高级语言 | 接近人类表达习惯的语言。它的反面是"机器语言"（一堆 0 和 1）和"汇编语言"（mov、add 这种指令）。高级语言写的代码需要经过翻译才能被 CPU 执行 |
| 静态类型 | **变量在声明时就必须写清楚它是什么类型**，而且类型一旦确定不能随便改。比如 `int age = 18;`，age 这辈子只能装整数，你后面写 `age = "十八";` 直接编译报错。对比 Python 这种"动态类型"语言，变量可以先装数字再装字符串 |
| 面向对象 | 代码以"对象"为组织单位。对象 = 数据（属性）+ 操作这些数据的方法。你可以把"学生"理解成一个对象：属性是姓名、学号，方法是"选课""请假"。后面第九章详讲 |
| 跨平台   | 同一份编译产物，在 Windows、Linux、macOS 上都能跑，不用分别编译 |

### 1.2 Java 的三个版本

- **Java SE（Standard Edition，标准版）**：基础中的基础，语法、集合、IO、多线程都在这里。这份笔记讲的都是 SE 的内容。
- **Java EE（Enterprise Edition，企业版）**：后来改名叫 **Jakarta EE**，做网站后端用的，包含 Servlet、JSP、Spring 那一套。Tomcat、JSP 这类都属于这块。
- **Java ME（Micro Edition，微型版）**：给老式功能机、嵌入式设备用的，现在基本淘汰，不用管。

### 1.3 Java 的版本号怎么看

从 Java 9 开始，版本号变成 `9、10、11、17、21` 这种，每半年发一版，其中带 **LTS（Long Term Support，长期支持版）** 标记的才是企业敢用的：8、11、17、21。

- **Java 8**：历史包袱最重的一版，大量老项目还在用，必须了解。
- **Java 17 / 21**：现在新项目的默认选择。

入门阶段语法差异不大，装 **JDK 17** 是最省心的选择（新特性够用，资料也多）。

---

## 二、JDK、JRE、JVM：三个最容易搞混的名字

这三个名词很容易混淆。理清关系其实只要一张图——它们是**一层套一层**的：

```
JDK ⊃ JRE ⊃ JVM
```

| 缩写    | 全称                                    | 它是什么                                                     | 什么时候需要                                                 |
| ------- | --------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| **JVM** | Java Virtual Machine，Java 虚拟机       | 一个"假想的计算机"，负责读取并执行 `.class` 字节码。它自己不认操作系统，是它去适配 Windows / Linux | 运行任何 Java 程序都离不开它，但你不需要单独安装，它跟着 JRE 一起 |
| **JRE** | Java Runtime Environment，Java 运行环境 | JVM + Java 官方提供的**核心类库**（`String`、`ArrayList`、`System.out.println` 这些东西本体都在类库里） | 只需要**运行**别人的程序时                                   |
| **JDK** | Java Development Kit，Java 开发工具包   | JRE + 开发工具：`javac`（编译器）、`java`（启动器）、`jar`（打包）、`javadoc`（生成文档）、`jdb`（调试器） | 你得**写代码、编译代码**，所以装 JDK                         |

几个相关术语：

- **类库（Class Library）**：别人已经写好的一大堆现成代码，打包成一个个 `.class` / `.jar`，你直接调用即可。`System.out.println()` 里的 `System` 就是类库里现成的类，你没有自己写过它，但是你能用。
- **字节码（Bytecode）**：`.java` 经过 `javac` 编译后生成的中间形态指令。它既不是人能直接读的文本，也不是 CPU 能直接执行的机器码，只有 JVM 认识。
- **垃圾回收（GC，Garbage Collection）**：JVM 自动帮你把"再也用不到的对象"占的内存清理掉。C 语言要你手动 `free`，Java 不用，这是 Java 最省心也最容易让人误解机制的地方（后面讲内存时会再碰到）。
- **JIT（Just-In-Time，即时编译）**：JVM 发现某段字节码被反复执行，就把它当场编译成机器码缓存起来，这样后面跑得跟 C 差不多快。所以 Java 不是"纯解释执行"，是"解释 + 即时编译"混合模式。

> 一句话概括：**JDK 给开发者，JRE 给使用者，JVM 给操作系统。**

---

## 三、第一个程序与"从源码到运行"的全过程

### 3.1 Hello World

```java
// Hello.java  —— 文件名必须和 public 的类名完全一致，包括大小写
public class Hello {
    public static void main(String[] args) {
        System.out.println("Hello, Java!");
    }
}
```

逐字解释这一小段：

| 片段                      | 含义                                                         |
| ------------------------- | ------------------------------------------------------------ |
| `public`                  | 访问修饰符，表示"公开的"，谁都能访问（详见第四章）           |
| `class`                   | 关键字，声明"我要定义一个类"。**Java 所有代码都必须写在类里面**，没有"类外面"的代码 |
| `Hello`                   | 类名，规定首字母大写（大驼峰）                               |
| `static`                  | 静态修饰符，表示这个方法属于"类本身"而不是某个对象，不用 new 对象就能调用 |
| `void`                    | 返回值类型，"空"，表示这个方法不返回任何结果                 |
| `main`                    | 方法名，**Java 程序的入口**，JVM 启动时固定找这个名字        |
| `String[] args`           | 方法的参数：一个字符串数组，用来接收命令行传入的参数         |
| `System.out.println(...)` | 调用 `System` 类里的 `out` 对象的 `println` 方法，把内容打印到控制台并换行 |

### 3.2 编译 → 运行

命令行两条命令：

```bash
javac Hello.java     # 编译：生成 Hello.class（字节码）
java Hello           # 运行：JVM 加载 Hello.class 并执行 main
```

两条命令有几个容易出错的地方：

1. `java Hello` 后面**加的是类名，不是文件名**，带上 `.class` 会报错。
2. `javac` 和 `java` 是**两个不同的程序**：`javac` 是编译器，只在开发阶段用；`java` 是启动器，负责启动 JVM。

JDK 11 以后还支持直接运行单个源文件，不用先编译：

```bash
java Hello.java
```

它内部会自动完成编译，适合练手，正式项目不会这么用。

---

## 四、基础语法：注释、标识符、关键字、修饰符

### 4.1 注释：写给人和未来的自己看

注释是**编译器完全忽略的内容**，写多少都不影响运行。

```java
// 1. 单行注释：从 // 到本行结束

/*
 * 2. 多行注释：从 /* 开始，到 */ 结束
 *    可以换行写
 */

/**
 * 3. 文档注释：/** 开头，*/ 结尾
 * 这种注释能被 javadoc 工具提取，自动生成 HTML 格式的 API 文档
 * @param name 姓名
 * @return 拼接好的问候语
 */
public String greet(String name) { return "Hi, " + name; }
```

坑点：

- **多行注释不能嵌套**。`/* 外面 /* 里面 */ 外面 */` 会在第一个 `*/` 就结束，后面那半截会变成非法代码。
- 注释是给"读代码的人"看的，不是给机器看的。**注释写"为什么这样做"，别写"这行在做什么"**（代码本身已经说明了）。

### 4.2 标识符：你给东西起的名字

**标识符（Identifier）**就是你给类、变量、方法、包起的名字。

**硬性规则（违反了编译器直接报错）：**

1. 只能由**字母、数字、下划线 `_`、美元符 `$`** 组成，还可以是中文和 Unicode 字符（合法但强烈不建议，别用）。
2. **不能以数字开头**。`1name` 不行，`name1` 可以。
3. **不能是关键字**（下一节列的单词）。
4. **区分大小写**。`age` 和 `Age` 是两个完全不同的变量。

**软性规范（违反了能跑，但会被同事骂）：**

| 类型               | 规范                                       | 例子                          |
| ------------------ | ------------------------------------------ | ----------------------------- |
| 类名 / 接口名      | 大驼峰：每个单词首字母大写                 | `StudentScore`、`UserService` |
| 方法名 / 变量名    | 小驼峰：第一个单词小写，后面单词首字母大写 | `getUserName`、`totalCount`   |
| 常量（final 修饰） | 全大写，单词间下划线分隔                   | `MAX_SIZE`、`DEFAULT_TIMEOUT` |
| 包名               | 全小写，一般用公司域名倒写                 | `com.example.demo`            |

### 4.3 关键字（Keyword）

**关键字是 Java 语言本身预先占用、具有特殊语法含义的单词。它们不能拿来当标识符用。**（不同资料统计口径有差异，常见说法是 50 个左右，加上 `const`、`goto` 两个"保留但没用"的，以及 `true`/`false`/`null` 三个字面量。）

按用途分类记，比死背字母顺序有用得多：

| 分类              | 关键字                                                       | 作用简述                                                     |
| ----------------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| 访问控制（3）     | `public` `protected` `private`                               | 控制"谁能看见"。详见 4.4                                     |
| 类/接口/对象（6） | `class` `interface` `enum` `extends` `implements` `new`      | `class` 定义类；`interface` 定义接口；`enum` 定义枚举（一组固定常量）；`extends` 继承；`implements` 实现接口；`new` 创建对象 |
| 修饰符（8）       | `abstract` `final` `static` `synchronized` `volatile` `transient` `native` `strictfp` | 给类/方法/变量加"额外属性"，详见 4.4                         |
| 基本类型（8）     | `byte` `short` `int` `long` `float` `double` `char` `boolean` | 声明变量类型，详见第五章                                     |
| 流程控制（10）    | `if` `else` `switch` `case` `default` `for` `while` `do` `break` `continue` | 决定代码走哪条路（第六章）                                   |
| 跳转/返回（2）    | `return` `yield`                                             | `return` 结束方法并返回值；`yield`（Java 14+）在 switch 表达式里返回值 |
| 异常处理（5）     | `try` `catch` `finally` `throw` `throws`                     | 第十二章详讲                                                 |
| 包相关（2）       | `package` `import`                                           | `package` 声明当前类在哪个包；`import` 引入别的包里的类      |
| 其他（5）         | `this` `super` `void` `instanceof` `assert`                  | `this` 当前对象；`super` 父类；`void` 无返回值；`instanceof` 判断对象是不是某个类型；`assert` 断言（调试用，生产不用） |
| 保留未用（2）     | `const` `goto`                                               | 留着备用，**Java 里永远不要用**，用了必报错                  |

**注意：上下文关键字（Contextual Keyword）** 不是真正意义上的关键字，只在特定位置有特殊含义，别处仍可当变量名用：`var`（Java 10，局部变量类型推断）、`record`（Java 16，记录类）、`sealed`（Java 17，密封类）、`non-sealed`、`permits`。入门阶段可以先不管。

### 4.4 修饰符（Modifier）

**修饰符是加在类、方法、变量前面的"形容词"，用来改变它们的可见范围或行为特性。**分两大类。

#### （1）访问修饰符：控制"谁能访问"

四个级别，作用范围由小到大：

| 修饰符                   | 同一个类内 | 同一个包内 | 不同包的子类 | 任何地方 |
| ------------------------ | ---------- | ---------- | ------------ | -------- |
| `private` 私有的         |          |          |            |        |
| 不写（默认，也叫包私有） |          |          |            |        |
| `protected` 受保护的     |          |          |            |        |
| `public` 公开的          |          |          |            |        |

解释两个前置概念：

- **包（package）**：可以理解为"文件夹"，用来把一堆相关的类归类，避免重名。比如 `com.example.entity`。
- **子类（subclass）**：用 `extends` 继承出来的类，第九章讲。

实操建议：**字段一律 `private`，方法按需 `public`，中间那两档用得很少。**

#### （2）非访问修饰符：控制"行为特性"

| 修饰符         | 用在哪                     | 含义                                                         |
| -------------- | -------------------------- | ------------------------------------------------------------ |
| `static`       | 变量、方法、代码块、内部类 | **静态**，属于类本身，不属于任何对象。用 `类名.成员` 直接访问，不用 new |
| `final`        | 类、方法、变量             | **最终的**。修饰变量 = 常量（值不能再变）；修饰方法 = 不能被重写；修饰类 = 不能被继承 |
| `abstract`     | 类、方法                   | **抽象的**。抽象方法只有声明没有方法体；抽象类不能 new，只能被继承 |
| `synchronized` | 方法、代码块               | **同步的**，多线程时保证同一时刻只有一个线程进入，防并发冲突（多线程章节） |
| `volatile`     | 变量                       | 保证多线程下的可见性，不保证原子性（多线程章节）             |
| `transient`    | 变量                       | 序列化时跳过这个字段（IO 章节）                              |
| `native`       | 方法                       | 方法体用 C/C++ 实现，Java 里只留声明                         |
| `strictfp`     | 类、方法                   | 严格按 IEEE 754 规则做浮点运算，现在几乎不用                 |

`static` 有两个细节值得注意：

```java
public class Counter {
    static int total = 0;   // 静态变量：所有对象共享同一份
    int id;                 // 实例变量：每个对象各一份

    static void reset() {   // 静态方法
        total = 0;
        // id = 1;          // 这里会报错，静态方法里不能直接使用实例变量
    }
}
```

- **静态方法里不能直接用 `this`，也不能直接用实例成员**。原因很直白：静态方法属于类，调用它的时候可能一个对象都还没创建，那"实例变量"根本不存在，编译器不让你埋这个雷。
- **静态代码块** `static { ... }`：类第一次被加载时执行一次，常用来做初始化。

---

## 五、变量与数据类型

### 5.1 变量是什么

**变量 = 一块有名字、有类型的内存空间。** 你可以往里放值、取出来用。

声明的语法固定为三步：

```java
数据类型 变量名 = 初始值;
int      age    = 18;
```

三种变量的区别（这个非常容易考）：

| 种类                 | 声明位置                  | 生命周期                   | 有没有默认值                                        |
| -------------------- | ------------------------- | -------------------------- | --------------------------------------------------- |
| 局部变量             | 方法体内                  | 方法执行完就销毁           | **没有默认值，必须先赋值再用**                      |
| 成员变量（实例变量） | 类里、方法外，没有 static | 跟着对象，对象被回收才销毁 | 有：`int` → 0，`boolean` → false，引用类型 → `null` |
| 静态变量（类变量）   | 类里、方法外，有 static   | 跟类同寿命                 | 同上                                                |

### 5.2 数据类型全景

Java 的类型分两大家族：

**① 基本数据类型（Primitive Type）：8 种，存的是"值本身"。**

| 类型      | 占字节     | 取值范围                              | 默认值   | 说明                               |
| --------- | ---------- | ------------------------------------- | -------- | ---------------------------------- |
| `byte`    | 1          | -128 ~ 127                            | 0        | 最小的整数类型，处理文件字节流时用 |
| `short`   | 2          | -32768 ~ 32767                        | 0        | 很少用                             |
| `int`     | 4          | -2147483648 ~ 2147483647（约 ±21 亿） | 0        | **整数默认类型，最常用**           |
| `long`    | 8          | 约 ±9.2×10¹⁸                          | 0L       | 存时间戳（毫秒）必须用它           |
| `float`   | 4          | 约 ±3.4×10³⁸（精度 6~7 位小数）       | 0.0f     | 精度差，不推荐                     |
| `double`  | 8          | 约 ±1.7×10³⁰⁸（精度 15~16 位）        | 0.0d     | **小数默认类型**                   |
| `char`    | 2          | 0 ~ 65535（Unicode 编码值）           | '\u0000' | 存**单个**字符，用单引号           |
| `boolean` | 不精确规定 | 只有 `true` / `false`                 | false    | 判断用的，不参与数值运算           |

**字面量（写在代码里的直接值）的写法规则：**

```java
int  a = 100;         // 十进制
int  b = 0b1010;      // 二进制 = 10（Java 7+）
int  c = 0x1F;        // 十六进制 = 31
long d = 10000000000L;// 超过 int 范围必须加 L / l
float e = 3.14F;      // float 必须加 F / f，因为小数默认是 double
double f = 3.14;      // 默认 double，不用后缀
char g = 'A';         // 单引号，只能一个字符
String h = "ABC";     // 双引号，String 不是基本类型！
```

**② 引用数据类型（Reference Type）：存的是"对象的地址"，不是对象本身。**

包括：类、接口、数组、枚举、`String`、集合等等。

```java
String s = "hello";          // s 里存的是指向常量池中 "hello" 的地址
int[] arr = new int[3];      // arr 里存的是数组对象在堆里的地址
```

用一个比喻说清区别：

- 基本类型像**信封里直接装着钱**。
- 引用类型像**信封里装着一张写着"钱在哪个柜子"的纸条**。你把信封复制一份给别人，两个人拿到的是同一个柜子的地址，改柜子里的钱，两个人都能看到。

### 5.3 类型转换

**自动转换（隐式转换）**：小范围 → 大范围，编译器自动帮你转，不丢数据。

```
byte → short → int → long → float → double
                ↑
              char
```

```java
int a = 100;
long b = a;      // 自动转，因为 long 装得下 int 的所有值
double c = a;    // 自动转
```

**强制转换（显式转换）**：大范围 → 小范围，必须自己写 `(目标类型)`，**可能丢精度**。

```java
double d = 3.99;
int i = (int) d;      // i = 3，小数部分直接砍掉，不是四舍五入
int big = 300;
byte tiny = (byte) big;  // 结果 -? 超出 byte 范围会溢出变成错误值
```

**两个最容易踩的坑：**

1. **`byte`、`short`、`char` 参与运算会自动提升成 `int`**，结果也是 `int`：

   ```java
   byte x = 10, y = 20;
   byte z = x + y;        // 编译错误：int 不能直接赋给 byte
   byte z2 = (byte)(x + y);// 需要强转
   ```

2. **浮点数不能用 `==` 比较是否相等**（二进制存不下精确的 0.1）：

   ```java
   System.out.println(0.1 + 0.2 == 0.3);   // false
   // 要用 Math.abs(a - b) < 0.000001 这种方式，或直接用 BigDecimal
   ```

---

## 六、运算符与流程控制

### 6.1 运算符

**运算符是告诉计算机"做什么运算"的符号。**

| 类别     | 运算符               | 注意点                                                       |
| -------- | -------------------- | ------------------------------------------------------------ |
| 算术     | `+ - * / %`          | `/` 两边都是整数时做**整除**：`5/2 = 2`；`%` 是取余数        |
| 自增自减 | `++ --`              | `i++` 先用后加，`++i` 先加后用，写在同一行里才看得出来区别   |
| 赋值     | `= += -= *= /= %=`   | `a += b` 等价于 `a = a + b`，但**隐含强制转换**              |
| 比较     | `== != > < >= <=`    | 结果是 `boolean`                                             |
| 逻辑     | `&& \|\| !`          | `&&` 有**短路**特性：左边为 false，右边根本不执行；`\|\|` 同理 |
| 位运算   | `& \| ^ ~ << >> >>>` | 按二进制位操作，性能优化、加密、权限位掩码时用               |
| 三元     | `条件 ? 值1 : 值2`   | 条件的 boolean，真取值1，假取值2                             |
| 类型判断 | `instanceof`         | `obj instanceof String` 判断 obj 是否是 String 类型或它的子类 |

**短路**的含义：`a != null && a.length() > 0`，左边为 false 时右边不会执行，所以不会抛空指针。这就是短路的价值。

### 6.2 流程控制

**流程控制 = 决定"代码按什么顺序、走哪条路"执行的语法。**

**① if / else if / else**

```java
int score = 85;
if (score >= 90) {
    System.out.println("优秀");
} else if (score >= 60) {
    System.out.println("及格");
} else {
    System.out.println("不及格");
}
```

**② switch（多分支等值判断）**

```java
String day = "MON";
switch (day) {
    case "MON":
    case "TUE":
        System.out.println("工作日");
        break;              // 没有 break 会"穿透"到下一个 case，这是经典 bug
    default:
        System.out.println("其他");
}
```

- 能用在 switch 上的类型：`byte` `short` `char` `int` 及其包装类、`String`（Java 7+）、`enum`（枚举）。**不能是 `long`、`float`、`double`。**

- Java 14 之后有更简洁的箭头语法（不会穿透）：

  ```java
  switch (day) {
      case "MON", "TUE" -> System.out.println("工作日");
      default -> System.out.println("其他");
  }
  ```

**③ for：知道循环几次时用**

```java
for (int i = 0; i < 5; i++) {   // 初始化; 条件; 每轮结束后执行
    System.out.println(i);
}
```

**④ while / do-while：不知道几次，但知道条件时用**

```java
while (条件) { ... }       // 先判断，可能一次都不执行
do { ... } while (条件);   // 先执行一次，再判断，至少执行一次
```

**⑤ break 与 continue**

- `break`：直接跳出当前循环。
- `continue`：跳过本轮剩下的代码，进入下一轮。

**⑥ 增强 for（for-each）：遍历数组/集合时最常用**

```java
int[] nums = {1, 2, 3};
for (int n : nums) {     // 读作"对 nums 里每一个 n"
    System.out.println(n);
}
```

注意：增强 for **只能读，不能改原数组/集合的元素**，需要下标或修改元素时还是用普通 for。

---

## 七、数组

**数组 = 长度固定、类型相同的一串数据的容器。** 一旦创建，长度不能改。

### 7.1 三种定义方式

```java
// 1. 只声明，不分配空间（此时还不能用）
int[] arr1;

// 2. 声明 + 分配长度，元素按默认值填充（int 是 0）
int[] arr2 = new int[5];

// 3. 声明 + 直接给值（最常用）
int[] arr3 = {1, 2, 3, 4, 5};
```

### 7.2 核心要点

| 要点          | 说明                                                         |
| ------------- | ------------------------------------------------------------ |
| 下标从 0 开始 | 长度 5 的数组，合法下标是 0~4                                |
| `length`      | 数组长度属性（**不是方法**，没有括号）：`arr.length`         |
| 越界异常      | 访问 `arr[5]` 会抛 `ArrayIndexOutOfBoundsException`（数组下标越界异常） |
| 默认值        | `new int[5]` 里全是 0；`new String[5]` 里全是 `null`         |
| 二维数组      | `int[][] matrix = new int[3][4];` 可以理解为"数组的数组"     |
| 工具类        | `Arrays.toString(arr)` 打印内容，`Arrays.sort(arr)` 排序，`Arrays.copyOf()` 复制 |

一个常见的坑：

```java
int[] a = {1, 2, 3};
System.out.println(a);            // 输出 [I@1b6d3586 这种看不懂的东西（地址哈希）
System.out.println(Arrays.toString(a)); // 输出 [1, 2, 3]，这才是你要的
```

---

## 八、方法：把代码切成小块

**方法（Method）= 一段有名字、可重复调用的代码块，用来完成一个具体功能。**（有些语言叫"函数"，Java 里统一叫方法，因为它必须挂在类里。）

### 8.1 完整结构

```java
修饰符 返回值类型 方法名(参数列表) {
    方法体
    return 返回值;    // 如果返回值类型是 void，就不用 return 值，可以写 return; 直接结束
}

public static int add(int a, int b) {   // 求两数之和
    return a + b;
}
```

术语逐个解释：

| 术语        | 含义                                                         |
| ----------- | ------------------------------------------------------------ |
| 返回值类型  | 这个方法执行完后交出来的结果的类型；不交结果就写 `void`      |
| 参数列表    | 调用这个方法时必须传进来的数据，多个用逗号隔开；没有就写空括号 |
| 实参 / 形参 | 调用时真正传进去的值叫**实参**；方法定义里声明的变量叫**形参** |
| 方法签名    | 方法名 + 参数列表。**注意：返回值类型不算签名的一部分**      |

### 8.2 方法重载（Overload）

**重载 = 同一个类里，方法名相同、参数列表不同（个数、类型、顺序任一不同）。**

```java
public int sum(int a, int b) { return a + b; }
public int sum(int a, int b, int c) { return a + b + c; }   // 参数个数不同，可以
public double sum(double a, double b) { return a + b; }     // 参数类型不同，可以
// public int sum(int x, int y) { ... }  // 只是改了参数名，不算重载
// public double sum(int a, int b) { ... } // 只改返回值，也不算重载，会直接编译报错
```

用途：同一个功能，允许用不同形式调用。`System.out.println()` 就有几十个重载版本，能打印 int、String、Object 等等。

### 8.3 可变参数

```java
public int sum(int... nums) {   // nums 实际上是一个 int[]
    int total = 0;
    for (int n : nums) total += n;
    return total;
}
sum(1, 2, 3);   // 可以传任意个
sum();          // 也可以一个都不传
```

规则：可变参数必须是参数列表的**最后一个**，且一个方法只能有一个。

### 8.4 Java 只有"值传递"

这一点很容易搞混。结论是：**Java 里所有参数传递都是值传递（把实参的值复制一份给形参），没有引用传递。**

理解的关键在"复制的是值还是地址"，看下面三个例子：

```java
public void change(int x) { x = 100; }          // 改的是副本，外面不变
public void change(int[] arr) { arr[0] = 100; } // 复制的是"地址"，顺着地址改到了真对象，外面会变
public void reassign(int[] arr) { arr = new int[]{9}; } // 改的是副本里的地址，外面不受影响
```

理解方式：引用类型传过去的是**地址的副本**。副本和原件指向同一个对象，所以改对象内容互相影响；但给副本重新指一个对象，原件不受影响。

---

## 九、面向对象：Java 的灵魂

### 9.1 类与对象的关系

- **类（Class）**：模板/图纸。比如"手机"这个概念，规定了有品牌、价格，能打电话、拍照片。
- **对象（Object）**：根据模板造出来的实物。比如你的那台 iPhone 15。

```java
public class Phone {          // 类
    // 属性（成员变量）：描述"有什么"
    private String brand;
    private double price;

    // 方法：描述"能做什么"
    public void call(String number) {
        System.out.println(brand + " 正在拨打 " + number);
    }
}
```

```java
Phone p = new Phone();   // 创建对象，p 是引用变量，指向堆里的对象
p.call("10086");         // 通过对象调用方法
```

`new` 做的事：在**堆内存**里开辟空间、把成员变量初始化成默认值、调用构造方法、最后把地址返回给引用变量。

### 9.2 构造方法（Constructor）

**构造方法是创建对象时自动调用的特殊方法，用来初始化对象。**

三条规则：

1. **方法名必须和类名完全相同**。
2. **没有返回值类型**，连 `void` 都不写。
3. 可以重载；如果**一个都不写**，编译器会自动提供一个"无参空构造"；只要写了任何一个带参构造，这个无参构造就没了（这是个高频坑）。

```java
public class Phone {
    private String brand;
    private double price;

    public Phone() { }                                  // 无参构造
    public Phone(String brand, double price) {          // 带参构造
        this.brand = brand;    // this.brand 指本对象的字段，brand 指参数
        this.price = price;
    }
}
```

### 9.3 this 和 super

| 关键字  | 含义                     | 典型用法                                                     |
| ------- | ------------------------ | ------------------------------------------------------------ |
| `this`  | 指向"当前这个对象"的引用 | `this.brand = brand;` 区分同名字段和参数；`this()` 在自己的构造方法里调用另一个构造方法（必须是第一行） |
| `super` | 指向"父类部分"的引用     | `super.method()` 调用父类被重写的方法；`super()` 调用父类构造方法（必须是第一行） |

### 9.4 三大特性

三个特性里，多态最不容易直观理解，下面重点展开。

#### ① 封装（Encapsulation）

**把字段藏起来（`private`），只通过公开的 `getter` / `setter` 方法访问。**

```java
public class Account {
    private double balance;      // 外面看不见

    public double getBalance() { return balance; }

    public void setBalance(double balance) {
        if (balance < 0) {       // 关键：可以在赋值前做校验
            throw new IllegalArgumentException("余额不能为负");
        }
        this.balance = balance;
    }
}
```

好处：外部不能绕过校验直接改数据；以后内部实现改了，只要方法签名不变，外面代码不用动。

#### ② 继承（Inheritance）

**子类用 `extends` 继承父类，自动拥有父类非私有的属性和方法。**

```java
public class Animal {
    public void eat() { System.out.println("吃东西"); }
}

public class Dog extends Animal {     // Dog 继承 Animal，只有一个父类
    public void bark() { System.out.println("汪汪"); }
}
```

- **Java 的类只能单继承**（一个类只能 `extends` 一个父类），但可以多层继承（A←B←C）。
- 所有类，如果你没写 `extends`，都默认继承 `Object`。所以任何对象都有 `toString()`、`equals()`、`hashCode()`。
- **构造方法的执行顺序**：父类静态块 → 子类静态块 → 父类成员初始化 → 父类构造方法 → 子类成员初始化 → 子类构造方法。
- **方法重写（Override）**：子类定义和父类**方法名、参数列表都相同**的方法，覆盖父类实现。建议加 `@Override` 注解（这个名字写错编译器会提醒你）。
  - 重写要求：访问权限不能变小；返回值类型要兼容；`private`、`static`、`final` 方法不能重写。

#### ③ 多态（Polymorphism）

**同一个父类引用，指向不同子类对象，调用同一个方法时表现不同。**

定义比较抽象，看代码更直接：同一个方法调用，运行时才会决定执行谁的实现。

```java
Animal a1 = new Dog();     // 向上转型：父类引用指向子类对象，自动完成
Animal a2 = new Cat();
a1.eat();                  // 实际执行 Dog 重写后的 eat（运行时才决定，叫动态绑定）
```

三个前提：有继承（或接口实现）、有方法重写、父类引用指向子类对象。

**向下转型**（把父类引用转回子类）需要强制转换，而且要先判断，否则可能抛 `ClassCastException`（类型转换异常）：

```java
if (a1 instanceof Dog) {
    Dog d = (Dog) a1;     // 安全
    d.bark();
}
```

多态的价值：写代码只依赖"父类/接口"，将来加新子类不用改老代码。这也是 Spring 里到处是 `Service` 接口的原因。

### 9.5 重写 vs 重载（对比）

| 对比项   | 重载 Overload  | 重写 Override          |
| -------- | -------------- | ---------------------- |
| 发生位置 | 同一个类里     | 子类与父类之间         |
| 方法名   | 相同           | 相同                   |
| 参数列表 | **必须不同**   | **必须相同**           |
| 返回值   | 无所谓         | 必须兼容（相同或子类） |
| 访问权限 | 无所谓         | 不能比父类更严格       |
| 绑定时机 | 编译期（静态） | 运行期（动态）         |

### 9.6 抽象类 vs 接口

**抽象类（abstract class）**：不能 new 的类，可以有抽象方法（只声明不实现）也可以有普通方法，可以有构造方法，可以有成员变量。

**接口（interface）**：一种"能力契约"，定义"必须提供哪些方法"。Java 8 之后接口也能有 `default`（默认实现）和 `static` 方法。

```java
public abstract class Shape {              // 抽象类
    protected String name;
    public abstract double area();         // 抽象方法，子类必须实现
    public void show() { System.out.println(name); }
}

public interface Flyable {                  // 接口
    int MAX_HEIGHT = 10000;                 // 接口里的变量默认 public static final（常量）
    void fly();                             // 接口里的方法默认 public abstract
}

public class Bird extends Shape implements Flyable {  // 一个类可继承一个类 + 实现多个接口
    public double area() { return 0; }
    public void fly() { System.out.println("飞"); }
}
```

| 对比项         | 抽象类              | 接口                                 |
| -------------- | ------------------- | ------------------------------------ |
| 关键字         | `abstract class`    | `interface`                          |
| 能否被多继承   | 只能单继承        | 一个类可实现多个接口               |
| 有没有构造方法 | 有                  | 没有                                 |
| 成员变量       | 普通变量都行        | 只能是 `public static final` 常量    |
| 方法           | 抽象方法 + 普通方法 | 抽象方法 + `default` / `static` 方法 |
| 语义           | "是什么"（is-a）    | "能做什么"（can-do）                 |

**选择建议**：描述"种类"用抽象类（狗是一种动物），描述"能力"用接口（鸟能飞、飞机也能飞）。

---

## 十、常用类：String、包装类、Math

### 10.1 String（字符串）

**String 是不可变（immutable）的**：一旦创建，内容永远不能改。所有看起来"修改"的方法，都是**返回一个新字符串**，原对象原封不动。

```java
String s = "abc";
s.toUpperCase();            // 返回 "ABC"，但 s 还是 "abc"
s = s.toUpperCase();        // 必须重新赋值，s 才变成 "ABC"
```

注意：`s.toUpperCase()` 不会改变 s 本身，这些方法都是**返回一个新字符串**，原对象不变。

这么设计有三个理由：线程安全（多个线程同时读不会出问题）、可以安全地放进"字符串常量池"复用、可以放心当 HashMap 的 key。

**`==` 和 `equals()` 的区别**

```java
String a = "hello";
String b = "hello";
String c = new String("hello");

a == b          // true  —— 常量池里是同一个对象，地址相同
a == c          // false —— new 出来的是堆里的新对象，地址不同
a.equals(c)     // true  —— equals 比较的是"内容"
```

结论：**判断字符串内容是否相等，永远用 `equals()`，不要用 `==`。**（`==` 比较基本类型时比的是值，比较引用类型时比的是地址。）

常用方法速查：

| 方法                      | 作用                       |
| ------------------------- | -------------------------- |
| `length()`                | 长度                       |
| `charAt(int i)`           | 取第 i 个字符              |
| `substring(begin, end)`   | 截取子串（**含头不含尾**） |
| `indexOf("x")`            | 查找位置，找不到返回 -1    |
| `contains("x")`           | 是否包含                   |
| `equalsIgnoreCase()`      | 忽略大小写比较             |
| `trim()`                  | 去掉首尾空格               |
| `split(",")`              | 按分隔符切成数组           |
| `replace(a, b)`           | 替换                       |
| `isEmpty()` / `isBlank()` | 是否为空串 / 是否为空白    |
| `String.valueOf(x)`       | 把任意值转成字符串         |

### 10.2 StringBuilder（可变字符串）

字符串拼接次数多时用 `StringBuilder`，因为它**在同一个对象上改**，不产生一堆中间对象。

```java
StringBuilder sb = new StringBuilder();
sb.append("Hello").append(", ").append("Java");   // 链式调用
String result = sb.toString();                    // 最后再转回 String
```

| 类              | 可变性 | 线程安全           | 速度             |
| --------------- | ------ | ------------------ | ---------------- |
| `String`        | 不可变 | 安全               | 大量拼接时最慢   |
| `StringBuilder` | 可变   | **不安全**         | 最快，单线程首选 |
| `StringBuffer`  | 可变   | 安全（方法加了锁） | 稍慢，多线程才用 |

补充：`"a" + "b" + "c"` 这种少量拼接，编译器会自动优化成 StringBuilder，不必手动改；**循环里拼接必须用 StringBuilder**。

### 10.3 包装类与自动装箱

8 种基本类型各有一个对应的**包装类**（Wrapper Class），把基本类型包装成对象，因为有些地方（比如泛型、集合）只收对象。

| 基本类型  | 包装类      |
| --------- | ----------- |
| `byte`    | `Byte`      |
| `short`   | `Short`     |
| `int`     | `Integer`   |
| `long`    | `Long`      |
| `float`   | `Float`     |
| `double`  | `Double`    |
| `char`    | `Character` |
| `boolean` | `Boolean`   |

**自动装箱 / 拆箱**：基本类型和包装类之间，编译器自动帮你转换。

```java
Integer a = 100;      // 自动装箱：int → Integer
int b = a;            // 自动拆箱：Integer → int
```

**`Integer` 缓存的坑**

```java
Integer x = 127, y = 127;
System.out.println(x == y);    // true  —— [-128, 127] 范围内复用缓存对象

Integer m = 128, n = 128;
System.out.println(m == n);    // false —— 超出范围，各自 new 了新对象
System.out.println(m.equals(n)); // true —— 包装类比较值必须用 equals
```

另外：`Integer` 变量如果为 `null`，参与运算（自动拆箱）会直接抛 `NullPointerException`（空指针异常，简称 NPE）。

### 10.4 Math 与随机数

```java
Math.abs(-5);        // 5     绝对值
Math.max(3, 7);      // 7     最大值
Math.min(3, 7);      // 3
Math.round(3.6);     // 4     四舍五入，返回 long
Math.floor(3.9);     // 3.0   向下取整
Math.ceil(3.1);      // 4.0   向上取整
Math.pow(2, 10);     // 1024.0 幂
Math.sqrt(16);       // 4.0   开方
Math.random();       // [0,1) 之间的随机 double

// 取 [1, 100] 的随机整数
int r = (int)(Math.random() * 100) + 1;
```

---

## 十一、集合：装一堆数据的容器

数组长度固定，实际开发中更多用**集合（Collection Framework）**，可以动态增删。

### 11.1 三大接口

| 接口   | 特点                                             | 典型实现                                                     |
| ------ | ------------------------------------------------ | ------------------------------------------------------------ |
| `List` | **有序**（按插入顺序）、**可重复**、有下标       | `ArrayList`、`LinkedList`                                    |
| `Set`  | **无序**（不保证顺序）、**不可重复**（自动去重） | `HashSet`、`TreeSet`（排序）、`LinkedHashSet`（保持插入顺序） |
| `Map`  | **键值对** `key → value`，key 唯一、value 可重复 | `HashMap`、`TreeMap`、`LinkedHashMap`                        |

### 11.2 泛型是什么

`List<String>` 里的尖括号叫**泛型（Generics）**，用来指定"这个容器里装什么类型"，好处是取出时不用强转，装错类型编译期就报错。

```java
List<String> names = new ArrayList<>();
names.add("张三");
names.add("李四");
// names.add(123);        // 编译报错，类型不对
String first = names.get(0);   // 直接就是 String，不用强转
```

**注意：泛型只能是引用类型，不能是基本类型。** 想装 int 要写 `List<Integer>`。

### 11.3 List 常用操作

```java
List<String> list = new ArrayList<>();
list.add("A");              // 追加
list.add(0, "B");           // 插到指定位置
list.get(0);                // 按索引取
list.set(0, "C");           // 按索引改
list.remove("A");           // 按值删
list.remove(0);             // 按索引删
list.size();                // 元素个数（不是 length！）
list.contains("A");         // 是否包含
list.isEmpty();             // 是否为空
list.indexOf("A");          // 第一次出现的下标，没有返回 -1
Collections.sort(list);     // 排序
```

**ArrayList vs LinkedList 怎么选：**

|                   | `ArrayList`          | `LinkedList`            |
| ----------------- | -------------------- | ----------------------- |
| 底层结构          | 动态数组             | 双向链表                |
| 随机访问 `get(i)` | 快（O(1)）           | 慢（要一个个走，O(n)）  |
| 中间插入/删除     | 慢（要挪动后面元素） | 快（改指针）            |
| 结论              | **90% 场景用它**     | 频繁在头部/中间增删时用 |

### 11.4 Map 常用操作

```java
Map<String, Integer> scores = new HashMap<>();
scores.put("语文", 90);            // 存
scores.get("语文");                // 取，key 不存在返回 null
scores.getOrDefault("数学", 0);    // 取，不存在返回默认值（推荐）
scores.containsKey("语文");        // 是否有这个 key
scores.remove("语文");             // 删
scores.size();                     // 键值对数量

// 遍历（三种）
for (String key : scores.keySet()) { ... }                    // 只遍历 key
for (Integer v : scores.values()) { ... }                     // 只遍历 value
for (Map.Entry<String, Integer> e : scores.entrySet()) {      // 遍历键值对（最常用）
    System.out.println(e.getKey() + " = " + e.getValue());
}
```

`HashMap` 的三条要点：

1. **key 必须唯一**，重复 put 同一个 key 会覆盖旧值。
2. **key 最好是不可变类型**（String、Integer 等），否则改了内容会找不到。
3. 底层是"数组 + 链表 + 红黑树"，正常情况查询接近 O(1)（常数时间，和元素多少基本无关）。

### 11.5 遍历时删除元素的坑

原因是：foreach 遍历时集合内部有个"计数器"在监控改动，直接 `remove` 会触发检查，抛出并发修改异常。

```java
// 错误写法：遍历中直接 remove，会抛 ConcurrentModificationException（并发修改异常）
for (String s : list) {
    if (s.equals("A")) list.remove(s);
}

// 正确写法一：用迭代器
Iterator<String> it = list.iterator();
while (it.hasNext()) {
    if (it.next().equals("A")) it.remove();
}

// 正确写法二：用 removeIf
list.removeIf(s -> s.equals("A"));
```

---

## 十二、异常处理：程序出错了怎么办

**异常（Exception）= 程序运行过程中出现的、会导致程序中断的非正常情况。**

异常不是纯粹的坏事，它是 Java 提供的一套"出错时怎么办"的机制。关键不在于完全避免异常，而在于接住它、搞清楚发生了什么。

### 12.1 体系结构

- **`Throwable`**：所有"能被抛出"的东西的顶层父类。
  - **`Error`**：严重错误，比如内存溢出（`OutOfMemoryError`）、栈溢出（`StackOverflowError`）。**程序自己处理不了，也不该 try-catch**。
  - **`Exception`**：程序层面的异常，可以处理。
    - **`RuntimeException`（运行时异常 / 非受检异常）**：编译器**不强制**你处理，运行时才可能发生。典型的有：
      - `NullPointerException`（NPE，空指针）：调用了 null 的方法
      - `ArrayIndexOutOfBoundsException`：数组下标越界
      - `ArithmeticException`：算术异常，比如除以 0
      - `ClassCastException`：类型转换异常
      - `NumberFormatException`：字符串转数字失败
    - **其他 `Exception`（受检异常 / Checked Exception）**：编译器**强制**你必须处理，不处理编译不过。典型的有：
      - `IOException`：IO 读写异常
      - `SQLException`：数据库操作异常
      - `FileNotFoundException`：文件找不到
      - `InterruptedException`：线程被中断

### 12.2 处理的三种方式

**① try-catch-finally**

```java
try {
    int result = 10 / 0;            // 可能出错的代码
} catch (ArithmeticException e) {   // 捕获指定类型（子类在前，父类在后）
    System.out.println("出错了：" + e.getMessage());
} catch (Exception e) {             // 兜底
    e.printStackTrace();            // 打印完整堆栈信息，调试时用
} finally {
    System.out.println("无论如何都会执行");  // 常用于关闭资源
}
```

**② throws：把异常甩给调用者**

```java
public void readFile(String path) throws IOException {
    // 自己不处理，声明"我可能抛这个异常，谁调用谁处理"
}
```

**③ throw：主动抛出异常**

```java
if (age < 0) {
    throw new IllegalArgumentException("年龄不能为负");  // 参数非法异常，属于 RuntimeException
}
```

**④ try-with-resources（推荐，Java 7+）**

```java
try (BufferedReader br = new BufferedReader(new FileReader("a.txt"))) {
    System.out.println(br.readLine());
}   // 括号里的资源会自动关闭，不用写 finally，也不会因为异常漏关
```

### 12.3 四条实践原则

1. **不要空 catch**（`catch (Exception e) {}` 什么都不做）。异常被吞掉，出错时完全没线索，是最难查的 bug。
2. **不要用异常做正常的流程控制**，异常的开销比 if 判断大得多。
3. **先捕获具体的异常类型，最后再捕获 `Exception`**，顺序反了会编译报错（父类在前，后面的子类 catch 永远到不了）。
4. **自定义异常**继承 `Exception`（受检）或 `RuntimeException`（非受检），业务错误用它表达更清楚：

```java
public class BalanceNotEnoughException extends RuntimeException {
    public BalanceNotEnoughException(String msg) { super(msg); }
}
```

---

## 十三、常见的 12 个坑

下面这些是入门阶段最常遇到的问题，按类别整理，方便排查时对照。

| #    | 坑                                                 | 正确做法                                                     |
| ---- | -------------------------------------------------- | ------------------------------------------------------------ |
| 1    | 用 `==` 比较 `String`                              | 永远用 `equals()`                                            |
| 2    | 用 `==` 比较 `Integer`                             | 用 `equals()`，或先转成 `int`                                |
| 3    | 数组/集合用 `.length()`                            | 数组是 `.length`（属性），集合是 `.size()`（方法），字符串是 `.length()`（方法） |
| 4    | 局部变量没初始化就用                               | 声明时就给初始值                                             |
| 5    | `byte a = 10; byte b = a + 1;` 编译报错            | 运算会提升成 int，需要强转                                   |
| 6    | `ArrayList<Integer>` 里 `remove(1)` 以为删了元素 1 | 实际删的是下标 1，删值要 `remove(Integer.valueOf(1))`        |
| 7    | 遍历集合时 `remove`                                | 用 `iterator.remove()` 或 `removeIf()`                       |
| 8    | 写了带参构造，又用了无参 `new X()`                 | 手动补一个无参构造                                           |
| 9    | `switch` 忘记 `break`                              | 用 Java 14 的箭头语法，或检查每个 case                       |
| 10   | 用 `double` 算钱                                   | 用 `BigDecimal`（金额、利率必须用它）                        |
| 11   | 空 catch 块                                        | 至少 `e.printStackTrace()` 或记日志                          |
| 12   | 以为 Java 是"引用传递"                             | Java 只有值传递，引用类型传的是地址的副本                    |

---

## 写在最后

回头看这份笔记，从"Java 到底是什么"到异常和集合，其实走的还是一条老路：先知道怎么用，再追问为什么，最后才慢慢连成一片。

几个容易卡住的节点：JDK / JRE / JVM 的包含关系，`==` 与 `equals()` 的区别，值传递中"复制的是值还是地址"，集合遍历时删除元素的异常。这些地方多写几行代码跑一跑，比反复看定义有效得多。

基础知识的掌握有个规律：看一遍觉得懂了，动手写一遍才知道哪里没通。报错信息也不只是坏消息，它往往是理解机制最快的入口。

> 说明：本文为 Java 基础学习笔记，例子和结论均经过本地验证，理解难免有不到位之处，如有错误欢迎指出。




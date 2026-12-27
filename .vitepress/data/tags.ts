export interface TagRule {
  /** 可选：限制只匹配指定目录（前缀匹配，如 'java-audit/实践'） */
  categoryPrefix?: string
  /** 标题命中任意一个关键词（不区分大小写）即自动打上该标签 */
  keywords: string[]
  /** 展示的标签名 */
  tag: string
}

/**
 * 自动标签规则表（仅在文章未手写 frontmatter `tags` 时生效）。
 * 1. 想给单篇文章自定义标签：直接在文章最开头加 frontmatter：
 *    ---
 *    tags: [自定义标签1, 自定义标签2]
 *    ---
 * 2. 想给某类关键词批量自动打标签：直接在这里追加一条规则即可。
 */
export const AUTO_TAG_RULES: TagRule[] = [
  // ===== Java 代码审计 · 实践 =====
  { categoryPrefix: 'java-audit/实践', keywords: ['inxedu', 'mrcms', 'oasys', 'jtopcms'], tag: '开源CMS审计' },
  { categoryPrefix: 'java-audit/实践', keywords: ['sql注入', 'sqli'], tag: 'SQL注入' },
  { categoryPrefix: 'java-audit/实践', keywords: ['jdbc'], tag: 'JDBC' },
  { categoryPrefix: 'java-audit/实践', keywords: ['mybatis'], tag: 'MyBatis' },
  { categoryPrefix: 'java-audit/实践', keywords: ['文件上传'], tag: '文件上传' },
  { categoryPrefix: 'java-audit/实践', keywords: ['文件读取', '下载漏洞'], tag: '任意文件读取' },
  { categoryPrefix: 'java-audit/实践', keywords: ['目录穿越'], tag: '目录穿越' },
  { categoryPrefix: 'java-audit/实践', keywords: ['靶场', 'sqli-labs'], tag: '靶场实战' },

  // ===== Java 代码审计 · 理论 =====
  { categoryPrefix: 'java-audit/理论', keywords: ['环境准备', 'maven', 'tomcat', '部署'], tag: '环境与部署' },
  { categoryPrefix: 'java-audit/理论', keywords: ['spring', '框架', 'mvc', '分层架构'], tag: '框架与架构' },
  { categoryPrefix: 'java-audit/理论', keywords: ['servlet', '过滤器', '拦截器', 'jsp'], tag: 'JavaWeb底层' },
  { categoryPrefix: 'java-audit/理论', keywords: ['基础', '名词', '目录的作用'], tag: 'Java基础' },
  { categoryPrefix: 'java-audit/理论', keywords: ['文件上传', '读取与下载'], tag: '文件机制' },

  // ===== 网络安全 · 内网 / Web / 其它 =====
  { categoryPrefix: 'security/内网', keywords: ['红日'], tag: '红日靶场' },
  { categoryPrefix: 'security/内网', keywords: ['红日'], tag: '域渗透' },
  { categoryPrefix: 'security/其它', keywords: ['sqli-labs', '注入', '绕过'], tag: 'SQL注入' },
  { categoryPrefix: 'security/其它', keywords: ['sqli-labs'], tag: 'sqli-labs' },
  { categoryPrefix: 'security/其它', keywords: ['python', 'socket', 'scapy', '多线程', '渗透测试常用库'], tag: 'Python渗透' },
  { categoryPrefix: 'security/其它', keywords: ['socket', 'scapy'], tag: '网络抓包' },
  { categoryPrefix: 'security/其它', keywords: ['kali'], tag: 'Kali Linux' }
]

/** 根据文章目录与标题推断默认标签（最多保留去重后的有序列表） */
export function inferAutoTags(category: string, title: string): string[] {
  const lower = title.toLowerCase()
  const matched: string[] = []
  for (const rule of AUTO_TAG_RULES) {
    if (rule.categoryPrefix && !category.startsWith(rule.categoryPrefix)) continue
    if (rule.keywords.some(k => lower.includes(k.toLowerCase()))) {
      if (!matched.includes(rule.tag)) matched.push(rule.tag)
    }
  }
  return matched
}

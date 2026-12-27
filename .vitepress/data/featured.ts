export interface FeaturedConfig {
  /** 相对仓库根目录的路径（去掉 .md 后缀） */
  match: string
  /** 简短技术亮点标签 */
  badge: string
  /** 面向访客/面试官的一句话实战摘要 */
  summary: string
}

/**
 * 首页「精选实战」列表（4 篇：3 篇 Java 代码审计 + 1 篇红日多层内网）。
 * 以后想换展示哪几篇，直接改这里即可，无需修改文章正文。
 */
export const FEATURED_POSTS: FeaturedConfig[] = [
  {
    match: 'java-audit/实践/8-目录穿越漏洞_JTopCMS V3.0.2',
    badge: 'Java 审计 · 目录穿越',
    summary: '梳理 Java 目录穿越缺陷与过滤盲区，结合 JTopCMS V3.0.2 后台下载接口完成漏洞定位与修复分析。'
  },
  {
    match: 'java-audit/实践/7-任意文件读取实战_MRCMS与OASYS',
    badge: 'Java 审计 · 双系统对比',
    summary: '对比审计 MRCMS（SSM）与 OASYS（Spring Boot）两套开源项目的任意文件读取触发链与绕过细节。'
  },
  {
    match: 'java-audit/实践/3-demo_inxedu_open开源网校系统的SQL注入',
    badge: 'Java 审计 · SQL 注入',
    summary: '从 Controller 到 MyBatis Mapper 追踪开源网校系统参数流，定位并复现真实 SQL 注入漏洞。'
  },
  {
    match: 'security/内网/1-红日靶场7',
    badge: '内网渗透 · 三层代理',
    summary: 'Laravel / Redis 打点、Docker 逃逸到通达 OA 与三层网段代理穿透（Web1 → Web2 → PC1 → DC）完整复盘。'
  }
]

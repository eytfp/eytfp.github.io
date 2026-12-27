/**
 * 固定精简标签规则：每篇文章只自动打 1 个标签，避免标签越积越杂。
 * - Java 代码审计：理论基础 / 漏洞实战
 * - 网络安全：内网 / Web / Python / Kali（未命中新文章兜底为 综合）
 */
export function inferAutoTags(category: string, title: string): string[] {
  if (category.startsWith('java-audit/')) {
    if (category.includes('理论')) return ['理论基础']
    if (category.includes('实践')) return ['漏洞实战']
    return ['漏洞实战']
  }

  if (category === 'java-audit') return ['理论基础']

  if (category.startsWith('security/')) {
    if (category.includes('内网')) return ['内网']
    const lower = title.toLowerCase()
    if (lower.includes('sqli') || lower.includes('web') || lower.includes('xss') || lower.includes('csrf') || lower.includes('ssrf')) {
      return ['Web']
    }
    if (lower.includes('python') || lower.includes('socket') || lower.includes('scapy') || lower.includes('多线程') || lower.includes('渗透测试常用库')) {
      return ['Python']
    }
    if (lower.includes('kali')) {
      return ['Kali']
    }
    return ['综合']
  }

  if (category === 'security') return ['综合']

  return []
}

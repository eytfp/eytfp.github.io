/**
 * 按物理目录精确打固定标签（每篇文章固定 1 个标签，所见即所得，无需靠文件名关键词猜）。
 * - java-audit/理论 -> 理论基础
 * - java-audit/实践 -> 漏洞实战
 * - security/内网 -> 内网
 * - security/Web安全 -> Web
 * - security/其它/Kali基础 -> Kali
 * - security/其它/Python渗透编程 -> Python
 * - 以后新建的其它中文子目录 -> 自动取目录名（或 综合）
 */
export function inferAutoTags(category: string): string[] {
  const parts = category.split('/').filter(Boolean)
  const group = parts[0] || ''
  const sub1 = parts[1] || ''
  const sub2 = parts[2] || ''

  if (group === 'java-audit') {
    if (sub1 === '理论') return ['理论基础']
    if (sub1 === '实践') return ['漏洞实战']
    return sub1 ? [sub1] : ['理论基础']
  }

  if (group === 'security') {
    if (sub1 === '内网') return ['内网']
    if (sub1 === 'Web安全') return ['Web']
    if (sub1 === '其它') {
      if (sub2 === 'Kali基础') return ['Kali']
      if (sub2 === 'Python渗透编程') return ['Python']
      return sub2 ? [sub2] : ['综合']
    }
    return sub1 ? [sub1] : ['综合']
  }

  return []
}

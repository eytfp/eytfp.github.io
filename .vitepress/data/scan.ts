import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { numLevel, compareNumPath } from '../shared/hierarchy'
import { FEATURED_POSTS } from './featured'
import { inferAutoTags } from './tags'

/** 取文件首次提交时间（≈写作时间）。用 --follow 追踪重命名，取不到返回 0。 */
export function gitCreatedAt(root: string, relPath: string): number {
  try {
    const out = execFileSync('git', ['log', '--follow', '--diff-filter=A', '--format=%at', '--', relPath], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']
    })
    const lines = out.trim().split(/\r?\n/).filter(Boolean)
    const ts = Number(lines[lines.length - 1])
    return Number.isFinite(ts) && ts > 0 ? ts * 1000 : 0
  } catch {
    return 0
  }
}

/** 取文件最近一次提交时间（≈更新时间）。取不到返回 0。 */
export function gitUpdatedAt(root: string, relPath: string): number {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%at', '--', relPath], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']
    })
    const ts = Number(out.trim())
    return Number.isFinite(ts) && ts > 0 ? ts * 1000 : 0
  } catch {
    return 0
  }
}

// 顶层大类固定两个；下面最多自动发现两级中文子文件夹（如 security/其它/Kali基础）。
// 硬盘目录与网页分组 1:1 对应，放进哪个目录就归哪一类，无需改代码。
export const TOP_CATEGORIES = [
  { key: 'java-audit', label: '代码审计' },
  { key: 'security', label: '网络安全' }
]

const GROUP_LABELS = new Map(TOP_CATEGORIES.map(c => [c.key, c.label]))

export const OK_ATTACH = ['pdf', 'doc', 'docx']
export const OK_EXT = ['md', ...OK_ATTACH]

export interface Section {
  /** 相对仓库根目录的物理路径，如 java-audit/实践、security/其它/Kali基础 */
  key: string
  /** 末级目录名（根目录文章为空） */
  label: string
  /** 顶层大类 key（java-audit / security） */
  group: string
  /** 一级展示分组（如 理论 / 实践 / 内网 / Web安全 / 其它） */
  virtualSection: string
  /** 二级子专题（如 Kali基础 / Python渗透编程；无二级目录则为空） */
  subTopic: string
}

function dirHasPosts(dir: string): boolean {
  if (!fs.existsSync(dir)) return false
  return fs.readdirSync(dir).some((name) => {
    if (name === 'index.md' || name.startsWith('.')) return false
    const dot = name.lastIndexOf('.')
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
    return OK_EXT.includes(ext)
  })
}

/**
 * 自动扫描每个大类下的最多两级中文子文件夹：
 * - 大类根目录直接放的文章：virtualSection=''，subTopic=''
 * - 一级子文件夹（如 security/Web安全）：virtualSection='Web安全'，subTopic=''
 * - 二级子文件夹（如 security/其它/Kali基础）：virtualSection='其它'，subTopic='Kali基础'
 * - 若某一级文件夹下同时有二级文件夹和零散文章，零散文章归入 subTopic='综合笔记'
 */
export function buildSections(root: string): Section[] {
  const out: Section[] = []
  for (const cat of TOP_CATEGORIES) {
    const base = path.join(root, cat.key)
    if (!fs.existsSync(base)) continue

    if (dirHasPosts(base)) {
      out.push({ key: cat.key, label: '', group: cat.key, virtualSection: '', subTopic: '' })
    }

    const level1Dirs = fs.readdirSync(base, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))

    for (const d1 of level1Dirs) {
      const p1 = path.join(base, d1.name)
      const k1 = `${cat.key}/${d1.name}`
      const level2Dirs = fs.readdirSync(p1, { withFileTypes: true })
        .filter(d => d.isDirectory() && !d.name.startsWith('.'))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))

      if (level2Dirs.length > 0) {
        if (dirHasPosts(p1)) {
          out.push({ key: k1, label: d1.name, group: cat.key, virtualSection: d1.name, subTopic: '综合笔记' })
        }
        for (const d2 of level2Dirs) {
          out.push({
            key: `${k1}/${d2.name}`,
            label: d2.name,
            group: cat.key,
            virtualSection: d1.name,
            subTopic: d2.name
          })
        }
      } else {
        out.push({ key: k1, label: d1.name, group: cat.key, virtualSection: d1.name, subTopic: '' })
      }
    }
  }
  return out
}

export interface PostMeta {
  /** 置顶文章排在同级最前面 */
  pin: boolean
  /** 是否首页精选 */
  featured: boolean
  /** 精选摘要 */
  summary: string
  /** 标签，来自文章 frontmatter 的 tags 字段 */
  tags: string[]
}

export interface ScannedPost extends PostMeta {
  num: string
  /** 层级：小数点后的位数，1=0 / 1.1=1 / 1.11=2，用于列表与导航缩进 */
  level: number
  title: string
  /** 正文首个一级标题（供无编号文章提取隐含序数，如 2-Socket / 第4篇） */
  h1Title?: string
  fileName: string
  ext: string
  /** 物理目录 key（如 java-audit/实践、security/其它/Kali基础） */
  category: string
  /** 顶层大类 key（java-audit / security） */
  group: string
  /** 顶层大类中文名 */
  groupLabel: string
  /** 物理末级文件夹名（根目录文章为空） */
  sectionLabel: string
  /** 一级展示分组名（如 理论 / 实践 / 内网 / Web安全 / 其它） */
  virtualSection: string
  /** 二级子专题名（如 Kali基础 / Python渗透编程） */
  subTopic: string
  /** 供详情页展示的完整分类文案，如「网络安全 · Web安全」 */
  displayCategory: string
  /** 精选卡片徽章 */
  badge: string
  /** 精选排序权重（越小越靠前，非精选为 999） */
  featuredOrder: number
  url: string
  /** 字数（中文字 + 英文词） */
  words: number
  /** 预计阅读分钟数 */
  minutes: number
  /** 首次提交时间（毫秒时间戳，≈写于），取不到为 0 */
  createdAt: number
  /** 最近提交时间（毫秒时间戳，≈更新于），取不到为 0 */
  updatedAt: number
}

function unquote(s: string) {
  return s.trim().replace(/^['"]|['"]$/g, '')
}

/** 读取文章 frontmatter 中的 pin / featured / summary / tags；没有 frontmatter 时返回默认值。 */
export function readMeta(filePath: string): PostMeta {
  if (!filePath || !fs.existsSync(filePath)) return { pin: false, featured: false, summary: '', tags: [] }
  const text = fs.readFileSync(filePath, 'utf8')
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!fm) return { pin: false, featured: false, summary: '', tags: [] }

  const lines = fm[1].split(/\r?\n/)
  let pin = false
  let featured = false
  let summary = ''
  const tags: string[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const pinMatch = line.match(/^\s*pin\s*:\s*(true|false)\s*(?:#.*)?$/i)
    if (pinMatch) {
      pin = pinMatch[1].toLowerCase() === 'true'
      continue
    }
    const featMatch = line.match(/^\s*featured\s*:\s*(true|false)\s*(?:#.*)?$/i)
    if (featMatch) {
      featured = featMatch[1].toLowerCase() === 'true'
      continue
    }
    const sumMatch = line.match(/^\s*summary\s*:\s*(.+?)\s*$/)
    if (sumMatch) {
      summary = unquote(sumMatch[1])
      continue
    }
    const inline = line.match(/^\s*tags\s*:\s*\[(.*?)\]\s*(?:#.*)?$/)
    if (inline) {
      inline[1].split(',').map(unquote).filter(Boolean).forEach(t => tags.push(t))
      continue
    }
    if (/^\s*tags\s*:\s*(?:#.*)?$/.test(line)) {
      for (let j = i + 1; j < lines.length; j++) {
        const item = lines[j].match(/^\s*-\s+(.+?)\s*(?:#.*)?$/)
        if (!item) break
        const t = unquote(item[1])
        if (t) tags.push(t)
      }
    }
  }
  return { pin, featured, summary, tags: Array.from(new Set(tags)) }
}

/** 把常见中文数字（一~九十九）转为数值，用于解决「第二篇」排在「第一篇」前面的拼音排序 Bug。 */
function parseChineseNum(str: string): number {
  if (/^\d+$/.test(str)) return Number(str)
  const digitMap: Record<string, number> = {
    '零': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4,
    '五': 5, '六': 6, '七': 7, '八': 8, '九': 9
  }
  if (str === '十') return 10
  const tenIdx = str.indexOf('十')
  if (tenIdx >= 0) {
    const left = tenIdx === 0 ? 1 : (digitMap[str.slice(0, tenIdx)] ?? 0)
    const right = tenIdx === str.length - 1 ? 0 : (digitMap[str.slice(tenIdx + 1)] ?? 0)
    return left * 10 + right
  }
  let val = 0
  for (const ch of str) {
    if (ch in digitMap) val = val * 10 + digitMap[ch]
  }
  return val
}

/** 从无编号文章标题或正文 H1 中提取隐含序数（第一篇/第二篇、2-xxx、_01_/_02_、上/中/下等）。未命中返回 null。 */
export function extractTitleOrder(title: string): number | null {
  const cnMatch = title.match(/第\s*([零一二两三四五六七八九十\d]+)\s*[篇章节讲回集部]/)
  if (cnMatch) {
    const n = parseChineseNum(cnMatch[1])
    if (n > 0) return n
  }
  const headNum = title.match(/^(\d{1,3})\s*[-－—、.]\s*\S/)
  if (headNum) return Number(headNum[1])
  const sepNum = title.match(/(?:^|[_\-\s])0*(\d{1,3})(?:[_\-\s]|$)/)
  if (sepNum) return Number(sepNum[1])
  if (/[（(\s_-]上[）)\s_-]?$/.test(title)) return 1
  if (/[（(\s_-]中[）)\s_-]?$/.test(title)) return 2
  if (/[（(\s_-]下[）)\s_-]?$/.test(title)) return 3
  return null
}

/** 读取文章正文第一个 `# ` 一级标题文本 */
function readFirstH1(text: string): string {
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')
  const m = body.match(/^#\s+(.+?)\s*$/m)
  return m ? m[1].trim() : ''
}

/** 统计中文字数与英文词数：中文按 400 字/分钟，英文按 200 词/分钟。 */
export function countReading(text: string): { words: number; minutes: number } {
  const body = text
    .replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s{4,}.*$/gm, ' ')
  const cjk = (body.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length
  const en = (body.match(/[A-Za-z0-9][A-Za-z0-9'’._+#-]*/g) || []).length
  const minutes = Math.max(1, Math.round(cjk / 400 + en / 200))
  return { words: cjk + en, minutes }
}

export function parseFileName(fileName: string) {
  const dot = fileName.lastIndexOf('.')
  const ext = dot > 0 ? fileName.slice(dot + 1).toLowerCase() : ''
  const base = dot > 0 ? fileName.slice(0, dot) : fileName
  const m = base.match(/^(\d+(?:\.\d+)?)\s*[-－—]\s*(.+)$/)
  if (m) return { num: m[1], title: m[2].trim(), ext, base }
  return { num: '', title: base.trim(), ext, base }
}

/**
 * 智能排序规则：
 * 1. 置顶优先；
 * 2. 带开头数字编号的按小数点树前序（1 → 1.1 → 1.2 → 2）；
 * 3. 无开头数字编号的：先按文件名或正文首个 H1 的隐含序数（第一篇 < 第二篇，2-Socket < 3-多线程，01 < 02），
 *    再按首次写作时间（createdAt）从早到晚正序，最后按自然字符串兜底。
 */
export function sortPosts<T extends { num: string; title: string; h1Title?: string; pin: boolean; createdAt?: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.pin !== b.pin) return a.pin ? -1 : 1
    if (a.num || b.num) {
      const c = compareNumPath(a.num, b.num)
      if (c !== 0) return c
    } else {
      const oa = extractTitleOrder(a.title) ?? (a.h1Title ? extractTitleOrder(a.h1Title) : null)
      const ob = extractTitleOrder(b.title) ?? (b.h1Title ? extractTitleOrder(b.h1Title) : null)
      if (oa !== null && ob !== null && oa !== ob) return oa - ob
      if (oa !== null && ob === null) return -1
      if (oa === null && ob !== null) return 1

      const ca = a.createdAt || 0
      const cb = b.createdAt || 0
      if (ca > 0 && cb > 0 && ca !== cb) return ca - cb
    }
    return a.title.localeCompare(b.title, 'zh-CN', { numeric: true })
  })
}

/** 一级分组显示顺序：代码审计保持「理论 → 实践」；网络安全突出「内网 → Web安全 → 其它」。 */
export function virtualSectionRank(group: string, label: string): number {
  if (group === 'java-audit') {
    if (label === '理论') return 1
    if (label === '实践') return 2
    return 50
  }
  if (group === 'security') {
    if (label === '内网') return 1
    if (label === 'Web安全') return 2
    if (label === '其它') return 90
    if (label === '') return 99
    return 50
  }
  return 50
}

/** 「其它」内部二级目录显示顺序：Kali基础 在上，Python渗透编程 在下 */
export function subTopicRank(subTopic: string): number {
  if (subTopic === 'Kali基础') return 1
  if (subTopic === 'Python渗透编程') return 2
  if (subTopic === '综合笔记') return 90
  return 50
}

export function scanSection(key: string, root: string, secHint?: Partial<Section>): ScannedPost[] {
  const dir = path.join(root, key)
  if (!fs.existsSync(dir)) return []

  const parts = key.split('/').filter(Boolean)
  const group = secHint?.group || parts[0] || key
  const groupLabel = GROUP_LABELS.get(group) || group
  const virtualSection = secHint?.virtualSection ?? (parts[1] || '')
  const subTopic = secHint?.subTopic ?? (parts[2] || '')
  const sectionLabel = secHint?.label ?? (parts[parts.length - 1] === group ? '' : parts[parts.length - 1])

  const items = fs.readdirSync(dir)
    .filter((name) => {
      if (name === 'index.md' || name.startsWith('.')) return false
      const dot = name.lastIndexOf('.')
      const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
      return OK_EXT.includes(ext)
    })
    .map((name) => {
      const p = parseFileName(name)
      const seg = p.ext === 'md' ? p.base : name
      const full = path.join(dir, name)
      const meta = p.ext === 'md'
        ? readMeta(full)
        : { pin: false, featured: false, summary: '', tags: [] as string[] }
      const rawText = p.ext === 'md' ? fs.readFileSync(full, 'utf8') : ''
      const reading = p.ext === 'md'
        ? countReading(rawText)
        : { words: 0, minutes: 0 }
      const h1Title = p.ext === 'md' ? readFirstH1(rawText) : ''
      const relNoExt = `${key}/${p.base}`
      const featIdx = FEATURED_POSTS.findIndex(
        f => f.match.replace(/\.md$/i, '') === relNoExt
      )
      const featCfg = featIdx >= 0 ? FEATURED_POSTS[featIdx] : null
      const displayCategory = subTopic
        ? `${groupLabel} · ${subTopic}`
        : (virtualSection ? `${groupLabel} · ${virtualSection}` : groupLabel)
      const createdAt = gitCreatedAt(root, `${key}/${name}`)
      const updatedAt = gitUpdatedAt(root, `${key}/${name}`) || createdAt
      const resolvedTags = meta.tags.length ? meta.tags : inferAutoTags(key)

      return {
        num: p.num,
        level: numLevel(p.num),
        title: p.title,
        h1Title,
        fileName: name,
        ext: p.ext,
        category: key,
        group,
        groupLabel,
        sectionLabel,
        virtualSection,
        subTopic,
        displayCategory,
        url: `/${key}/${seg}`,
        tags: resolvedTags,
        pin: meta.pin,
        featured: meta.featured || Boolean(featCfg),
        summary: meta.summary || featCfg?.summary || '',
        badge: featCfg?.badge || (virtualSection || groupLabel),
        featuredOrder: featIdx >= 0 ? featIdx : 999,
        words: reading.words,
        minutes: reading.minutes,
        createdAt,
        updatedAt
      }
    })

  return sortPosts(items)
}

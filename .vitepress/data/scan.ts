import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { numLevel, compareNumPath } from '../shared/hierarchy'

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

// 顶层大类固定两个；子分类由 buildSections() 自动扫描目录发现。
// 以后在 java-audit/ 或 security/ 下新建任意子文件夹（用中文名），导航和列表会自动出现。
export const TOP_CATEGORIES = [
  { key: 'java-audit', label: '代码审计' },
  { key: 'security', label: '网络安全' }
]

export interface Section {
  key: string
  label: string
  group: string
}

/**
 * 自动扫描：每个大类下的直接子文件夹就是一个分类，文件夹名即显示名。
 * 根目录直接放的 md 也算一类（label 为空表示"根目录文章"），避免漏文章。
 */
export function buildSections(root: string): Section[] {
  const out: Section[] = []
  for (const cat of TOP_CATEGORIES) {
    const base = path.join(root, cat.key)
    if (!fs.existsSync(base)) continue
    // 根目录若有文章（非 index.md），作为该大类的"未分类"section
    const hasRootPosts = fs.readdirSync(base).some((name) => {
      if (name === 'index.md' || name.startsWith('.')) return false
      const dot = name.lastIndexOf('.')
      const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
      return OK_EXT.includes(ext)
    })
    if (hasRootPosts) out.push({ key: cat.key, label: '', group: cat.key })
    const subs = fs.readdirSync(base, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    for (const sub of subs) {
      out.push({ key: `${cat.key}/${sub.name}`, label: sub.name, group: cat.key })
    }
  }
  return out
}

export const OK_ATTACH = ['pdf', 'doc', 'docx']
export const OK_EXT = ['md', ...OK_ATTACH]

export interface PostMeta {
  /** 置顶文章排在同级最前面 */
  pin: boolean
  /** 标签，来自文章 frontmatter 的 tags 字段 */
  tags: string[]
}

export interface ScannedPost extends PostMeta {
  num: string
  /** 层级：小数点后的位数，1=0 / 1.1=1 / 1.11=2，用于列表与导航缩进 */
  level: number
  title: string
  fileName: string
  ext: string
  category: string
  url: string
  /** 字数（中文字 + 英文词） */
  words: number
  /** 预计阅读分钟数 */
  minutes: number
  /** 首次提交时间（毫秒时间戳，≈写于），取不到为 0 */
  createdAt: number
}

function unquote(s: string) {
  return s.trim().replace(/^['"]|['"]$/g, '')
}

/** 读取文章 frontmatter 中的 pin / tags；没有 frontmatter 时返回默认值。 */
export function readMeta(filePath: string): PostMeta {
  if (!filePath || !fs.existsSync(filePath)) return { pin: false, tags: [] }
  const text = fs.readFileSync(filePath, 'utf8')
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!fm) return { pin: false, tags: [] }

  const lines = fm[1].split(/\r?\n/)
  let pin = false
  const tags: string[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const pinMatch = line.match(/^\s*pin\s*:\s*(true|false)\s*(?:#.*)?$/i)
    if (pinMatch) {
      pin = pinMatch[1].toLowerCase() === 'true'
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
  return { pin, tags: Array.from(new Set(tags)) }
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

/** 排序规则：置顶优先 → 编号树前序（父在前、子紧跟）→ 标题（中文排序） */
export function sortPosts<T extends { num: string; title: string; pin: boolean }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.pin !== b.pin) return a.pin ? -1 : 1
    const c = compareNumPath(a.num, b.num)
    return c !== 0 ? c : a.title.localeCompare(b.title, 'zh-CN')
  })
}

export function scanSection(key: string, root: string): ScannedPost[] {
  const dir = path.join(root, key)
  if (!fs.existsSync(dir)) return []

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
      const meta = p.ext === 'md' ? readMeta(full) : { pin: false, tags: [] as string[] }
      const reading = p.ext === 'md' ? countReading(fs.readFileSync(full, 'utf8')) : { words: 0, minutes: 0 }
      return {
        num: p.num,
        level: numLevel(p.num),
        title: p.title,
        fileName: name,
        ext: p.ext,
        category: key,
        url: `/${key}/${seg}`,
        tags: meta.tags,
        pin: meta.pin,
        words: reading.words,
        minutes: reading.minutes,
        createdAt: gitCreatedAt(root, `${key}/${name}`)
      }
    })

  return sortPosts(items)
}

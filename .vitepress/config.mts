import { withMermaid } from 'vitepress-plugin-mermaid'
import fs from 'node:fs'
import path from 'node:path'
import {
  TOP_CATEGORIES,
  buildSections,
  OK_ATTACH,
  scanSection,
  sortPosts,
  virtualSectionRank,
  subTopicRank,
  type ScannedPost
} from './data/scan'
import { parentNum } from './shared/hierarchy'

const BASE = '/'

interface SidebarNode {
  text: string
  link?: string
  collapsed?: boolean
  items?: SidebarNode[]
}

// 侧栏树形折叠：父子关系复用 parentNum，与列表页完全同一套逻辑。
function postsToSidebarNodes(rawPosts: ScannedPost[]): SidebarNode[] {
  const posts = sortPosts(rawPosts)
  const nums = new Set(posts.map(p => p.num).filter(Boolean))
  const byParent = new Map<string, ScannedPost[]>()

  for (const p of posts) {
    const parent = parentNum(p.num)
    const pk = parent && nums.has(parent) ? parent : ''
    if (!byParent.has(pk)) byParent.set(pk, [])
    byParent.get(pk)!.push(p)
  }

  const build = (pk: string): SidebarNode[] =>
    (byParent.get(pk) || []).map((p) => {
      const base = p.num ? `${p.pin ? '📌 ' : ''}${p.num}-${p.title}` : `${p.pin ? '📌 ' : ''}${p.title}`
      const children = p.num ? build(p.num) : []
      return children.length
        ? { text: base, link: p.url, collapsed: false, items: children }
        : { text: base, link: p.url }
    })

  return build('')
}

// 构建时自动扫描目录生成左侧导航，并同步虚拟分组（如 Web 安全提级与内网并列，「其它」内再按小专题分组）
function buildSidebar() {
  const root = process.cwd()
  const sections = buildSections(root)

  return TOP_CATEGORIES.map(cat => {
    const catPosts = sections
      .filter(s => s.group === cat.key)
      .flatMap(s => scanSection(s.key, root, s))

    const rootPosts = catPosts.filter(p => p.virtualSection === '')
    const byVirtual = new Map<string, ScannedPost[]>()
    for (const p of catPosts) {
      if (!p.virtualSection) continue
      if (!byVirtual.has(p.virtualSection)) byVirtual.set(p.virtualSection, [])
      byVirtual.get(p.virtualSection)!.push(p)
    }

    const virtualNames = Array.from(byVirtual.keys()).sort((a, b) => {
      const ra = virtualSectionRank(cat.key, a)
      const rb = virtualSectionRank(cat.key, b)
      return ra !== rb ? ra - rb : a.localeCompare(b, 'zh-CN')
    })

    const children: SidebarNode[] = virtualNames.map(vName => {
      const groupPosts = byVirtual.get(vName)!
      const hasSubTopics = groupPosts.some(p => Boolean(p.subTopic))
      if (!hasSubTopics) {
        return { text: vName, collapsed: false, items: postsToSidebarNodes(groupPosts) }
      }
      const bySub = new Map<string, ScannedPost[]>()
      for (const p of groupPosts) {
        const st = p.subTopic || '综合笔记'
        if (!bySub.has(st)) bySub.set(st, [])
        bySub.get(st)!.push(p)
      }
      const subNames = Array.from(bySub.keys()).sort((a, b) => {
        const ra = subTopicRank(a)
        const rb = subTopicRank(b)
        return ra !== rb ? ra - rb : a.localeCompare(b, 'zh-CN')
      })
      return {
        text: vName,
        collapsed: false,
        items: subNames.map(st => ({
          text: st,
          collapsed: st === 'Python渗透编程',
          items: postsToSidebarNodes(bySub.get(st)!)
        }))
      }
    })

    return {
      text: cat.label,
      collapsed: false,
      items: [...children, ...postsToSidebarNodes(rootPosts)]
    }
  })
}

// 把 pdf/doc/docx 附件复制进实际构建目录（跟随 outDir，便于临时目录验证）
function copyAttachments() {
  let outDir = '.vitepress/dist'
  return {
    name: 'copy-attachments',
    configResolved(config: { build: { outDir: string } }) {
      outDir = config.build.outDir
    },
    closeBundle() {
      const root = process.cwd()
      const dist = path.resolve(root, outDir)
      if (!fs.existsSync(dist)) return
      for (const s of buildSections(root)) {
        const srcDir = path.join(root, s.key)
        const destDir = path.join(dist, s.key)
        if (!fs.existsSync(srcDir)) continue
        for (const name of fs.readdirSync(srcDir)) {
          const dot = name.lastIndexOf('.')
          const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
          if (!OK_ATTACH.includes(ext)) continue
          fs.mkdirSync(destDir, { recursive: true })
          fs.copyFileSync(path.join(srcDir, name), path.join(destDir, name))
        }
      }
    }
  }
}

// 中文搜索分词：英文按词，中文按单字 + 相邻双字（bigram），兼顾"代码""代码审计"等查询
function tokenizeForCJK(text: string): string[] {
  const tokens: string[] = []
  const latin = text.match(/[A-Za-z0-9][A-Za-z0-9._+#-]*/g) || []
  for (const word of latin) tokens.push(word.toLowerCase())
  const cjk = text.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []
  for (const ch of cjk) tokens.push(ch)
  for (let i = 0; i < cjk.length - 1; i++) tokens.push(cjk[i] + cjk[i + 1])
  return tokens
}

export default withMermaid({
  title: '安全学习之路',
  description: '主攻 Java 代码审计，兼修内网渗透与 Web 安全实战笔记',
  lang: 'zh-CN',
  base: BASE,
  cleanUrls: true,
  // 忽略本地调试地址（localhost / 127.0.0.1）的死链；其它失效链接仍会正常报错
  ignoreDeadLinks: [/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$|\?|#)/],
  markdown: {
    config: (md) => {
      // 文章页自动插入元信息与可折叠目录；分类页/首页不插入。
      md.core.ruler.push('auto-inline-toc', (state) => {
        const rel = (state.env.relativePath || '').replace(/\\/g, '/')
        const isArticle = TOP_CATEGORIES.some(c => rel.startsWith(`${c.key}/`)) && !rel.endsWith('/index.md')
        if (!isArticle) return true
        const open = new state.Token('html_inline', '', 0)
        open.content = '<InlineToc />'
        let h1Count = 0
        let firstH1Close = -1
        for (let i = 0; i < state.tokens.length; i++) {
          const t = state.tokens[i]
          if (t.type === 'heading_open' && t.tag === 'h1') h1Count++
          if (t.type === 'heading_close' && t.tag === 'h1' && firstH1Close < 0) firstH1Close = i
        }
        const insertAt = h1Count > 1 ? 0 : (firstH1Close >= 0 ? firstH1Close + 1 : 0)
        state.tokens.splice(insertAt, 0, open)
        return true
      })
      // 兼容旧文章里手写的 [TOC]：吞掉它，避免显示成字面文字或与自动目录重复
      const defaultText = md.renderer.rules.text || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options))
      md.renderer.rules.text = (tokens, idx, options, env, self) => {
        if (tokens[idx].content.trim() === '[TOC]') return ''
        return defaultText(tokens, idx, options, env, self)
      }
    }
  },
  head: [
    ['meta', { name: 'theme-color', content: '#1D4ED8' }]
  ],
  themeConfig: {
    nav: [
      { text: '首页', link: '/' },
      { text: '代码审计', link: '/java-audit/' },
      { text: '网络安全', link: '/security/' }
    ],
    socialLinks: [
      { icon: 'github', link: 'https://github.com/eytfp' }
    ],
    search: {
      provider: 'local',
      options: {
        translations: {
          button: { buttonText: '搜索文章...', buttonAriaLabel: '搜索文章' },
          modal: {
            displayDetails: '显示详情',
            resetButtonTitle: '清除查询',
            backButtonTitle: '返回',
            noResultsText: '没有找到相关内容',
            footer: {
              selectText: '选择',
              selectKeyAriaLabel: '选择键',
              navigateText: '切换',
              navigateUpKeyAriaLabel: '向上键',
              navigateDownKeyAriaLabel: '向下键',
              closeText: '关闭',
              closeKeyAriaLabel: '关闭键'
            }
          }
        },
        miniSearch: {
          options: { tokenize: tokenizeForCJK },
          // 中文按单字+双字分词，必须关闭模糊且用 AND，否则单字会误匹配任意汉字
          searchOptions: { prefix: true, fuzzy: 0, combineWith: 'AND', boost: { title: 3 } }
        }
      }
    },
    docFooter: { prev: '上一篇', next: '下一篇' },
    outline: {
      level: [1, 3],
      label: '本页目录'
    },
    sidebar: buildSidebar(),
    lastUpdated: {
      text: '更新于',
      formatOptions: { year: 'numeric', month: '2-digit', day: '2-digit' }
    },
    footer: {
      message: '主攻 Java 代码审计 · 兼修内网渗透与 Web 安全',
      copyright: 'Copyright © 2026 eytfp'
    }
  },
  vite: { plugins: [copyAttachments()] }
})

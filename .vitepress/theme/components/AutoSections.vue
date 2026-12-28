<script setup lang="ts">
import { computed, ref } from 'vue'
import { data as posts, type PostItem } from '../../data/posts.data'
import ArticleList from './ArticleList.vue'

const props = defineProps<{ category: string }>()
const activeTag = ref('')

function sectionRank(group: string, label: string): number {
  if (group === 'java-audit') {
    if (label === '理论') return 1
    if (label === '实践') return 2
    return 50
  }
  if (group === 'security') {
    if (label === '内网') return 1
    if (label === 'Web 安全') return 2
    if (label === '其它') return 90
    return 50
  }
  return 50
}

function subTopicRank(sub: string): number {
  if (sub === 'Kali 基础') return 1
  if (sub === 'Python 渗透编程') return 2
  if (sub === '综合笔记') return 90
  return 50
}

function tagRank(tag: string): number {
  const order: Record<string, number> = {
    '理论基础': 1,
    '漏洞实战': 2,
    '内网': 1,
    'Web': 2,
    'Kali': 3,
    'Python': 4,
    '综合': 90
  }
  return order[tag] ?? 50
}

interface SubGroup {
  label: string
  posts: PostItem[]
}

interface DisplaySection {
  label: string
  count: number
  posts: PostItem[]
  subGroups: SubGroup[]
}

const allGroupPosts = computed(() => posts.filter(p => p.group === props.category))

/** 当前大类下全部标签及篇数（按篇数降序，同数按中文排序） */
const tagStats = computed(() => {
  const counts = new Map<string, number>()
  for (const p of allGroupPosts.value) {
    for (const t of p.tags) {
      counts.set(t, (counts.get(t) || 0) + 1)
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => {
      const ra = tagRank(a[0])
      const rb = tagRank(b[0])
      if (ra !== rb) return ra - rb
      return b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0], 'zh-CN')
    })
    .map(([name, count]) => ({ name, count }))
})

const groupPosts = computed(() =>
  activeTag.value
    ? allGroupPosts.value.filter(p => p.tags.includes(activeTag.value))
    : allGroupPosts.value
)

/** 根目录直接放的文章 */
const rootPosts = computed(() => groupPosts.value.filter(p => !p.virtualSection))

/** 按逻辑分组聚合（支持不新建目录、自动提级 Web 安全，并在「其它」内按小专题清晰分段） */
const sections = computed<DisplaySection[]>(() => {
  const bySection = new Map<string, PostItem[]>()
  for (const p of groupPosts.value) {
    if (!p.virtualSection) continue
    if (!bySection.has(p.virtualSection)) bySection.set(p.virtualSection, [])
    bySection.get(p.virtualSection)!.push(p)
  }

  return Array.from(bySection.entries())
    .sort((a, b) => {
      const ra = sectionRank(props.category, a[0])
      const rb = sectionRank(props.category, b[0])
      return ra !== rb ? ra - rb : a[0].localeCompare(b[0], 'zh-CN')
    })
    .map(([label, list]) => {
      const hasSub = list.some(p => Boolean(p.subTopic))
      if (!hasSub) {
        return { label, count: list.length, posts: list, subGroups: [] }
      }
      const bySub = new Map<string, PostItem[]>()
      for (const p of list) {
        const st = p.subTopic || '综合笔记'
        if (!bySub.has(st)) bySub.set(st, [])
        bySub.get(st)!.push(p)
      }
      const subGroups = Array.from(bySub.entries())
        .sort((a, b) => {
          const ra = subTopicRank(a[0])
          const rb = subTopicRank(b[0])
          return ra !== rb ? ra - rb : a[0].localeCompare(b[0], 'zh-CN')
        })
        .map(([subLabel, subPosts]) => ({ label: subLabel, posts: subPosts }))

      return { label, count: list.length, posts: list, subGroups }
    })
})

function toggleTag(name: string) {
  activeTag.value = activeTag.value === name ? '' : name
}
</script>

<template>
  <!-- 大类顶部统一标签筛选栏 -->
  <div v-if="tagStats.length" class="as-tag-bar">
    <span class="as-tag-label">标签筛选</span>
    <button type="button" class="as-tag-btn" :class="{ active: !activeTag }" @click="activeTag = ''">
      全部 <span class="as-tag-num">{{ allGroupPosts.length }}</span>
    </button>
    <button v-for="t in tagStats" :key="t.name" type="button" class="as-tag-btn"
            :class="{ active: activeTag === t.name }" @click="toggleTag(t.name)">
      {{ t.name }} <span class="as-tag-num">{{ t.count }}</span>
    </button>
  </div>

  <div v-for="sec in sections" :key="sec.label" class="auto-section">
    <div class="auto-header">
      <span class="auto-title">{{ sec.label }}</span>
      <span class="auto-count">{{ sec.count }} 篇</span>
    </div>

    <template v-if="sec.subGroups.length">
      <div v-for="sub in sec.subGroups" :key="sub.label" class="auto-subgroup">
        <div class="auto-subheader">
          <span class="auto-subtitle">{{ sub.label }}</span>
          <span class="auto-subcount">{{ sub.posts.length }} 篇</span>
        </div>
        <ArticleList :items="sub.posts" :hide-filter="true" />
      </div>
    </template>
    <ArticleList v-else :items="sec.posts" :hide-filter="true" />
  </div>

  <div v-if="rootPosts.length" class="auto-section">
    <div v-if="sections.length" class="auto-header">
      <span class="auto-title">未分类</span>
      <span class="auto-count">{{ rootPosts.length }} 篇</span>
    </div>
    <ArticleList :items="rootPosts" :hide-filter="true" />
  </div>

  <p v-if="!sections.length && !rootPosts.length" class="auto-empty">
    {{ activeTag ? `标签「${activeTag}」下暂无文章。` : '这里还没有文章。放入 md 文件或新建子文件夹后，内容会自动出现在这里。' }}
  </p>
</template>

<style scoped>
.as-tag-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 20px 0 8px;
  padding: 12px 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}
.as-tag-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--vp-c-text-3);
  margin-right: 4px;
}
.as-tag-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  cursor: pointer;
  transition: all 0.18s ease;
}
.as-tag-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}
.as-tag-btn.active {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #fff;
}
.as-tag-num {
  font-size: 11px;
  opacity: 0.78;
  font-variant-numeric: tabular-nums;
}
.auto-section {
  margin-bottom: 40px;
}
.auto-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 26px 0 14px;
  padding-left: 12px;
  border-left: 3px solid var(--vp-c-brand-1);
}
.auto-title {
  font-size: 18px;
  font-weight: 650;
  color: var(--vp-c-text-1);
  letter-spacing: -0.01em;
}
.auto-count {
  font-size: 12px;
  font-weight: 500;
  color: var(--vp-c-text-3);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  padding: 1px 8px;
  border-radius: 999px;
}
.auto-subgroup {
  margin: 18px 0 24px;
}
.auto-subheader {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding-left: 4px;
}
.auto-subtitle {
  font-size: 14px;
  font-weight: 600;
  color: var(--vp-c-text-2);
}
.auto-subcount {
  font-size: 11.5px;
  color: var(--vp-c-text-3);
}
.auto-empty {
  color: var(--vp-c-text-3);
  font-size: 13.5px;
}
</style>

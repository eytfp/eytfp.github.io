<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useRoute, useData } from 'vitepress'
import { data as posts } from '../../data/posts.data'

interface Item { text: string; id: string; level: number }
const items = ref<Item[]>([])
const route = useRoute()
const { page } = useData()

const current = computed(() => {
  let path = route.path
  try { path = decodeURI(path) } catch { /* 非法编码时保持原样 */ }
  const p = path.replace(/\/$/, '').replace(/\.html$/, '')
  return posts.find(post => post.url.replace(/\/$/, '') === p)
})

const meta = computed(() => {
  const post = current.value
  const parts: string[] = []
  if (post?.pin) parts.push('置顶')
  if (post?.minutes) parts.push(`约 ${post.minutes} 分钟`)
  if (post?.tags?.length) parts.push(post.tags.join(' · '))
  const fmt = (t: number) => new Date(t).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
  // 写于 = git 首次提交时间（≈写作时间），更新于 = git 最后提交时间
  const created = post?.createdAt || 0
  const raw = page.value.lastUpdated
  const updated = raw ? new Date(raw).getTime() : 0
  if (created) parts.push(`写于 ${fmt(created)}`)
  // 写于与更新于同一天（或没有写于）时，不重复显示更新于
  if (updated && !isNaN(updated) && fmt(updated) !== fmt(created)) parts.push(`更新于 ${fmt(updated)}`)
  return parts.join('　·　')
})

function collect() {
  nextTick(() => {
    // 收集 h1~h3：一级标题常用来给长文分章节（如"1-JDBC..."），必须进目录当分组
    const heads = document.querySelectorAll<HTMLElement>('.vp-doc h1, .vp-doc h2, .vp-doc h3')
    items.value = Array.from(heads).map(h => ({
      text: (h.textContent || '').replace('¶', '').trim(),
      id: h.id,
      level: Number(h.tagName.slice(1))
    })).filter(i => i.id)
  })
}

onMounted(collect)
watch(() => route.path, () => setTimeout(collect, 60))
</script>

<template>
  <nav v-if="items.length || meta" class="inline-toc">
    <div v-if="meta" class="inline-toc-meta">{{ meta }}</div>
    <div v-if="items.length" class="inline-toc-title">目录</div>
    <a v-for="(item, i) in items" :key="i" :href="`#${item.id}`" class="inline-toc-item"
       :class="{ 'is-group': item.level === 1 }"
       :style="{ paddingLeft: `${(item.level - 1) * 18}px` }">
      {{ item.text }}
    </a>
  </nav>
</template>

<style scoped>
.inline-toc {
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  padding: 12px 18px;
  margin: 16px 0 28px;
  background: var(--vp-c-bg-soft);
}
.inline-toc-meta {
  font-size: 12px;
  color: var(--vp-c-text-3);
  margin-bottom: 10px;
  padding-bottom: 10px;
  border-bottom: 1px dashed var(--vp-c-divider);
}
.inline-toc-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--vp-c-text-2);
  margin-bottom: 8px;
}
.inline-toc-item {
  display: block;
  font-size: 13px;
  line-height: 1.9;
  color: var(--vp-c-text-1);
  text-decoration: none;
}
.inline-toc-item:hover { color: var(--vp-c-brand-1); }
.inline-toc-item.is-group {
  font-weight: 600;
  color: var(--vp-c-brand-1);
  margin-top: 6px;
}
.inline-toc-item.is-group:first-of-type { margin-top: 0; }
</style>

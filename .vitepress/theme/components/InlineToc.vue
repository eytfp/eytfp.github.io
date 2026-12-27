<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useRoute, useData, withBase } from 'vitepress'
import { data as posts } from '../../data/posts.data'

interface Item { text: string; id: string; level: number }
const items = ref<Item[]>([])
const expanded = ref(false)
const route = useRoute()
const { page } = useData()

const current = computed(() => {
  let path = route.path
  try { path = decodeURI(path) } catch { /* 非法编码时保持原样 */ }
  const p = path.replace(/\/$/, '').replace(/\.html$/, '')
  return posts.find(post => post.url.replace(/\/$/, '') === p)
})

const categoryHref = computed(() => {
  const post = current.value
  if (!post) return ''
  return withBase(`/${post.group}/`)
})

const dateText = computed(() => {
  const post = current.value
  const fmt = (t: number) => new Date(t).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
  const created = post?.createdAt || 0
  const raw = page.value.lastUpdated
  const updated = raw ? new Date(raw).getTime() : 0
  const parts: string[] = []
  if (created) parts.push(`写于 ${fmt(created)}`)
  // 写于与更新于同一天（或没有写于）时，不重复显示更新于
  if (updated && !isNaN(updated) && fmt(updated) !== fmt(created)) parts.push(`更新于 ${fmt(updated)}`)
  return parts
})

function collect() {
  nextTick(() => {
    const heads = document.querySelectorAll<HTMLElement>('.vp-doc h1, .vp-doc h2, .vp-doc h3')
    const collected = Array.from(heads).map(h => ({
      text: (h.textContent || '').replace('¶', '').trim(),
      id: h.id,
      level: Number(h.tagName.slice(1))
    })).filter(i => i.id)
    items.value = collected
    // 章节较少时可默认展开；超长文（> 8 节，例如 85 节的 sqli-labs）默认收起，避免霸占首屏
    expanded.value = collected.length > 0 && collected.length <= 8
  })
}

onMounted(collect)
watch(() => route.path, () => setTimeout(collect, 60))
</script>

<template>
  <div v-if="items.length || current" class="article-meta-card">
    <div v-if="current" class="amc-meta-row">
      <a v-if="categoryHref" class="amc-cat-pill" :href="categoryHref">{{ current.displayCategory }}</a>
      <span v-if="current.pin" class="amc-pin">置顶</span>
      <span v-if="current.words" class="amc-stat">约 {{ current.words.toLocaleString() }} 字</span>
      <span v-for="d in dateText" :key="d" class="amc-stat">{{ d }}</span>
      <span v-for="tag in current.tags" :key="tag" class="amc-tag">{{ tag }}</span>
    </div>

    <nav v-if="items.length" class="amc-toc" aria-label="文章目录">
      <button type="button" class="amc-toc-toggle" :aria-expanded="expanded" @click="expanded = !expanded">
        <span class="amc-toc-label">
          <svg class="amc-toc-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2.5 4h11M2.5 8h8.5M2.5 12h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          本页目录
          <span class="amc-toc-count">{{ items.length }} 节</span>
        </span>
        <span class="amc-toc-caret">{{ expanded ? '收起 ▴' : '展开 ▾' }}</span>
      </button>

      <div v-show="expanded" class="amc-toc-list">
        <a v-for="(item, i) in items" :key="i" :href="`#${item.id}`" class="amc-toc-item"
           :class="{ 'is-group': item.level === 1, 'is-sub': item.level === 3 }"
           :style="{ paddingLeft: `${(item.level - 1) * 16 + 8}px` }">
          {{ item.text }}
        </a>
      </div>
    </nav>
  </div>
</template>

<style scoped>
.article-meta-card {
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
  margin: 16px 0 28px;
  overflow: hidden;
}
.amc-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 12px 16px;
  font-size: 12.5px;
  color: var(--vp-c-text-2);
}
.amc-cat-pill {
  font-size: 12px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  padding: 2px 10px;
  border-radius: 999px;
  text-decoration: none;
  transition: opacity 0.18s;
}
.amc-cat-pill:hover {
  opacity: 0.82;
}
.amc-pin {
  font-size: 11px;
  font-weight: 600;
  color: #fff;
  background: #dc2626;
  padding: 1px 7px;
  border-radius: 999px;
}
.amc-stat {
  color: var(--vp-c-text-2);
  font-variant-numeric: tabular-nums;
}
.amc-stat::before {
  content: '·';
  margin-right: 10px;
  color: var(--vp-c-divider);
}
.amc-tag {
  font-size: 11.5px;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  padding: 1px 8px;
  border-radius: 6px;
}
.amc-toc {
  border-top: 1px solid var(--vp-c-divider);
}
.amc-toc-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border: 0;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.18s, color 0.18s;
}
.amc-toc-toggle:hover {
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-brand-1);
}
.amc-toc-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.amc-toc-icon {
  width: 15px;
  height: 15px;
  color: var(--vp-c-brand-1);
}
.amc-toc-count {
  font-size: 11.5px;
  color: var(--vp-c-text-3);
  font-weight: 400;
}
.amc-toc-caret {
  font-size: 12px;
  color: var(--vp-c-text-3);
}
.amc-toc-list {
  max-height: 300px;
  overflow-y: auto;
  padding: 4px 12px 12px;
  border-top: 1px dashed var(--vp-c-divider);
}
.amc-toc-item {
  display: block;
  font-size: 13px;
  line-height: 1.85;
  padding-right: 8px;
  border-radius: 6px;
  color: var(--vp-c-text-2);
  text-decoration: none;
  transition: background 0.15s, color 0.15s;
}
.amc-toc-item:hover {
  background: var(--vp-c-bg);
  color: var(--vp-c-brand-1);
}
.amc-toc-item.is-group {
  font-weight: 600;
  color: var(--vp-c-text-1);
  margin-top: 4px;
}
.amc-toc-item.is-group:first-of-type {
  margin-top: 0;
}
.amc-toc-item.is-sub {
  font-size: 12.5px;
  color: var(--vp-c-text-3);
}
</style>

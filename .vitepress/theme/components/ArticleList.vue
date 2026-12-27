<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { withBase } from 'vitepress'
import { data as posts, type PostItem } from '../../data/posts.data'
import { ancestors, isAncestor } from '../../shared/hierarchy'

const props = defineProps<{
  category?: string
  items?: PostItem[]
  showCategory?: boolean
  sortByDate?: boolean
  hideFilter?: boolean
  limit?: number
}>()

const activeTag = ref('')
const previewPost = ref<PostItem | null>(null)
const collapsed = ref<Set<string>>(new Set())

const scoped = computed(() => {
  const base = props.items
    ? props.items
    : (props.category ? posts.filter(p => p.category === props.category) : posts)
  if (!props.sortByDate) return base
  return [...base].sort((a, b) => {
    if (a.pin !== b.pin) return a.pin ? -1 : 1
    const diff = (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)
    return diff !== 0 ? diff : a.title.localeCompare(b.title, 'zh-CN', { numeric: true })
  })
})

const tags = computed(() =>
  Array.from(new Set(scoped.value.flatMap(p => p.tags))).sort((a, b) => a.localeCompare(b, 'zh-CN'))
)

const tagged = computed(() =>
  activeTag.value ? scoped.value.filter(p => p.tags.includes(activeTag.value)) : scoped.value
)

/** 是否有后代（决定显示折叠箭头，单分组按编号树排序时启用） */
const treeMode = computed(() => !props.sortByDate && (Boolean(props.category) || Boolean(props.items)))
const hasChildren = (num: string) => treeMode.value && Boolean(num) && scoped.value.some(p => isAncestor(num, p.num))
const isCollapsed = (num: string) => collapsed.value.has(num)

function toggle(num: string) {
  const next = new Set(collapsed.value)
  next.has(num) ? next.delete(num) : next.add(num)
  collapsed.value = next
}

const fullList = computed(() => {
  if (!treeMode.value) return tagged.value
  return tagged.value.filter(p => !ancestors(p.num).some(a => collapsed.value.has(a)))
})

const list = computed(() =>
  props.limit && props.limit > 0 ? fullList.value.slice(0, props.limit) : fullList.value
)

const hasAnyFoldable = computed(() => treeMode.value && scoped.value.some(p => hasChildren(p.num)))
const hasAnyNum = computed(() => !props.sortByDate && list.value.some(p => Boolean(p.num)))

const typeLabel = (ext: string) => {
  if (ext === 'pdf') return 'PDF'
  if (ext === 'doc' || ext === 'docx') return 'DOC'
  return ext.toUpperCase()
}
const typeClass = (ext: string) => (ext === 'pdf' ? 't-pdf' : 't-doc')
const link = (url: string) => withBase(url)

function fmtDate(ts: number) {
  if (!ts) return ''
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') previewPost.value = null
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="article-list">
    <div v-if="!hideFilter && tags.length > 1" class="al-filters">
      <span class="al-filter-label">标签</span>
      <button type="button" class="al-filter" :class="{ active: !activeTag }" @click="activeTag = ''">
        全部 <span class="al-filter-num">{{ scoped.length }}</span>
      </button>
      <button v-for="tag in tags" :key="tag" type="button" class="al-filter"
              :class="{ active: activeTag === tag }" @click="activeTag = tag">
        {{ tag }}
      </button>
    </div>

    <div class="al-items">
      <div v-for="post in list" :key="post.category + '/' + post.fileName" class="al-row"
           :style="{ paddingLeft: (16 + (treeMode ? post.level * 32 : 0)) + 'px' }">
        <template v-if="hasAnyFoldable">
          <button v-if="hasChildren(post.num)" type="button" class="al-fold"
                  :aria-label="isCollapsed(post.num) ? '展开' : '折叠'"
                  @click="toggle(post.num)">{{ isCollapsed(post.num) ? '▸' : '▾' }}</button>
          <span v-else class="al-fold-space"></span>
        </template>

        <a class="al-main" :href="link(post.url)"
           :target="post.ext === 'md' ? undefined : '_blank'"
           :rel="post.ext === 'md' ? undefined : 'noopener'">
          <span v-if="hasAnyNum" class="al-num" :class="{ 'is-parent': hasChildren(post.num) }">
            {{ post.num }}
          </span>
          <span v-if="post.ext !== 'md'" class="al-type" :class="typeClass(post.ext)">
            {{ typeLabel(post.ext) }}
          </span>
          <span class="al-body">
            <span class="al-title">
              <span v-if="post.pin" class="al-pin">置顶</span>
              <span v-if="showCategory" class="al-cat-badge">{{ post.displayCategory }}</span>
              <span class="al-title-text">{{ post.title }}</span>
            </span>
            <span class="al-sub">
              <span v-for="tag in post.tags" :key="tag" class="al-tag">{{ tag }}</span>
              <span v-if="post.words" class="al-meta">约 {{ post.words.toLocaleString() }} 字</span>
              <span v-if="post.createdAt" class="al-meta">{{ fmtDate(post.createdAt) }}</span>
            </span>
          </span>
          <span class="al-action">{{ post.ext === 'md' ? '→' : '下载 →' }}</span>
        </a>

        <button v-if="post.ext === 'pdf'" type="button" class="al-preview-btn"
                @click="previewPost = post">预览</button>
      </div>
    </div>

    <p v-if="!list.length" class="al-empty">
      {{ activeTag ? '该标签下暂无文章。' : '这里还没有文章。把文件按 数字-标题.md 命名放进对应文件夹即可。' }}
    </p>

    <teleport to="body">
      <div v-if="previewPost" class="pv-overlay" @click.self="previewPost = null">
        <div class="pv-dialog">
          <div class="pv-head">
            <span class="pv-title">{{ previewPost.title }}</span>
            <span class="pv-tools">
              <a :href="link(previewPost.url)" target="_blank" rel="noopener">新窗口打开</a>
              <button type="button" @click="previewPost = null">关闭 ✕</button>
            </span>
          </div>
          <iframe class="pv-frame" :src="link(previewPost.url)" :title="previewPost.title" />
        </div>
      </div>
    </teleport>
  </div>
</template>

<style scoped>
.article-list { margin: 12px 0 22px; }
.al-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
}
.al-filter-label {
  font-size: 12px;
  color: var(--vp-c-text-3);
  margin-right: 2px;
}
.al-filter {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  cursor: pointer;
  transition: all 0.18s ease;
}
.al-filter:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}
.al-filter.active {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #fff;
}
.al-filter-num {
  font-size: 11px;
  opacity: 0.8;
}
.al-items {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.al-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg);
  transition: border-color 0.2s ease, background 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
}
.al-row:hover {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-bg-soft);
  transform: translateY(-1px);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
}
.al-fold {
  flex: none;
  width: 18px;
  height: 22px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--vp-c-text-3);
  font-size: 12px;
  cursor: pointer;
}
.al-fold:hover { color: var(--vp-c-brand-1); }
.al-fold-space { flex: none; width: 18px; }
.al-main {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 12px;
  text-decoration: none;
  color: var(--vp-c-text-1);
}
.al-num {
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
  color: var(--vp-c-text-3);
  min-width: 30px;
  text-align: right;
  flex: none;
  font-variant-numeric: tabular-nums;
}
.al-num.is-parent {
  color: var(--vp-c-brand-1);
  font-weight: 600;
}
.al-type {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 5px;
  min-width: 34px;
  text-align: center;
  flex: none;
}
.t-pdf { background: #fee2e2; color: #b91c1c; }
.t-doc { background: #ede9fe; color: #6d28d9; }
.al-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.al-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  font-size: 14.5px;
  font-weight: 500;
  line-height: 1.45;
  color: var(--vp-c-text-1);
}
.al-row:hover .al-title-text {
  color: var(--vp-c-brand-1);
}
.al-cat-badge {
  font-size: 11px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  padding: 1px 8px;
  border-radius: 999px;
  flex: none;
}
.al-pin {
  font-size: 10.5px;
  font-weight: 600;
  color: #fff;
  background: #dc2626;
  border-radius: 4px;
  padding: 1px 6px;
}
.al-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.al-tag {
  font-size: 11px;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 5px;
  padding: 0 7px;
  line-height: 1.65;
}
.al-meta {
  font-size: 12px;
  color: var(--vp-c-text-3);
  font-variant-numeric: tabular-nums;
}
.al-action {
  font-size: 14px;
  color: var(--vp-c-text-3);
  flex: none;
  transition: transform 0.2s ease, color 0.2s ease;
}
.al-row:hover .al-action {
  color: var(--vp-c-brand-1);
  transform: translateX(3px);
}
.al-preview-btn {
  font-size: 11.5px;
  padding: 3px 9px;
  border: 1px solid var(--vp-c-brand-3);
  border-radius: 6px;
  background: transparent;
  color: var(--vp-c-brand-1);
  cursor: pointer;
  flex: none;
}
.al-preview-btn:hover {
  background: var(--vp-c-brand-1);
  color: #fff;
}
.al-empty { color: var(--vp-c-text-2); font-size: 13px; }

.pv-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(9, 13, 24, 0.65);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4vh 4vw;
}
.pv-dialog {
  width: min(1000px, 100%);
  height: 92vh;
  display: flex;
  flex-direction: column;
  background: var(--vp-c-bg);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35);
}
.pv-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 14px;
}
.pv-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.pv-tools { display: flex; align-items: center; gap: 14px; flex: none; font-size: 12.5px; }
.pv-tools a { color: var(--vp-c-brand-1); text-decoration: none; }
.pv-tools button {
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  padding: 4px 10px;
  cursor: pointer;
}
.pv-frame { flex: 1; width: 100%; border: 0; background: #fff; }
</style>

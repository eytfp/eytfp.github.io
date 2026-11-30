<script setup lang="ts">
import { computed } from 'vue'
import { data as posts } from '../../data/posts.data'
import ArticleList from './ArticleList.vue'

const props = defineProps<{ category: string }>()

/** 根目录直接放的文章（category 就是大类本身） */
const rootPosts = computed(() => posts.filter(p => p.category === props.category))

/** 自动发现该大类下的所有子分类（来自扫描到的文章 category），按中文排序 */
const sections = computed(() => {
  const keys = new Set(
    posts.filter(p => p.category.startsWith(props.category + '/')).map(p => p.category)
  )
  return Array.from(keys).sort((a, b) => a.localeCompare(b, 'zh-CN'))
})
</script>

<template>
  <!-- 子文件夹（分类）在前 -->
  <div v-for="key in sections" :key="key" class="auto-section">
    <div class="auto-title">{{ key.slice(category.length + 1) }}</div>
    <ArticleList :category="key" />
  </div>
  <!-- 根目录直接放的文章在后 -->
  <ArticleList v-if="rootPosts.length" :category="category" />
  <p v-if="!sections.length && !rootPosts.length" class="auto-empty">这里还没有文章。放入 md 文件或新建子文件夹后，内容会自动出现在这里。</p>
</template>

<style scoped>
.auto-section { margin-bottom: 32px; }
/* 子分类标题：与文章标题同字号同颜色，保持视觉一致 */
.auto-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-1);
  margin: 20px 0 12px;
}
.auto-empty { color: var(--vp-c-text-3); font-size: 13px; }
</style>

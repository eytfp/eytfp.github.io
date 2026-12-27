<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useData } from 'vitepress'

const route = useRoute()
const { frontmatter } = useData()
const progress = ref(0)

const isArticle = computed(() => {
  if (frontmatter.value.layout === 'home') return false
  const p = route.path.replace(/\/$/, '')
  return p !== '' && p !== '/java-audit' && p !== '/security' &&
    p !== '/java-audit/理论' && p !== '/java-audit/实践' &&
    !p.endsWith('/index')
})

function update() {
  if (typeof window === 'undefined') return
  const doc = document.documentElement
  const total = doc.scrollHeight - window.innerHeight
  if (total <= 0) {
    progress.value = 0
    return
  }
  progress.value = Math.min(100, Math.max(0, (window.scrollY / total) * 100))
}

onMounted(() => {
  update()
  window.addEventListener('scroll', update, { passive: true })
  window.addEventListener('resize', update, { passive: true })
})

onUnmounted(() => {
  window.removeEventListener('scroll', update)
  window.removeEventListener('resize', update)
})

watch(() => route.path, () => {
  progress.value = 0
  setTimeout(update, 100)
})
</script>

<template>
  <div v-if="isArticle" class="reading-progress" aria-hidden="true">
    <div class="reading-progress-bar" :style="{ width: `${progress}%` }" />
  </div>
</template>

<style scoped>
.reading-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 2.5px;
  z-index: 999;
  pointer-events: none;
  background: transparent;
}
.reading-progress-bar {
  height: 100%;
  background: linear-gradient(90deg, var(--vp-c-brand-1), #0ea5e9);
  transition: width 0.08s linear;
}
</style>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRoute, useData } from 'vitepress'
import {
  hideLeft,
  hideRight,
  hasAside,
  sidebarRight,
  winWidth,
  initReaderPrefs,
  measureReaderLayout,
  toggleLeftSidebar,
  toggleRightAside
} from '../readerState'

const route = useRoute()
const { frontmatter } = useData()

const isDocPage = computed(() => frontmatter.value.layout !== 'home')
const isDesktop = computed(() => winWidth.value >= 960)
const canToggleRight = computed(() => winWidth.value >= 1280 && hasAside.value)

function onResize() {
  measureReaderLayout(isDocPage.value)
}

onMounted(() => {
  initReaderPrefs()
  measureReaderLayout(isDocPage.value)
  window.addEventListener('resize', onResize, { passive: true })
})

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', onResize)
  }
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('hide-left-sidebar', 'hide-right-aside')
  }
})

watch(() => route.path, () => {
  nextTick(() => setTimeout(() => measureReaderLayout(isDocPage.value), 80))
})
</script>

<template>
  <template v-if="isDocPage && isDesktop">
    <!-- 左侧导航独立折叠贴边拉手 -->
    <button
      type="button"
      class="rc-edge rc-edge-left"
      :class="{ collapsed: hideLeft }"
      :style="{ left: hideLeft ? '0px' : `${sidebarRight}px` }"
      :title="hideLeft ? '展开左侧导航' : '收起左侧导航'"
      :aria-label="hideLeft ? '展开左侧导航' : '收起左侧导航'"
      @click="toggleLeftSidebar(isDocPage)"
    >
      <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path v-if="hideLeft" d="M4.5 2.5L8 6l-3.5 3.5" />
        <path v-else d="M7.5 2.5L4 6l3.5 3.5" />
      </svg>
    </button>

    <!-- 右侧目录独立折叠贴边拉手 -->
    <button
      v-if="canToggleRight"
      type="button"
      class="rc-edge rc-edge-right"
      :class="{ collapsed: hideRight }"
      :title="hideRight ? '展开右侧目录' : '收起右侧目录'"
      :aria-label="hideRight ? '展开右侧目录' : '收起右侧目录'"
      @click="toggleRightAside(isDocPage)"
    >
      <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path v-if="hideRight" d="M7.5 2.5L4 6l3.5 3.5" />
        <path v-else d="M4.5 2.5L8 6l-3.5 3.5" />
      </svg>
    </button>
  </template>
</template>

<style scoped>
.rc-edge {
  position: fixed;
  top: 50%;
  transform: translateY(-50%);
  z-index: 35;
  width: 18px;
  height: 52px;
  padding: 0;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-3);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0.72;
  transition: left 0.24s ease, opacity 0.18s ease, background 0.18s ease, color 0.18s ease, border-color 0.18s ease;
}
.rc-edge svg {
  width: 12px;
  height: 12px;
}
.rc-edge:hover {
  opacity: 1;
  color: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-bg);
}
.rc-edge-left {
  border-left: 0;
  border-radius: 0 8px 8px 0;
}
.rc-edge-right {
  right: 0;
  border-right: 0;
  border-radius: 8px 0 0 8px;
}
.rc-edge.collapsed {
  opacity: 0.92;
  color: var(--vp-c-brand-1);
}
</style>

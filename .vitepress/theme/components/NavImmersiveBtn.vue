<script setup lang="ts">
import { computed } from 'vue'
import { useData } from 'vitepress'
import { winWidth, isImmersiveNow, toggleImmersiveMode } from '../readerState'

const { frontmatter } = useData()

const visible = computed(() => frontmatter.value.layout !== 'home' && winWidth.value >= 960)
const active = computed(() => isImmersiveNow())

function onToggle() {
  toggleImmersiveMode(frontmatter.value.layout !== 'home')
}
</script>

<template>
  <button
    v-if="visible"
    type="button"
    class="nav-immersive-btn"
    :class="{ active }"
    :title="active ? '点击恢复左右侧栏' : '点击收起左右侧栏进入沉浸阅读'"
    @click="onToggle"
  >
    <svg v-if="!active" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M5 4L2 8l3 4M11 4l3 4-3 4" />
    </svg>
    <svg v-else viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M2 4l3 4-3 4M14 4l-3 4 3 4" />
    </svg>
    <span>{{ active ? '退出沉浸' : '沉浸阅读' }}</span>
  </button>
</template>

<style scoped>
.nav-immersive-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: 14px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.18s ease;
}
.nav-immersive-btn svg {
  width: 14px;
  height: 14px;
  flex: none;
}
.nav-immersive-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  background: var(--vp-c-bg);
}
.nav-immersive-btn.active {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #fff;
}
.nav-immersive-btn.active:hover {
  opacity: 0.9;
}
</style>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute } from 'vitepress'

interface LightboxImage {
  src: string
  alt: string
}

const route = useRoute()
const open = ref(false)
const images = ref<LightboxImage[]>([])
const currentIndex = ref(0)
const scale = ref(1)

const current = computed(() => images.value[currentIndex.value] || null)
const hasMultiple = computed(() => images.value.length > 1)

function close() {
  open.value = false
  scale.value = 1
  if (typeof document !== 'undefined') {
    document.body.style.overflow = ''
  }
}

function showAt(idx: number) {
  if (!images.value.length) return
  currentIndex.value = (idx + images.value.length) % images.value.length
  scale.value = 1
}

function prev() {
  showAt(currentIndex.value - 1)
}

function next() {
  showAt(currentIndex.value + 1)
}

function zoomIn() {
  scale.value = Math.min(3, Number((scale.value + 0.35).toFixed(2)))
}

function zoomOut() {
  scale.value = Math.max(0.6, Number((scale.value - 0.35).toFixed(2)))
}

function toggleZoom() {
  scale.value = scale.value > 1.1 ? 1 : 1.75
}

function onWheel(e: WheelEvent) {
  e.preventDefault()
  if (e.deltaY < 0) zoomIn()
  else zoomOut()
}

function onDocClick(e: MouseEvent) {
  const target = e.target as HTMLElement | null
  if (!target || target.tagName !== 'IMG') return
  const img = target as HTMLImageElement
  if (!img.closest('.vp-doc')) return
  if (img.closest('a') || img.classList.contains('no-zoom')) return

  const all = Array.from(document.querySelectorAll<HTMLImageElement>('.vp-doc img'))
    .filter(el => !el.closest('a') && !el.classList.contains('no-zoom') && Boolean(el.currentSrc || el.src))

  const idx = all.indexOf(img)
  if (idx < 0) return

  images.value = all.map(el => ({
    src: el.currentSrc || el.src,
    alt: el.alt || ''
  }))
  currentIndex.value = idx
  scale.value = 1
  open.value = true
  document.body.style.overflow = 'hidden'
}

function onKeydown(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'Escape') close()
  else if (e.key === 'ArrowLeft' && hasMultiple.value) prev()
  else if (e.key === 'ArrowRight' && hasMultiple.value) next()
  else if (e.key === '+' || e.key === '=') zoomIn()
  else if (e.key === '-') zoomOut()
  else if (e.key === '0') scale.value = 1
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  document.removeEventListener('click', onDocClick)
  window.removeEventListener('keydown', onKeydown)
  if (typeof document !== 'undefined') document.body.style.overflow = ''
})

watch(() => route.path, close)
</script>

<template>
  <teleport to="body">
    <transition name="lb-fade">
      <div v-if="open && current" class="lb-overlay" @click.self="close" @wheel.prevent="onWheel">
        <div class="lb-topbar">
          <div class="lb-counter">
            <span v-if="hasMultiple">{{ currentIndex + 1 }} / {{ images.length }}</span>
            <span v-if="current.alt" class="lb-caption">{{ current.alt }}</span>
          </div>
          <div class="lb-actions">
            <button class="lb-btn" title="缩小 (-)" aria-label="缩小" @click="zoomOut">−</button>
            <button class="lb-btn lb-scale" title="重置比例 (0)" @click="scale = 1">{{ Math.round(scale * 100) }}%</button>
            <button class="lb-btn" title="放大 (+)" aria-label="放大" @click="zoomIn">+</button>
            <button class="lb-btn lb-close" title="关闭 (ESC)" aria-label="关闭" @click="close">✕</button>
          </div>
        </div>

        <button v-if="hasMultiple" class="lb-nav lb-prev" title="上一张 (←)" aria-label="上一张" @click.stop="prev">‹</button>

        <div class="lb-stage" @click.self="close">
          <img
            :src="current.src"
            :alt="current.alt"
            class="lb-img"
            :class="{ zoomed: scale > 1.1 }"
            :style="{ transform: `scale(${scale})` }"
            @click.stop="toggleZoom"
          />
        </div>

        <button v-if="hasMultiple" class="lb-nav lb-next" title="下一张 (→)" aria-label="下一张" @click.stop="next">›</button>

        <div class="lb-hint">点击图片切换缩放 · 滚轮缩放<span v-if="hasMultiple"> · ← / → 切换截图</span> · ESC 关闭</div>
      </div>
    </transition>
  </teleport>
</template>

<style scoped>
.lb-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: rgba(9, 13, 24, 0.86);
  backdrop-filter: blur(8px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  user-select: none;
}
.lb-topbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 2010;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 20px;
  background: linear-gradient(180deg, rgba(9, 13, 24, 0.72), transparent);
  color: #e2e8f0;
  font-size: 13px;
}
.lb-counter {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  font-family: var(--vp-font-family-mono);
}
.lb-caption {
  font-family: var(--vp-font-family-base);
  color: #cbd5e1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 52vw;
}
.lb-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.lb-btn {
  height: 32px;
  min-width: 32px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(15, 23, 42, 0.65);
  color: #f8fafc;
  font-size: 14px;
  cursor: pointer;
  transition: background 0.18s, border-color 0.18s;
}
.lb-btn:hover {
  background: rgba(37, 99, 235, 0.85);
  border-color: rgba(96, 165, 250, 0.65);
}
.lb-scale {
  font-size: 12px;
  font-family: var(--vp-font-family-mono);
  min-width: 54px;
}
.lb-stage {
  width: 100vw;
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 64px 72px 48px;
  overflow: auto;
}
.lb-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 6px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.45);
  transition: transform 0.18s ease;
  cursor: zoom-in;
  background: #fff;
}
.lb-img.zoomed {
  cursor: zoom-out;
}
.lb-nav {
  position: fixed;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2010;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(15, 23, 42, 0.68);
  color: #f8fafc;
  font-size: 24px;
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.18s, transform 0.18s;
}
.lb-nav:hover {
  background: rgba(37, 99, 235, 0.88);
  transform: translateY(-50%) scale(1.06);
}
.lb-prev { left: 18px; }
.lb-next { right: 18px; }
.lb-hint {
  position: fixed;
  bottom: 14px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 12px;
  color: rgba(226, 232, 240, 0.72);
  background: rgba(15, 23, 42, 0.55);
  padding: 4px 12px;
  border-radius: 999px;
  pointer-events: none;
  white-space: nowrap;
}
.lb-fade-enter-active,
.lb-fade-leave-active {
  transition: opacity 0.18s ease;
}
.lb-fade-enter-from,
.lb-fade-leave-to {
  opacity: 0;
}
@media (max-width: 768px) {
  .lb-stage { padding: 56px 16px 44px; }
  .lb-nav { width: 34px; height: 34px; font-size: 20px; }
  .lb-prev { left: 8px; }
  .lb-next { right: 8px; }
  .lb-hint { display: none; }
}
</style>

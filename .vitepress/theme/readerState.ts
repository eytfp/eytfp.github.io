import { ref } from 'vue'

const KEY_LEFT = 'boke-hide-left-sidebar'
const KEY_RIGHT = 'boke-hide-right-aside'

export const hideLeft = ref(false)
export const hideRight = ref(false)
export const hasAside = ref(false)
export const sidebarRight = ref(272)
export const winWidth = ref(1440)

let initialized = false

export function initReaderPrefs() {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  try {
    hideLeft.value = localStorage.getItem(KEY_LEFT) === '1'
    hideRight.value = localStorage.getItem(KEY_RIGHT) === '1'
  } catch { /* ignore */ }
}

export function saveReaderPrefs() {
  try {
    localStorage.setItem(KEY_LEFT, hideLeft.value ? '1' : '0')
    localStorage.setItem(KEY_RIGHT, hideRight.value ? '1' : '0')
  } catch { /* ignore */ }
}

export function syncReaderDom(isDocPage: boolean) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const active = isDocPage && winWidth.value >= 960
  root.classList.toggle('hide-left-sidebar', active && hideLeft.value)
  root.classList.toggle('hide-right-aside', active && hideRight.value)
}

export function measureReaderLayout(isDocPage: boolean) {
  if (typeof window === 'undefined') return
  winWidth.value = window.innerWidth
  hasAside.value = Boolean(document.querySelector('.VPDoc.has-aside'))
  const sb = document.querySelector<HTMLElement>('.VPSidebar')
  if (sb && !hideLeft.value) {
    const rect = sb.getBoundingClientRect()
    if (rect.width > 0) sidebarRight.value = Math.round(rect.right)
  }
  syncReaderDom(isDocPage)
}

export function isImmersiveNow(): boolean {
  if (winWidth.value < 960) return false
  const canRight = winWidth.value >= 1280 && hasAside.value
  return hideLeft.value && (!canRight || hideRight.value)
}

export function toggleImmersiveMode(isDocPage: boolean) {
  const canRight = winWidth.value >= 1280 && hasAside.value
  if (isImmersiveNow()) {
    hideLeft.value = false
    hideRight.value = false
  } else {
    hideLeft.value = true
    if (canRight) hideRight.value = true
  }
  saveReaderPrefs()
  syncReaderDom(isDocPage)
  if (!hideLeft.value) setTimeout(() => measureReaderLayout(isDocPage), 60)
}

export function toggleLeftSidebar(isDocPage: boolean) {
  hideLeft.value = !hideLeft.value
  saveReaderPrefs()
  syncReaderDom(isDocPage)
  if (!hideLeft.value) setTimeout(() => measureReaderLayout(isDocPage), 60)
}

export function toggleRightAside(isDocPage: boolean) {
  hideRight.value = !hideRight.value
  saveReaderPrefs()
  syncReaderDom(isDocPage)
}

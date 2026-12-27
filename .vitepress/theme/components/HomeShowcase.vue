<script setup lang="ts">
import { computed } from 'vue'
import { withBase } from 'vitepress'
import { data as posts } from '../../data/posts.data'

const featuredPosts = computed(() =>
  posts
    .filter(p => p.featured)
    .sort((a, b) => a.featuredOrder - b.featuredOrder)
)

const auditStats = computed(() => {
  const list = posts.filter(p => p.group === 'java-audit')
  const theory = list.filter(p => p.virtualSection === '理论').length
  const practice = list.filter(p => p.virtualSection === '实践').length
  return { total: list.length, theory, practice }
})

const secStats = computed(() => {
  const list = posts.filter(p => p.group === 'security')
  const intranet = list.filter(p => p.virtualSection === '内网').length
  const web = list.filter(p => p.virtualSection === 'Web 安全').length
  const other = list.filter(p => p.virtualSection === '其它').length
  return { total: list.length, intranet, web, other }
})

function fmtDate(ts: number) {
  if (!ts) return ''
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
</script>

<template>
  <div class="hs-wrap">
    <!-- 左主右辅：突出 Java 代码审计为主，内网 & Web 为辅 -->
    <section class="hs-tracks" aria-label="核心专栏">
      <a :href="withBase('/java-audit/')" class="hs-track-card hs-track-primary">
        <div class="hs-track-top">
          <div class="hs-track-head-left">
            <div class="hs-track-icon primary">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 3l7 3v5c0 4.8-3 8.4-7 10-4-1.6-7-5.2-7-10V6l7-3z"/>
                <path d="M9.5 11.5L8 13l1.5 1.5M14.5 11.5L16 13l-1.5 1.5M12.5 10.5l-1 5"/>
              </svg>
            </div>
            <span class="hs-primary-tag">主攻方向</span>
          </div>
          <span class="hs-track-count">{{ auditStats.total }} 篇</span>
        </div>
        <h2 class="hs-track-title">Java 代码审计</h2>
        <p class="hs-track-desc">
          从 Servlet / Spring 底层架构与部署原理出发，深入真实开源 CMS 与靶场源码，系统梳理 SQL 注入、文件上传、任意文件读取与目录穿越的定位和修复思路。
        </p>
        <div class="hs-track-foot">
          <div class="hs-track-subs">
            <span class="hs-sub-pill">理论 · {{ auditStats.theory }}</span>
            <span class="hs-sub-pill">实践 · {{ auditStats.practice }}</span>
          </div>
          <span class="hs-track-arrow">进入专栏 →</span>
        </div>
      </a>

      <a :href="withBase('/security/')" class="hs-track-card">
        <div class="hs-track-top">
          <div class="hs-track-head-left">
            <div class="hs-track-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="5" r="2.2"/>
                <circle cx="5" cy="18" r="2.2"/>
                <circle cx="19" cy="18" r="2.2"/>
                <path d="M10.7 6.9L6.3 16M13.3 6.9l4.4 9.1M7.2 18h9.6"/>
              </svg>
            </div>
            <span class="hs-secondary-tag">内网 · Web</span>
          </div>
          <span class="hs-track-count">{{ secStats.total }} 篇</span>
        </div>
        <h2 class="hs-track-title">网络安全</h2>
        <p class="hs-track-desc">
          红日多层内网域渗透实战与 Web 漏洞绕过复盘，附日常渗透脚本编程与 Kali 基础沉淀。
        </p>
        <div class="hs-track-foot">
          <div class="hs-track-subs">
            <span class="hs-sub-pill">内网 · {{ secStats.intranet }}</span>
            <span v-if="secStats.web" class="hs-sub-pill">Web 安全 · {{ secStats.web }}</span>
            <span v-if="secStats.other" class="hs-sub-pill">其它 · {{ secStats.other }}</span>
          </div>
          <span class="hs-track-arrow">浏览笔记 →</span>
        </div>
      </a>
    </section>

    <!-- 精选实战（4 篇 2×2 舒展布局） -->
    <section v-if="featuredPosts.length" id="featured" class="hs-section">
      <div class="hs-sec-head">
        <h2 class="hs-sec-title">精选实战</h2>
        <p class="hs-sec-sub">代表性开源系统代码审计与多层内网渗透复盘</p>
      </div>

      <div class="hs-feat-grid">
        <a v-for="post in featuredPosts" :key="post.url" :href="withBase(post.url)" class="hs-feat-card">
          <div class="hs-feat-top">
            <span class="hs-feat-badge">{{ post.badge }}</span>
            <span v-if="post.createdAt" class="hs-feat-date">{{ fmtDate(post.createdAt) }}</span>
          </div>
          <h3 class="hs-feat-title">{{ post.title }}</h3>
          <p class="hs-feat-summary">{{ post.summary }}</p>
          <div class="hs-feat-foot">
            <span class="hs-feat-meta">约 {{ post.words.toLocaleString() }} 字</span>
            <span class="hs-feat-go">阅读全文 →</span>
          </div>
        </a>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hs-wrap {
  margin-top: 12px;
  padding-bottom: 32px;
}

/* 左主右辅专栏卡片（1.35fr : 1fr） */
.hs-tracks {
  display: grid;
  grid-template-columns: 1.35fr 1fr;
  gap: 20px;
  margin-bottom: 56px;
}
.hs-track-card {
  display: flex;
  flex-direction: column;
  padding: 26px 28px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
  background: var(--vp-c-bg-soft);
  text-decoration: none;
  transition: border-color 0.22s ease, transform 0.22s ease, box-shadow 0.22s ease;
}
.hs-track-primary {
  border-color: rgba(29, 78, 216, 0.28);
  background: linear-gradient(155deg, var(--vp-c-brand-soft) 0%, var(--vp-c-bg-soft) 55%);
}
.hs-track-card:hover {
  border-color: var(--vp-c-brand-1);
  transform: translateY(-2px);
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.07);
}
.hs-track-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}
.hs-track-head-left {
  display: flex;
  align-items: center;
  gap: 10px;
}
.hs-track-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
}
.hs-track-icon.primary {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-bg);
  border-color: rgba(29, 78, 216, 0.22);
}
.hs-track-icon svg {
  width: 20px;
  height: 20px;
}
.hs-primary-tag {
  font-size: 11.5px;
  font-weight: 600;
  color: #fff;
  background: var(--vp-c-brand-1);
  padding: 2px 10px;
  border-radius: 999px;
}
.hs-secondary-tag {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  padding: 2px 10px;
  border-radius: 999px;
}
.hs-track-count {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--vp-c-text-3);
  font-variant-numeric: tabular-nums;
}
.hs-track-title {
  margin: 0 0 10px !important;
  padding: 0 !important;
  border: 0 !important;
  font-size: 20px !important;
  font-weight: 700 !important;
  color: var(--vp-c-text-1);
  line-height: 1.35 !important;
}
.hs-track-desc {
  margin: 0 0 22px !important;
  font-size: 14px;
  line-height: 1.7;
  color: var(--vp-c-text-2);
  flex: 1;
}
.hs-track-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px dashed var(--vp-c-divider);
}
.hs-track-subs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.hs-sub-pill {
  font-size: 12px;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  padding: 2px 9px;
  border-radius: 6px;
}
.hs-track-arrow {
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  transition: transform 0.2s ease;
}
.hs-track-card:hover .hs-track-arrow {
  transform: translateX(3px);
}

/* 精选实战（2×2 舒展布局） */
.hs-section {
  scroll-margin-top: 84px;
}
.hs-sec-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 20px;
}
.hs-sec-title {
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  font-size: 21px !important;
  font-weight: 700 !important;
  letter-spacing: -0.015em;
  color: var(--vp-c-text-1);
}
.hs-sec-sub {
  margin: 0 !important;
  font-size: 13.5px;
  color: var(--vp-c-text-3);
}
.hs-feat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}
.hs-feat-card {
  display: flex;
  flex-direction: column;
  padding: 22px 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg);
  text-decoration: none;
  transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
}
.hs-feat-card:hover {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-bg-soft);
  transform: translateY(-2px);
  box-shadow: 0 10px 26px rgba(15, 23, 42, 0.06);
}
.hs-feat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}
.hs-feat-badge {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  padding: 2px 10px;
  border-radius: 999px;
}
.hs-feat-date {
  font-size: 12px;
  color: var(--vp-c-text-3);
  font-variant-numeric: tabular-nums;
}
.hs-feat-title {
  margin: 0 0 8px !important;
  font-size: 16px !important;
  font-weight: 650 !important;
  line-height: 1.45 !important;
  color: var(--vp-c-text-1);
}
.hs-feat-card:hover .hs-feat-title {
  color: var(--vp-c-brand-1);
}
.hs-feat-summary {
  margin: 0 0 18px !important;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--vp-c-text-2);
  flex: 1;
}
.hs-feat-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 12px;
  border-top: 1px solid var(--vp-c-divider);
  font-size: 12.5px;
}
.hs-feat-meta {
  color: var(--vp-c-text-3);
  font-variant-numeric: tabular-nums;
}
.hs-feat-go {
  color: var(--vp-c-brand-1);
  font-weight: 500;
  transition: transform 0.18s ease;
}
.hs-feat-card:hover .hs-feat-go {
  transform: translateX(3px);
}

@media (max-width: 820px) {
  .hs-tracks { grid-template-columns: 1fr; }
  .hs-feat-grid { grid-template-columns: 1fr; }
}
</style>

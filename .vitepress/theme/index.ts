import DefaultTheme from 'vitepress/theme'
import { h } from 'vue'
import ArticleList from './components/ArticleList.vue'
import AutoSections from './components/AutoSections.vue'
import InlineToc from './components/InlineToc.vue'
import BackToTop from './components/BackToTop.vue'
import ImageLightbox from './components/ImageLightbox.vue'
import ReadingProgress from './components/ReadingProgress.vue'
import ReaderControls from './components/ReaderControls.vue'
import NavImmersiveBtn from './components/NavImmersiveBtn.vue'
import HomeShowcase from './components/HomeShowcase.vue'
import './style.css'

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, {
    'layout-top': () => h(ReadingProgress),
    'nav-bar-content-after': () => h(NavImmersiveBtn),
    'layout-bottom': () => [h(ReaderControls), h(BackToTop), h(ImageLightbox)]
  }),
  enhanceApp({ app }) {
    app.component('ArticleList', ArticleList)
    app.component('AutoSections', AutoSections)
    app.component('InlineToc', InlineToc)
    app.component('HomeShowcase', HomeShowcase)
  }
}

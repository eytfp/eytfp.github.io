import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSections, scanSection, type ScannedPost } from './scan'

export type PostItem = ScannedPost

const dataDir = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(dataDir, '../..')

const sections = buildSections(root)

export default {
  // 监听所有已发现的一/二级目录与大类根目录
  watch: Array.from(new Set(
    sections.map(s => path.join(root, s.key)).concat(
      ['java-audit', 'security', 'security/其它'].map(k => path.join(root, k))
    )
  )),
  load(): PostItem[] {
    return buildSections(root).flatMap(s => scanSection(s.key, root, s))
  }
}

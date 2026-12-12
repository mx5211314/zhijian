import { readFile, writeFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(resolve(root, 'frontend/package.json'))
const postcss = require('postcss')
const changes = []
const colorPattern = /#[\da-f]{3,8}\b/gi
const write = process.argv.includes('--write')
const variable = role => `var(--theme-${role})`
function inspect(value) {
  let hex = value.slice(1)
  if (hex.length === 3 || hex.length === 4) hex = [...hex].map(c => c + c).join('')
  if (![6, 8].includes(hex.length)) return
  const channels = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels, max = Math.max(...channels), min = Math.min(...channels)
  const delta = max - min, light = (min + max) / 2
  let hue = 0
  if (delta) hue = max === r ? ((g - b) / delta + (g < b ? 6 : 0)) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  const saturation = !delta ? 0 : delta / (1 - Math.abs(2 * light - 1))
  return { hue: hue * 60, light, saturation, alpha: hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1 }
}
function replacement(value, property, selector, dark) {
  const color = inspect(value)
  if (!color) return value
  const { hue, light, saturation, alpha } = color
  const green = hue > 55 && hue < 190 && saturation > .045
  const neutral = saturation < .045 && light > .92
  if (!green && !neutral) return value
  // 用户头像与圈子色卡属于用户内容，保留原来的选择。
  if (/\.avatar-(?:sage|peach|blue|lavender|sand)\b|appearance-theme|mood-legend|mood-choice.*data-mood/.test(selector)) return value
  const selected = /selected|active|checked|primary|unread|current|badge|\.on\b/.test(selector)
  let role
  if (/shadow/.test(property)) return alpha < 1 ? `rgb(174 55 43 / ${Math.round(alpha * 100)}%)` : variable('line')
  if (/outline|accent|caret/.test(property)) role = 'focus'
  else if (/border|stroke|line/.test(property)) role = selected ? 'accent-line' : 'line'
  else if (/background|fill/.test(property)) {
    role = light < .48 && !dark ? 'accent' : selected ? 'accent-soft' : dark ? 'surface-soft' : light > .965 ? 'surface' : 'surface-soft'
  } else if (/color|fill/.test(property)) {
    role = neutral ? 'on-accent' : selected ? 'accent' : dark ? (light > .77 ? 'ink' : 'muted') : light < .31 ? 'ink' : light < .44 ? 'ink' : 'muted'
  } else if (property.startsWith('--')) {
    role = /page/.test(property) ? 'page' : /wash|soft/.test(property) ? 'surface-soft' : /paper|surface/.test(property) ? 'surface' : /ink/.test(property) ? 'ink' : /muted|subtle/.test(property) ? 'muted' : /line|border/.test(property) ? 'line' : 'accent'
  } else return value
  if (alpha < 1) return `color-mix(in srgb, ${variable(role)} ${Math.round(alpha * 100)}%, transparent)`
  return variable(role)
}
function surfaceReplacement(value, property, selector, dark) {
  const themed = replacement(value, property, selector, dark)
  if (themed !== value) return themed
  const color = inspect(value)
  if (!color || color.light < .91 || !/background|border/.test(property)) return value
  if (/avatar-|appearance-theme|mood-legend|mood-choice|book-forest|book-ocean|cover-theme/.test(selector)) return value
  if (/error|danger|warning|alert|notice|crop|photo-viewer|cover-edit|login-cover|welcome-hero/.test(selector)) return value
  const role = /border/.test(property) ? 'line' : /selected|active|checked|current/.test(selector) ? 'accent-soft' : color.light > .97 ? 'surface' : 'surface-soft'
  const opacity = Math.round(color.alpha * 100)
  return opacity < 100 ? `color-mix(in srgb, ${variable(role)} ${opacity}%, transparent)` : variable(role)
}
function css(source, file) {
  const ast = postcss.parse(source, { from: file })
  ast.walkDecls(decl => {
    const selector = decl.parent.type === 'rule' ? decl.parent.selector : ''
    const dark = /data-between-dark/.test(selector) || file.endsWith('dark-mode.css')
    decl.value = decl.value.replace(colorPattern, value => surfaceReplacement(value, decl.prop, selector, dark))
    decl.value = decl.value.replace(/rgb(a?)\(([^)]+)\)/g, (whole, _alpha, channels) => {
      if (channels.includes('var(') || !/^[\d\s,./%]+$/.test(channels)) return whole
      const values = channels.match(/[\d.]+/g)?.map(Number) ?? []
      if (values.length < 3) return whole
      const hex = '#' + values.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join('')
      const color = inspect(hex)
      if (!color || color.hue <= 55 || color.hue >= 190 || color.saturation < .045) return whole
      const opacity = values[3] ?? 1
      if (/shadow/.test(decl.prop)) return `rgb(100 43 30 / ${channels.includes('%') ? opacity : opacity * 100}%)`
      const converted = replacement(hex, decl.prop, selector, dark)
      return converted.startsWith('var(') ? `color-mix(in srgb, ${converted} ${channels.includes('%') ? opacity : opacity * 100}%, transparent)` : whole
    })
  })
  return ast.toString()
}
async function visit(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = resolve(directory, entry.name)
    if (entry.isDirectory()) { await visit(file); continue }
    if (!/\.(vue|css)$/.test(file) || file.endsWith('theme.css') || file.endsWith('Avatar.vue') || file.endsWith('workspaces.css')) continue
    const before = await readFile(file, 'utf8')
    let after = before
    if (file.endsWith('.css')) after = css(before, file)
    else {
      after = after.replace(/<style([^>]*)>([\s\S]*?)<\/style>/g, (_, attributes, content) => `<style${attributes}>${css(content, file)}</style>`)
      after = after.replace(/((?:text|bg|border(?:-[trblxyse])?|accent|ring|outline|fill|stroke)-\[)(#[\da-f]{3,8})(\])/gi, (_, start, hex, end) => {
        const property = start.startsWith('bg-') ? 'background' : start.startsWith('text-') ? 'color' : start.split('-')[0]
        return start + surfaceReplacement(hex, property, '', false) + end
      })
    }
    if (after !== before) {
      changes.push(relative(root, file).replaceAll('\\', '/'))
      if (write) await writeFile(file, after)
    }
  }
}
await visit(resolve(root, 'frontend/src'))
console.log(JSON.stringify({ write, files: changes.length, paths: changes }, null, 2))

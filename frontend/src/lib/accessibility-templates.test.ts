import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse, type ElementNode, type RootNode } from '@vue/compiler-dom'
import { describe, expect, it } from 'vitest'

function vueFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(item => {
    const file = resolve(directory, item.name)
    return item.isDirectory() ? vueFiles(file) : file.endsWith('.vue') ? [file] : []
  })
}

describe('全站可访问性语义约束', () => {
  it('所有图片显式说明是否装饰性，独立加载提示有状态语义', () => {
    const failures: string[] = []
    for (const file of vueFiles(resolve(import.meta.dirname, '..'))) {
      const ast = parse(readFileSync(file, 'utf8'))
      function visit(node: ElementNode | RootNode) {
        if (node.type === 1) {
          const has = (name: string) => node.props.some(prop => (prop.type === 6 && prop.name === name) ||
            (prop.type === 7 && prop.name === 'bind' && prop.arg?.type === 4 && prop.arg.content === name))
          const classes = node.props.find(prop => prop.type === 6 && prop.name === 'class')
          const loading = classes?.type === 6 && classes.value?.content.split(' ').some(name => name === 'loading' || name === 'mood-loading')
          if (['img', 'ResponsiveImage'].includes(node.tag) && !has('alt')) failures.push(`${file}:${node.loc.start.line} 图片缺少 alt`)
          if (loading && !has('role')) failures.push(`${file}:${node.loc.start.line} 加载提示缺少 role`)
        }
        node.children.forEach(child => { if (child.type === 1) visit(child) })
      }
      visit(ast)
    }
    expect(failures).toEqual([])
  })
})

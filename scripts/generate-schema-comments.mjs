import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// 已执行的 V3 迁移不可重写；此脚本只从当前完整数据字典生成 Markdown 文档。
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const nl = String.fromCharCode(10)
const dictionary = JSON.parse(await readFile(resolve(root, 'docs/schema-dictionary.json'), 'utf8'))
const docs = [
  '# 数据字典',
  '',
  '仅描述之间项目的业务表；数据库固定为 zhijian_db，测试库为 zhijian_test_db。',
  '',
]

for (const [table, info] of Object.entries(dictionary)) {
  docs.push('## ' + table, '', info.name, '', '| 字段 | 说明 |', '| --- | --- |')
  for (const [field, description] of Object.entries(info.fields)) {
    docs.push('| ' + field + ' | ' + description + ' |')
  }
  docs.push('')
}

await writeFile(resolve(root, 'docs/DATA-DICTIONARY.md'), docs.join(nl) + nl)
console.log('已根据当前数据字典生成 ' + Object.keys(dictionary).length + ' 张业务表说明；不修改数据库迁移。')

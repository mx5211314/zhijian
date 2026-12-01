import { describe, expect, it, vi } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
vi.mock('./api', () => ({ http: {} }))
import { fingerprint, importGroups, manifest, markPreviewDuplicates, readImportFiles, readMigrationZip, textPreview, validImportDate,
  type PreviewItem } from './data-migration'

describe('批量导入的预览与格式校验', () => {
  it('同日七张照片拆成两条，文字独立，未注明日期不伪造日期', () => {
    const photos: PreviewItem[] = Array.from({ length: 7 }, (_, i) => ({ id: String(i), kind: 'PHOTO', filename: '相册照片.jpg', title: '', body: '', selected: true, occurredOn: '2020-08-16' }))
    const groups = importGroups([...photos, textPreview('旧日记', '日记.txt', { occurredOn: '2020-08-16' }), textPreview('未标注日期')])
    expect(groups.find((g) => g.key === '2020-08-16')?.records).toBe(3)
    expect(groups.find((g) => g.key === 'undated')?.records).toBe(1)
  })
  it('相同正文、不同文件名仍会提示重复，取消首个文件后可导入后一个', () => {
    const items = markPreviewDuplicates([textPreview('相同文字', 'a.txt'), textPreview('相同文字', 'b.md')])
    expect(items.map((i) => i.duplicate)).toEqual([false, true])
    items[0]!.selected = false
    expect(markPreviewDuplicates(items).map((i) => i.duplicate)).toEqual([false, false])
  })
  it('有效日期和无日期保留，拒绝日期进位', () => {
    expect(validImportDate('2020-02-29')).toBe('2020-02-29')
    expect(validImportDate('')).toBeUndefined()
    expect(() => validImportDate('2021-02-29')).toThrow('日期无效')
    expect(() => validImportDate('2020/08/16')).toThrow('YYYY-MM-DD')
    expect(() => validImportDate('9999-01-01')).toThrow('日期无效')
  })
  it('提交清单只含所选条目，不把本机照片与预览地址传入任务', () => {
    const item = textPreview('原文'); item.previewUrl = 'blob:private'
    const excluded = textPreview('不导入'); excluded.selected = false
    expect(manifest([item, excluded])).toHaveLength(1)
    expect(manifest([item])[0]).not.toHaveProperty('previewUrl')
  })
  it('摘要为标准 SHA-256', async () => {
    expect(await fingerprint(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
  it('一条归档的正文与照片在预览中只算一条记录', () => {
    const sourceKey = 'archive-one', text = textPreview('归档正文', '归档', { sourceKey })
    const photo: PreviewItem = { id: 'p', sourceKey, kind: 'PHOTO', filename: 'a.jpg', body: '', title: '', selected: true }
    expect(importGroups([text, photo])[0]!.records).toBe(1)
  })
  it('读取 UTF-8 文字、JSON 和 ZIP，坏文件不丢掉其他成功预览', async () => {
    const records = { schemaVersion: 1, records: [{ body: '归档正文', title: '旧日记', occurredOn: '2020-08-16', images: [] }] }
    const files = [new File(['手机里的文字'], '旧文字.txt'), new File([JSON.stringify(records)], 'records.json'), new File([new Uint8Array(zipSync({ 'records.json': strToU8(JSON.stringify(records)) }))], '旧归档.zip'), new File(['{'], 'bad.json')]
    const result = await readImportFiles(files)
    expect(result.items).toHaveLength(3); expect(result.errors).toHaveLength(1)
    expect(result.items[1]!.occurredOn).toBe('2020-08-16')
  })
  it('拒绝超长正文、无效 JSON、过多条目和无效 UTF-8', async () => {
    expect(() => textPreview('a'.repeat(10001))).toThrow('10000')
    const many = new File([JSON.stringify({ records: Array.from({ length: 201 }, () => ({ body: '内容' })) })], 'many.json')
    const utf8 = new File([new Uint8Array([255, 255])], 'bad.txt')
    const result = await readImportFiles([many, utf8]); expect(result.items).toHaveLength(0); expect(result.errors).toHaveLength(2)
  })
})
describe('归档解压限制', () => {
  it('可以读取正常的存储与 deflate 归档', () => {
    const zip = zipSync({ 'records.json': strToU8('{"records":[]}'), 'photos/a.jpg': [new Uint8Array([1, 2, 3]), { level: 0 }] })
    expect([...readMigrationZip(zip).keys()]).toEqual(['records.json', 'photos/a.jpg'])
  })
  it('拒绝路径穿越、加密标记、目录与实际输出不一致', () => {
    expect(() => readMigrationZip(zipSync({ '../outside.txt': strToU8('x') }))).toThrow('路径')
    const encrypted = zipSync({ 'records.json': strToU8('x') }); encrypted[6] = 1
    expect(() => readMigrationZip(encrypted)).toThrow('加密')
    const wrong = zipSync({ 'records.json': strToU8('x'.repeat(100)) }), view = new DataView(wrong.buffer)
    for (let at = 0; at < wrong.length - 46; at++) if (view.getUint32(at, true) === 0x02014b50) { view.setUint32(at + 24, 1, true); break }
    expect(() => readMigrationZip(wrong)).toThrow(/解压大小|解压失败/)
  })
  it('拒绝不是 ZIP 的输入与截断归档', () => {
    expect(() => readMigrationZip(new Uint8Array(20))).toThrow('完整')
    expect(() => readMigrationZip(new Uint8Array(80))).toThrow('目录损坏')
  })
})

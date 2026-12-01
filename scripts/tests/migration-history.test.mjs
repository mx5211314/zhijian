import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// Flyway 按去掉 BOM 与换行符后的 UTF-8 内容计算 CRC32。
function checksum(text) {
  let crc = -1
  for (const byte of Buffer.from(text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).join(''))) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ -1) | 0
}

test('保留已执行 V66 的校验和，约束变化通过 V67 升级', async () => {
  for (const [dialect, expected] of [['mysql', -883742250], ['migration', 91702544]]) {
    const base = new URL('../../backend/src/main/resources/db/' + dialect + '/', import.meta.url)
    const original = await readFile(new URL('V66__memory_voice_memos.sql', base), 'utf8')
    assert.equal(checksum(original), expected, fileURLToPath(base))
    const upgrade = await readFile(new URL('V67__voice_memo_target_constraint.sql', base), 'utf8')
    assert.match(upgrade, /ALTER TABLE memory_voice_memo DROP (?:CHECK|CONSTRAINT) ck_voice_memo_target;/)
    assert.doesNotMatch(upgrade, /DROP TABLE|DELETE FROM|TRUNCATE|flyway_schema_history/i)
  }
})

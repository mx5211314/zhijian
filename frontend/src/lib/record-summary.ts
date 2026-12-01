export interface SummarySource {
  title: string
  body: string
  occurredOn?: string
  timeLabel?: string
  location: string
}

/** 抽取原句，保持顺序，不补充人物、情绪或事件。 */
export function suggestRecordSummary(source: SummarySource): string {
  const text = source.body.replaceAll(String.fromCharCode(13), '').split(String.fromCharCode(10) + '摘要：')[0]!.trim()
  if (!text) return ''
  const sentencePattern = new RegExp('[^。！？!?' + String.fromCharCode(10) + ']+[。！？!?]?', 'g')
  const sentences = (text.match(sentencePattern) ?? [text]).map(item => item.trim()).filter(Boolean)
  const seen = new Set<string>()
  const unique = sentences.filter(sentence => { if (seen.has(sentence)) return false; seen.add(sentence); return true })
  const titleWords = [...source.title.toLowerCase()].filter(character => character.trim())
  const ranked = unique.map((sentence, index) => ({
    sentence, index,
    score: (index === 0 ? 8 : 0) + (/[0-9]/.test(sentence) ? 2 : 0) +
      titleWords.filter(word => sentence.toLowerCase().includes(word)).length +
      (source.location && sentence.includes(source.location) ? 3 : 0),
  })).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 2).sort((a, b) => a.index - b.index)
  const context = [source.title.trim(), source.occurredOn || source.timeLabel?.trim(), source.location.trim()].filter(Boolean).join(' · ')
  const body = ranked.map(item => item.sentence).join(' ')
  const result = (context ? context + '：' : '') + body
  const points = [...result]
  return points.length <= 180 ? result : points.slice(0, 179).join('') + '…'
}

export function appendConfirmedText(body: string, text: string, label: string): string {
  const addition = text.trim()
  if (!addition) throw new Error('请先检查并填写需要保留的文字。')
  const combined = [body.trimEnd(), label + '：' + addition].filter(Boolean).join(String.fromCharCode(10, 10))
  if (combined.length > 10000) throw new Error('加入后正文超过 10000 字，请缩短文字后再确认。')
  return combined
}

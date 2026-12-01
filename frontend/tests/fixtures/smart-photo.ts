/** 构造明确拍摄时间和 GPS 的测试 EXIF，不包含真实用户信息。 */
export function smartExif(date = '2001:07:06 12:34:56', little = true): Uint8Array<ArrayBuffer> {
  const tiff = new Uint8Array(178), view = new DataView(tiff.buffer)
  tiff.set(little ? [73, 73] : [77, 77])
  const u16 = (at: number, value: number) => view.setUint16(at, value, little)
  const u32 = (at: number, value: number) => view.setUint32(at, value, little)
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    u16(at, tag); u16(at + 2, type); u32(at + 4, count); u32(at + 8, value)
  }
  u16(2, 42); u32(4, 8); u16(8, 2)
  entry(10, 0x8769, 4, 1, 38); entry(22, 0x8825, 4, 1, 56)
  u16(38, 1); entry(40, 0x9003, 2, 20, 110)
  u16(56, 4)
  entry(58, 1, 2, 2, 0); tiff[66] = 78
  entry(70, 2, 5, 3, 130)
  entry(82, 3, 2, 2, 0); tiff[90] = 69
  entry(94, 4, 5, 3, 154)
  tiff.set(new TextEncoder().encode(date).slice(0, 19), 110)
  for (const [at, values] of [[130, [31, 13, 30]], [154, [121, 28, 20]]] as const)
    values.forEach((value, index) => { u32(at + index * 8, value); u32(at + index * 8 + 4, 1) })
  const payload = new Uint8Array(6 + tiff.length)
  payload.set([69, 120, 105, 102, 0, 0]); payload.set(tiff, 6)
  const size = payload.length + 2
  return new Uint8Array([255, 225, size >> 8, size & 255, ...payload])
}

export function smartJpeg(): Uint8Array<ArrayBuffer> { return new Uint8Array([255, 216, ...smartExif(), 255, 217]) }

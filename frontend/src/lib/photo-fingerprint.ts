/** 64 位差值指纹仅提示疑似重复，不作为自动删除依据。 */
export async function photoPerceptualHash(file: Blob): Promise<string | undefined> {
  if (typeof document === 'undefined') return
  const url = URL.createObjectURL(file)
  const canvas = document.createElement('canvas')
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    canvas.width = 9
    canvas.height = 8
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return
    context.fillStyle = '#fff'
    context.fillRect(0, 0, 9, 8)
    context.drawImage(image, 0, 0, 9, 8)
    const pixels = context.getImageData(0, 0, 9, 8).data
    const light = (index: number) => pixels[index]! * 0.299 + pixels[index + 1]! * 0.587 + pixels[index + 2]! * 0.114
    let hash = 0n
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const at = (y * 9 + x) * 4
      hash = (hash << 1n) | BigInt(light(at) > light(at + 4))
    }
    return hash.toString(16).padStart(16, '0')
  } catch {
    return undefined
  } finally {
    URL.revokeObjectURL(url)
    canvas.width = canvas.height = 0
  }
}

export function similarPhotoHashes(first?: string, second?: string): boolean {
  if (!first || !second || !/^[a-f0-9]{16}$/.test(first) || !/^[a-f0-9]{16}$/.test(second)) return false
  let bits = BigInt('0x' + first) ^ BigInt('0x' + second), distance = 0
  while (bits) { distance++; bits &= bits - 1n }
  return distance <= 5
}

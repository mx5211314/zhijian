export function coverPositionText(position: number) {
  return position < 34 ? '显示照片上部' : position > 66 ? '显示照片下部' : '显示照片中部'
}

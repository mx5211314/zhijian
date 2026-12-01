import { expect, type Locator } from '@playwright/test'

/** 测试夹具也必须先核对照片范围、日期和顺序，不跳过现有导入保护。 */
export async function confirmPhotoReview(composer: Locator) {
  const preview = composer.getByRole('region', { name: '照片导入预览', exact: true })
  if (!(await preview.isVisible()))
    await composer.getByRole('button', { name: '检查照片导入预览', exact: true }).click()
  for (const checkbox of await preview.getByRole('checkbox').all()) await checkbox.check()
  await preview.getByRole('button', { name: '确认照片预览', exact: true }).click()
  await expect(preview.getByRole('status')).toContainText('照片预览已确认')
}

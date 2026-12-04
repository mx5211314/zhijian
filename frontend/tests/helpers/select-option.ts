import { expect, type Locator } from '@playwright/test'

// 对统一选择菜单执行真实点击，选项值从保留的原生数据源定位。
export async function selectOption(control: Locator, value: string | { label: string }) {
  if (await control.evaluate(element => element.tagName === 'SELECT')) {
    await control.selectOption(value)
    return
  }
  const findIndex = (element: Element, wanted: string | { label: string }) => {
    const options = element.closest('.app-select')?.querySelector('select')?.options
    if (!options) throw new Error('选择控件缺少选项数据')
    return [...options].findIndex(option => typeof wanted === 'string' ? option.value === wanted : option.textContent?.trim() === wanted.label)
  }
  await expect.poll(() => control.evaluate(findIndex, value), { message: '等待选择项加载' }).toBeGreaterThanOrEqual(0)
  const index = await control.evaluate(findIndex, value)
  await control.click()
  const list = control.page().locator('[role="listbox"]').filter({ visible: true })
  await list.getByRole('option').nth(index).click()
}

import { defineAsyncComponent, h, type Component } from 'vue'

const loadingComponent = { render: () => h('p', { class: 'loading', role: 'status' }, '正在加载…') }
const errorComponent = {
  setup() {
    return () => h('p', { class: 'error-text', role: 'alert' }, [
      '内容暂时未能加载，请检查网络后重试。',
      h('button', {
        type: 'button', class: 'text-link ml-2',
        onClick: () => window.dispatchEvent(new Event('between:route-load-error')),
      }, '查看重试提示'),
    ])
  },
}
export function lazyFeature<T extends Component>(loader: () => Promise<{ default: T }>) {
  return defineAsyncComponent<T>({ loader, loadingComponent, errorComponent, delay: 200 })
}

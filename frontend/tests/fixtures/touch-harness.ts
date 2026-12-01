import { createApp, defineComponent, h, ref } from 'vue'
import { createPinia } from 'pinia'
import BaseModal from '../../src/components/BaseModal.vue'
import PullToRefresh from '../../src/components/PullToRefresh.vue'
import '../../src/style.css'
import '../../src/styles/touch.css'

createApp(
  defineComponent({
    setup() {
      const open = ref(false),
        busy = ref(false),
        calls = ref(0),
        fail = ref(false),
        long = ref(false)
      const refresh = async () => {
        calls.value++
        await new Promise((resolve) => setTimeout(resolve, 350))
        if (fail.value) throw new Error('测试失败')
      }
      return () =>
        h('main', { style: 'padding:20px' }, [
          h(
            'button',
            {
              id: 'open',
              class: 'button',
              onClick: () => {
                open.value = true
              },
            },
            '打开触摸测试弹窗',
          ),
          h('label', [
            h('input', {
              type: 'checkbox',
              id: 'busy',
              checked: busy.value,
              onChange: () => {
                busy.value = !busy.value
              },
            }),
            '提交中',
          ]),
          h('label', [
            h('input', {
              type: 'checkbox',
              id: 'long',
              checked: long.value,
              onChange: () => {
                long.value = !long.value
              },
            }),
            '长弹窗',
          ]),
          h('label', [
            h('input', {
              type: 'checkbox',
              id: 'fail',
              checked: fail.value,
              onChange: () => {
                fail.value = !fail.value
              },
            }),
            '刷新失败',
          ]),
          h('output', { id: 'calls' }, String(calls.value)),
          h(
            PullToRefresh,
            { refresh },
            {
              default: () => [
                h(
                  'div',
                  { id: 'pull-area', style: 'min-height:180px;padding:20px;background:#f2f6eb' },
                  '测试列表空白',
                ),
                h('textarea', { id: 'pull-input', 'aria-label': '列表输入' }),
                h('div', { id: 'nested', style: 'height:100px;overflow:auto' }, [
                  h(
                    'div',
                    { id: 'nested-content', style: 'height:300px;background:#e2ebd9' },
                    '嵌套列表',
                  ),
                ]),
                h('div', { style: 'height:1200px' }, '长列表'),
              ],
            },
          ),
          h(
            BaseModal,
            {
              open: open.value,
              title: '触摸测试弹窗',
              busy: busy.value,
              onClose: () => {
                open.value = false
              },
            },
            {
              default: () => [
                h(
                  'p',
                  {
                    id: 'modal-copy',
                    style: long.value ? 'min-height:1200px' : 'min-height:160px',
                  },
                  '弹窗正文空白',
                ),
                h('textarea', { id: 'modal-input', 'aria-label': '弹窗输入' }),
                h('div', { id: 'modal-nested', style: 'height:100px;overflow:auto' }, [
                  h('p', { id: 'modal-nested-copy', style: 'height:300px' }, '弹窗内部列表'),
                ]),
              ],
            },
          ),
        ])
    },
  }),
)
  .use(createPinia())
  .mount('#touch-harness')

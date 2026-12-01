import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { describe, expect, it } from 'vitest'
import ResponsiveImage from './ResponsiveImage.vue'

describe('响应式照片组件', () => {
  it('默认输出缩略图、响应式候选、实际宽高与异步懒加载', async () => {
    const html = await renderToString(
      createSSRApp(ResponsiveImage, {
        src: '/api/media/photo',
        alt: '海边',
        width: 1600,
        height: 1000,
        class: 'object-cover',
      }),
    )
    expect(html).toContain('src="/api/media/photo?width=640"')
    expect(html).toContain('width=320 320w')
    expect(html).toContain('sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 320px"')
    expect(html).toContain('width="1600"')
    expect(html).toContain('height="1000"')
    expect(html).toContain('loading="lazy"')
    expect(html).toContain('decoding="async"')
    expect(html).toContain('class="object-cover"')
  })
  it('首屏使用优先加载，并保留本地草稿及静态资源地址', async () => {
    const html = await renderToString(
      createSSRApp(ResponsiveImage, { src: 'blob:local', alt: '', priority: true }),
    )
    expect(html).toContain('src="blob:local"')
    expect(html).toContain('loading="eager"')
    expect(html).toContain('fetchpriority="high"')
    expect(html).not.toContain('srcset=')
  })
})

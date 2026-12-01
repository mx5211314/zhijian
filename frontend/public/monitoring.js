// 先于应用模块安装监听；只上报资源类别和次数，不发送 URL 或异常内容。
;(function () {
  if (window.__betweenResourceMonitoring) return
  window.__betweenResourceMonitoring = true
  var totals = {},
    observed = new Map(),
    sent = 0,
    busy = false,
    csrf
  var kinds = {
    script: 'SCRIPT',
    link: 'STYLE',
    css: 'IMAGE',
    img: 'IMAGE',
    image: 'IMAGE',
    font: 'FONT',
  }
  function resource(raw) {
    try {
      var url = new URL(raw, location.href)
      return url.origin === location.origin &&
        /^https?:$/.test(url.protocol) &&
        !url.pathname.startsWith('/api/') &&
        url.pathname !== '/monitoring.js'
        ? url.href
        : null
    } catch (_) {
      return null
    }
  }
  function record(kind, failed) {
    if (navigator.onLine === false || sent >= 1000) return false
    var row = totals[kind] || (totals[kind] = { kind: kind, loaded: 0, failed: 0 })
    if (row.loaded + row.failed >= 200) return false
    sent++
    row[failed ? 'failed' : 'loaded']++
    return true
  }
  function observe(raw, kind, failed, source, stamp) {
    var url = resource(raw)
    if (!url || sent >= 1000) return
    // 同一次下载常同时产生 DOM 和 PerformanceObserver 事件，只计一次。
    var previous = observed.get(url)
    if (previous && previous.source !== source && Math.abs(previous.stamp - stamp) < 250) {
      if (failed && !previous.failed && previous.row) {
        previous.row.loaded--
        previous.row.failed++
        previous.failed = true
      }
      observed.delete(url)
      return
    }
    if (navigator.onLine === false) return
    if (!record(kind, failed)) return
    observed.set(url, { source: source, stamp: stamp, failed: failed, row: totals[kind] })
    if (observed.size > 200) observed.delete(observed.keys().next().value)
  }
  function elementEvent(event) {
    var target = event.target,
      tag = target && target.tagName
    if (!['SCRIPT', 'LINK', 'IMG', 'IMAGE'].includes(tag)) return
    if (tag === 'LINK' && !['stylesheet', 'modulepreload', 'preload', 'icon'].includes(target.rel))
      return
    var kind =
      tag === 'LINK'
        ? target.as === 'font'
          ? 'FONT'
          : target.as === 'script' || target.rel === 'modulepreload'
            ? 'SCRIPT'
            : target.as === 'image' || target.rel === 'icon'
              ? 'IMAGE'
              : 'STYLE'
        : tag === 'SCRIPT'
          ? 'SCRIPT'
          : 'IMAGE'
    observe(
      target.currentSrc || target.src || target.href,
      kind,
      event.type === 'error',
      'dom',
      event.timeStamp,
    )
  }
  window.addEventListener('error', elementEvent, true)
  window.addEventListener('load', elementEvent, true)
  if (typeof PerformanceObserver !== 'undefined')
    try {
      new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (entry) {
          if (['fetch', 'xmlhttprequest', 'beacon'].includes(entry.initiatorType)) return
          var kind = /[.](woff2?|ttf|otf)([?#]|$)/i.test(entry.name)
            ? 'FONT'
            : kinds[entry.initiatorType] || 'OTHER'
          observe(
            entry.name,
            kind,
            entry.responseStatus >= 400,
            'performance',
            entry.startTime + entry.duration,
          )
        })
      }).observe({ type: 'resource', buffered: true })
    } catch (_) {
      /* 老浏览器仍保留 DOM 资源加载统计。 */
    }
  async function flush() {
    if (busy || document.hidden || navigator.onLine === false || !Object.keys(totals).length) return
    busy = true
    var batch = totals
    totals = {}
    // 已进入发送批次的记录不再接受迟到事件修正。
    observed.clear()
    try {
      if (!csrf) {
        var tokenResponse = await fetch('/api/auth/csrf', {
          credentials: 'same-origin',
          cache: 'no-store',
        })
        if (!tokenResponse.ok) return
        csrf = await tokenResponse.json()
      }
      if (!csrf || typeof csrf.headerName !== 'string' || typeof csrf.token !== 'string') {
        csrf = undefined
        return
      }
      var samples = Object.values(batch).filter(function (row) {
        return row.loaded + row.failed > 0
      })
      if (!samples.length) return
      var headers = { 'Content-Type': 'application/json' }
      headers[csrf.headerName] = csrf.token
      var response = await fetch('/api/monitoring/resources', {
        method: 'POST',
        credentials: 'same-origin',
        headers: headers,
        body: JSON.stringify({ samples: samples }),
        keepalive: true,
      })
      if (response.status === 403) csrf = undefined
    } catch (_) {
      /* 上报不可用时静默丢弃，不重试、不触发业务错误。 */
    } finally {
      busy = false
    }
  }
  window.setInterval(function () {
    void flush()
  }, 5000)
})()

import type { Router } from 'vue-router'
import { watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { scheduleIdlePreloads, type PreloadTask } from './idle-preload'
import { loadCirclesPage, loadHomePage, loadNotificationsPage, loadProfilePage } from './route-pages'
import { prepareOfflineWriting } from './pwa'

export function initializeRoutePreloading(router: Router) {
  const auth = useAuthStore()
  const signedIn = () => !!auth.user && !auth.contentHidden
  const tasks: PreloadTask[] = [
    { load: loadHomePage },
    { load: prepareOfflineWriting, allowed: signedIn },
    { load: loadCirclesPage, allowed: signedIn },
    { load: loadNotificationsPage, allowed: signedIn },
    { load: loadProfilePage, allowed: signedIn },
  ]
  const completed = new Set<PreloadTask['load']>()
  let cancel = () => {}
  const schedule = () => { cancel(); cancel = scheduleIdlePreloads(tasks, completed) }
  // 导航开始即暂停，导航成功后重新等空闲；退出登录时立即丢弃尚未启动的任务。
  router.beforeEach(() => { cancel() })
  router.afterEach((_to, _from, failure) => { if (!failure) schedule() })
  watch(() => [auth.user?.id, auth.contentHidden], schedule)
  schedule()
}

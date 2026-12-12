<script setup lang="ts">
import { useOperationFeedback } from '../composables/use-operation-feedback'
const reportFailure = useOperationFeedback()
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  Bookmark,
  Camera,
  Check,
  ImagePlus,
  LoaderCircle,
  LogOut,
  Pencil,
  Plus,
  ShieldCheck,
  ChevronRight,
  FilePenLine,
  Type,
  Settings2,
  LockKeyhole,
  Archive,
  Image,
  BookHeart,
  Trash2,
  LayoutGrid,
} from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import { api, errorMessage } from '../lib/api'
import { IMAGE_ACCEPT, prepareImageUpload } from '../lib/image-upload'
import type { AvatarColor, Post, ProfileSummary } from '../types'
import { useNoticeStore } from '../stores/notice'
import Avatar from '../components/Avatar.vue'
import ResponsiveImage from '../components/ResponsiveImage.vue'
import BaseModal from '../components/BaseModal.vue'
import PostCard from '../components/PostCard.vue'
import EmptyState from '../components/EmptyState.vue'
import ProfileCoverEditor from '../components/ProfileCoverEditor.vue'
import ListPlaceholder from '../components/ListPlaceholder.vue'
import InstallAppButton from '../components/InstallAppButton.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from '../components/SaveFeedback.vue'
import PullToRefresh from '../components/PullToRefresh.vue'
import ContentTabs from '../components/ContentTabs.vue'
import ToolDisclosure from '../components/ToolDisclosure.vue'
const auth = useAuthStore(),
  space = useSpaceStore(),
  router = useRouter(),
  route = useRoute()
const confirmation = useConfirmationStore()
const notice = useNoticeStore()
const settingsOpen = ref(false),
  personalTab = ref<'all' | 'memories' | 'photos'>('all')
const summary = ref<ProfileSummary>()
const personalEmpty = computed(() => {
  if (personalTab.value === 'memories') return {
    title: '还没有共同回忆',
    text: '和圈友一起记录的共同回忆，会出现在这里。',
    action: space.circles.length ? '发起共同回忆' : '去圈子看看',
  }
  if (personalTab.value === 'photos') return {
    title: '还没有带照片的记录',
    text: '给一件小事添上照片，就能在这里回看。',
    action: '写一条图文记录',
  }
  return { title: '你还没留下第一件小事', text: '一句话，或一张照片，就可以开始。', action: '写第一条记录' }
})
function startPersonalRecord() {
  if (personalTab.value === 'memories') {
    const circle = space.circles[0]
    if (!circle) return router.push('/circles')
    space.openComposer('MEMORY', circle.id)
  } else space.openComposer('NOTE', 'self')
}
let summarySerial = 0
let summaryController: AbortController | undefined
async function loadSummary() {
  const request = ++summarySerial
  summaryController?.abort()
  const active = new AbortController()
  summaryController = active
  try {
    const result = await api.profileSummary(active.signal)
    if (request === summarySerial) summary.value = result
  } catch {
    /* 不把统计失败变成主页加载失败。 */
  }
}
watch(
  () => space.refreshKey,
  () => void loadSummary(),
  { immediate: true },
)
const editCover = ref(false)
const edit = ref(false),
  busy = ref(false),
  name = ref(''),
  bio = ref(''),
  color = ref<AvatarColor>('sage'),
  error = ref('')
const photo = ref<File>()
const photoPreview = ref('')
const uploadedId = ref<string>()
const avatarInput = ref<HTMLInputElement>()
const processingPhoto = ref(false)
const avatarMode = ref<'photo' | 'text'>('text')
const originalAvatarMode = ref<'photo' | 'text'>('text')
const avatarChanged = computed(() =>
  avatarMode.value === 'text' ? originalAvatarMode.value === 'photo' : !!photo.value,
)
const originalProfile = ref({ name: '', bio: '', color: 'sage' as AvatarColor })
const hasUnsavedChanges = computed(
  () =>
    name.value !== originalProfile.value.name ||
    bio.value !== originalProfile.value.bio ||
    color.value !== originalProfile.value.color ||
    avatarChanged.value,
)
async function closeEdit() {
  if (busy.value) return
  if (
    hasUnsavedChanges.value &&
    !(await confirmation.ask({
      title: '放弃未保存的修改？',
      message: '这次修改的头像、昵称和介绍还没有保存。继续编辑可以保留它们。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    }))
  )
    return
  if (busy.value) return
  edit.value = false
}
const previewUrl = computed(() =>
  avatarMode.value === 'photo' ? photoPreview.value || auth.user?.avatarUrl : undefined,
)
let photoSerial = 0
function clearPhoto() {
  if (photoPreview.value) URL.revokeObjectURL(photoPreview.value)
  photoPreview.value = ''
  photo.value = undefined
  uploadedId.value = undefined
}
async function choosePhoto(event: Event) {
  const input = event.target as HTMLInputElement
  const selected = input.files?.[0]
  input.value = ''
  if (!selected || busy.value) return
  const request = ++photoSerial
  error.value = ''
  busy.value = true
  processingPhoto.value = true
  try {
    const prepared = await prepareImageUpload(selected)
    if (request !== photoSerial || !edit.value) return
    clearPhoto()
    photo.value = prepared
    photoPreview.value = URL.createObjectURL(prepared)
    avatarMode.value = 'photo'
  } catch (cause) {
    if (request === photoSerial) error.value = '「' + selected.name + '」：' + errorMessage(cause)
  } finally {
    if (request === photoSerial) {
      busy.value = false
      processingPhoto.value = false
    }
  }
}
function restoreTextAvatar() {
  if (busy.value) return
  avatarMode.value = 'text'
  error.value = ''
}
function usePhotoAvatar() {
  if (busy.value) return
  avatarMode.value = 'photo'
  error.value = ''
}
const posts = ref<Post[]>([]),
  loading = ref(false),
  loadError = ref(''),
  cursor = ref<number>()
const colors: AvatarColor[] = ['sage', 'peach', 'blue', 'lavender', 'sand']
const colorLabels: Record<AvatarColor, string> = {
  sage: '鼠尾草绿',
  peach: '暖桃色',
  blue: '雾蓝色',
  lavender: '浅紫色',
  sand: '沙米色',
}
let serial = 0
let postsController: AbortController | undefined
const retryMore = ref(false)
watch(edit, (open) => {
  photoSerial++
  clearPhoto()
  processingPhoto.value = false
  if (open && auth.user) {
    avatarMode.value = originalAvatarMode.value = auth.user.avatarUrl ? 'photo' : 'text'
    name.value = auth.user.displayName
    bio.value = auth.user.bio
    color.value = auth.user.avatarColor
    originalProfile.value = { name: name.value, bio: bio.value, color: color.value }
    error.value = ''
  }
})
async function load(more = false) {
  if (more && loading.value) return
  const request = ++serial
  postsController?.abort()
  const active = new AbortController()
  postsController = active
  loading.value = true
  loadError.value = ''
  try {
    const result = await api.feed({
      scope: 'mine',
      cursor: more ? cursor.value : undefined,
      ...(personalTab.value === 'memories' ? { kind: 'MEMORY' } : {}),
      ...(personalTab.value === 'photos' ? { photosOnly: true } : {}),
    }, active.signal)
    if (request === serial) {
      posts.value = more ? [...posts.value, ...result.items] : result.items
      cursor.value = result.nextCursor
    }
  } catch (e) {
    if (request === serial) {
      loadError.value = errorMessage(e)
      retryMore.value = more
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(
  () => space.refreshKey,
  () => {
    void load()
  },
  { immediate: true },
)
watch(personalTab, () => {
  posts.value = []
  cursor.value = undefined
  retryMore.value = false
  void load()
})
onBeforeUnmount(() => {
  serial++
  summarySerial++
  postsController?.abort()
  summaryController?.abort()
  photoSerial++
  clearPhoto()
  photo.value = undefined
  name.value = bio.value = ''
  posts.value = []
  summary.value = undefined
})
async function save() {
  if (busy.value) return
  const displayName = name.value.trim()
  if (!displayName) {
    error.value = '昵称不能为空，请填写怎么称呼你。'
    return
  }
  if (avatarMode.value === 'photo' && !previewUrl.value) {
    error.value = '请先选择一张照片，或切换为文字头像。'
    return
  }
  if (!saveState.start()) return
  busy.value = true
  error.value = ''
  try {
    if (avatarMode.value === 'photo' && photo.value && !uploadedId.value)
      uploadedId.value = (await api.upload(photo.value)).id
    auth.user = await api.updateProfile({
      displayName,
      bio: bio.value,
      avatarColor: color.value,
      ...(avatarChanged.value
        ? { avatar: { mediaId: avatarMode.value === 'text' ? null : uploadedId.value! } }
        : {}),
    })
    saveState.succeed()
    edit.value = false
    await space.changed()
    space.message('个人资料更新好了')
  } catch (e) {
    saveState.fail(e)
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function logout() {
  const report = reportFailure.capture()
  try {
    await auth.logout()
    space.reset()
    notice.reset()
    try {
      await router.replace('/login')
    } catch {
      /* 退出成功后由 App 的隐私屏展示安全入口，不保留旧资料。 */
    }
  } catch (e) {
    report(e, logout, '重试退出')
  }
}
function update(post: Post) {
  posts.value = posts.value.map((p) => (p.id === post.id ? post : p))
}
watch(() => space.postChange, change => { if (change) update(change.post) })
const saveState = useSaveState({
  snapshot: () => JSON.stringify([name.value, bio.value, color.value, avatarMode.value, photoPreview.value]),
  active: () => edit.value, busy: () => busy.value || processingPhoto.value, retry: save,
})
</script>
<template>
  <PullToRefresh class="profile-page" :refresh="() => load()" :disabled="loading">
  <section
    v-if="route.query.welcome === '1'"
    class="profile-welcome"
    aria-labelledby="welcome-title"
  >
    <h2 id="welcome-title" class="text-lg font-medium text-[var(--theme-ink)]">
      账号创建成功，欢迎来到之间。
    </h2>
    <p class="page-description mt-2">
      从今天的一句话开始，仅自己可见。
    </p>
    <div class="flex flex-wrap gap-3 mt-4">
      <button
        type="button"
        class="button button-primary"
        @click="space.openComposer('NOTE', 'self')"
      >
        写第一条私密记录
      </button>
      <button type="button" class="text-link" @click="space.createCircleOpen = true">
        创建第一个圈子
      </button>
      <RouterLink to="/security" class="text-link">生成账号恢复码</RouterLink>
    </div>
  </section>
  <section v-if="auth.user" class="profile-home-card" :class="{ 'profile-custom-cover': auth.user.profileCoverUrl }">
    <div class="journal-profile-kicker"><span>个人存档 / MY JOURNAL</span><span>每一页，都是我。</span></div>
    <div class="personal-profile-cover">
      <ResponsiveImage
        fallback="cover"
        sizes="(max-width: 767px) 100vw, 900px"
        priority
        :src="
          auth.user.profileCoverUrl
            ? auth.user.profileCoverUrl
            : '/images/forest.jpg'
        "
        :alt="auth.user.profileCoverUrl ? '个人空间的自定义封面' : '个人空间的森林封面'"
        class="size-full"
        :style="{ objectPosition: '50% ' + (auth.user.profileCoverPosition ?? 50) + '%' }"
      />
      <button type="button" class="personal-cover-edit" @click="editCover = true">
        <Camera :size="14" />更换封面
      </button>
    </div>
    <div class="profile-identity">
      <div class="profile-identity-top">
        <button
          type="button"
          class="profile-avatar-button"
          :aria-label="auth.user.displayName + '的头像，编辑头像和个人资料'"
          @click="edit = true"
        >
          <Avatar :user="auth.user" :size="64" />
        </button>
        <div class="profile-introduction">
          <h1>{{ auth.user.displayName }}</h1>
          <p class="profile-handle">@{{ auth.user.username }}</p>
        </div>
        <div class="profile-header-actions">
          <button type="button" class="text-link" @click="edit = true"><Pencil :size="15" aria-hidden="true" />编辑资料</button>
          <button type="button" class="text-link" @click="settingsOpen = true"><Settings2 :size="16" aria-hidden="true" />设置</button>
          <RouterLink v-if="notice.canManage" to="/admin" class="text-link"><ShieldCheck :size="15" aria-hidden="true" />站点管理</RouterLink>
        </div>
      </div>
      <p v-if="auth.user.bio" class="profile-bio">{{ auth.user.bio }}</p>
      <div class="profile-stats" aria-label="我的空间统计">
        <span
          ><strong>{{ summary?.total ?? '—' }}</strong
          >件小事</span
        ><span
          ><strong>{{ summary?.memories ?? '—' }}</strong
          >段回忆</span
        ><RouterLink to="/circles"
          ><strong>{{ space.circles.length }}</strong
          >个圈子</RouterLink
        ><span class="profile-private-label"><LockKeyhole :size="13" />只属于你的完整视角</span>
      </div>
    </div>
  </section>
  <nav class="profile-shortcuts profile-library profile-management profile-primary-shortcuts" aria-label="个人常用入口">


    <RouterLink to="/saved"
      ><Bookmark :size="20" /><span><strong>我的收藏</strong><small>把喜欢的故事留好</small></span
      ><ChevronRight :size="16"
    /></RouterLink>
    <RouterLink to="/drafts"
      ><FilePenLine :size="20" /><span
        ><strong>我的草稿</strong><small>还没写完的那一页</small></span
      ><ChevronRight :size="16"
    /></RouterLink>

  </nav>
  <div class="profile-reading-heading">
  <div class="profile-posts-heading">
    <div>
      <h2>我留下的小事</h2>
    </div>
    <button v-if="posts.length" type="button" class="button button-primary" @click="space.openComposer('NOTE', 'self')">
      <Plus :size="16" />记一件小事
    </button>
  </div>
  <ContentTabs :model-value="personalTab" class="profile-content-tabs" label="个人记录类型"
    :items="[{ value: 'all', label: '全部' }, { value: 'memories', label: '共同回忆' }, { value: 'photos', label: '照片', icon: Image }]"
    @update:model-value="personalTab = $event as typeof personalTab" />
  </div>
  <p v-if="route.query.adminDenied" class="error-text" role="alert">当前账号没有站点管理权限。</p>
  <p v-if="route.query.adminUnavailable" class="error-text" role="alert">
    管理入口暂时没有连接成功，请稍后重试。
  </p>
  <BaseModal
    :open="settingsOpen"
    title="空间设置"
    class="profile-settings-modal"
    @close="settingsOpen = false"
    ><div class="profile-management profile-settings-list">
      <RouterLink to="/security"
        ><ShieldCheck :size="21" /><span
          ><strong>账号安全</strong><small>绑定邮箱、修改密码、恢复码</small></span
        ><ChevronRight :size="17" /></RouterLink
      ><RouterLink to="/community-safety"
        ><ShieldCheck :size="21" /><span
          ><strong>社区安全</strong><small>屏蔽名单与举报处理</small></span
        ><ChevronRight :size="17" /></RouterLink
      ><RouterLink v-if="notice.canManage" to="/admin"
        ><Settings2 :size="21" /><span
          ><strong>站点管理</strong><small>发布公告、整理更新、邮件配置</small></span
        ><ChevronRight :size="17" /></RouterLink
      ><button type="button" class="profile-settings-logout" @click="logout">
        <LogOut :size="20" /><span>退出登录</span>
      </button>
    </div><InstallAppButton /></BaseModal
  >
  <section class="stable-record-list profile-records" aria-label="个人记录列表" :aria-busy="loading">
    <div v-if="loadError" class="mb-4">
      <p role="alert" class="error-text">{{ loadError }}</p>
      <button type="button" class="button mt-3" :disabled="loading" @click="load(retryMore)">
        {{ retryMore ? '重试继续翻看' : '重新加载' }}
      </button>
    </div>
    <PostCard
      v-for="(post, index) in posts"
      :key="post.id"
      :post="post"
      :priority="index === 0"
      @update="update"
      @deleted="posts = posts.filter((p) => p.id !== $event)"
    />
    <ListPlaceholder v-if="loading && !posts.length" />
    <div :aria-busy="loading" v-else-if="loading" class="loading" role="status">
      <LoaderCircle :size="18" class="spinner" />正在读取更多记录…
    </div>
    <EmptyState
      v-if="!loading && !loadError && !posts.length"
      :title="personalEmpty.title"
      :text="personalEmpty.text"
      ><button v-if="personalTab !== 'all' || route.query.welcome !== '1'" type="button" class="button button-primary profile-empty-action mt-3" @click="startPersonalRecord">
        {{ personalEmpty.action }}
      </button></EmptyState
    ><button
      v-if="cursor && !loadError"
      class="button w-full"
      :disabled="loading"
      @click="load(true)"
    >
      继续翻看
    </button>
  </section>
  <ToolDisclosure class="profile-tools-compact" title="个人工具与账号" description="关系档案、心情手记与账号安全" :icon="Settings2" collapse-label="收起个人工具">
    <h3 class="tool-group-title">个人工具与账号</h3>
    <nav class="profile-shortcuts profile-library profile-management tool-disclosure-links" aria-label="个人工具与账号">
      <RouterLink to="/relationships"><BookHeart :size="20" /><span><strong>关系档案</strong><small>把重要的朋友和共同经历记在心里</small></span><ChevronRight :size="16" /></RouterLink>
      <RouterLink to="/mood-journals"><BookHeart :size="20" /><span><strong>心情与生活手记</strong><small>给每天的心情留一个位置</small></span><ChevronRight :size="16" /></RouterLink>
      <RouterLink to="/security" class="profile-security-entry"><ShieldCheck :size="20" /><span><strong>账号安全</strong><small>邮箱找回 · 密码与恢复码</small></span><ChevronRight :size="16" /></RouterLink>
    </nav>
    <h3 class="tool-group-title">社区安全</h3>
    <nav class="profile-shortcuts profile-library profile-management tool-disclosure-links" aria-label="社区安全">
      <RouterLink to="/community-safety"><ShieldCheck :size="20" /><span><strong>社区安全</strong><small>屏蔽账号、查看举报与处理结果</small></span><ChevronRight :size="16" /></RouterLink>
    </nav>
    <button type="button" class="profile-logout-entry" @click="logout"><LogOut :size="17" /><span>退出登录</span></button>
  </ToolDisclosure>
  </PullToRefresh>
  <ToolDisclosure class="profile-shortcuts-details" title="更多空间工具" description="时间胶囊、回忆册、导入导出与回收站" :icon="LayoutGrid" collapse-label="收起更多工具">
    <h3 class="tool-group-title">我的记录</h3>
    <nav class="profile-shortcuts profile-library profile-management tool-disclosure-links" aria-label="更多空间工具">
      <RouterLink to="/capsules"><LockKeyhole :size="20" /><span><strong>时间胶囊</strong><small>给未来的自己和朋友，留一份心意</small></span><ChevronRight :size="16" /></RouterLink>
      <RouterLink to="/memory-books"><Image :size="20" /><span><strong>回顾与回忆册</strong><small>每月回顾、年度回顾与专题整理</small></span><ChevronRight :size="16" /></RouterLink>
    </nav>
    <h3 class="tool-group-title">整理与备份</h3>
    <nav class="profile-shortcuts profile-library profile-management tool-disclosure-links" aria-label="整理与备份">
      <RouterLink to="/data-migration"><FilePenLine :size="20" /><span><strong>批量导入与迁移</strong><small>预览导入旧照片和文字，续导与数据导出</small></span><ChevronRight :size="16" /></RouterLink>
      <RouterLink to="/data-export"><FilePenLine :size="20" /><span><strong>个人数据导出</strong><small>带走本人的文字、日期与照片</small></span><ChevronRight :size="16" /></RouterLink>
      <RouterLink to="/trash"><Trash2 :size="20" /><span><strong>删除回收站</strong><small>30 天内，找回误删的片刻</small></span><ChevronRight :size="16" /></RouterLink>
      <RouterLink to="/preservation"><Archive :size="20" /><span><strong>长期保存模式</strong><small>提醒、资料保护与账号生命周期</small></span><ChevronRight :size="16" /></RouterLink>
    </nav>
  </ToolDisclosure>
  <BaseModal
    :open="edit"
    title="编辑个人资料"
    :busy="busy"
    class="profile-editor"
    @close="closeEdit"
    ><form :aria-busy="busy" @submit.prevent="save" class="profile-editor-form">
      <SaveFeedback :state="saveState" />
      <div class="profile-editor-body">
        <fieldset :disabled="busy" class="space-y-4">
          <section class="profile-avatar-section" aria-labelledby="profile-avatar-heading">
            <div class="profile-avatar-heading">
              <span id="profile-avatar-heading" class="field-label">头像</span>
              <div class="avatar-mode-picker" role="group" aria-label="头像样式">
                <button
                  type="button"
                  :class="{ selected: avatarMode === 'photo' }"
                  :aria-pressed="avatarMode === 'photo'"
                  @click="usePhotoAvatar"
                >
                  <Camera :size="15" aria-hidden="true" />照片头像
                </button>
                <button
                  type="button"
                  :class="{ selected: avatarMode === 'text' }"
                  :aria-pressed="avatarMode === 'text'"
                  @click="restoreTextAvatar"
                >
                  <Type :size="15" aria-hidden="true" />文字头像
                </button>
              </div>
            </div>
            <div class="profile-avatar-card">
              <div class="profile-avatar-preview">
                <span v-if="avatarMode === 'photo' && !previewUrl" class="avatar-photo-placeholder">
                  <Camera :size="30" aria-hidden="true" />
                </span>
                <Avatar
                  v-else
                  :user="{
                    displayName: name.trim() || '你',
                    avatarColor: color,
                    avatarUrl: previewUrl,
                  }"
                  :size="88"
                />
                <span v-if="avatarMode === 'photo'" class="avatar-camera-badge" aria-hidden="true">
                  <Camera :size="13" />
                </span>
              </div>
              <div v-if="avatarMode === 'photo'" class="profile-avatar-controls">
                <strong>{{ previewUrl ? '用照片，让朋友认出你' : '选一张喜欢的照片' }}</strong>
                <p>头像会居中显示，保存前可以更换。</p>
                <button
                  type="button"
                  class="button avatar-upload-button"
                  :disabled="busy"
                  @click="avatarInput?.click()"
                >
                  <LoaderCircle
                    v-if="processingPhoto"
                    :size="16"
                    class="spinner"
                    aria-hidden="true"
                  />
                  <ImagePlus v-else :size="16" aria-hidden="true" />
                  {{ processingPhoto ? '正在处理照片…' : previewUrl ? '更换照片' : '上传照片' }}
                </button>
              </div>
              <div v-else class="profile-avatar-controls">
                <strong>昵称也可以是你的头像</strong>
                <p>选一个底色，简单又好认。</p>
                <div class="avatar-color-picker" role="group" aria-label="文字头像底色">
                  <button
                    v-for="c in colors"
                    :key="c"
                    type="button"
                    class="avatar-color-option"
                    :class="['avatar-' + c, { selected: color === c }]"
                    :aria-label="colorLabels[c]"
                    :aria-pressed="color === c"
                    @click="color = c"
                  >
                    <Check v-if="color === c" :size="17" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <input
                ref="avatarInput"
                type="file"
                :accept="IMAGE_ACCEPT"
                :disabled="busy"
                class="hidden"
                aria-label="选择头像照片"
                tabindex="-1"
                @change="choosePhoto"
              />
            </div>
            <p class="profile-avatar-privacy">
              <ShieldCheck :size="13" aria-hidden="true" />
              照片仅对共同圈友可见，公开分享使用文字头像。
            </p>
          </section>
          <label class="field">
            <span class="profile-field-heading">
              <span class="field-label">怎么称呼你</span>
              <span id="profile-name-count" class="field-hint">{{ name.length }} / 30</span>
            </span>
            <input
              class="input"
              v-model="name"
              maxlength="30"
              required
              aria-describedby="profile-name-count"
            />
          </label>
          <label class="field">
            <span class="profile-field-heading">
              <span class="field-label">一句话介绍自己</span>
              <span id="profile-bio-count" class="field-hint">{{ bio.length }} / 200</span>
            </span>
            <textarea
              class="input !min-h-24"
              v-model="bio"
              maxlength="200"
              aria-describedby="profile-bio-count"
              placeholder="最近喜欢的事，也可以。"
            />
          </label>
        </fieldset>
        <p v-if="error" class="error-text mt-3" role="alert">{{ error }}</p>
      </div>
      <div class="modal-footer !justify-end">
        <button class="button" type="button" :disabled="busy" @click="closeEdit">取消</button>
        <button class="button button-primary" type="submit" :disabled="busy">
          <LoaderCircle v-if="busy" class="spinner" :size="14" />{{ saveState.label('保存资料') }}
        </button>
      </div>
    </form></BaseModal
  >
  <ProfileCoverEditor :open="editCover" @close="editCover = false" />
</template>

<style scoped>
.profile-empty-action { min-height: 44px; }
#app .profile-page { width: 100%; max-width: 980px; margin-inline: auto; }
#app .profile-reading-heading, #app .profile-records, #app .profile-tools-compact { width: 100%; max-width: 820px; margin-inline: auto; }
#app .profile-home-card { margin-bottom: 0; }
#app .profile-home-card .personal-profile-cover { height: 88px; }
#app .profile-home-card.profile-custom-cover .personal-profile-cover { height: 160px; }
.personal-profile-cover :deep(.image-failure) { padding-right: 120px; }
#app .profile-home-card .profile-identity { padding: 14px 0 10px; }
#app .profile-home-card .profile-identity-top { flex-wrap: wrap; gap: 8px 14px; }
#app .profile-identity-top .profile-avatar-button { flex: 0 0 64px; }
#app .profile-identity-top .profile-introduction { flex: 1; min-width: 80px; }
#app .profile-home-card .profile-header-actions { margin: 0 0 0 auto; gap: 4px 16px; }
#app .profile-home-card .profile-bio { margin-top: 8px; }
#app .profile-home-card .profile-stats { margin-top: 8px; padding-top: 8px; border: 0; gap: 4px 20px; }
#app .profile-home-card .profile-stats strong { font-size: 18px; }
#app .profile-primary-shortcuts { display: flex; gap: 8px 24px; margin: 0 0 12px; border-bottom: 1px solid var(--visual-line); }
#app .profile-primary-shortcuts > a { flex: 0 1 auto; gap: 7px; min-height: 44px; padding: 6px 0; }
#app .profile-primary-shortcuts > a > svg:last-child { display: none; }
#app .profile-primary-shortcuts > a > svg:first-child { width: 17px; height: 17px; }
#app .profile-posts-heading { gap: 8px; margin-bottom: 6px; }
#app .profile-posts-heading h2 { font-size: 18px; }
#app .profile-content-tabs { margin-bottom: 16px; border-bottom: 1px solid var(--visual-line); }
#app .profile-tools-compact { margin-top: 24px; margin-bottom: 12px; border-top: 1px solid var(--visual-line); }
@media (max-width: 767px) {
  #app .profile-home-card .personal-profile-cover { height: 64px; }
  #app .profile-home-card.profile-custom-cover .personal-profile-cover { height: 120px; }
  #app .profile-home-card .profile-header-actions { gap: 4px 12px; }
  #app .profile-home-card .profile-stats { gap: 4px 14px; }
  #app .profile-stats .profile-private-label { flex-basis: 100%; margin-left: 0; font-size: 12px; }
}
@media (max-width: 430px) {
  .personal-profile-cover :deep(.image-failure-copy > span) { display: none; }
  #app .profile-home-card .profile-header-actions { flex-basis: 100%; margin-left: 0; }
  #app .profile-posts-heading h2 { font-size: 17px; }
  #app .profile-posts-heading .button { padding-inline: 10px; }
}
:root[data-accessibility-large-text] #app .profile-header-actions { flex-wrap: wrap; }
:root[data-accessibility-large-text] #app .profile-posts-heading { flex-wrap: wrap; }
</style>

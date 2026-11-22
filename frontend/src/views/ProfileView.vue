<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Bookmark, Check, Leaf, LoaderCircle, LogOut, Pencil, Plus } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import { IMAGE_ACCEPT, prepareImageUpload } from '../lib/image-upload'
import type { AvatarColor, Post } from '../types'
import Avatar from '../components/Avatar.vue'
import BaseModal from '../components/BaseModal.vue'
import PostCard from '../components/PostCard.vue'
import EmptyState from '../components/EmptyState.vue'
const auth = useAuthStore(),
  space = useSpaceStore(),
  router = useRouter(),
  route = useRoute()
const edit = ref(false),
  busy = ref(false),
  name = ref(''),
  bio = ref(''),
  color = ref<AvatarColor>('sage'),
  error = ref('')
const photo = ref<File>()
const photoPreview = ref('')
const uploadedId = ref<string>()
const avatarChanged = ref(false)
const removeAvatar = ref(false)
const originalProfile = ref({ name: '', bio: '', color: 'sage' as AvatarColor })
const hasUnsavedChanges = computed(
  () =>
    name.value !== originalProfile.value.name ||
    bio.value !== originalProfile.value.bio ||
    color.value !== originalProfile.value.color ||
    avatarChanged.value,
)
function closeEdit() {
  if (busy.value) return
  if (hasUnsavedChanges.value && !window.confirm('资料还没有保存，确定放弃修改吗？')) return
  edit.value = false
}
const previewUrl = computed(() =>
  removeAvatar.value ? undefined : photoPreview.value || auth.user?.avatarUrl,
)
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
  error.value = ''
  busy.value = true
  try {
    const prepared = await prepareImageUpload(selected)
    clearPhoto()
    photo.value = prepared
    photoPreview.value = URL.createObjectURL(prepared)
    avatarChanged.value = true
    removeAvatar.value = false
  } catch (cause) {
    error.value = '「' + selected.name + '」：' + errorMessage(cause)
  } finally {
    busy.value = false
  }
}
function restoreTextAvatar() {
  if (busy.value) return
  clearPhoto()
  avatarChanged.value = true
  removeAvatar.value = true
  error.value = ''
}
const posts = ref<Post[]>([]),
  loading = ref(false),
  loadError = ref(''),
  cursor = ref<number>()
const colors: AvatarColor[] = ['sage', 'peach', 'blue', 'lavender', 'sand']
let serial = 0
const retryMore = ref(false)
watch(edit, (open) => {
  clearPhoto()
  avatarChanged.value = false
  removeAvatar.value = false
  if (open && auth.user) {
    name.value = auth.user.displayName
    bio.value = auth.user.bio
    color.value = auth.user.avatarColor
    originalProfile.value = { name: name.value, bio: bio.value, color: color.value }
    error.value = ''
  }
})
async function load(more = false) {
  const request = ++serial
  loading.value = true
  loadError.value = ''
  try {
    const result = await api.feed({ scope: 'mine', cursor: more ? cursor.value : undefined })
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
onBeforeUnmount(() => {
  serial++
  clearPhoto()
})
async function save() {
  if (busy.value) return
  const displayName = name.value.trim()
  if (!displayName) {
    error.value = '昵称不能为空，请填写怎么称呼你。'
    return
  }
  busy.value = true
  error.value = ''
  try {
    if (photo.value && !uploadedId.value) uploadedId.value = (await api.upload(photo.value)).id
    auth.user = await api.updateProfile({
      displayName,
      bio: bio.value,
      avatarColor: color.value,
      ...(avatarChanged.value
        ? { avatar: { mediaId: removeAvatar.value ? null : uploadedId.value! } }
        : {}),
    })
    edit.value = false
    await space.changed()
    space.message('个人资料更新好了')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function logout() {
  try {
    await auth.logout()
    space.reset()
    await router.push('/login')
  } catch (e) {
    space.message(errorMessage(e), true)
  }
}
function update(post: Post) {
  posts.value = posts.value.map((p) => (p.id === post.id ? post : p))
}
</script>
<template>
  <section
    v-if="route.query.welcome === '1'"
    class="paper-panel p-5 mb-6"
    aria-labelledby="welcome-title"
  >
    <h2 id="welcome-title" class="text-lg font-medium text-[#3d5634]">
      账号创建成功，欢迎来到之间。
    </h2>
    <p class="page-description mt-2">
      这是你的个人空间。可以先写一条仅自己可见的记录，或建个圈子，再邀请朋友加入。
    </p>
    <div class="flex flex-wrap gap-3 mt-4">
      <button
        type="button"
        class="button button-primary"
        @click="space.openComposer('NOTE', 'self')"
      >
        写第一条私密记录
      </button>
      <button type="button" class="button" @click="space.createCircleOpen = true">
        创建第一个圈子
      </button>
      <RouterLink to="/security" class="button">生成账号恢复码</RouterLink>
    </div>
  </section>
  <section v-if="auth.user" class="paper-panel overflow-hidden mb-7">
    <div class="h-32 bg-[#e7edde] relative overflow-hidden">
      <img
        src="/images/forest.jpg"
        alt="个人空间的森林封面"
        class="size-full opacity-50 object-[center_60%]"
      /><span class="absolute left-6 top-6 text-[11px] tracking-[2px] text-[#39582d]"
        >A LITTLE SPACE OF MY OWN</span
      >
    </div>
    <div class="px-6 pb-6">
      <div class="flex justify-between items-end -mt-7 relative">
        <button
          type="button"
          class="min-h-11 min-w-11 rounded-full"
          aria-label="编辑头像和个人资料"
          @click="edit = true"
        >
          <Avatar :user="auth.user" :size="68" /></button
        ><button class="button button-small" @click="edit = true">
          <Pencil :size="12" />编辑资料
        </button>
      </div>
      <h1 class="text-[24px] text-[#435c35] mt-4 font-medium">{{ auth.user.displayName }}</h1>
      <p class="text-[11px] text-[#686f5c] mt-1">@{{ auth.user.username }}</p>
      <p class="text-[12px] text-[#646f55] mt-3">
        {{ auth.user.bio || '还没想好怎么介绍自己，先写一点日常吧。' }}
      </p>
      <div class="flex flex-wrap gap-4 mt-6 pt-4 border-t border-[#eef1e7]">
        <RouterLink to="/circles" class="text-link">{{ space.circles.length }} 个小圈子</RouterLink
        ><RouterLink to="/saved" class="text-link"><Bookmark :size="12" />我的收藏</RouterLink
        ><RouterLink to="/notifications" class="text-link"
          >消息与回应{{ space.unread ? ' · ' + space.unread : '' }}</RouterLink
        ><RouterLink to="/drafts" class="text-link">我的草稿</RouterLink
        ><RouterLink to="/security" class="text-link">账号安全</RouterLink
        ><RouterLink to="/community-safety" class="text-link">社区安全</RouterLink
        ><button class="text-link ml-auto" @click="logout"><LogOut :size="12" />退出登录</button>
      </div>
    </div>
  </section>
  <div class="section-heading">
    <h2>我留下的小事</h2>
    <button class="text-link" @click="space.openComposer()"><Plus :size="13" />再写一件</button>
  </div>
  <p class="field-hint mb-5 flex gap-1.5 items-center">
    <Leaf :size="12" />不同圈子的记录分开可见，只有你能看见完整的自己。
  </p>
  <div v-if="loadError" class="mb-4">
    <p role="alert" class="error-text">{{ loadError }}</p>
    <button type="button" class="button mt-3" :disabled="loading" @click="load(retryMore)">
      {{ retryMore ? '重试继续翻看' : '重新加载' }}
    </button>
  </div>
  <PostCard
    v-for="post in posts"
    :key="post.id"
    :post="post"
    @update="update"
    @deleted="posts = posts.filter((p) => p.id !== $event)"
  />
  <div v-if="loading" class="loading"><LoaderCircle :size="18" class="spinner" />正在翻看…</div>
  <EmptyState
    v-if="!loading && !loadError && !posts.length"
    title="你还没留下第一件小事"
    text="不必想好完整的自我介绍，从今天的一句话开始。"
    ><button class="button button-primary mt-3" @click="space.openComposer()">
      写点什么
    </button></EmptyState
  ><button
    v-if="cursor && !loadError"
    class="button w-full"
    :disabled="loading"
    @click="load(true)"
  >
    继续翻看
  </button>
  <BaseModal :open="edit" title="让朋友认出你" :busy="busy" @close="closeEdit"
    ><form @submit.prevent="save" class="space-y-5">
      <fieldset :disabled="busy" class="space-y-5">
        <div class="flex items-center gap-5">
          <Avatar
            :user="{ displayName: name || '你', avatarColor: color, avatarUrl: previewUrl }"
            :size="65"
          />
          <div>
            <span class="field-label">选一个喜欢的颜色</span>
            <div class="flex gap-2 mt-2">
              <button
                v-for="c in colors"
                :key="c"
                type="button"
                class="avatar !size-7"
                :class="'avatar-' + c"
                :aria-label="c + '头像颜色'"
                :aria-pressed="color === c"
                @click="color = c"
              >
                <Check v-if="color === c" :size="14" />
              </button>
            </div>
          </div>
        </div>
        <div class="space-y-2">
          <label class="field">
            <span class="field-label">选择本人照片作为头像</span>
            <input
              type="file"
              :accept="IMAGE_ACCEPT"
              :disabled="busy"
              class="input"
              @change="choosePhoto"
            />
            <span v-if="busy" class="field-hint" role="status">正在处理，请稍候…</span>
          </label>
          <p class="field-hint">
            照片会居中裁切；保存后仅你和仍在共同圈子的朋友可见，公开分享仍使用文字头像。
          </p>
          <button type="button" class="button min-h-11" @click="restoreTextAvatar">
            恢复文字头像
          </button>
          <p v-if="removeAvatar" class="field-hint">保存后移除照片头像，使用昵称和所选颜色。</p>
        </div>
        <label class="field">
          <span class="field-label">怎么称呼你</span>
          <input
            class="input"
            v-model="name"
            maxlength="30"
            required
            aria-describedby="profile-name-count"
          />
          <span id="profile-name-count" class="field-hint">{{ name.length }} / 30 字符</span>
        </label>
        <label class="field">
          <span class="field-label">一句话介绍自己</span>
          <textarea
            class="input !min-h-24"
            v-model="bio"
            maxlength="200"
            aria-describedby="profile-bio-count"
            placeholder="最近喜欢的事，也可以。"
          />
          <span id="profile-bio-count" class="field-hint">{{ bio.length }} / 200 字符</span>
        </label>
      </fieldset>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="modal-footer !justify-end">
        <button class="button" type="button" :disabled="busy" @click="closeEdit">取消</button>
        <button class="button button-primary" type="submit" :disabled="busy">
          <LoaderCircle v-if="busy" class="spinner" :size="14" />保存资料
        </button>
      </div>
    </form></BaseModal
  >
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowLeft,
  Check,
  Copy,
  LoaderCircle,
  LockKeyhole,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import { fullDate } from '../lib/format'
import { circleCoverUrl, circleThemeStyle } from '../lib/circle-appearance'
import { copyText } from '../lib/clipboard'
import type { Circle, Invite, InviteSummary, Member, Post } from '../types'
import PostCard from '../components/PostCard.vue'
import CircleAlbum from '../components/CircleAlbum.vue'
import EmptyState from '../components/EmptyState.vue'
import Avatar from '../components/Avatar.vue'
import BaseModal from '../components/BaseModal.vue'
import EditCircleModal from '../components/EditCircleModal.vue'
const route = useRoute(),
  router = useRouter(),
  auth = useAuthStore(),
  space = useSpaceStore()
const circle = ref<Circle>(),
  posts = ref<Post[]>([]),
  members = ref<Member[]>([]),
  loading = ref(false),
  error = ref(''),
  cursor = ref<number>()
const tab = ref<'all' | 'memories' | 'photos'>('all'),
  inviteOpen = ref(false),
  memberOpen = ref(false),
  editOpen = ref(false),
  busy = ref(false),
  invite = ref<Invite>(),
  inviteError = ref(''),
  copied = ref(false)
const inviteInput = ref<HTMLInputElement>()
const id = computed(() => Number(route.params.id)),
  owner = computed(() => circle.value?.myRole === 'OWNER')
const inviteUrl = computed(() =>
  invite.value ? window.location.origin + '/invite/' + invite.value.token : '',
)
const isManager = computed(() => owner.value || circle.value?.myRole === 'ADMIN')
const editingAnnouncement = ref(false),
  announcementText = ref(''),
  announcementBusy = ref(false)
watch(
  () => circle.value?.announcement,
  (value) => {
    if (!editingAnnouncement.value) announcementText.value = value ?? ''
  },
  { immediate: true },
)
async function saveAnnouncement() {
  announcementBusy.value = true
  try {
    circle.value = await api.circleAnnouncement(id.value, announcementText.value)
    editingAnnouncement.value = false
    space.message('圈内公告已更新')
  } catch (e) {
    space.message(errorMessage(e), true)
  } finally {
    announcementBusy.value = false
  }
}
const inviteRows = ref<InviteSummary[]>([]),
  showInviteRecords = ref(false),
  inviteLoading = ref(false)
async function loadInvites() {
  showInviteRecords.value = true
  await refreshInvites()
}
let inviteRequest = 0
async function refreshInvites() {
  const request = ++inviteRequest
  inviteLoading.value = true
  try {
    const rows = await api.invitations(id.value)
    if (request === inviteRequest) inviteRows.value = rows
  } catch (e) {
    if (request === inviteRequest) space.message(errorMessage(e), true)
  } finally {
    if (request === inviteRequest) inviteLoading.value = false
  }
}
function inviteStatus(item: InviteSummary) {
  if (item.revoked) return '已撤销'
  if (new Date(item.expiresAt).getTime() <= Date.now()) return '已过期'
  if (item.useCount >= item.maxUses) return '使用次数已满'
  return fullDate(item.expiresAt) + '到期'
}
async function revokeRow(inviteId: number) {
  const circleId = id.value
  try {
    await api.revokeInvite(circleId, inviteId)
    if (circleId !== id.value) return
    if (invite.value?.id === inviteId) invite.value = undefined
    inviteRows.value = inviteRows.value.map((row) =>
      row.id === inviteId ? { ...row, revoked: true } : row,
    )
    space.message('邀请已撤销')
  } catch (e) {
    space.message(errorMessage(e), true)
  }
}
// 切换圈子时，丢弃旧请求的结果，避免短暂显示前一个圈子的记录。
let serial = 0
async function load(more = false) {
  const request = ++serial
  const circleId = id.value
  const currentTab = tab.value
  if (!more) {
    posts.value = []
    cursor.value = undefined
  }
  loading.value = true
  error.value = ''
  try {
    const [c, result] = await Promise.all([
      api.circle(circleId),
      currentTab === 'photos'
        ? undefined
        : api.feed({
            circleId,
            kind: currentTab === 'memories' ? 'MEMORY' : undefined,
            cursor: more ? cursor.value : undefined,
          }),
    ])
    if (request === serial) {
      circle.value = c
      if (result) {
        posts.value = more ? [...posts.value, ...result.items] : result.items
        cursor.value = result.nextCursor
      }
    }
  } catch (e) {
    if (request === serial) {
      error.value = errorMessage(e)
      circle.value = undefined
      posts.value = []
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(
  [id, () => space.refreshKey, tab],
  () => {
    void load()
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  serial++
})
watch(id, () => {
  circle.value = undefined
  posts.value = []
  members.value = []
  invite.value = undefined
  inviteOpen.value = false
  memberOpen.value = false
  editOpen.value = false
  editingAnnouncement.value = false
  inviteRequest++
  showInviteRecords.value = false
  inviteRows.value = []
})
async function openInvite() {
  inviteOpen.value = true
  inviteError.value = ''
  copied.value = false
  if (invite.value && new Date(invite.value.expiresAt).getTime() > Date.now()) return
  invite.value = undefined
  const circleId = id.value
  busy.value = true
  try {
    const result = await api.invite(circleId)
    if (circleId === id.value) invite.value = result
  } catch (e) {
    inviteError.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function copy() {
  copied.value = false
  inviteError.value = ''
  try {
    if (await copyText(inviteUrl.value)) {
      inviteError.value = ''
      copied.value = true
      return
    }
    inviteInput.value?.focus()
    inviteInput.value?.select()
    inviteError.value = '链接已选中，请按 Ctrl+C 复制；也可以长按选择。'
  } catch {
    inviteInput.value?.focus()
    inviteInput.value?.select()
    inviteError.value = '链接已选中，请按 Ctrl+C 复制；也可以长按选择。'
  }
}
async function revoke() {
  if (!invite.value) return
  busy.value = true
  try {
    await api.revokeInvite(id.value, invite.value.id)
    invite.value = undefined
    inviteOpen.value = false
    space.message('这条邀请链接已撤销')
  } catch (e) {
    inviteError.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function openMembers() {
  memberOpen.value = true
  try {
    members.value = await api.members(id.value)
  } catch (e) {
    space.message(errorMessage(e), true)
  }
}
function inviteFromMembers() {
  memberOpen.value = false
  void openInvite()
}
async function remove(member: Member) {
  if (!confirm('确定将 ' + member.user.displayName + ' 移出圈子吗？对方将无法再浏览圈内记录。'))
    return
  busy.value = true
  try {
    await api.removeMember(id.value, member.user.id)
    members.value = await api.members(id.value)
    await space.changed()
    space.message('成员已移出圈子')
  } catch (e) {
    space.message(errorMessage(e), true)
  } finally {
    busy.value = false
  }
}
async function setRole(member: Member) {
  if (!owner.value || member.role === 'OWNER') return
  const role = member.role === 'ADMIN' ? 'MEMBER' : 'ADMIN'
  if (
    !confirm((role === 'ADMIN' ? '任命 ' : '取消 ') + member.user.displayName + ' 的管理员权限吗？')
  )
    return
  busy.value = true
  try {
    await api.setMemberRole(id.value, member.user.id, role)
    members.value = await api.members(id.value)
    space.message(role === 'ADMIN' ? '已任命管理员' : '已取消管理员')
  } catch (e) {
    space.message(errorMessage(e), true)
  } finally {
    busy.value = false
  }
}
async function transfer(member: Member) {
  if (!owner.value || member.role === 'OWNER') return
  if (!confirm('确定将圈主转让给 ' + member.user.displayName + ' 吗？你会变成管理员。')) return
  busy.value = true
  try {
    await api.transferOwner(id.value, member.user.id)
    await load()
    members.value = await api.members(id.value)
    space.message('圈主已转让')
  } catch (e) {
    space.message(errorMessage(e), true)
  } finally {
    busy.value = false
  }
}
async function archive() {
  if (!owner.value || !confirm('归档会保留现有内容，暂停发布并撤销旧邀请。确定归档吗？')) return
  try {
    await api.archiveCircle(id.value)
    invite.value = undefined
    await load()
    await space.changed()
    space.message('圈子已归档')
  } catch (e) {
    space.message(errorMessage(e), true)
  }
}
async function restore() {
  try {
    await api.restoreCircle(id.value)
    await load()
    await space.changed()
    space.message('圈子已恢复')
  } catch (e) {
    space.message(errorMessage(e), true)
  }
}
async function leave() {
  if (!auth.user || !confirm('确定退出这个圈子吗？你将无法继续访问圈内内容。')) return
  try {
    await api.removeMember(id.value, auth.user.id)
    memberOpen.value = false
    await space.changed()
    await router.push('/circles')
  } catch (e) {
    space.message(errorMessage(e), true)
  }
}
function update(post: Post) {
  posts.value = posts.value.map((p) => (p.id === post.id ? post : p))
}
</script>
<template>
  <RouterLink to="/circles" class="text-link mb-5"><ArrowLeft :size="13" />回到我的圈子</RouterLink>
  <p v-if="error" class="error-text" role="alert">{{ error }}</p>
  <div v-if="loading && !circle" class="loading">
    <LoaderCircle :size="18" class="spinner" />正在走进圈子…
  </div>
  <template v-if="circle"
    ><section class="circle-personality" :style="circleThemeStyle(circle.theme)">
      <div class="circle-cover">
        <img
          :src="circleCoverUrl(circle)"
          :alt="circle.name + '封面'"
          :style="{ objectPosition: '50% ' + (circle.coverPosition ?? 50) + '%' }"
        />
        <h1>{{ circle.name }}</h1>
        <span
          class="absolute z-1 top-4 right-4 text-[11px] text-white/90 bg-black/20 backdrop-blur-sm px-2 py-1 rounded-full flex items-center gap-1.5"
          ><LockKeyhole :size="10" />{{
            circle.status === 'ARCHIVED' ? '已归档' : '私密圈子'
          }}</span
        >
      </div>
      <div class="circle-about">
        <p>{{ circle.description || '一些只属于我们的故事，从这里开始。' }}</p>
        <p v-if="circle.status === 'ARCHIVED'" class="error-text mt-3">
          这个圈子已归档，内容仍可查看，发布和邀请暂时关闭。
        </p>
        <section v-if="circle.announcement || isManager" class="paper-panel p-4 mt-5">
          <div class="flex items-center justify-between gap-3">
            <h2 class="text-[12px] text-[#587247]">圈内公告</h2>
            <button
              v-if="isManager && !editingAnnouncement"
              class="text-link"
              @click="editingAnnouncement = true"
            >
              编辑公告
            </button>
          </div>
          <p v-if="!editingAnnouncement" class="post-text mt-2">
            {{ circle.announcement || '添加一条只有圈内成员能看到的公告。' }}
          </p>
          <form v-else class="mt-3 space-y-3" @submit.prevent="saveAnnouncement">
            <textarea
              v-model="announcementText"
              aria-label="圈内公告内容"
              class="input !min-h-20"
              maxlength="2000"
              placeholder="写一条圈内成员都能看到的公告"
            />
            <div class="flex justify-end gap-2">
              <button
                class="button button-small"
                type="button"
                @click="editingAnnouncement = false"
              >
                取消</button
              ><button
                class="button button-primary button-small"
                :disabled="announcementBusy"
                type="submit"
              >
                保存公告
              </button>
            </div>
          </form>
        </section>
        <div class="flex justify-between items-center gap-3 flex-wrap mt-5">
          <button class="flex gap-2 items-center" @click="openMembers">
            <div class="avatar-stack">
              <Avatar
                v-for="user in circle.members.slice(0, 4)"
                :key="user.id"
                :user="user"
                :size="29"
              />
            </div>
            <span class="text-[11px] text-[#646e57]">{{ circle.memberCount }} 位朋友</span>
          </button>
          <div class="flex gap-2 flex-wrap">
            <button v-if="isManager" class="button button-small" @click="editOpen = true">
              编辑圈子
            </button>
            <button
              v-if="owner && circle.status === 'ACTIVE'"
              class="button button-small button-danger"
              @click="archive"
            >
              归档
            </button>
            <button
              v-if="owner && circle.status === 'ARCHIVED'"
              class="button button-small"
              @click="restore"
            >
              恢复
            </button>
            <button
              v-if="isManager && circle.status === 'ACTIVE'"
              class="button button-small"
              @click="openInvite"
            >
              <UserPlus :size="13" />邀请朋友</button
            ><button v-if="isManager" class="button button-small" @click="loadInvites">
              管理邀请</button
            ><button
              class="button button-primary button-small"
              :disabled="circle.status === 'ARCHIVED'"
              @click="space.openComposer('NOTE', circle.id)"
            >
              <Plus :size="13" />记一下
            </button>
          </div>
        </div>
      </div>
    </section>
    <div class="feed-tabs">
      <div class="tabs">
        <button
          class="tab"
          :class="{ selected: tab === 'all' }"
          :aria-pressed="tab === 'all'"
          @click="tab = 'all'"
        >
          所有小事</button
        ><button
          class="tab"
          :class="{ selected: tab === 'memories' }"
          :aria-pressed="tab === 'memories'"
          @click="tab = 'memories'"
        >
          共同回忆</button
        ><button
          class="tab"
          :class="{ selected: tab === 'photos' }"
          :aria-pressed="tab === 'photos'"
          @click="tab = 'photos'"
        >
          相册
        </button>
      </div>
      <span v-if="tab !== 'photos'" class="text-[11px] text-[#656e5c]"
        >{{ circle.postCount }} 件小事</span
      >
    </div>
    <CircleAlbum v-if="tab === 'photos'" :key="circle.id" :circle-id="circle.id" />
    <template v-else>
      <PostCard
        v-for="post in posts"
        :key="post.id"
        :post="post"
        @update="update"
        @deleted="posts = posts.filter((p) => p.id !== $event)"
      />
      <div v-if="loading && !posts.length" class="loading" role="status">
        <LoaderCircle :size="18" class="spinner" />正在翻看圈内记录…
      </div>
      <EmptyState
        v-if="!loading && !posts.length"
        title="这本故事，还没开始写"
        text="记下一次见面、一张照片，或者一句只有你们懂的话。"
      >
        <button
          class="button button-primary mt-3"
          :disabled="circle.status === 'ARCHIVED'"
          @click="space.openComposer('MEMORY', circle.id)"
        >
          <Plus :size="13" />留下第一段回忆
        </button>
      </EmptyState>
      <button v-if="cursor" class="button w-full mt-4" :disabled="loading" @click="load(true)">
        再往前翻翻
      </button>
    </template>
  </template>
  <BaseModal :open="inviteOpen" title="好朋友，就差你了" :busy="busy" @close="inviteOpen = false"
    ><div v-if="busy" class="loading"><LoaderCircle :size="18" class="spinner" />正在准备邀请…</div>
    <div v-if="invite" class="space-y-5">
      <p class="text-[12px] text-[#656f57]">
        把这条链接发给你想邀请的朋友。对方可以注册或登录后加入「{{ invite.circleName }}」。
      </p>
      <label class="field"
        ><span class="field-label">邀请链接</span
        ><input
          ref="inviteInput"
          class="input !text-[12px]"
          readonly
          :value="inviteUrl"
          @focus="($event.target as HTMLInputElement).select()"
      /></label>
      <div class="flex items-center justify-between gap-3">
        <span class="field-hint">{{ fullDate(invite.expiresAt) }}到期 · 最多 20 人使用</span
        ><button class="button button-primary" @click="copy">
          <Check v-if="copied" :size="14" /><Copy v-else :size="14" />{{
            copied ? '已复制' : '复制链接'
          }}
        </button>
      </div>
      <p class="field-hint">这条链接能让持有者加入圈子，请只发给你认识的人。</p>
      <button class="text-link !text-[#876452]" :disabled="busy" @click="revoke">
        撤销这条邀请
      </button>
    </div>
    <p v-if="inviteError" class="error-text mt-4" role="alert">{{ inviteError }}</p></BaseModal
  >
  <BaseModal
    :open="showInviteRecords && isManager"
    title="圈子邀请记录"
    @close="showInviteRecords = false"
  >
    <p v-if="inviteLoading" class="loading">正在读取邀请记录…</p>
    <p v-else-if="!inviteRows.length" class="field-hint">还没有邀请记录。</p>
    <div
      v-for="item in inviteRows"
      :key="item.id"
      class="py-3 border-b border-[#e8ecdf] flex items-center gap-3 text-[11px]"
    >
      <div class="flex-1 min-w-0">
        <div class="text-[#506444]">{{ item.creatorName }} 创建</div>
        <div class="field-hint">
          {{ item.useCount }} / {{ item.maxUses }} 人使用 ·
          {{ inviteStatus(item) }}
        </div>
      </div>
      <button
        v-if="!item.revoked && circle?.status === 'ACTIVE'"
        class="text-link"
        @click="revokeRow(item.id)"
      >
        撤销
      </button>
    </div>
    <button class="button mt-4" type="button" :disabled="inviteLoading" @click="refreshInvites">
      刷新记录
    </button>
  </BaseModal>
  <BaseModal :open="memberOpen" title="圈子里的我们" :busy="busy" @close="memberOpen = false"
    ><div
      v-for="member in members"
      :key="member.user.id"
      class="flex gap-3 items-center py-3 border-b border-[#eff1e8]"
    >
      <Avatar :user="member.user" :size="37" />
      <div class="flex-1">
        <div class="text-[12px] text-[#5b704d]">
          {{ member.user.displayName
          }}<span v-if="member.role === 'OWNER'" class="memory-tag ml-2">圈主</span>
        </div>
        <p class="text-[11px] text-[#676f5d] mt-1">{{ member.user.bio || '一起留下更多故事。' }}</p>
      </div>
      <span v-if="member.role === 'ADMIN'" class="memory-tag">管理员</span>
      <div
        v-if="isManager && member.role !== 'OWNER' && (owner || member.role === 'MEMBER')"
        class="flex gap-1"
      >
        <button
          v-if="owner"
          class="icon-button"
          :aria-label="
            (member.role === 'ADMIN' ? '取消管理员' : '任命管理员') + member.user.displayName
          "
          :disabled="busy"
          @click="setRole(member)"
        >
          <Users :size="14" />
        </button>
        <button
          v-if="owner"
          class="icon-button"
          :aria-label="'转让圈主给' + member.user.displayName"
          :disabled="busy"
          @click="transfer(member)"
        >
          <Check :size="14" />
        </button>
        <button
          class="icon-button"
          :aria-label="'移出' + member.user.displayName"
          :disabled="busy"
          @click="remove(member)"
        >
          <Trash2 :size="14" />
        </button>
      </div>
    </div>
    <button
      v-if="isManager && circle?.status === 'ACTIVE'"
      class="button button-primary mt-5"
      @click="inviteFromMembers"
    >
      <UserPlus :size="14" />再邀请一位朋友</button
    ><button v-if="!owner" class="button button-danger mt-5" @click="leave">退出圈子</button>
    <p class="field-hint mt-4 flex gap-2 items-center">
      <Users :size="12" />只有圈内成员能看到这个名单。
    </p></BaseModal
  >
  <EditCircleModal v-if="circle" :circle="circle" :open="editOpen" @close="editOpen = false" />
</template>

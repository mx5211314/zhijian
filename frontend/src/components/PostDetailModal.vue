<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  CalendarDays,
  Expand,
  Flag,
  Heart,
  ImagePlus,
  Link2,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Pencil,
  Send,
  Share2,
  Trash2,
  UserRoundX,
  Users,
  X,
} from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import Avatar from './Avatar.vue'
import { useSpaceStore } from '../stores/space'
import { useAuthStore } from '../stores/auth'
import { api, errorMessage } from '../lib/api'
import { IMAGE_ACCEPT } from '../lib/image-upload'
import { fullDate, relativeDate, safeExternalUrl } from '../lib/format'
import { storyPhotos } from '../lib/photos'
import type { Comment, Contribution, Media, PostDetail } from '../types'
const space = useSpaceStore()
const auth = useAuthStore()
const detail = ref<PostDetail>(),
  error = ref(''),
  loading = ref(false),
  busy = ref(false),
  text = ref('')
const mode = ref<'comment' | 'contribution'>('comment')
const images = ref<Media[]>([]),
  input = ref<HTMLInputElement>(),
  uploading = ref(false)
const editing = ref<{ kind: 'comment' | 'contribution'; id: number; revision: number }>(),
  editBody = ref(''),
  editImages = ref<Media[]>([]),
  editInput = ref<HTMLInputElement>()
const external = computed(() => safeExternalUrl(detail.value?.post.linkUrl ?? ''))
const photos = computed(() => (detail.value ? storyPhotos(detail.value) : []))
let request = 0
watch(
  () => space.postId,
  async (id) => {
    const serial = ++request
    detail.value = undefined
    text.value = ''
    images.value = []
    editing.value = undefined
    editBody.value = ''
    editImages.value = []
    error.value = ''
    loading.value = !!id
    if (!id) return
    try {
      const data = await api.post(id)
      if (serial === request) {
        detail.value = data
        mode.value = data.post.kind === 'MEMORY' ? 'contribution' : 'comment'
      }
    } catch (e) {
      if (serial === request) error.value = errorMessage(e)
    } finally {
      if (serial === request) loading.value = false
    }
  },
)
async function submit() {
  if (!detail.value?.post.canInteract || !text.value.trim() || busy.value || uploading.value) return
  busy.value = true
  error.value = ''
  try {
    detail.value =
      mode.value === 'contribution'
        ? await api.contribute(
            detail.value.post.id,
            text.value,
            images.value.map((i) => i.id),
          )
        : await api.comment(detail.value.post.id, text.value)
    text.value = ''
    images.value = []
    await space.changed()
    space.message(mode.value === 'contribution' ? '你的那一段，也被好好留下来了。' : '留言已送达')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function upload(event: Event) {
  const target = event.target as HTMLInputElement
  const files = Array.from(target.files ?? [])
  target.value = ''
  if (busy.value || uploading.value || !files.length) return
  if (files.length + images.value.length > 6) {
    error.value = '最多补充 6 张照片'
    return
  }
  uploading.value = true
  error.value = ''
  const failures: string[] = []
  try {
    for (const file of files) {
      try {
        images.value.push(await api.upload(file))
      } catch (cause) {
        failures.push(errorMessage(cause))
      }
    }
    error.value = failures.join('\n')
  } finally {
    uploading.value = false
  }
}
async function remove(type: 'comment' | 'contribution', id: number) {
  if (!detail.value || !confirm('确定删除这段' + (type === 'comment' ? '评论' : '补充') + '吗？'))
    return
  busy.value = true
  try {
    if (type === 'comment') await api.deleteComment(detail.value.post.id, id)
    else await api.deleteContribution(detail.value.post.id, id)
    detail.value = await api.post(detail.value.post.id)
    await space.changed()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
function startEdit(item: Comment | Contribution, kind: 'comment' | 'contribution') {
  editing.value = { kind, id: item.id, revision: item.revision }
  editBody.value = item.body
  editImages.value = kind === 'contribution' ? [...(item as Contribution).images] : []
  error.value = ''
}
function isEditing(kind: 'comment' | 'contribution', id: number) {
  return editing.value?.kind === kind && editing.value.id === id
}
async function blockAuthor(userId: number, displayName: string) {
  if (userId === auth.user?.id) return
  if (!confirm('屏蔽「' + displayName + '」后，你们的内容将互不可见，但仍保持圈子成员关系。'))
    return
  try {
    await api.block(userId)
    space.postId = undefined
    await space.changed()
    space.message('已屏蔽该账号；可在“社区安全”中解除。')
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
async function uploadEdit(event: Event) {
  const target = event.target as HTMLInputElement,
    files = Array.from(target.files ?? [])
  target.value = ''
  if (busy.value || uploading.value || !files.length) return
  if (files.length + editImages.value.length > 6) {
    error.value = '最多保留 6 张补充照片'
    return
  }
  uploading.value = true
  error.value = ''
  const failures: string[] = []
  try {
    for (const file of files) {
      try {
        editImages.value.push(await api.upload(file))
      } catch (cause) {
        failures.push(errorMessage(cause))
      }
    }
    error.value = failures.join('\n')
  } finally {
    uploading.value = false
  }
}
async function saveEdit() {
  if (!editing.value || !detail.value?.post.canInteract || busy.value || uploading.value) return
  if (!editBody.value.trim()) {
    error.value = '内容不能为空'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const current = editing.value
    detail.value =
      current.kind === 'comment'
        ? await api.editComment(detail.value.post.id, current.id, editBody.value, current.revision)
        : await api.editContribution(
            detail.value.post.id,
            current.id,
            editBody.value,
            current.revision,
            editImages.value.map((image) => image.id),
          )
    editing.value = undefined
    editImages.value = []
    await space.changed()
    space.message('已保存修改，原作者和发布日期保留。')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <BaseModal
    :open="!!space.postId"
    :title="detail?.post.kind === 'MEMORY' ? '把回忆，一起写完整' : '小小日常'"
    wide
    :busy="busy || uploading"
    @close="space.postId = undefined"
    ><div v-if="loading" class="loading">
      <LoaderCircle :size="20" class="spinner" />正在翻开这段故事…
    </div>
    <p v-if="error" class="error-text mb-4" role="alert">{{ error }}</p>
    <p v-if="uploading" class="field-hint mb-4" role="status" aria-live="polite">
      正在处理并上传照片，请稍候…
    </p>
    <template v-if="detail"
      ><div class="post-author">
        <Avatar :user="detail.post.author" :size="38" />
        <div>
          <div class="post-name">{{ detail.post.author.displayName }}</div>
          <div class="post-meta">
            {{ relativeDate(detail.post.createdAt) }}<span>·</span><LockKeyhole :size="10" />{{
              detail.post.circleName
            }}
          </div>
        </div>
        <button
          v-if="detail.post.kind === 'NOTE' && detail.post.author.id === auth.user?.id"
          class="text-link ml-auto"
          @click="space.openPublication(detail.post.id)"
        >
          <Share2 :size="14" />分享链接
        </button>
        <span v-if="detail.post.kind === 'MEMORY'" class="memory-tag ml-auto"
          ><Users :size="11" />共同记录</span
        ><button
          v-if="detail.post.author.id !== auth.user?.id"
          class="icon-button !size-6 ml-auto"
          :aria-label="'举报来自' + detail.post.author.displayName + '的记录'"
          @click="space.openSafetyReport('POST', detail.post.id)"
        >
          <Flag :size="12" /></button
        ><button
          v-if="detail.post.author.id !== auth.user?.id"
          class="icon-button !size-6"
          :aria-label="'屏蔽' + detail.post.author.displayName"
          @click="blockAuthor(detail.post.author.id, detail.post.author.displayName)"
        >
          <UserRoundX :size="12" />
        </button>
      </div>
      <input
        ref="editInput"
        type="file"
        class="hidden"
        :accept="IMAGE_ACCEPT"
        multiple
        @change="uploadEdit"
      />
      <div class="story-intro mt-5">
        <p v-if="detail.post.kind === 'MEMORY'" class="field-hint mb-1">事情经过</p>
        <h3 v-if="detail.post.title" class="text-[22px] text-[#435837] font-medium wrap-anywhere">
          {{ detail.post.title }}
        </h3>
        <div
          class="post-location flex-wrap gap-x-3 gap-y-2"
          v-if="detail.post.location || detail.post.occurredOn || detail.post.timeLabel"
        >
          <span
            v-if="detail.post.occurredOn || detail.post.timeLabel"
            class="flex items-start gap-1 min-w-0"
          >
            <CalendarDays :size="12" class="shrink-0 mt-0.5" />
            <span class="wrap-anywhere">
              <time v-if="detail.post.occurredOn" :datetime="detail.post.occurredOn">{{
                fullDate(detail.post.occurredOn)
              }}</time>
              <template v-if="detail.post.timeLabel"
                >{{ detail.post.occurredOn ? ' · ' : '' }}{{ detail.post.timeLabel }}</template
              >
            </span>
          </span>
          <span v-if="detail.post.location" class="flex items-start gap-1 min-w-0 wrap-anywhere">
            <MapPin :size="12" class="shrink-0 mt-0.5" />{{ detail.post.location }}
          </span>
        </div>
        <p class="post-text !text-sm mt-3">{{ detail.post.body }}</p>
      </div>
      <div v-if="detail.post.images.length" class="mt-4">
        <p class="field-hint mb-2 wrap-anywhere">{{ detail.post.author.displayName }} 上传的照片</p>
        <div class="detail-photos" :class="{ single: detail.post.images.length === 1 }">
          <button
            v-for="(image, i) in detail.post.images"
            :key="image.id"
            type="button"
            class="story-photo-thumb"
            :disabled="busy || uploading"
            :aria-label="
              '查看主记录照片 ' + (i + 1) + '，' + detail.post.author.displayName + '上传'
            "
            @click="space.openPhotos(photos, image.id)"
          >
            <img :src="image.url" alt="" loading="lazy" />
            <span class="album-expand" aria-hidden="true"><Expand :size="13" /></span>
          </button>
        </div>
      </div>
      <a
        v-if="external"
        :href="external"
        target="_blank"
        rel="noopener noreferrer"
        class="text-link mt-3 break-all"
        ><Link2 :size="14" />{{ external }}</a
      >
      <section
        v-if="detail.post.kind === 'MEMORY'"
        class="story-section mt-7"
        aria-labelledby="story-perspectives"
      >
        <div class="section-heading">
          <h3 id="story-perspectives" class="text-sm font-medium flex items-center gap-2">
            <Users :size="15" />朋友的另一段记忆
          </h3>
          <span class="field-hint">{{ detail.contributions.length }} 段补充</span>
        </div>
        <p v-if="detail.contributions.length" class="field-hint mb-3">
          每个人留下的是自己的那一段。
        </p>
        <p v-if="!detail.contributions.length" class="field-hint my-4">
          故事刚刚开始，等朋友来补上他们的视角。
        </p>
        <div
          v-for="contribution in detail.contributions"
          :key="contribution.id"
          class="contribution-item"
        >
          <div class="flex items-center gap-2 flex-wrap">
            <Avatar :user="contribution.author" :size="29" /><span
              class="text-[11px] text-[#647153]"
              >{{ contribution.author.displayName }}</span
            ><span class="text-[11px] text-[#666e5a]"
              >{{ relativeDate(contribution.createdAt)
              }}<span v-if="contribution.updatedAt"> · 已编辑</span></span
            ><button
              v-if="contribution.author.id !== auth.user?.id"
              class="icon-button !size-6"
              :aria-label="'举报来自' + contribution.author.displayName + '的补充'"
              @click="space.openSafetyReport('CONTRIBUTION', contribution.id)"
            >
              <Flag :size="12" />
            </button>
            <button
              v-if="contribution.author.id !== auth.user?.id"
              class="icon-button !size-6"
              :aria-label="'屏蔽' + contribution.author.displayName"
              @click="blockAuthor(contribution.author.id, contribution.author.displayName)"
            >
              <UserRoundX :size="12" />
            </button>
            <button
              v-if="contribution.canEdit && !isEditing('contribution', contribution.id)"
              class="icon-button !size-6 ml-auto"
              aria-label="编辑补充"
              :disabled="busy || uploading"
              @click="startEdit(contribution, 'contribution')"
            >
              <Pencil :size="12" /></button
            ><button
              v-if="contribution.canDelete"
              class="icon-button !size-6"
              aria-label="删除补充"
              :disabled="busy"
              @click="remove('contribution', contribution.id)"
            >
              <Trash2 :size="12" />
            </button>
          </div>
          <form
            v-if="isEditing('contribution', contribution.id)"
            class="mt-3 space-y-3"
            @submit.prevent="saveEdit"
          >
            <textarea
              v-model="editBody"
              aria-label="补充正文"
              class="input !min-h-24"
              maxlength="5000"
              required
            />
            <div class="image-previews" v-if="editImages.length">
              <div v-for="image in editImages" :key="image.id">
                <img :src="image.url" alt="补充照片" /><button
                  type="button"
                  class="image-remove"
                  aria-label="移除补充照片"
                  :disabled="busy || uploading"
                  @click="editImages = editImages.filter((i) => i.id !== image.id)"
                >
                  <X :size="12" />
                </button>
              </div>
            </div>
            <div class="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                class="button button-small"
                :disabled="busy || uploading"
                @click="editing = undefined"
              >
                取消</button
              ><button
                type="button"
                class="button button-small"
                :disabled="busy || uploading || editImages.length >= 6"
                @click="editInput?.click()"
              >
                <ImagePlus :size="13" />管理照片</button
              ><button
                class="button button-primary button-small"
                type="submit"
                :disabled="busy || uploading"
              >
                保存补充
              </button>
            </div>
          </form>
          <p v-else class="post-text mt-3">{{ contribution.body }}</p>
          <div
            class="detail-photos mt-3"
            :class="{ single: contribution.images.length === 1 }"
            v-if="contribution.images.length && !isEditing('contribution', contribution.id)"
          >
            <button
              v-for="(image, i) in contribution.images"
              :key="image.id"
              type="button"
              class="story-photo-thumb"
              :disabled="busy || uploading"
              :aria-label="
                '查看补充照片 ' + (i + 1) + '，' + contribution.author.displayName + '上传'
              "
              @click="space.openPhotos(photos, image.id)"
            >
              <img :src="image.url" alt="" loading="lazy" />
              <span class="album-expand" aria-hidden="true"><Expand :size="13" /></span>
            </button>
          </div>
        </div>
      </section>
      <section class="story-section mt-7" aria-labelledby="story-comments">
        <h3 id="story-comments" class="text-sm font-medium flex items-center gap-2">
          <MessageCircle :size="15" />聊聊这件小事<span class="text-[11px] text-[#656f58]">{{
            detail.comments.length
          }}</span>
        </h3>
        <div v-for="comment in detail.comments" :key="comment.id" class="reply-item">
          <Avatar :user="comment.author" :size="30" />
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-[11px] text-[#5d724e]">{{ comment.author.displayName }}</span
              ><span class="text-[11px] text-[#666d5c]"
                >{{ relativeDate(comment.createdAt)
                }}<span v-if="comment.updatedAt"> · 已编辑</span></span
              >
            </div>
            <form
              v-if="isEditing('comment', comment.id)"
              class="mt-2 space-y-2"
              @submit.prevent="saveEdit"
            >
              <textarea
                v-model="editBody"
                aria-label="评论正文"
                class="input !min-h-20"
                maxlength="2000"
                required
              />
              <div class="flex flex-wrap justify-end gap-2">
                <button
                  class="button button-small"
                  type="button"
                  :disabled="busy"
                  @click="editing = undefined"
                >
                  取消
                </button>
                <button class="button button-primary button-small" type="submit" :disabled="busy">
                  保存评论
                </button>
              </div>
            </form>
            <p v-else>{{ comment.body }}</p>
          </div>
          <button
            v-if="comment.author.id !== auth.user?.id"
            class="icon-button !size-6"
            :aria-label="'举报来自' + comment.author.displayName + '的评论'"
            @click="space.openSafetyReport('COMMENT', comment.id)"
          >
            <Flag :size="12" />
          </button>
          <button
            v-if="comment.author.id !== auth.user?.id"
            class="icon-button !size-6"
            :aria-label="'屏蔽' + comment.author.displayName"
            @click="blockAuthor(comment.author.id, comment.author.displayName)"
          >
            <UserRoundX :size="12" />
          </button>
          <button
            v-if="comment.canEdit && !isEditing('comment', comment.id)"
            class="icon-button !size-6"
            aria-label="编辑评论"
            :disabled="busy || uploading"
            @click="startEdit(comment, 'comment')"
          >
            <Pencil :size="12" />
          </button>
          <button
            v-if="comment.canDelete"
            class="icon-button !size-6"
            aria-label="删除评论"
            :disabled="busy"
            @click="remove('comment', comment.id)"
          >
            <Trash2 :size="12" />
          </button>
        </div>
        <p v-if="!detail.comments.length" class="field-hint mt-4">还没有留言，来接上第一句话。</p>
      </section>
      <p v-if="!detail.post.canInteract" class="field-hint mt-6">
        圈子已归档，暂时不能评论或补充。
      </p>
      <form v-else class="mt-6 space-y-3" @submit.prevent="submit">
        <div class="type-picker" v-if="detail.post.kind === 'MEMORY'">
          <button
            type="button"
            :class="{ selected: mode === 'contribution' }"
            :disabled="busy || uploading"
            @click="mode = 'contribution'"
          >
            <Users :size="14" />补充我的视角</button
          ><button
            type="button"
            :class="{ selected: mode === 'comment' }"
            :disabled="busy || uploading"
            @click="mode = 'comment'"
          >
            <MessageCircle :size="14" />只是聊聊
          </button>
        </div>
        <label class="field"
          ><span class="sr-only">{{ mode === 'contribution' ? '你的补充' : '你的评论' }}</span
          ><textarea
            v-model="text"
            class="input !min-h-24"
            :maxlength="mode === 'contribution' ? 5000 : 2000"
            required
            :placeholder="
              mode === 'contribution'
                ? '我还记得…（你的补充会成为这段回忆的一部分）'
                : '和朋友说点什么…'
            "
          />
        </label>
        <div class="image-previews" v-if="mode === 'contribution' && images.length">
          <div v-for="image in images" :key="image.id">
            <img :src="image.url" alt="准备补充的照片" /><button
              type="button"
              class="image-remove"
              aria-label="移除补充照片"
              @click="images = images.filter((i) => i.id !== image.id)"
            >
              <X :size="12" />
            </button>
          </div>
        </div>
        <div class="flex justify-between items-center gap-3">
          <div>
            <input
              ref="input"
              class="hidden"
              type="file"
              :accept="IMAGE_ACCEPT"
              multiple
              @change="upload"
            /><button
              v-if="mode === 'contribution'"
              class="text-link"
              type="button"
              :disabled="uploading"
              @click="input?.click()"
            >
              <LoaderCircle v-if="uploading" class="spinner" :size="14" /><ImagePlus
                v-else
                :size="14"
              />补张照片</button
            ><span v-else class="field-hint flex gap-1.5 items-center"
              ><Heart :size="12" />好好说话，慢慢分享</span
            >
          </div>
          <button
            class="button button-primary"
            type="submit"
            :disabled="busy || uploading || !text.trim()"
          >
            <LoaderCircle v-if="busy" :size="14" class="spinner" /><Send v-else :size="13" />{{
              mode === 'contribution' ? '补上这一笔' : '发送留言'
            }}
          </button>
        </div>
      </form></template
    ></BaseModal
  >
</template>

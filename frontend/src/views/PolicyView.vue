<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowLeft, Leaf } from '@lucide/vue'
const route = useRoute()
const privacy = computed(() => route.path === '/privacy')
</script>
<template>
  <main class="policy-page min-h-dvh bg-[var(--theme-surface-soft)] px-4 py-8 sm:py-12">
    <article class="paper-panel max-w-2xl mx-auto p-6 sm:p-10 text-sm leading-8 text-[var(--theme-ink)]">
      <RouterLink to="/login" class="text-link mb-7 min-h-11"
        ><ArrowLeft :size="14" />回到登录</RouterLink
      >
      <p class="field-hint flex items-center gap-2">
        <Leaf :size="14" />之间 · 朋友内测说明 · 2026年11月23日
      </p>
      <h1 class="page-title mt-3 mb-7">{{ privacy ? '隐私说明' : '使用约定' }}</h1>
      <template v-if="privacy">
        <h2 class="text-base font-medium mt-6 mb-2">我们保存哪些信息</h2>
        <p>
          账号、密码散列、你填写的昵称和简介，以及你主动提交的记录、照片、评论、圈子关系、入圈申请及处理说明、收藏、举报和操作时间。密码不以明文保存，恢复码仅在生成时展示明文。
          如果主动绑定找回邮箱，会保存验证过的邮箱地址和验证时间；邮箱不展示给圈友。邮箱验证码只保存散列、有效期和错误次数。
        </p>
        <p class="mt-3">
          为排查故障和限制异常请求，服务会处理登录来源地址、请求编号、接口类型、处理时间和状态。访问日志不记录你的正文、密码、恢复码、Cookie
          或完整分享令牌。内测版没有广告跟踪与第三方统计脚本。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">谁能看到你的内容</h2>
        <p>
          “仅自己”记录只供本人读取；圈内记录需要当前成员资格。退出圈子后，收藏或旧通知不会继续授予读取权。站点维护者可能因故障处理或备份维护接触数据，请不要在内测环境保存证件、支付信息等高度敏感资料。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">入圈申请</h2>
        <p>
          通过邀请提交的入圈申请，只向申请人及该圈当前圈主 /
          管理员显示必要身份和申请说明；确认通过前，不授予圈内记录、照片或成员列表的读取权限。申请可撤回，已使用的邀请不会重新开放。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">照片头像与原始照片</h2>
        <p>
          在个人资料中可以选择照片头像或恢复文字头像。头像用于帮助圈内朋友认出你，不应上传证件等敏感图片。记录照片、圈子封面和头像分别校验用途，上传照片不会自动公开你的记录。
          个人空间封面可自行更换，采用与头像一致的共同圈友权限，不出现在公开分享页。
        </p>
        <p class="mt-3">
          为方便手机上传，浏览器可能会转换照片格式并压缩尺寸；保存到站点的照片不应视为原始文件备份，请自行保留原件。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">主动公开与撤回</h2>
        <p>
          你确认生成分享链接后，持链接的人无需账号即可看到预览中确认的正文和照片。发生时间、地点和外部链接由你另行选择。账号屏蔽无法阻止对方退出登录后阅读公开内容。
        </p>
        <p class="mt-3">
          撤回或编辑后，旧链接和对应公开图片地址停止提供内容；已经被别人保存的副本无法由本站收回。请先检查正文、照片和昵称，不要代朋友同意公开。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">发现、关注与私信</h2>
        <p>
          生成分享链接后，你还可以另行确认加入公开发现；只有这部分内容、主动填写的标签和独立创建的公开活动会参与搜索与推荐。推荐依据你填写的兴趣和关注关系，不使用私密圈子内容推测兴趣。退出发现不会撤回已有分享链接，撤回分享则会同时退出发现。
        </p>
        <p class="mt-3">
          私信正文只提供给聊天双方，消息申请、接收设置、拒收和屏蔽由你控制。举报时会保存被举报单条消息的快照及说明，向配置审核员提供该条证据；审核员不会因此获得完整聊天或圈子权限。本站维护和备份仍可能接触存储数据，私信不属于端到端加密通信。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">删除、备份与联系</h2>
        <p>
          你可以删除自己的记录、评论或共同补充，撤回分享，并在账号安全中修改密码、退出全部设备。删除后业务接口不再提供相应内容；存储文件与历史备份可能在维护清理前保留，备份不对其他用户开放。
        </p>
        <p class="mt-3">
          需要处理账号资料或隐私问题时，内测期间请通过邀请你加入的朋友或圈主联系站点维护者。正式对外运营前，需要另行明确运营主体、联系渠道和数据保留安排。
        </p>
      </template>
      <template v-else>
        <h2 class="text-base font-medium mt-6 mb-2">留住自己的故事，也尊重朋友</h2>
        <p>
          请发布你有权使用的文字和照片。包含朋友身份、私聊、住址等信息时，请先取得对方同意。不要发布骚扰、诈骗、侵害隐私或未经授权的内容。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">圈子与公开分享</h2>
        <p>
          圈子由成员自行管理。圈主可以管理成员与删除本圈内容，不能改写朋友的补充。公开分享是单独的确认行为，不代表整个圈子公开。第一期只支持作者独立日常，不公开共同回忆或朋友参与的内容。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">账号保管与恢复</h2>
        <p>
          不要共享账号或密码。注册后请到“账号安全”生成并离线保存恢复码，也可以在邮件服务启用后绑定并验证邮箱用于找回。邮箱必须事先验证，不能临时填写他人的地址重设账号。当前没有短信找回。每条恢复码只能使用一次，重新生成后旧码失效。维护更新可能让你重新登录，已保存的业务内容仍保留。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">举报与处理</h2>
        <p>
          对可读取的内容可提交举报，并在“社区安全”查看处理结果。经授权的审核员可以隐藏内容或驳回举报；私密举报需要原圈子权限，公开举报只使用公开内容。屏蔽会限制双方登录后的内容访问，不会自动将对方移出圈子。
        </p>
        <h2 class="text-base font-medium mt-6 mb-2">内测运行</h2>
        <p>
          这是小范围朋友内测版本。请保留重要故事与照片的原件；维护者会进行数据备份和恢复演练，但内测服务仍可能维护或暂时中断。需要帮助时，请通过邀请你的朋友或圈主联系维护者。
        </p>
      </template>
      <footer class="border-t border-[var(--theme-line)] mt-8 pt-5 flex flex-wrap gap-5">
        <RouterLink :to="privacy ? '/terms' : '/privacy'" class="text-link min-h-11">{{
          privacy ? '阅读使用约定' : '阅读隐私说明'
        }}</RouterLink>
        <RouterLink to="/register" class="text-link min-h-11">前往注册</RouterLink>
      </footer>
    </article>
  </main>
</template>

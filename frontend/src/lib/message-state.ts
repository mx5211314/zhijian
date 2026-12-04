import type { Conversation, MessageThread } from './social-api'

export function mergeMessageThread(current: MessageThread | undefined, incoming: MessageThread, older = false): MessageThread {
  if (!current || current.conversation.id !== incoming.conversation.id) return incoming
  return {
    ...incoming,
    messages: [...new Map([...current.messages, ...incoming.messages].map(message => [message.id, message])).values()]
      .sort((a, b) => a.id - b.id),
    // 最新一页不能覆盖已经加载到的历史边界，包括已经读完的 null。
    nextCursor: older ? incoming.nextCursor : current.nextCursor,
  }
}

export function mergeConversations(current: Conversation[], incoming: Conversation[]) {
  return [...new Map([...current, ...incoming].map(row => [row.id, row])).values()]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id)
}

import { onBeforeUnmount, ref, watch } from 'vue'

export const SEARCH_DEBOUNCE_MS = 350

/** 中文组词结束后再计时；外部更新、清空与卸载都取消旧计时。 */
export function useSearchInput(keyword: () => string, commit: (value: string) => void) {
  const text = ref(keyword())
  const composing = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  function cancel() { clearTimeout(timer); timer = undefined }
  function submit() {
    cancel()
    if (!composing.value) commit(text.value.trim().slice(0, 100))
  }
  function input(event?: Event) {
    if (event) text.value = (event.target as HTMLInputElement).value
    cancel()
    if (composing.value || (event as InputEvent | undefined)?.isComposing) return
    if (!text.value.trim()) submit()
    else timer = setTimeout(submit, SEARCH_DEBOUNCE_MS)
  }
  function compositionStart() { composing.value = true; cancel() }
  function compositionEnd(event: Event) { composing.value = false; input(event) }
  function choose(value: string) { text.value = value; submit() }
  watch(keyword, value => { cancel(); text.value = value })
  onBeforeUnmount(cancel)
  return { text, input, submit, choose, cancel, compositionStart, compositionEnd }
}

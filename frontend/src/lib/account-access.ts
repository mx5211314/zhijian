import { ref } from 'vue'

/** 服务端明确告知账号受限后立即遮住业务页面，不作为允许读取的凭据。 */
export const accountRestricted = ref(false)

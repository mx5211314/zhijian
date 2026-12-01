import { ref } from 'vue'

/** 仅由已完成权限检查的普通业务路由开启，登录中与受限页面不启动后台读取。 */
export const businessActivityEnabled = ref(false)

import { expect, type APIRequestContext } from '@playwright/test'

/** 其他业务夹具同样走真实申请和审批，不绕过成员权限。 */
export async function approvePending(
  owner: APIRequestContext,
  applicant: APIRequestContext,
  circleId: number,
) {
  const response = await applicant.get('/api/join-requests')
  await expect(response).toBeOK()
  const page = await response.json()
  const row = page.items.find(
    (item: { circleId: number; status: string }) =>
      item.circleId === circleId && item.status === 'PENDING',
  )
  expect(row, '需要先提交入圈申请').toBeTruthy()
  const csrf = await (await owner.get('/api/auth/csrf')).json()
  await expect(
    await owner.post('/api/circles/' + circleId + '/join-requests/' + row.id + '/decision', {
      headers: { [csrf.headerName]: csrf.token },
      data: { decision: 'APPROVE' },
    }),
  ).toBeOK()
  return row.id as number
}

export interface PlanModel {
  slug: string
  name: string
}

// 只用本地定义的说明向界面报告错误，不转发响应正文、请求头或服务端异常。
export class ModelError extends Error {}

function reason(status: number, body: unknown) {
  const error = body && typeof body === 'object' && 'error' in body ? body.error : null
  const code = error && typeof error === 'object' && 'code' in error ? error.code : error
  if (code === 'subscription_sharing_usage_limit_exceeded')
    return '已达到套餐或应用的使用上限，请在 ChatGPT 查看额度。'
  if (code === 'subscription_sharing_usage_unavailable') return '暂时无法核对套餐用量，请稍后重试。'
  if (status === 401) return '模型访问凭据已失效，请重新登录后再试。'
  if (status === 403) return '当前账号或工作区没有读取模型的权限。'
  if (status === 429) return '请求过于频繁，请稍后再试。'
  return '暂时无法获取模型列表，请稍后重试。'
}

export async function listModels(request: typeof fetch, access: string, signal: AbortSignal) {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(12_000)])
  const response = await request('https://api.openai.com/v1/models', {
    method: 'GET',
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    headers: { Authorization: 'Bearer ' + access },
    signal: timeout,
  }).catch(() => {
    throw new ModelError('无法连接 ChatGPT，请检查网络后重试。')
  })
  const data = await response.json().catch(() => null)
  signal.throwIfAborted()
  if (timeout.aborted) throw new ModelError('读取模型列表超时，请稍后刷新。')
  if (!response.ok) throw new ModelError(reason(response.status, data))
  if (!Array.isArray(data?.models)) throw new ModelError('未能识别模型列表，请稍后刷新。')
  const catalog = new Map<string, PlanModel>()
  for (const item of data.models) {
    if (item?.visibility !== 'list') continue
    const { slug, display_name: name } = item
    if (
      typeof slug === 'string' &&
      /^[a-zA-Z0-9][a-zA-Z0-9.:_/-]{0,127}$/.test(slug) &&
      !catalog.has(slug) &&
      typeof name === 'string' &&
      name.trim() &&
      name.length <= 160
    )
      catalog.set(slug, { slug, name: name.trim() })
  }
  return [...catalog.values()]
}

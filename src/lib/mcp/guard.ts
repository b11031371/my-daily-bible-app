// 每個 MCP 工具執行前後都會經過這裡：
//   1. 確認有登入資訊
//   2. 速率限制
//   3. 檢查 app_settings.mcp_enabled 總開關
//   4. 執行工具或 prompt，並記一行 log（名稱、成功與否、耗時）
import type { CallToolResult, GetPromptResult, ServerContext } from '@modelcontextprotocol/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { createUserClient } from '@/lib/mcp/auth'

export interface McpUser {
  userId: string
  clientId: string
  supabase: SupabaseClient<Database>
}

// 回一段文字給 AI。isError 讓用戶端知道這次呼叫失敗
export function textResult(text: string, isError = false): CallToolResult {
  return { content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) }
}

// 回傳 JSON 資料。AI 讀 JSON 比讀排版過的文字更不容易誤解欄位
export function jsonResult(data: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] }
}

// ── 速率限制 ────────────────────────────────────────────────────
// 每位使用者每分鐘最多 RATE_LIMIT 次工具呼叫。
// 計數存在記憶體：Vercel 同時開多台機器時，每台各算各的，所以這是寬鬆的上限，
// 用來擋住失控的 AI 迴圈。工具都只讀資料、不呼叫付費 AI，這個程度就夠了。
// 步驟 5 開放寫入時，若需要更嚴格的限制再改存資料庫。
const RATE_LIMIT = 30
const WINDOW_MS = 60_000
const hits = new Map<string, number[]>()

function isRateLimited(userId: string): boolean {
  const now = Date.now()
  const recent = (hits.get(userId) ?? []).filter(t => now - t < WINDOW_MS)
  if (recent.length >= RATE_LIMIT) {
    hits.set(userId, recent)
    return true
  }
  recent.push(now)
  hits.set(userId, recent)
  // 避免 Map 無限長大：偶爾清掉一分鐘內沒有呼叫的使用者
  if (hits.size > 1000) {
    for (const [id, times] of hits) {
      if (times.every(t => now - t >= WINDOW_MS)) hits.delete(id)
    }
  }
  return false
}

// ── 總開關 ──────────────────────────────────────────────────────
// 資料庫的 fn_guard_oauth_requests 在開關關閉時，會讓 AI 用戶端的每個查詢
// 都失敗並回 'mcp_disabled'。這裡先查一次，好回一句看得懂的說明。
async function isMcpEnabled(supabase: SupabaseClient<Database>): Promise<boolean> {
  // app_settings 不在產生的型別裡
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from('app_settings').select('value').eq('key', 'mcp_enabled').maybeSingle()
  if (error) return !error.message?.includes('mcp_disabled')
  return data?.value !== 'false'
}

// 工具與 prompt 共用的前置檢查。通過回傳 user 與記 log 的函式，失敗回傳給使用者看的說明
async function preflight(name: string, ctx: ServerContext): Promise<
  { user: McpUser; log: (status: string) => void } | { error: string }
> {
  const started = Date.now()
  const auth = ctx.http?.authInfo
  const userId = auth?.extra?.userId
  if (!auth || typeof userId !== 'string') return { error: '尚未登入' }

  // log 只記名稱和用戶端，不記使用者身分與查詢內容
  const log = (status: string) =>
    console.log(`[mcp] ${name} client=${auth.clientId} status=${status} ms=${Date.now() - started}`)

  if (isRateLimited(userId)) {
    log('rate_limited')
    return { error: '查詢太頻繁了，請等一分鐘再試。' }
  }

  const supabase = createUserClient(auth.token)
  if (!(await isMcpEnabled(supabase))) {
    log('disabled')
    return { error: '讀經 App 暫時關閉了 AI 連線功能，請稍後再試，或直接打開 App 使用。' }
  }

  return { user: { userId, clientId: auth.clientId, supabase }, log }
}

export async function runTool(
  name: string,
  ctx: ServerContext,
  fn: (user: McpUser) => Promise<CallToolResult>,
): Promise<CallToolResult> {
  const pre = await preflight(`tool=${name}`, ctx)
  if ('error' in pre) return textResult(pre.error, true)

  try {
    const result = await fn(pre.user)
    pre.log(result.isError ? 'error' : 'ok')
    return result
  } catch (err) {
    console.error(`[mcp] tool=${name} threw`, err)
    pre.log('exception')
    return textResult('查詢時發生錯誤，請稍後再試。', true)
  }
}

// prompt 是使用者從選單點選的「劇本」，回傳的文字會當成使用者的第一句話送給 AI。
// 檢查沒過時，改送一句請 AI 轉告原因的話。
export async function runPrompt(
  name: string,
  ctx: ServerContext,
  fn: (user: McpUser) => Promise<string>,
): Promise<GetPromptResult> {
  const asMessage = (text: string): GetPromptResult => ({
    messages: [{ role: 'user', content: { type: 'text', text } }],
  })

  const pre = await preflight(`prompt=${name}`, ctx)
  if ('error' in pre) return asMessage(`（讀經 App 回覆：${pre.error}）請把這個狀況用一句話告訴我。`)

  try {
    const text = await fn(pre.user)
    pre.log('ok')
    return asMessage(text)
  } catch (err) {
    console.error(`[mcp] prompt=${name} threw`, err)
    pre.log('exception')
    return asMessage('（讀經 App 回覆：讀取資料時發生錯誤）請告訴我稍後再試。')
  }
}

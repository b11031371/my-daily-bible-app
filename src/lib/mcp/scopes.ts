// AI 用戶端可以代使用者做的寫入項目。
// 勾選結果存在 mcp_grants.scopes；真正把關的是資料庫的 fn_guard_oauth_requests（migration 032），
// 這裡的檢查只是為了先回一句看得懂的說明。
// 新增項目時：資料庫的 fn_guard_oauth_requests（最新在 033）、同意頁的圖示、工具都要一起改。
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export const MCP_SCOPES = ['checkin', 'reflect', 'interact'] as const
export type McpScope = (typeof MCP_SCOPES)[number]

export function isMcpScope(value: unknown): value is McpScope {
  return typeof value === 'string' && (MCP_SCOPES as readonly string[]).includes(value)
}

// 同意頁與設定頁上的文字
export const SCOPE_LABELS: Record<McpScope, Record<'zh' | 'en', { label: string; hint: string }>> = {
  checkin: {
    zh: { label: '允許代我簽到', hint: '例如說「幫我簽到」。只能簽今天或 3 天內。' },
    en: { label: 'Allow checking in for me', hint: 'For example "check me in". Today or up to 3 days back.' },
  },
  reflect: {
    zh: { label: '允許代我發表或修改心得', hint: '心得會公開到社群。AI 送出前會先給你確認內容。' },
    en: { label: 'Allow posting or editing reflections for me', hint: 'Reflections are shared with the community. The AI shows you the text first.' },
  },
  interact: {
    zh: { label: '允許代我按讚與留言', hint: '留言會用你的名字公開。AI 送出前會先給你確認內容。' },
    en: { label: 'Allow liking and commenting for me', hint: 'Comments are public under your name. The AI shows you the text first.' },
  },
}

// 從表單取出勾選的項目，不認得的值丟掉
export function parseScopes(values: FormDataEntryValue[]): McpScope[] {
  return MCP_SCOPES.filter(scope => values.includes(scope))
}

// 用使用者自己的 token 查這條連線勾了哪些項目
export async function getGrantedScopes(
  supabase: SupabaseClient<Database>,
  userId: string,
  clientId: string,
): Promise<McpScope[]> {
  const { data } = await supabase
    .from('mcp_grants')
    .select('scopes')
    .eq('user_id', userId)
    .eq('client_id', clientId)
    .maybeSingle()
  return (data?.scopes ?? []).filter(isMcpScope)
}

'use server'
// 設定頁「已連結的 AI 應用」的操作。用網頁版登入（沒有 client_id），
// 所以 mcp_grants 的 RLS 允許寫入；AI 用戶端自己的 token 改不了這張表。
import { revalidatePath } from 'next/cache'
import { createClient, getUser } from '@/lib/supabase/server'
import { MCP_SCOPES, isMcpScope } from '@/lib/mcp/scopes'

type Result = { ok: boolean }

// 確認這個用戶端真的是使用者授權過的，不相信前端送來的 client_id
async function ownGrant(clientId: string) {
  const [user, supabase] = await Promise.all([getUser(), createClient()])
  if (!user) return null
  const { data } = await supabase.auth.oauth.listGrants()
  if (!data?.some(g => g.client.id === clientId)) return null
  return { user, supabase }
}

export async function setAiAppScope(clientId: string, scope: string, enabled: boolean): Promise<Result> {
  if (!isMcpScope(scope)) return { ok: false }
  const own = await ownGrant(clientId)
  if (!own) return { ok: false }
  const { user, supabase } = own

  const { data: row } = await supabase
    .from('mcp_grants')
    .select('scopes')
    .eq('user_id', user.id)
    .eq('client_id', clientId)
    .maybeSingle()
  const current = new Set(row?.scopes ?? [])
  if (enabled) current.add(scope)
  else current.delete(scope)

  const { error } = await supabase.from('mcp_grants').upsert(
    {
      user_id: user.id,
      client_id: clientId,
      scopes: MCP_SCOPES.filter(s => current.has(s)),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,client_id' },
  )
  revalidatePath('/settings')
  return { ok: !error }
}

export async function disconnectAiApp(clientId: string): Promise<Result> {
  const own = await ownGrant(clientId)
  if (!own) return { ok: false }
  const { user, supabase } = own

  // 先撤銷授權：refresh token 立即失效。已發出的 access token 最多再用約 1 小時，
  // 但寫入權限隨著下面刪掉 mcp_grants 立刻消失
  const { error } = await supabase.auth.oauth.revokeGrant({ clientId })
  if (error) return { ok: false }
  await supabase.from('mcp_grants').delete().eq('user_id', user.id).eq('client_id', clientId)
  revalidatePath('/settings')
  return { ok: true }
}

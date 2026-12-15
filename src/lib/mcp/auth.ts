// 驗證 AI 用戶端帶來的 token，並用該使用者的身分連資料庫。
import { createClient } from '@supabase/supabase-js'
import type { AuthInfo } from '@modelcontextprotocol/server'
import type { Database } from '@/types/database'

// 以「這位使用者」的身分建立資料庫連線：查詢一樣受 RLS 限制。
// 這裡絕對不要改用 service role key。
export function createUserClient(token: string) {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  )
}

// 回傳 undefined = 拒絕（用戶端會收到 401，並被引導去登入授權）
export async function verifyToken(_req: Request, token?: string): Promise<AuthInfo | undefined> {
  if (!token) return undefined

  // getClaims 會檢查簽章與是否過期
  const { data, error } = await createUserClient(token).auth.getClaims(token)
  if (error || !data) return undefined

  // 只有 OAuth 授權發出的 token 有 client_id。網頁版登入的 token 在這裡擋掉
  const clientId = data.claims.client_id
  if (typeof clientId !== 'string' || !clientId) return undefined

  return {
    token,
    clientId,
    scopes: [],
    expiresAt: data.claims.exp,
    extra: { userId: data.claims.sub },
  }
}

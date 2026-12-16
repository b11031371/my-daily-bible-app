'use server'

import { redirect } from 'next/navigation'
import { createClient, getUser } from '@/lib/supabase/server'
import { parseScopes } from '@/lib/mcp/scopes'

export async function decide(formData: FormData) {
  const authorizationId = String(formData.get('authorization_id') ?? '')
  const allow = formData.get('decision') === 'allow'
  const failed = `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}&error=1`

  const [user, supabase] = await Promise.all([getUser(), createClient()])
  if (!user) redirect('/login')

  if (allow) {
    // client_id 向 Supabase 查，不相信表單送來的值
    const { data } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
    if (data && 'authorization_id' in data) {
      // 寫入權限以這次勾選的為準（預設都不勾）。之後可以在設定頁逐項開關
      const { error } = await supabase
        .from('mcp_grants')
        .upsert(
          {
            user_id: user.id,
            client_id: data.client.id,
            scopes: parseScopes(formData.getAll('scope')),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,client_id' },
        )
      if (error) redirect(failed)
    }
  }

  const options = { skipBrowserRedirect: true }
  const { data, error } = allow
    ? await supabase.auth.oauth.approveAuthorization(authorizationId, options)
    : await supabase.auth.oauth.denyAuthorization(authorizationId, options)

  if (error || !data) redirect(failed)
  redirect(data.redirect_url)
}

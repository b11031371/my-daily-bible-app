// 授權同意頁：AI 用戶端要連接帳號時，Supabase 會把使用者導到這裡。
import { redirect } from 'next/navigation'
import { createClient, getUser } from '@/lib/supabase/server'
import { getServerI18n } from '@/lib/i18n/server'
import { cardClass } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { decide } from './actions'
import { MCP_CATALOG, MCP_LIMITS } from '@/lib/mcp/catalog'

const TEXT = {
  zh: {
    title: '授權 AI 應用',
    wants: '想要連接你的 Sproutiv 帳號',
    goesTo: '授權後會跳轉到',
    canRead: '它將可以讀取你的帳號看得到的資料，包含讀經進度、你的心得與社群心得。這些內容會傳送到該 AI 服務。',
    noWrite: '它不能代你簽到、發表或修改任何內容。',
    warn: '只有在你剛剛親自從 AI 應用發起連接時才按「允許」。',
    allow: '允許',
    deny: '拒絕',
    invalid: '這個授權請求無效或已過期，請回到 AI 應用重新連接。',
    failed: '授權沒有完成，請回到 AI 應用重新連接。',
    tryTitle: '連上之後，你可以在 AI 裡這樣問',
    tryMore: '之後隨時問 AI「你能做什麼？」，就會再看到這份說明。',
  },
  en: {
    title: 'Authorize AI app',
    wants: 'wants to connect to your Sproutiv account',
    goesTo: 'After authorizing you will be sent to',
    canRead: 'It will be able to read what your account can see, including your reading progress, your reflections and community reflections. That content is sent to the AI service.',
    noWrite: 'It cannot check in, post or change anything for you.',
    warn: 'Only press Allow if you just started this connection from the AI app yourself.',
    allow: 'Allow',
    deny: 'Deny',
    invalid: 'This request is invalid or has expired. Please reconnect from the AI app.',
    failed: 'Authorization did not complete. Please reconnect from the AI app.',
    tryTitle: 'Once connected, try asking your AI',
    tryMore: 'Ask "What can you do?" anytime to see this guide again.',
  },
}

interface Props {
  searchParams: Promise<{ authorization_id?: string; error?: string }>
}

export default async function ConsentPage({ searchParams }: Props) {
  const { authorization_id: authorizationId, error: failed } = await searchParams
  const [user, supabase, { locale }] = await Promise.all([getUser(), createClient(), getServerI18n()])
  const lang = locale === 'en' ? 'en' : 'zh'
  const text = TEXT[lang]

  if (!user) {
    const next = `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId ?? '')}`
    redirect(`/login?next=${encodeURIComponent(next)}`)
  }

  const { data } = authorizationId
    ? await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
    : { data: null }

  // 之前同意過：Supabase 直接給跳轉網址，不必再問
  if (data && !('authorization_id' in data)) redirect(data.redirect_url)

  return (
    <main className="min-h-svh flex items-center justify-center bg-theme-bg px-4">
      <div className={cardClass({ padding: 'lg', className: 'w-full max-w-sm space-y-4' })}>
        <h1 className="text-xl font-bold text-heading text-center">{text.title}</h1>
        {!data ? (
          <p className="text-sm text-gray-700">{failed ? text.failed : text.invalid}</p>
        ) : (
          <>
            {failed && <p role="alert" className="text-sm text-danger">{text.failed}</p>}
            <p className="text-sm text-gray-700 text-center">
              <span className="font-bold">{data.client.name}</span> {text.wants}
            </p>
            {/* 名稱是對方自己填的，跳轉網址才看得出是誰，所以一定要顯示 */}
            <p className="text-xs text-gray-500 break-all">
              {text.goesTo}：<span className="font-mono">{data.redirect_uri}</span>
            </p>
            <p className="text-sm text-gray-700">{text.canRead}</p>
            <p className="text-sm text-gray-700">{text.noWrite}</p>
            <p className="text-xs text-gray-500">{text.warn}</p>
            {/* 連上那一刻使用者唯一會看到的畫面，所以使用說明放在這裡。內容跟 get_started 工具同一份 */}
            <details open className="rounded-xl bg-black/5 px-3 py-2 text-sm text-gray-700">
              <summary className="cursor-pointer font-medium min-h-11 flex items-center">{text.tryTitle}</summary>
              <ul className="mt-1 mb-2 space-y-2">
                {MCP_CATALOG.map(item => (
                  <li key={item.title.zh}>
                    <span className="font-medium">{item.title[lang]}</span>
                    <span className="block text-gray-500">{item.examples[lang][0]}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-gray-500">{MCP_LIMITS[lang]}</p>
              <p className="text-xs text-gray-500 mt-1">{text.tryMore}</p>
            </details>
            <form action={decide} className="space-y-2">
              <input type="hidden" name="authorization_id" value={data.authorization_id} />
              <Button type="submit" name="decision" value="allow" size="md" className="w-full">
                {text.allow}
              </Button>
              <button type="submit" name="decision" value="deny" className="w-full min-h-11 text-sm text-gray-500">
                {text.deny}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  )
}

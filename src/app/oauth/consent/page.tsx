// 授權同意頁：AI 用戶端要連接帳號時，Supabase 會把使用者導到這裡。
import { redirect } from 'next/navigation'
import {
  BookOpenText, ChatCircleDots, CheckCircle, Globe, Heart, LinkSimple, PencilSimpleLine, ShieldCheck, UserCircle, WarningCircle,
} from '@phosphor-icons/react/dist/ssr'
import { createClient, getUser } from '@/lib/supabase/server'
import { getServerI18n } from '@/lib/i18n/server'
import { cardClass } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { decide } from './actions'
import { MCP_CATALOG, MCP_LIMITS } from '@/lib/mcp/catalog'
import { MCP_SCOPES, SCOPE_LABELS, getGrantedScopes, type McpScope } from '@/lib/mcp/scopes'

const TEXT = {
  zh: {
    title: '授權 AI 應用',
    wants: '想要連接你的 Sproutiv 帳號',
    signedInAs: '目前登入',
    canReadTitle: '它可以讀取',
    canRead: '你的帳號看得到的資料：讀經進度、你的心得與社群心得。這些內容會傳送到該 AI 服務。',
    writeTitle: '也要讓它代你做這些事嗎？',
    writeOptional: '可以不勾，之後也能在設定頁更改。沒勾的項目它都不能做。',
    goesTo: '授權後會回到',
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
    signedInAs: 'Signed in as',
    canReadTitle: 'It can read',
    canRead: 'What your account can see: your reading progress, your reflections and community reflections. That content is sent to the AI service.',
    writeTitle: 'Also let it do these for you?',
    writeOptional: "Optional. You can change this later in Settings. It can't do anything you leave unchecked.",
    goesTo: 'After authorizing you will return to',
    warn: 'Only press Allow if you just started this connection from the AI app yourself.',
    allow: 'Allow',
    deny: 'Deny',
    invalid: 'This request is invalid or has expired. Please reconnect from the AI app.',
    failed: 'Authorization did not complete. Please reconnect from the AI app.',
    tryTitle: 'Once connected, try asking your AI',
    tryMore: 'Ask "What can you do?" anytime to see this guide again.',
  },
}

const SCOPE_ICONS: Record<McpScope, typeof CheckCircle> = { checkin: CheckCircle, reflect: PencilSimpleLine, interact: Heart }

// 跳轉網址只顯示網域最醒目：使用者靠它判斷對方是不是真的 Claude、ChatGPT
function hostOf(uri: string): string {
  try {
    return new URL(uri).host || uri
  } catch {
    return uri
  }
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

  // 之前連過又中斷的用戶端：預先勾上次的選擇。第一次連線全部不勾
  const granted = data && user ? await getGrantedScopes(supabase, user.id, data.client.id) : []

  return (
    <main className="min-h-svh flex justify-center bg-theme-bg px-4 py-10">
      <div className="w-full max-w-sm space-y-4 my-auto">
        {!data ? (
          <div className={cardClass({ padding: 'lg', className: 'text-center space-y-3' })}>
            <WarningCircle size={40} weight="duotone" className="mx-auto text-gray-400" />
            <h1 className="text-xl font-bold text-heading">{text.title}</h1>
            <p className="text-sm text-gray-700">{failed ? text.failed : text.invalid}</p>
          </div>
        ) : (
          <>
            {/* ── 誰要連誰 ── */}
            <header className="text-center">
              <div className="flex items-center justify-center gap-3 mb-4" aria-hidden>
                <img src="/icons/icon.svg" alt="" className="w-14 h-14 rounded-2xl shadow-sm" />
                <span className="flex items-center gap-1 text-gray-400">
                  <span className="w-4 border-t-2 border-dotted border-current" />
                  <LinkSimple size={18} weight="bold" />
                  <span className="w-4 border-t-2 border-dotted border-current" />
                </span>
                {/* 不載入對方提供的 logo：名稱與圖都是對方自己填的，可能冒充 Claude 等知名應用 */}
                <span className="w-14 h-14 rounded-2xl btn-gradient shadow-sm flex items-center justify-center text-2xl font-bold text-gray-900">
                  {(data.client.name || '?').trim().charAt(0).toUpperCase()}
                </span>
              </div>
              <h1 className="text-xl font-bold text-heading break-words">{data.client.name}</h1>
              <p className="text-sm text-gray-600 mt-1">{text.wants}</p>
              <p className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-xs text-gray-600 shadow-sm">
                <UserCircle size={16} className="shrink-0" />
                <span className="shrink-0">{text.signedInAs}</span>
                <span className="font-medium text-gray-800 truncate">{data.user.email}</span>
              </p>
            </header>

            {failed && (
              <p role="alert" className="text-sm text-danger bg-danger-soft rounded-xl px-3 py-2">{text.failed}</p>
            )}

            <form action={decide} className={cardClass({ padding: 'none', className: 'overflow-hidden' })}>
              <input type="hidden" name="authorization_id" value={data.authorization_id} />

              {/* ── 讀取：基本權限 ── */}
              <section className="p-5 flex gap-3">
                <span className="w-9 h-9 shrink-0 rounded-xl bg-primary-light flex items-center justify-center text-heading">
                  <BookOpenText size={20} weight="duotone" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-gray-900">{text.canReadTitle}</h2>
                  <p className="text-sm text-gray-600 mt-0.5 leading-relaxed">{text.canRead}</p>
                </div>
              </section>

              {/* ── 寫入：預設不勾，代你做事要另外同意 ── */}
              <fieldset className="px-5 pb-5 space-y-2">
                <legend className="text-sm font-bold text-gray-900 mb-1">{text.writeTitle}</legend>
                <p className="text-xs text-gray-500 pb-1">{text.writeOptional}</p>
                {MCP_SCOPES.map(scope => {
                  const Icon = SCOPE_ICONS[scope]
                  return (
                    <label
                      key={scope}
                      className="flex items-center gap-3 min-h-11 rounded-xl border border-gray-200 px-3 py-2.5 cursor-pointer transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary-light has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
                    >
                      <Icon size={20} weight="duotone" className="shrink-0 text-gray-500" />
                      <span className="flex-1 text-sm text-gray-800">
                        {SCOPE_LABELS[scope][lang].label}
                        <span className="block text-xs text-gray-500">{SCOPE_LABELS[scope][lang].hint}</span>
                      </span>
                      <input
                        type="checkbox"
                        name="scope"
                        value={scope}
                        defaultChecked={granted.includes(scope)}
                        className="h-5 w-5 shrink-0 accent-primary"
                      />
                    </label>
                  )
                })}
              </fieldset>

              {/* ── 會回到哪裡、提醒、按鈕 ── */}
              <div className="border-t border-gray-100 bg-black/[0.02] px-5 py-4 space-y-3">
                {/* 名稱是對方自己填的，跳轉網址才看得出是誰，所以一定要顯示 */}
                <div className="flex gap-2 text-xs text-gray-500">
                  <Globe size={16} className="shrink-0 mt-px" />
                  <div className="min-w-0">
                    {text.goesTo}
                    <span className="block text-sm font-bold text-gray-800 break-all">{hostOf(data.redirect_uri)}</span>
                    <span className="block font-mono break-all">{data.redirect_uri}</span>
                  </div>
                </div>
                <p className="flex gap-2 text-xs text-gray-600">
                  <ShieldCheck size={16} weight="fill" className="shrink-0 mt-px text-heading" />
                  {text.warn}
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="submit"
                    name="decision"
                    value="deny"
                    className="min-h-11 rounded-xl border border-gray-200 bg-surface text-sm font-medium text-gray-600 hover:bg-gray-50 active:opacity-70 transition-colors"
                  >
                    {text.deny}
                  </button>
                  <Button type="submit" name="decision" value="allow" size="md">
                    {text.allow}
                  </Button>
                </div>
              </div>
            </form>

            {/* 連上那一刻使用者唯一會看到的畫面，所以使用說明放在這裡。內容跟 get_started 工具同一份 */}
            <details open className={cardClass({ padding: 'none', className: 'group' })}>
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-5 py-3 text-sm font-bold text-gray-900 list-none [&::-webkit-details-marker]:hidden">
                <ChatCircleDots size={20} weight="duotone" className="text-heading" />
                <span className="flex-1">{text.tryTitle}</span>
                <span className="text-gray-400 transition-transform group-open:rotate-180" aria-hidden>⌄</span>
              </summary>
              <ul className="px-5 pb-2 space-y-2.5">
                {MCP_CATALOG.map(item => (
                  <li key={item.title.zh}>
                    <span className="text-xs font-medium text-gray-500">{item.title[lang]}</span>
                    <span className="mt-0.5 block w-fit max-w-full rounded-2xl rounded-tl-sm bg-primary-light px-3 py-1.5 text-sm text-gray-800">
                      {item.examples[lang][0]}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="px-5 pb-4 pt-1 space-y-1 text-xs text-gray-500">
                <p>{MCP_LIMITS[lang]}</p>
                <p>{text.tryMore}</p>
              </div>
            </details>
          </>
        )}
      </div>
    </main>
  )
}

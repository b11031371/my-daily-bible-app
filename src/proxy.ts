import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from '@/lib/i18n'

// AI 用戶端的 OAuth token 帶有 client_id；網頁版登入的沒有。
// 這裡只用來「拒絕」，不需要驗簽章。
function isOAuthToken(token?: string) {
  try {
    const payload = token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return Boolean(JSON.parse(atob(payload)).client_id)
  } catch {
    return false
  }
}

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { pathname } = request.nextUrl

  // /api/mcp 自己驗 Bearer token，不走網頁的 cookie 登入
  if (pathname === '/api/mcp') return supabaseResponse

  // OAuth token 只能用在 MCP。若有人把它塞進 cookie 來呼叫網頁版功能，
  // 那些用 service role 寫入的 API 會繞過資料庫限制，所以在這裡擋掉。
  const { data: { session } } = await supabase.auth.getSession()
  if (isOAuthToken(session?.access_token)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // 其他 API 由各自的 route 檢查登入
  if (pathname.startsWith('/api/')) return supabaseResponse

  // Proxy makes access-control decisions, so verify the token with Supabase
  // instead of trusting user data decoded only from the local cookie.
  const { data: { user } } = await supabase.auth.getUser()

  const isAuthPage = pathname.startsWith('/login') || pathname.startsWith('/register')
  const isAdminPage = pathname.startsWith('/admin')
  const isPublicPage = isAuthPage ||
    pathname.startsWith('/forgot-password') ||
    pathname.startsWith('/auth/') ||
    // 搶答測驗的玩家頁：現場的人用 PIN + 暱稱就能玩，不必先辦帳號
    pathname.startsWith('/play')

  if (!user && !isPublicPage) {
    const loginUrl = new URL('/login', request.url)
    // 授權流程：登入後要回到同意頁
    if (pathname === '/oauth/consent') {
      loginUrl.searchParams.set('next', pathname + request.nextUrl.search)
    }
    return NextResponse.redirect(loginUrl)
  }

  if (user && isAuthPage) {
    return NextResponse.redirect(new URL('/notes', request.url))
  }

  // 沒有語言 cookie 的登入者 = 新裝置（或剛清過瀏覽器資料）。
  // 從 profiles.language 補一份下來，語言就能跟著帳號走而非綁在瀏覽器。
  // 條件刻意收得很窄：cookie 一旦寫好就不會再進來，所以這段 DB 查詢
  // 每個裝置實際上只跑一次，不會變成每個 request 的固定成本。
  if (user && !isLocale(request.cookies.get(LOCALE_COOKIE)?.value)) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('language')
      .eq('id', user.id)
      .single()

    const lang = isLocale(profile?.language) ? profile.language : DEFAULT_LOCALE

    // 同時寫進 request 與 response：前者讓「這一次」的 server render 就拿到
    // 正確語言（否則首屏會閃一次預設語言），後者才是真正存到瀏覽器。
    // response 需要以更新後的 request 重建，並把 supabase 剛續期的 auth
    // cookie 一併搬過去，否則會把 session 更新弄丟。
    request.cookies.set(LOCALE_COOKIE, lang)
    const response = NextResponse.next({ request })
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie))
    response.cookies.set(LOCALE_COOKIE, lang, {
      path: '/',
      maxAge: 31536000,
      sameSite: 'lax',
    })
    return response
  }

  return supabaseResponse
}

export const config = {
  // badges/ 與 icons/ 同樣是靜態資源，必須排除：否則每張徽章圖都會多跑一次
  // session 查詢，且未登入（或 session 過期）時會被導向 /login 而載不到圖。
  //
  // opengraph-image.png 更是非排除不可：來抓分享卡片的是 LINE／Facebook 這類
  // 爬蟲，它們永遠是未登入狀態。被導去 /login 的話拿到的是 HTML 不是圖，卡片就
  // 沒有預覽圖了。
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|opengraph-image|icons/|badges/|\\.well-known/).*)'],
}

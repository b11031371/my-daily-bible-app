// AI 用戶端收到 401 後會來讀這裡，得知「要去哪裡登入授權」（RFC 9728）。
import { getPublicOrigin, metadataCorsOptionsRequestHandler, protectedResourceHandler } from 'mcp-handler'

export function GET(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '')
  return protectedResourceHandler({
    authServerUrls: [`${supabaseUrl}/auth/v1`],
    resourceUrl: `${getPublicOrigin(req)}/api/mcp`,
  })(req)
}

export const OPTIONS = metadataCorsOptionsRequestHandler()

// 組出 App 頁面的完整網址，放進工具回傳的 app_url，讓使用者點開 App。
// 跟 src/app/layout.tsx 的 siteUrl 同一套規則：
// 優先用自訂網域，其次是 Vercel 正式網域，本機開發才用 localhost。
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'http://localhost:3000')

export function appUrl(path: string): string {
  return `${SITE_URL.replace(/\/$/, '')}${path}`
}

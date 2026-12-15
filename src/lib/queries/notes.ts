// 讀經筆記的可見規則。
//
// 後台開啟「核准模式」（app_settings.approval_mode = 'true'）時，
// 一般使用者只看得到管理員核准過的筆記；管理員什麼都看得到。
// 網頁版的 /notes/[date] 也是這條規則。
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export interface NoteAccess {
  // 這個日期的筆記看不看得到
  canSee: (date: string) => boolean
}

// 只查一次設定，之後判斷多個日期都不必再查資料庫。
// sinceDate：只需要判斷這天之後的日期時填入，避免把整張核准表讀回來。
export async function getNoteAccess(
  supabase: SupabaseClient<Database>,
  userId: string,
  sinceDate?: string,
): Promise<NoteAccess> {
  // app_settings、note_approvals 不在產生的型別裡
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any
  let approvals = sb.from('note_approvals').select('date')
  if (sinceDate) approvals = approvals.gte('date', sinceDate)

  const [{ data: setting }, { data: profile }, { data: approved }] = await Promise.all([
    sb.from('app_settings').select('value').eq('key', 'approval_mode').maybeSingle(),
    supabase.from('profiles').select('role').eq('id', userId).single(),
    approvals,
  ])

  const approvalMode = setting?.value === 'true'
  if (!approvalMode || profile?.role === 'admin') return { canSee: () => true }

  const approvedDates = new Set(((approved ?? []) as { date: string }[]).map(r => r.date))
  return { canSee: date => approvedDates.has(date) }
}

// 從筆記 markdown 取出標題符合 heading 的那一段（## 開頭的段落）
function extractSection(md: string, heading: RegExp): string | null {
  const section = md.split(/\n(?=## )/).find(s => s.startsWith('## ') && heading.test(s.split('\n')[0]))
  if (!section) return null
  // 去掉標題與結尾的分隔線
  return section.replace(/^## .*\n/, '').replace(/\n-{3,}\s*$/, '').trim() || null
}

// 「重點摘要」（英文版 Key Summary）
export const extractSummary = (md: string) => extractSection(md, /重點摘要|Summary/i)
// 「問題反思」（英文版 Reflection Question）
export const extractQuestions = (md: string) => extractSection(md, /問題反思|Reflection Question/i)

// 從筆記 markdown 取出經文範圍
export function extractPassageRange(md: string, lang: 'zh' | 'en'): string | null {
  const re = lang === 'zh'
    ? /\*\*和合本[：:]\*\*\s*(.+)/
    : /\*\*(?:NKJV|KJV|NIV|NRSV|ESV)[：:]\*\*\s*(.+)/
  return md.match(re)?.[1]?.trim() ?? null
}

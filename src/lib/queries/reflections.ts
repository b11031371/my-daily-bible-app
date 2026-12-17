// 心得查詢：網頁版的 AI 搜尋（/api/ai/search-reflections）和 MCP 共用。
//
// 一律讀 reflection_feed view：別人的匿名心得在這裡 user_id 已是 NULL，
// 查不出作者。回傳的資料也刻意不含 user_id。
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export interface ReflectionSearchArgs {
  month?: string       // YYYY-MM
  user_name?: string   // 只比對非匿名心得的作者顯示名稱
  bible_book?: string  // 和合本書卷名，例如 約翰福音
  keyword?: string
  limit?: number       // 預設 10，最多 30
}

export interface ReflectionResult {
  id: string           // 心得編號，按讚、留言時用
  date: string
  bible_range: string | null
  author: string
  content: string
}

function clamp(n: number, min: number, max: number) {
  return Math.min(Math.max(n, min), max)
}

// 'YYYY-MM' → 該月第一天與下個月第一天，給 gte / lt 用
export function monthBounds(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number)
  return [`${month}-01`, new Date(Date.UTC(y, m, 1)).toISOString().split('T')[0]]
}

type Row = {
  id: string
  note_date: string
  content: string
  bible_range: string | null
  is_anonymous: boolean
  profiles: { display_name: string } | null
}

// 搜尋社群心得（所有人的）。maxContent：每篇內容最多幾個字，超過截斷
export async function searchReflections(
  supabase: SupabaseClient<Database>,
  args: ReflectionSearchArgs,
  options: { onlyUserId?: string; maxContent?: number } = {},
): Promise<{ total: number; results: ReflectionResult[]; error?: string }> {
  const limit = clamp(args.limit ?? 10, 1, 30)
  const maxContent = options.maxContent ?? 400
  const hasUserName = !!args.user_name?.trim()
  // !inner = 一定要對得到作者；用名字查人時才需要
  const selectStr = hasUserName
    ? 'id, note_date, content, bible_range, is_anonymous, created_at, profiles!inner(display_name)'
    : 'id, note_date, content, bible_range, is_anonymous, created_at, profiles(display_name)'

  // reflection_feed 是 view，加上 profiles() 計算欄位，產生的型別認不得，所以用 any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (supabase as any)
    .from('reflection_feed')
    .select(selectStr)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (args.month) {
    const [from, to] = monthBounds(args.month)
    query = query.gte('note_date', from).lt('note_date', to)
  }
  if (args.bible_book) query = query.ilike('bible_range', `%${args.bible_book}%`)
  if (args.keyword)    query = query.ilike('content', `%${args.keyword}%`)
  if (hasUserName)     query = query.eq('is_anonymous', false).ilike('profiles.display_name', `%${args.user_name}%`)
  // 自己的心得：view 對本人不隱藏 user_id，所以自己的匿名心得也查得到
  if (options.onlyUserId) query = query.eq('user_id', options.onlyUserId)

  const { data, error } = await query
  if (error) return { total: 0, results: [], error: error.message }

  const rows = (data ?? []) as Row[]
  return {
    total: rows.length,
    results: rows.map(row => ({
      id: row.id,
      date: row.note_date,
      bible_range: row.bible_range ?? null,
      author: row.is_anonymous ? '匿名' : (row.profiles?.display_name ?? '使用者'),
      content: row.content.length > maxContent ? row.content.slice(0, maxContent) + '…' : row.content,
    })),
  }
}

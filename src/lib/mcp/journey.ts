// 「我的屬靈旅程」：把一段期間內我寫的所有心得、讀過的經文、得到的徽章，
// 一次整理給 AI，讓它找出單看一篇看不出的東西：反覆出現的主題、想法的轉變、
// 印象最深的經文。分析由使用者那端的 AI（Claude、ChatGPT）完成，這裡只負責給資料。
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import { todayString } from '@/lib/utils'
import { bibleBookOf } from '@/lib/bible-books'
import { monthBounds } from '@/lib/queries/reflections'
import { appUrl } from '@/lib/mcp/links'
import { jsonResult, runTool, textResult } from '@/lib/mcp/guard'

const MAX_MONTHS = 12
// 一次最多給 AI 幾篇心得、每篇最多幾個字。150 × 800 約 12 萬字以內，
// 大多數 AI 的對話都放得下。超過時平均抽樣，頭尾都會保留，才看得出前後的轉變。
const MAX_REFLECTIONS = 150
const MAX_CONTENT = 800

const monthParam = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, '月份格式要是 YYYY-MM')

// 'YYYY-MM' 加減 n 個月
function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}

function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  return (ty - fy) * 12 + (tm - fm) + 1
}

// 從陣列中平均挑出 n 個，保留第一個和最後一個
function sampleEvenly<T>(items: T[], n: number): T[] {
  if (items.length <= n) return items
  return Array.from({ length: n }, (_, i) => items[Math.round((i * (items.length - 1)) / (n - 1))])
}

export function registerJourneyTool(server: McpServer) {
  server.registerTool(
    'get_my_journey',
    {
      title: '我的屬靈旅程',
      description:
        '取得我在一段期間（預設最近 6 個月，最長 12 個月）的完整讀經旅程：每月簽到與心得數量、讀過的書卷、' +
        '這段期間寫的所有心得全文（依日期排序），以及得到的徽章。' +
        '使用者問「我這半年學到什麼」「幫我回顧今年」「我的信仰有什麼成長」「我常常在想什麼」時呼叫。\n' +
        '拿到資料後請你：\n' +
        '1. 找出 2 到 4 個反覆出現的主題，每個主題引用使用者自己寫過的一兩句話，並註明日期。\n' +
        '   引用規則：放在「」裡的文字必須從 content 一字不改地複製，不可改字、不可合併句子；要省略就只取其中一段。經文也照 content 原文引用。\n' +
        '2. 挑一篇前期和一篇後期、主題相近的心得並排對照，具體說出想法或語氣哪裡不同。\n' +
        '3. 點出對使用者影響最深的經文或書卷。\n' +
        '4. 用溫暖、像朋友的語氣，最後給一句鼓勵和一個接下來可以留意的方向。\n' +
        '全程直接用「你」對使用者說話，不要用「他」「她」稱呼使用者，也不要猜測性別。\n' +
        '只根據資料說話，不要誇大、不要做心理診斷、不要評斷信仰的好壞。使用者多半是青少年，用字要好懂。',
      inputSchema: z.object({
        from_month: monthParam.optional().describe('起始月份 YYYY-MM，預設為 5 個月前'),
        to_month: monthParam.optional().describe('結束月份 YYYY-MM（包含這個月），預設為本月'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ from_month, to_month }, ctx) => runTool('get_my_journey', ctx, async ({ userId, supabase }) => {
      const thisMonth = todayString().slice(0, 7)
      const to = to_month ?? thisMonth
      const from = from_month ?? addMonths(to, -5)
      const span = monthsBetween(from, to)
      if (span < 1) return textResult('起始月份不能晚於結束月份。', true)
      if (span > MAX_MONTHS) return textResult(`一次最多查 ${MAX_MONTHS} 個月，請縮短期間。`, true)

      const start = monthBounds(from)[0]
      const end = monthBounds(to)[1]

      const [profile, reflections, checkins, meta, badges] = await Promise.all([
        supabase.from('profiles').select('display_name').eq('id', userId).single(),
        // 自己的心得在 reflection_feed 裡不會被隱藏，匿名發表的也查得到
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase as any).from('reflection_feed').select('note_date, bible_range, content, is_anonymous')
          .eq('user_id', userId).gte('note_date', start).lt('note_date', end)
          .order('note_date', { ascending: true }).limit(500),
        supabase.from('checkins').select('note_date').eq('user_id', userId)
          .gte('note_date', start).lt('note_date', end),
        supabase.from('note_meta').select('date, bible_range').gte('date', start).lt('date', end),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase as any).from('user_badges').select('earned_at, badges(name_zh)')
          .eq('user_id', userId).gte('earned_at', start).lt('earned_at', end)
          .order('earned_at', { ascending: true }),
      ])
      if (reflections.error || checkins.error) return textResult('讀取旅程資料失敗', true)

      type Reflection = { note_date: string; bible_range: string | null; content: string; is_anonymous: boolean }
      const allReflections = (reflections.data ?? []) as Reflection[]
      const checkinDates = (checkins.data ?? []).map(c => c.note_date)
      const rangeByDate = new Map((meta.data ?? []).map(m => [m.date, m.bible_range]))

      // 每個月：簽到幾天、寫幾篇心得、讀了哪些書卷（簽到那天的經文）
      const months = Array.from({ length: span }, (_, i) => {
        const month = addMonths(from, i)
        const dates = checkinDates.filter(d => d.startsWith(month))
        const books = new Set(
          dates.map(d => bibleBookOf(rangeByDate.get(d))).filter((b): b is string => !!b),
        )
        return {
          month,
          checkins: dates.length,
          reflections: allReflections.filter(r => r.note_date.startsWith(month)).length,
          books_read: [...books],
        }
      })

      const picked = sampleEvenly(allReflections, MAX_REFLECTIONS)
      return jsonResult({
        display_name: profile.data?.display_name ?? null,
        period: { from, to },
        totals: { checkins: checkinDates.length, reflections: allReflections.length },
        months,
        ...(picked.length < allReflections.length
          ? { notice: `心得共 ${allReflections.length} 篇，以下平均挑出 ${picked.length} 篇。` }
          : {}),
        reflections: picked.map(r => ({
          date: r.note_date,
          bible_range: r.bible_range,
          content: r.content.length > MAX_CONTENT ? r.content.slice(0, MAX_CONTENT) + '…' : r.content,
          ...(r.is_anonymous ? { posted_anonymously: true } : {}),
        })),
        badges_earned: ((badges.data ?? []) as { earned_at: string; badges: { name_zh: string } | null }[])
          .map(b => ({ name: b.badges?.name_zh ?? '', earned_on: b.earned_at.split('T')[0] })),
        app_url: appUrl('/profile'),
      })
    }),
  )
}

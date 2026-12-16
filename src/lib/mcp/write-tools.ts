// MCP 的寫入工具（步驟 5）：代使用者簽到、發表心得。
//
// 兩層把關：
//   1. 這裡先查 mcp_grants.scopes，沒勾就回一句說明與設定頁連結
//   2. 資料庫的 fn_guard_oauth_requests（migration 032）每個請求再查一次，這層才是真正的限制
// 寫入一律呼叫跟網頁版相同的資料庫函式（fn_checkin、fn_submit_reflection），點數、連續天數、徽章算法一致。
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { fetchMarkdown } from '@/lib/github/api'
import { todayString } from '@/lib/utils'
import { getNoteAccess, extractPassageRange } from '@/lib/queries/notes'
import { appUrl } from '@/lib/mcp/links'
import { jsonResult, runTool, textResult } from '@/lib/mcp/guard'
import { getGrantedScopes, type McpScope } from '@/lib/mcp/scopes'

const dateParam = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式要是 YYYY-MM-DD')

const SCOPE_NAME: Record<McpScope, string> = { checkin: '代你簽到', reflect: '代你發表心得' }

function scopeMissing(scope: McpScope) {
  return textResult(
    `使用者沒有允許這個 AI 連線${SCOPE_NAME[scope]}。` +
    `請告訴使用者：可以到 App 的「設定 → 已連結的 AI 應用」打開這一項，不必重新連線；或直接在 App 裡操作。\n` +
    `設定頁：${appUrl('/settings')}\n` +
    `App：${appUrl(scope === 'checkin' ? '/checkin' : '/notes')}`,
    true,
  )
}

// 台灣時間的日期差（天）
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

// fn_checkin、fn_submit_reflection 回傳的是徽章 id，換成名稱給 AI 講
async function badgeNames(supabase: SupabaseClient<Database>, ids: unknown): Promise<string[]> {
  if (!Array.isArray(ids) || ids.length === 0) return []
  const { data } = await supabase.from('badges').select('id, name_zh').in('id', ids as string[])
  return (data ?? []).map(b => b.name_zh)
}

// 資料庫擋下時的訊息（使用者在對話途中剛好關掉權限，或總開關關閉）
function blockedByDatabase(message: string, scope: McpScope) {
  if (message.includes('oauth_scope_missing') || message.includes('oauth_client_read_only')) return scopeMissing(scope)
  if (message.includes('mcp_disabled')) return textResult('讀經 App 暫時關閉了 AI 連線功能，請直接打開 App 操作。', true)
  return null
}

const writeHints = { readOnlyHint: false, openWorldHint: false } as const

export function registerWriteTools(server: McpServer) {
  // ── 簽到 ───────────────────────────────────────────────────────
  server.registerTool(
    'check_in',
    {
      title: '讀經簽到',
      description:
        '用使用者的帳號完成讀經簽到，會得到點數並更新連續天數。只在使用者明確要求簽到時呼叫（例如「幫我簽到」「我讀完了，簽到」）。' +
        '可補簽 3 天內：今天 10 分、晚 1 天 7 分、2 天 5 分、3 天 3 分，補簽不算連續天數。' +
        '日期一律用台灣時間，不填就是今天。使用者需要在授權時或 App 設定頁允許「代我簽到」。',
      inputSchema: z.object({
        date: dateParam.optional().describe('要簽到的讀經日期，格式 YYYY-MM-DD，不填就是今天。只能是今天或 3 天內'),
      }),
      annotations: { ...writeHints, destructiveHint: false, idempotentHint: true },
    },
    async ({ date }, ctx) => runTool('check_in', ctx, async ({ userId, clientId, supabase }) => {
      if (!(await getGrantedScopes(supabase, userId, clientId)).includes('checkin')) return scopeMissing('checkin')

      const today = todayString()
      const noteDate = date ?? today
      const late = daysBetween(noteDate, today)
      if (late < 0) return textResult('不能幫未來的日期簽到。', true)
      if (late > 3) return textResult('只能補簽 3 天內的紀錄。', true)

      const { data, error } = await supabase.rpc('fn_checkin', { p_note_date: noteDate })
      if (error) {
        const blocked = blockedByDatabase(error.message, 'checkin')
        if (blocked) return blocked
        if (error.message.includes('invalid_date')) return textResult('只能補簽 3 天內的紀錄。', true)
        if (error.code === '23505' || error.message.includes('unique') || error.message.includes('duplicate')) {
          return textResult(`${noteDate} 已經簽到過了，不必再簽。`, true)
        }
        throw error
      }

      const result = (data ?? {}) as { points_earned?: number; streak_current?: number; badges_unlocked?: unknown }
      return jsonResult({
        checked_in: true,
        date: noteDate,
        is_retro: late > 0,
        points_earned: result.points_earned ?? 0,
        streak_current: result.streak_current ?? null,
        new_badges: await badgeNames(supabase, result.badges_unlocked),
        app_url: appUrl('/checkin'),
      })
    }),
  )

  // ── 發表或修改心得 ─────────────────────────────────────────────
  server.registerTool(
    'submit_reflection',
    {
      title: '發表讀經心得',
      description:
        '用使用者的帳號發表某一天的讀經心得，會公開到 App 的社群（可選匿名）。第一次發表某天的心得得 5 分。' +
        '一定要先把「日期、是否匿名、完整心得內容」給使用者看，得到明確同意後才呼叫；送出的內容必須是使用者確認過的版本，不可自行改寫或代寫後直接送出。' +
        '每人每天一篇：那天已經有心得時，第一次呼叫會回傳原本的內容，請給使用者看並確認要覆蓋，再以 replace_existing: true 呼叫。' +
        '使用者需要在授權時或 App 設定頁允許「代我發表心得」。',
      inputSchema: z.object({
        content: z.string().trim().min(1, '心得不能是空的').max(1000, '心得最多 1000 字').describe('心得內容，1 到 1000 字，使用者確認過的完整文字'),
        date: dateParam.optional().describe('心得對應的讀經日期，格式 YYYY-MM-DD，不填就是今天（台灣時間）'),
        anonymous: z.boolean().optional().describe('是否匿名發表，預設 false。使用者沒說時要先問'),
        replace_existing: z.boolean().optional().describe('那天已經有心得時，使用者確認要覆蓋才填 true'),
      }),
      annotations: { ...writeHints, destructiveHint: true, idempotentHint: false },
    },
    async ({ content, date, anonymous = false, replace_existing = false }, ctx) =>
      runTool('submit_reflection', ctx, async ({ userId, clientId, supabase }) => {
        if (!(await getGrantedScopes(supabase, userId, clientId)).includes('reflect')) return scopeMissing('reflect')

        const today = todayString()
        const noteDate = date ?? today
        if (noteDate > today) return textResult('不能為未來的日期寫心得。', true)

        // 跟網頁版一樣：心得寫在看得到的筆記底下
        const [access, md] = await Promise.all([getNoteAccess(supabase, userId, noteDate), fetchMarkdown(noteDate, 'zh')])
        if (!md || !access.canSee(noteDate)) {
          return textResult(`${noteDate} 沒有可閱讀的讀經筆記，不能寫心得。可以用 list_note_dates 查有筆記的日期。`, true)
        }

        const { data: existing } = await supabase
          .from('reflections')
          .select('content, is_anonymous')
          .eq('user_id', userId)
          .eq('note_date', noteDate)
          .maybeSingle()
        if (existing && !replace_existing) {
          return jsonResult({
            submitted: false,
            reason: `${noteDate} 已經有心得了。請把原本的內容給使用者看，確認要覆蓋後再以 replace_existing: true 呼叫。`,
            existing: { content: existing.content, anonymous: existing.is_anonymous },
          })
        }

        const { data, error } = await supabase.rpc('fn_submit_reflection', {
          p_note_date: noteDate,
          p_content: content,
          p_anonymous: anonymous,
          p_bible_range: extractPassageRange(md, 'zh'),
        })
        if (error) {
          const blocked = blockedByDatabase(error.message, 'reflect')
          if (blocked) return blocked
          throw error
        }

        const result = (data ?? {}) as { points_earned?: number; badges_unlocked?: unknown }
        return jsonResult({
          submitted: true,
          updated_existing: !!existing,
          date: noteDate,
          anonymous,
          points_earned: result.points_earned ?? 0,
          new_badges: await badgeNames(supabase, result.badges_unlocked),
          app_url: appUrl(`/community?scrollTo=${noteDate}`),
        })
      }),
  )
}

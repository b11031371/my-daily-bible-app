// MCP prompts：使用者在 Claude 等用戶端的選單裡點一下就能開始的「劇本」。
// 回傳的文字會當成使用者的第一句話送給 AI，AI 照著劇本帶使用者走。
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import { fetchMarkdown } from '@/lib/github/api'
import { todayString } from '@/lib/utils'
import { getNoteAccess } from '@/lib/queries/notes'
import { appUrl } from '@/lib/mcp/links'
import { runPrompt } from '@/lib/mcp/guard'

// 筆記結尾的「參考來源」對出題沒有幫助，拿掉以節省篇幅
function withoutReferences(md: string): string {
  return md.split(/\n(?=## (?:參考來源|References))/)[0].trim()
}

// 「考考我」的劇本內容。抽成獨立函式，scripts/mcp-eval.mts 才能拿來測試
export function buildQuizPrompt(noteDate: string, md: string, lang: 'zh' | 'en'): string {
  const checkinUrl = appUrl('/checkin')
  if (lang === 'en') {
    return `Quiz me on today's Bible reading! Here is the reading note for ${noteDate}:

<note>
${withoutReferences(md)}
</note>

How to run the quiz:
- 3 questions, based only on the passage and note above. Mix them: one about what the passage says, one about its meaning, and one open question about how it applies to my life (no wrong answer for that one).
- Ask ONE question at a time and wait for my answer. Don't reveal answers in advance.
- For multiple choice, give options A–C.
- After each answer, tell me if I got it right in a friendly way, and explain in 1–2 sentences with the verse number.
- At the end, give my score and one sentence of encouragement, then remind me I can check in here: ${checkinUrl}
- Keep it light and fun — I'm probably a teenager. Use a few emoji at most.

Start with a one-line intro and question 1.`
  }

  return `考考我今天讀的經文！下面是 ${noteDate} 的讀經筆記：

<note>
${withoutReferences(md)}
</note>

測驗方式：
- 共 3 題，只根據上面的經文和筆記出題。題型混合：一題問經文說了什麼、一題問意思、一題是開放題，問這段經文跟我生活的關係（開放題沒有標準答案）。
- 一次只問一題，等我回答完再問下一題。不要先透露答案。
- 選擇題給 A、B、C 三個選項。
- 每題答完，用輕鬆的語氣告訴我對不對，再用一兩句話解釋，並註明是第幾節。
- 三題結束後告訴我得了幾分，給我一句鼓勵，再提醒我可以到這裡簽到：${checkinUrl}
- 語氣輕鬆有趣，我可能是青少年。表情符號最多用幾個就好。
- 用繁體中文。
- 如果我用英文回答，就改用英文繼續。

先用一句話開場，然後問第 1 題。`
}

export function registerPrompts(server: McpServer) {
  // ── 考考我 ───────────────────────────────────────────────────
  server.registerPrompt(
    'quiz_me',
    {
      title: '考考我',
      description: '依今天（或指定日期）的讀經筆記出 3 題，用聊天的方式一題一題問我，答完會解釋。',
      argsSchema: z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
          .describe('筆記日期 YYYY-MM-DD，不填就是今天'),
        lang: z.enum(['zh', 'en']).optional().describe('zh = 中文，en = 英文，預設中文'),
      }),
    },
    async ({ date, lang = 'zh' }, ctx) => runPrompt('quiz_me', ctx, async ({ userId, supabase }) => {
      const noteDate = date ?? todayString()
      const [access, md] = await Promise.all([
        getNoteAccess(supabase, userId, noteDate),
        fetchMarkdown(noteDate, lang).then(m => m ?? (lang === 'en' ? fetchMarkdown(noteDate, 'zh') : null)),
      ])

      if (!md || !access.canSee(noteDate)) {
        return lang === 'en'
          ? `I wanted a quiz on the ${noteDate} Bible reading, but the reading app says that note isn't available yet. ` +
            'Please tell me briefly, and suggest I try again later or pick an earlier date (you can use list_note_dates).'
          : `我想做 ${noteDate} 的讀經小測驗，但讀經 App 說這天的筆記還沒有上傳。` +
            '請用一句話告訴我，並建議我晚點再來，或改選之前的日期（可以用 list_note_dates 查）。'
      }

      return buildQuizPrompt(noteDate, md, lang)
    }),
  )
}

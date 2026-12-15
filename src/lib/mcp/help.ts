// 使用說明：讓使用者知道這個連線能做什麼。
// MCP 沒有「連上就自動發歡迎訊息」的機制，所以用兩個入口：
//   - get_started 工具：server instructions 請 AI 在第一次使用、或使用者問「你能做什麼」時呼叫
//   - getting_started prompt：Claude 等用戶端的選單上點一下就看得到
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import { catalogText } from '@/lib/mcp/catalog'
import { appUrl } from '@/lib/mcp/links'
import { runPrompt, runTool, textResult } from '@/lib/mcp/guard'

const langParam = z.enum(['zh', 'en']).optional().describe('zh = 中文，en = 英文。依使用者的語言填，預設 zh')

function guideFor(lang: 'zh' | 'en', name: string | null): string {
  const hello = lang === 'en'
    ? `${name ? `Hi ${name}! ` : ''}You're connected to Sproutiv Daily Bible. Here's what you can ask:`
    : `${name ? `嗨，${name}！` : ''}你已經連上 Sproutiv 每日讀經，可以這樣問：`
  return `${hello}\n\n${catalogText(lang)}\n\n${lang === 'en' ? 'Open the app' : '打開 App'}：${appUrl('/notes')}`
}

export function registerHelp(server: McpServer) {
  server.registerTool(
    'get_started',
    {
      title: '使用說明',
      description:
        '列出這個讀經連線能做什麼，以及每項功能可以怎麼問。' +
        '使用者說剛連上，或問「你能做什麼」「怎麼用」「有什麼功能」時呼叫。使用者問的是具體問題時不要呼叫，直接用對應的工具。' +
        '拿到後請把清單原樣整理給使用者看（保留例句），不要只挑幾項。',
      inputSchema: z.object({ lang: langParam }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ lang = 'zh' }, ctx) => runTool('get_started', ctx, async ({ userId, supabase }) => {
      const { data } = await supabase.from('profiles').select('display_name').eq('id', userId).single()
      return textResult(guideFor(lang, data?.display_name ?? null))
    }),
  )

  server.registerPrompt(
    'getting_started',
    {
      title: '使用說明',
      description: '看看這個讀經連線能做什麼、可以怎麼問。',
      argsSchema: z.object({ lang: langParam }),
    },
    async ({ lang = 'zh' }, ctx) => runPrompt('getting_started', ctx, async ({ userId, supabase }) => {
      const { data } = await supabase.from('profiles').select('display_name').eq('id', userId).single()
      const guide = guideFor(lang, data?.display_name ?? null)
      return lang === 'en'
        ? `What can I do with this Bible reading connection? Here is the app's guide:\n\n<guide>\n${guide}\n</guide>\n\nShow me this guide in a friendly, easy-to-scan way, keeping every example. Then ask which one I'd like to try.`
        : `這個讀經連線可以做什麼？以下是 App 提供的說明：\n\n<guide>\n${guide}\n</guide>\n\n請用親切、好讀的方式把這份說明整理給我看，每個例句都要保留，用繁體中文。最後問我想先試哪一個。`
    }),
  )
}

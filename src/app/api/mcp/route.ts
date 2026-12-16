// ─────────────────────────────────────────────────────────────
// MCP server 的入口
//
// Next.js 的規則：檔案放在 src/app/api/mcp/route.ts，
// 就會自動變成網址 /api/mcp。AI 用戶端連的就是這個網址。
//
// 流程：請求進來 → withMcpAuth 先驗 token → 通過才會執行工具
// ─────────────────────────────────────────────────────────────

// import：引入別人寫好的程式，類似 Python 的 from ... import ...
// createMcpHandler 處理 MCP 的通訊格式；withMcpAuth 在外面包一層登入檢查
import { createMcpHandler, withMcpAuth } from 'mcp-handler'
// '@/' 代表 src/ 資料夾
import { verifyToken } from '@/lib/mcp/auth'
import { runTool, textResult } from '@/lib/mcp/guard'
import { registerReadTools } from '@/lib/mcp/tools'
import { registerWriteTools } from '@/lib/mcp/write-tools'
import { registerJourneyTool } from '@/lib/mcp/journey'
import { registerPrompts } from '@/lib/mcp/prompts'
import { INSTRUCTIONS } from '@/lib/mcp/instructions'
import { registerHelp } from '@/lib/mcp/help'

// createMcpHandler(A, B) 收兩個參數：
//   A = 一個函式，在裡面註冊所有工具
//   B = 設定值（在最下面）
const handler = createMcpHandler((server) => {
  // 註冊一個工具。參數 1 是名稱，參數 2 是說明，參數 3 是實際執行的函式
  server.registerTool(
    'whoami',
    {
      title: '目前登入者',
      description: '查詢目前連接的是哪一位讀經 App 使用者。',
      annotations: { readOnlyHint: true },
    },
    // runTool 會先檢查登入、速率限制與總開關，再執行裡面的函式
    async (ctx) => runTool('whoami', ctx, async ({ userId, supabase }) => {
      // 只查自己的顯示名稱。不回傳 user_id 這類內部欄位
      const { data, error } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('id', userId)
        .single()

      if (error) return textResult('讀取個人資料失敗', true)
      return textResult(`目前登入：${data.display_name}`)
    }),
  )

  // 其他唯讀工具（今日讀經、筆記、進度、心得）寫在 src/lib/mcp/tools.ts
  registerReadTools(server)
  // 寫入工具（簽到、發表心得），使用者要另外勾選同意，寫在 src/lib/mcp/write-tools.ts
  registerWriteTools(server)
  // 「我的屬靈旅程」：一次給 AI 一段期間的所有心得，讓它找主題與成長
  registerJourneyTool(server)
  // 選單上的劇本，例如「考考我」
  registerPrompts(server)
  // 使用說明：get_started 工具與選單上的「使用說明」
  registerHelp(server)
}, {
  // 參數 B：AI 用戶端用這個名稱和版本辨識 server
  serverInfo: { name: 'my-daily-bible-app', version: '0.4.0' },
  instructions: INSTRUCTIONS,
})

// required: true = 沒帶有效 token 一律回 401
const authHandler = withMcpAuth(handler, verifyToken, { required: true })

// export：Next.js 看到名為 GET、POST 的匯出，就用它們處理對應的 HTTP 請求
export { authHandler as GET, authHandler as POST }

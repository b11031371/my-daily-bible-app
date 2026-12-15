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
import { createUserClient, verifyToken } from '@/lib/mcp/auth'

// createMcpHandler(A, B) 收兩個參數：
//   A = 一個函式，在裡面註冊所有工具
//   B = 設定值（在最下面）
const handler = createMcpHandler((server) => {
  // 註冊一個工具。要加第二個工具，就再寫一次 server.registerTool(...)
  server.registerTool(
    // 參數 1：工具名稱，AI 用這個名稱呼叫
    'whoami',

    // 參數 2：工具說明。AI 靠 description 決定什麼時候呼叫
    {
      title: '目前登入者',
      description: '查詢目前連接的是哪一位讀經 App 使用者。',
      annotations: { readOnlyHint: true },
    },

    // 參數 3：實際執行的函式。ctx 裡有 withMcpAuth 驗證過的登入資訊
    //   async / await：等資料庫回應再往下執行
    async (ctx) => {
      // ?. 的意思是「前面是空的就不繼續取」，避免出錯
      const auth = ctx.http?.authInfo
      if (!auth) {
        return { content: [{ type: 'text', text: '尚未登入' }], isError: true }
      }

      // 只查自己的顯示名稱。不回傳 user_id 這類內部欄位
      const { data, error } = await createUserClient(auth.token)
        .from('profiles')
        .select('display_name')
        .eq('id', auth.extra?.userId as string)
        .single()

      if (error) {
        return { content: [{ type: 'text', text: '讀取個人資料失敗' }], isError: true }
      }
      return { content: [{ type: 'text', text: `目前登入：${data.display_name}` }] }
    },
  )
}, {
  // 參數 B：AI 用戶端用這個名稱和版本辨識 server
  serverInfo: { name: 'my-daily-bible-app', version: '0.1.0' },
})

// required: true = 沒帶有效 token 一律回 401
const authHandler = withMcpAuth(handler, verifyToken, { required: true })

// export：Next.js 看到名為 GET、POST 的匯出，就用它們處理對應的 HTTP 請求
export { authHandler as GET, authHandler as POST }

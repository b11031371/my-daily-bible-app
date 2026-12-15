// ─────────────────────────────────────────────────────────────
// MCP server 的入口
//
// Next.js 的規則：檔案放在 src/app/api/mcp/route.ts，
// 就會自動變成網址 /api/mcp。AI 用戶端連的就是這個網址。
//
// 目前只有一個 ping 工具，用來確認連線能通。
// 還沒有登入驗證，所以不碰資料庫，也不要加任何讀寫使用者資料的工具。
// ─────────────────────────────────────────────────────────────

// import：引入別人寫好的程式，類似 Python 的 from ... import ...
// createMcpHandler 幫我們處理 MCP 的通訊格式，我們只要寫工具本身
import { createMcpHandler } from 'mcp-handler'
// zod：用來描述「資料應該長什麼樣子」，並在執行時檢查
import { z } from 'zod'

// const：宣告一個之後不會重新指定的變數
// createMcpHandler(A, B) 收兩個參數：
//   A = 一個函式，在裡面註冊所有工具
//   B = 設定值（在最下面）
// (server) => { ... } 是「箭頭函式」，也就是沒有名字的函式，server 是它的參數
const handler = createMcpHandler((server) => {
  // 註冊一個工具。要加第二個工具，就再寫一次 server.registerTool(...)
  // 它收三個參數：工具名稱、工具說明、真正執行的函式
  server.registerTool(
    // 參數 1：工具名稱，AI 用這個名稱呼叫
    'ping',

    // 參數 2：工具說明。{ 名稱: 值 } 是「物件」，類似 Python 的 dict
    {
      // 給人看的標題
      title: 'Ping',
      // AI 靠這段說明決定什麼時候呼叫這個工具，所以要寫清楚
      description: '確認讀經 App 的 MCP 連線是否正常。',
      // 工具可以接收的輸入。AI 傳錯型別時，會在進到參數 3 的函式前被擋掉
      inputSchema: z.object({
        // message 必須是字串、最多 200 字、可以不傳（optional）
        message: z.string().max(200).optional().describe('要原樣回傳的文字'),
      }),
      // 告訴 AI 用戶端：這個工具只讀資料，不會改任何東西
      annotations: { readOnlyHint: true },
    },

    // 參數 3：AI 呼叫工具時實際執行的函式
    //   async：這個函式可以等待耗時的工作（例如之後查資料庫時用 await）
    //   ({ message }) ：從輸入物件裡直接取出 message
    async ({ message }) => ({
      // 回傳格式是 MCP 規定的：content 是一個陣列，這裡放一段文字
      // 條件 ? A : B  →  條件成立用 A，否則用 B
      // `pong：${message}` 是樣板字串，${} 裡的變數會被代入
      content: [{ type: 'text', text: message ? `pong：${message}` : 'pong' }],
    }),
  )
}, {
  // 參數 B：AI 用戶端用這個名稱和版本辨識 server
  serverInfo: { name: 'my-daily-bible-app', version: '0.1.0' },
})

// export：讓外部可以使用。
// Next.js 看到名為 GET、POST 的匯出，就用它們處理對應的 HTTP 請求。
// 這裡兩種請求都交給同一個 handler。
export { handler as GET, handler as POST }

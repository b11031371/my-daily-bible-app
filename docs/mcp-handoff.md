# MCP 開發交接摘要

更新日期:2026-12-15
用途:換新對話或換工具(例如 Claude Desktop)時,貼這份給 AI,就能接續做。
詳細規劃見 `docs/mcp-implementation-plan.md`(開頭的「0. 實作修訂」是最新的修正,優先於後面的內容)。

> 這個 repo 是公開的。這份文件不要寫入金鑰、token、個人資料或資料庫專案代號。

## 專案

每日讀經社群 App:Next.js 16(App Router,使用 `src/proxy.ts`,不是 middleware)、Supabase、Vercel。
目標:讓使用者在 Claude、ChatGPT 等 AI 裡,查今日經文、讀自己的心得,之後再支援簽到和寫心得。

注意:Next 16 的 API 與舊版不同。寫程式前先讀 `node_modules/next/dist/docs/`(見 `AGENTS.md`)。

## 目前進度

| 步驟 | 內容 | 狀態 |
| --- | --- | --- |
| 0、1 | 環境、最小 MCP server | 完成 |
| 2 | 心得讀取權限(028、029、030) | 完成,已上線 |
| 3 | OAuth 登入授權(031) | 完成,已上線,`whoami` 實測成功 |
| 4 | 唯讀工具 | **下一步,尚未開始** |
| 5 | 寫入工具、勾選同意、設定頁 | 未開始 |

已合併的 PR:#16(步驟 2)、#17(步驟 3)。

## MCP server 現況

- 網址:`https://my-daily-bible-app.vercel.app/api/mcp`(無狀態 Streamable HTTP)
- 套件:`mcp-handler`、`@modelcontextprotocol/server`、`zod`
- 目前只有一個工具 `whoami`:回傳「目前登入:顯示名稱」,不回 user_id。
- 所有請求都要帶 token,否則回 401。
- 授權:Supabase OAuth 2.1 Server(beta)。流程是 AI 用戶端 → Supabase → 本站 `/oauth/consent`(登入並按「允許」)→ 拿到 token。
- 已用手機 Claude 與 Claude Code 實測連線成功。

## 重要檔案

| 檔案 | 用途 |
| --- | --- |
| `src/app/api/mcp/route.ts` | MCP server 入口與工具定義(含給初學者的中文註解) |
| `src/lib/mcp/auth.ts` | `verifyToken`(驗證 token)、`createUserClient`(用使用者 token 查資料,絕不用 service role) |
| `src/app/.well-known/oauth-protected-resource/route.ts` | 告訴用戶端該去哪裡授權 |
| `src/app/oauth/consent/page.tsx`、`actions.ts` | 同意頁與允許/拒絕的 server action |
| `src/proxy.ts` | 拒絕用 cookie 夾帶 OAuth token 的請求(`/api/mcp` 除外) |
| `supabase/migrations/028`~`031` | 見下方 |

## 資料庫(Supabase,SQL 由使用者手動執行)

- `028`:`profiles` 只能改指定欄位,不能自己改 `role`、點數。
- `029`:`reflection_feed` view(別人的匿名心得 `user_id` 為 NULL)、`fn_reflection_points`。
- `030`:心得、個人檔案、簽到、按讚、留言改為**登入才能讀**。
- `031`:`mcp_grants` 表、`app_settings.mcp_enabled` 開關、`fn_guard_oauth_requests`。

還原 031:
```sql
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
```

## 關鍵設計決策(不要違反)

1. **限制必須做在資料庫,不能只靠 `/api/mcp`。** OAuth token 其實是一般的 Supabase token(多一個 `client_id`),配公開的 anon key 就能直接打 Supabase API。所以用 PostgREST 的 `db_pre_request` 函式 `fn_guard_oauth_requests`:帶 `client_id` 的 token 目前只能 GET/HEAD(外加 `fn_reflection_points`),其餘回 `oauth_client_read_only`。步驟 5 要開放寫入時,在這個函式裡依 `mcp_grants.scopes` 放行。
2. **工具查資料一律用使用者自己的 token**(`createUserClient`),讓 RLS 生效。不要在 MCP 路徑用 service role。
3. **工具回傳不得包含 `user_id`**,也不要回傳不必要的欄位。匿名心得不可洩漏作者。
4. **登入才能讀心得,但登入後可看所有人的。** MCP 要提供條件查詢:自己的心得、某卷書、月份、關鍵字。
5. `app_settings.mcp_enabled = 'false'` 是緊急關閉開關,步驟 4 要在工具入口檢查它。
6. Supabase 的 SQL 和後台設定一律由使用者手動操作;AI 只寫 SQL 檔和程式。commit、push、合併前要先問使用者。

## 已實測的安全結果

用 OAuth token 直接打 Supabase:讀取成功;PATCH `profiles`、POST `mcp_grants`、呼叫 `fn_checkin` 都回 403 `oauth_client_read_only`;`PUT /auth/v1/user` 被 Supabase 拒絕(OAuth token 不能改密碼、email)。

## 下一步:步驟 4(唯讀工具)

要做的工具:`get_today`、`get_note`、`list_note_dates`、`get_my_progress`、`get_my_reflections`、`search_reflections`。

要求:
- 每個工具寫清楚中文標題與說明(AI 靠說明決定何時呼叫);加上 server instructions,說明這是什麼服務。
- 回傳內容附 `app_url` 連結回網站。
- 加速率限制、基本記錄,並檢查 `mcp_enabled` 開關。
- 重用 `fetchMarkdown`、`fetchAvailableDates`(`src/lib/github/api.ts`)與 `executeSearchReflections` 的查詢邏輯(必要時抽到 `src/lib/queries/`)。
- 心得查詢走 `reflection_feed`,不回 `user_id`。
- 完成後以 Claude Code 或手機 Claude 實測,並確認輸出沒有 `user_id`。

之後是步驟 5:`check_in`、`submit_reflection`、同意勾選寫入 `mcp_grants.scopes`、設定頁「已連結的 AI 應用」(含「可以這樣問」的範例)。

## 本機測試

- `npm run dev`。如果 3000 被佔用會改用 3001。
- 本機沒有 VAPID 金鑰時,`npm run build` 會在 `/api/notify` 失敗,這不是程式錯誤。驗證建置時可臨時設一組假的環境變數。
- MCP Inspector 連正式站會因 401 逾時,改用 `claude mcp add --transport http my-bible <網址>` 再於 `/mcp` 授權比較順利。
- 完整授權流程只能在正式站測,因為 Supabase 授權完會導回 Site URL 的 `/oauth/consent`。

## 其他待辦(與 MCP 無直接關係)

- 確認 Vercel 的 Supabase 金鑰是否仍為舊版(`eyJ` 開頭),2026 年底前換成 `sb_publishable_` / `sb_secret_`。
- 評估升級 Next.js(`npm audit` 有回報)。
- OAuth token 的 `aud` 目前沒有綁定 MCP 網址;步驟 5 開放寫入前要再評估。

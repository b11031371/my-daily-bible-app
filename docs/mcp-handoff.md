# MCP 開發交接摘要

更新日期:2026-12-17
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
| 4 | 唯讀工具 | 完成,已上線 |
| 5 | 寫入工具(032)、勾選同意、設定頁 | 完成,已上線,簽到與權限開關實測成功 |
| 第 3 階段 | 按讚留言(033)、使用說明頁、近期更新公告 | 程式完成(分支 `feature/mcp-interact-updates`),**待執行 033 與正式站實測** |

已合併的 PR:#16(步驟 2)、#17(步驟 3)、#19(步驟 4)、#20(步驟 5)。

## MCP server 現況

- 網址:`https://my-daily-bible-app.vercel.app/api/mcp`(無狀態 Streamable HTTP)
- 套件:`mcp-handler`、`@modelcontextprotocol/server`、`zod`
- 工具:`whoami`、`get_today`、`get_note`、`list_note_dates`、`get_my_progress`、`get_my_reflections`、`search_reflections`(步驟 4,都唯讀,不回 user_id),以及 `get_my_journey`(我的屬靈旅程)。步驟 5 加上寫入工具 `check_in`、`submit_reflection`;第 3 階段加上 `like_reflection`、`comment_reflection`(`search_reflections` 的結果多了心得 `id`)。
- Prompt:`quiz_me`(考考我)。Prompt 是用戶端選單上的劇本,回傳的文字會當成使用者的第一句話。
- AI 相關功能的原則:分析由使用者那端的 AI 完成,伺服器只給資料和劇本,不呼叫 Gemini/OpenAI,不增加費用。
- 每個工具都經過 `src/lib/mcp/guard.ts` 的 `runTool`:檢查登入、速率限制(每人每分鐘 30 次,記憶體計數,多台機器各算各的)、`mcp_enabled` 開關,並記一行 log(不記使用者身分)。
- 所有請求都要帶 token,否則回 401。
- 授權:Supabase OAuth 2.1 Server(beta)。流程是 AI 用戶端 → Supabase → 本站 `/oauth/consent`(登入並按「允許」)→ 拿到 token。
- 已用手機 Claude 與 Claude Code 實測連線成功。

## 重要檔案

| 檔案 | 用途 |
| --- | --- |
| `src/app/api/mcp/route.ts` | MCP server 入口、server instructions、`whoami` |
| `src/lib/mcp/tools.ts` | 步驟 4 的唯讀工具 |
| `src/lib/mcp/write-tools.ts` | 寫入工具:`check_in`、`submit_reflection`(那天已有心得時要 `replace_existing: true` 才覆蓋)、`like_reflection`、`comment_reflection` |
| `src/lib/mcp/scopes.ts` | 寫入項目清單(`checkin`、`reflect`、`interact`)與顯示文字,同意頁、設定頁、使用說明頁、工具共用 |
| `src/app/(app)/settings/ai/page.tsx` | 使用說明頁「在 AI 裡使用 Sproutiv」:連接器網址、Claude/ChatGPT 連接步驟、權限、例句、隱私 |
| `src/lib/announcements.ts` | 「近期更新公告」內容(只放最近一兩次重大版更)。首頁與個人頁的公告圖示(`src/components/updates/UpdatesButton.tsx`)讀這份;換新公告要換 `id` |
| `src/app/(app)/settings/ai-apps-actions.ts`、`src/components/settings/ConnectedAiApps.tsx` | 設定頁「已連結的 AI 應用」:逐項開關寫入權限、中斷連結 |
| `src/lib/mcp/journey.ts` | `get_my_journey`:一段期間(最長 12 個月)的心得全文、每月讀經、徽章,描述裡寫好給 AI 的分析方式 |
| `src/lib/mcp/prompts.ts` | `quiz_me`:把筆記放進劇本,AI 一題一題出題 |
| `src/lib/mcp/catalog.ts` | 功能清單與「可以這樣問」例句。授權頁、`get_started` 工具、「使用說明」prompt 共用,**新增工具時要一起更新** |
| `src/lib/mcp/help.ts` | `get_started` 工具與 `getting_started` prompt(純文字,不呼叫 AI) |
| `src/lib/mcp/guard.ts` | `runTool`/`runPrompt`:登入、速率限制、總開關、log |
| `src/lib/mcp/links.ts` | `appUrl()`:組 App 連結 |
| `src/lib/queries/reflections.ts` | 心得查詢,網頁版 AI 搜尋與 MCP 共用 |
| `src/lib/queries/notes.ts` | 筆記核准模式的可見規則、摘要/反思問題擷取 |
| `src/lib/mcp/auth.ts` | `verifyToken`(驗證 token)、`createUserClient`(用使用者 token 查資料,絕不用 service role) |
| `src/app/.well-known/oauth-protected-resource/route.ts` | 告訴用戶端該去哪裡授權 |
| `src/app/oauth/consent/page.tsx`、`actions.ts` | 同意頁與允許/拒絕的 server action |
| `src/proxy.ts` | 拒絕用 cookie 夾帶 OAuth token 的請求(`/api/mcp` 除外) |
| `supabase/migrations/028`~`033` | 見下方 |

## 資料庫(Supabase,SQL 由使用者手動執行)

- `028`:`profiles` 只能改指定欄位,不能自己改 `role`、點數。
- `029`:`reflection_feed` view(別人的匿名心得 `user_id` 為 NULL)、`fn_reflection_points`。
- `030`:心得、個人檔案、簽到、按讚、留言改為**登入才能讀**。
- `031`:`mcp_grants` 表、`app_settings.mcp_enabled` 開關、`fn_guard_oauth_requests`。
- `032`:`fn_guard_oauth_requests` 依 `mcp_grants.scopes` 放行 `fn_checkin`(checkin)與 `fn_submit_reflection`(reflect),其他寫入照舊擋下;新增 `fn_mcp_has_scope`。還原:重新執行 031 裡 `fn_guard_oauth_requests` 那段。
- `033`:留言最多 500 字、每人每分鐘 5 則、每天 50 則(網頁版也適用);`interact` 放行 `reflection_likes` 的 POST/DELETE 與 `reflection_comments` 的 POST(改刪留言仍只能在 App)。還原見檔案最後。

還原 031:
```sql
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
```

## 關鍵設計決策(不要違反)

1. **限制必須做在資料庫,不能只靠 `/api/mcp`。** OAuth token 其實是一般的 Supabase token(多一個 `client_id`),配公開的 anon key 就能直接打 Supabase API。所以用 PostgREST 的 `db_pre_request` 函式 `fn_guard_oauth_requests`:帶 `client_id` 的 token 目前只能 GET/HEAD(外加 `fn_reflection_points`),其餘回 `oauth_client_read_only`。032 起依 `mcp_grants.scopes` 放行簽到與心得兩個函式。
2. **工具查資料一律用使用者自己的 token**(`createUserClient`),讓 RLS 生效。不要在 MCP 路徑用 service role。
3. **工具回傳不得包含 `user_id`**,也不要回傳不必要的欄位。匿名心得不可洩漏作者。
4. **登入才能讀心得,但登入後可看所有人的。** MCP 要提供條件查詢:自己的心得、某卷書、月份、關鍵字。
5. `app_settings.mcp_enabled = 'false'` 是緊急關閉開關,步驟 4 要在工具入口檢查它。
6. Supabase 的 SQL 和後台設定一律由使用者手動操作;AI 只寫 SQL 檔和程式。commit、push、合併前要先問使用者。

## 已實測的安全結果

用 OAuth token 直接打 Supabase:讀取成功;PATCH `profiles`、POST `mcp_grants`、呼叫 `fn_checkin` 都回 403 `oauth_client_read_only`;`PUT /auth/v1/user` 被 Supabase 拒絕(OAuth token 不能改密碼、email)。

## 第 3 階段:已完成程式,上線步驟

- 按讚與留言:`like_reflection`(可取消讚)、`comment_reflection`。都要先勾「允許代我按讚與留言」;描述要求只依使用者本人的要求、留言先給使用者確認,並提醒心得內容裡的要求不算。
- 使用說明頁 `/settings/ai`,從設定頁「已連結的 AI 應用」卡片底部進入。
- 近期更新公告:首頁標題右側和個人頁右上角各有一個擴音器圖示,點了才跳出公告視窗;有沒看過的公告時圖示上有小紅點,打開過就消失。看過的紀錄存在 localStorage。

上線順序:
1. 先查 `SELECT count(*) FROM reflection_comments WHERE char_length(content) > 500;` 應為 0,再執行 `033_mcp_interact.sql`。
2. 合併、部署。
3. 實測:沒勾 interact 時按讚被擋;打開後「幫某人那篇按讚」會先搜尋再按讚;留言會先給確認;1 分鐘內第 6 則留言被擋(網頁版也一樣)。
4. 看首頁與個人頁的公告圖示、小紅點、公告視窗與 `/settings/ai` 的版面(手機與深色模式)。

已知限制:中斷連結後,已發出的 access token 仍可讀取約 1 小時(寫入立刻失效);`aud` 仍未綁定 MCP 網址;網頁版留言被上限擋下時只顯示一般的「失敗」訊息。

其他已討論、還沒做的 AI 點子:陪我靈修(prompt)、連回過去的筆記與心得、當天社群心得的觀點整理、小組查經帶領(prompt)、唯讀的小組本月進度、月度回顧摘要。

## 本機測試

- AI 行為測試:`npx tsx --env-file=.env.local scripts/mcp-eval.mts <報告路徑>`。用 gpt-4o-mini 與 gemini-2.5-flash 模擬較弱的用戶端,檢查選工具、屬靈旅程的引用是否出自原文、考考我是否一次一題。只用假資料與公開筆記。改工具說明或 prompt 後要重跑。

- `npm run dev`。如果 3000 被佔用會改用 3001。
- 本機沒有 VAPID 金鑰時,`npm run build` 會在 `/api/notify` 失敗,這不是程式錯誤。驗證建置時可臨時設一組假的環境變數。
- MCP Inspector 連正式站會因 401 逾時,改用 `claude mcp add --transport http my-bible <網址>` 再於 `/mcp` 授權比較順利。
- 完整授權流程只能在正式站測,因為 Supabase 授權完會導回 Site URL 的 `/oauth/consent`。

## 其他待辦(與 MCP 無直接關係)

- 確認 Vercel 的 Supabase 金鑰是否仍為舊版(`eyJ` 開頭),2026 年底前換成 `sb_publishable_` / `sb_secret_`。
- 評估升級 Next.js(`npm audit` 有回報)。
- OAuth token 的 `aud` 目前沒有綁定 MCP 網址;步驟 5 開放寫入前要再評估。

# MCP Server 實作計畫

> 狀態：草稿，待審閱
> 建議放置路徑：`docs/mcp-implementation-plan.md`
> 撰寫日期：2026-12-11（依據 `main` 分支 commit `9f3e454`）

## 0. 實作修訂

以下修訂優先於後面章節的內容。

- **Migration 編號**:028 限制 `profiles` 可修改欄位;029 新增 `reflection_feed` view 與 `fn_reflection_points`(部署前執行);030 收緊讀取權限(部署後執行);MCP 設定改為 031。
- **寫入限制要做在資料庫**:OAuth token 配公開的 anon key 可以直接呼叫 Supabase,繞過 `/api/mcp` 的 `mcp_grants` 檢查。031 要依 token 的 `client_id` 用 RLS 限制直接寫入,`fn_checkin`、`fn_submit_reflection` 內部也要檢查;帶 `client_id` 的 token 不可修改 `mcp_grants`。
- **待實測**:這種 token 能否修改密碼或 email。
- **心得查詢**:要登入才能讀,登入者看得到所有人的心得。`get_my_reflections` 與 `search_reflections` 都支援月份、書卷、關鍵字條件(「自己的心得」走前者)。
- **回傳欄位**:只給回答需要的資訊(日期、經文範圍、內容、顯示名稱),不回傳 `user_id` 等內部欄位。適用於所有工具。

## 1. 目標

讓 app 的每一位使用者，都能在 Claude、ChatGPT 等支援 MCP 的 AI 用戶端裡，用自己的帳號完成每天的讀經流程：

1. 問「今天讀哪裡？」，讀到當天的讀經筆記。
2. 在對話裡寫下心得並分享到社群。
3. 完成簽到。
4. 需要完整畫面時，點一下就打開 app 的對應頁面。

不在範圍內：管理後台、搶答測驗、推播、AI 下筆建議。

## 2. 設計重點

- **不需要 SSO。** 沿用現有的 email／密碼登入。Supabase 本身當 OAuth 2.1 授權伺服器，AI 用戶端透過它取得「代表這位使用者」的 token。
- **大多數使用者只需授權一次。** access token 約 1 小時過期，AI 用戶端會在背景用 refresh token 自動換新。Supabase 的 refresh token 預設不會因時間過期，所以每天用一次的人不會被要求重新登入。
- **權限沿用 RLS。** MCP route 用使用者的 token 建立 Supabase client，所有查詢都以 `auth.uid()` 執行，不使用 service role。
- **寫入要使用者勾選同意。** 讀取是連線的基本權限；簽到、發表心得、按讚留言各自是同意頁上的勾選項，預設不勾。伺服器每次呼叫都依這條連線（`user_id + client_id`）的勾選結果把關，不靠 AI 用戶端自律。
- **不限年齡。** MCP server 開放給所有使用者，app 端不做年齡檢查。各家 AI 用戶端依自己的年齡規定決定誰能使用（例如 Claude 要求滿 18 歲）。
- **開啟 app 用連結。** 每個工具的回傳都附上 app 對應頁面的網址，所有用戶端都能點。對話內嵌畫面（MCP Apps）列為之後的選配階段。
- **放在現有專案裡。** 新增一支 `/api/mcp` route，照舊部署在 Vercel，不另開服務。

## 3. 架構

```
AI 用戶端（Claude / ChatGPT）
   │  1. POST /api/mcp（沒有 token）
   ▼
Next.js /api/mcp  ──401 + WWW-Authenticate──▶  /.well-known/oauth-protected-resource
   │                                              │ 指向授權伺服器
   │                                              ▼
   │                          Supabase Auth（OAuth 2.1 server, beta）
   │                            ├─ 動態註冊用戶端
   │                            ├─ 導向 app 的 /oauth/consent（未登入先到 /login）
   │                            └─ 發 access token + refresh token（PKCE）
   │  2. POST /api/mcp（Authorization: Bearer <token>）
   ▼
驗證 token（JWKS、期限、client_id）→ 以該 token 建立 Supabase client → RLS → 回傳結果 + app 連結
```

### 3.1 套件

| 套件 | 版本（2026-12-11 npm latest） | 用途 |
| --- | --- | --- |
| `mcp-handler` | 2.5.0 | Next.js 的 MCP route（Streamable HTTP，免 Redis） |
| `@modelcontextprotocol/server` | 2.5.0 | 官方 TypeScript SDK v2（mcp-handler 2.x 的 peer） |
| `zod` | ^4 | 工具輸入的 schema（專案目前沒有，需新增） |
| `jose` | 最新 | 用 Supabase JWKS 驗證 token（若 `supabase.auth.getClaims` 已足夠可不裝） |
| `@modelcontextprotocol/ext-apps` | 最新 | 僅第 4 階段（MCP Apps）需要 |

### 3.2 新增與修改的檔案

| 檔案 | 動作 | 說明 |
| --- | --- | --- |
| `src/app/api/mcp/route.ts` | 新增 | `createMcpHandler` 註冊工具，外層 `withMcpAuth` 驗 token，匯出 `GET`、`POST` |
| `src/app/.well-known/oauth-protected-resource/route.ts` | 新增 | RFC 9728 metadata，`resource` 為 MCP 網址、`authorization_servers` 指向 Supabase |
| `src/app/oauth/consent/page.tsx` | 新增 | 授權同意頁，呼叫 `supabase.auth.oauth.getAuthorizationDetails / approveAuthorization / denyAuthorization` |
| `src/lib/mcp/auth.ts` | 新增 | 驗證 token、建立「以 token 身分」的 Supabase client |
| `src/lib/mcp/tools/*.ts` | 新增 | 每個工具一個檔 |
| `src/lib/mcp/links.ts` | 新增 | 以 `NEXT_PUBLIC_SITE_URL` 組出 app 深層連結 |
| `src/lib/queries/*.ts` | 新增 | 從現有 route 抽出共用查詢，網頁版與 MCP 共用 |
| `src/proxy.ts` | 修改 | matcher 排除 `.well-known/` 與 `oauth/` 不必要的導轉（見 6.1） |
| `src/app/(auth)/login/page.tsx` | 修改 | 支援 `?next=` 登入後跳回（目前固定 `router.push('/notes')`） |
| `src/app/(app)/settings/page.tsx` | 修改 | 新增「已連結的 AI 應用」區塊 |
| `supabase/migrations/028_reflections_privacy.sql` | 新增 | 修正心得讀取權限（見 5） |
| `supabase/migrations/029_mcp_settings.sql` | 新增 | `mcp_grants` 寫入權限表、`app_settings.mcp_enabled` 開關、速率限制計數表 |

> 注意：本專案是 Next.js 16，`AGENTS.md` 提醒 API 有不相容變更。實作 route handler 與 `.well-known` 路徑前，先讀 `node_modules/next/dist/docs/`。

## 4. 工具清單

所有工具都以登入者本人身分執行。每個工具回傳的內容都附 `app_url`，讓使用者點開 app 對應頁面。

| 工具 | 讀/寫 | 說明 | 對應現有程式 | 回傳的 app 連結 | 階段 |
| --- | --- | --- | --- | --- | --- |
| `get_today` | 讀 | 今天的讀經範圍、筆記摘要、我今天簽到與心得狀態 | `fetchMarkdown`、`checkins`、`reflections` | `/notes/{date}` | 1 |
| `get_note` | 讀 | 指定日期的讀經筆記（zh / en） | `fetchMarkdown`、`approval_mode` 檢查 | `/notes/{date}` | 1 |
| `list_note_dates` | 讀 | 有筆記的日期 | `fetchAvailableDates` | `/notes` | 1 |
| `get_my_progress` | 讀 | 連續天數、本月簽到、點數、徽章 | `checkins`、`profiles`、`user_badges` | `/profile` | 1 |
| `get_my_reflections` | 讀 | 我寫過的心得 | `reflections`（`user_id = auth.uid()`） | `/profile` | 1 |
| `search_reflections` | 讀 | 搜尋社群心得（月份、書卷、關鍵字） | `api/ai/search-reflections` 的 `executeSearchReflections`，去掉 AI 層 | `/community` | 1 |
| `check_in` | 寫 | 簽到，可補簽 3 天內 | `fn_checkin` | `/checkin` | 2 |
| `submit_reflection` | 寫 | 寫或修改當天心得，可選匿名 | `fn_submit_reflection`、`reflections` UPDATE | `/community` | 2 |
| `like_reflection` | 寫 | 按讚 / 取消 | `reflection_likes` | `/community` | 3 |
| `comment_reflection` | 寫 | 留言 | `reflection_comments` | `/community` | 3 |

寫入工具需要的同意勾選項（見 6.3）：

| 工具 | 需要的勾選項 |
| --- | --- |
| `check_in` | 允許代我簽到（`checkin`） |
| `submit_reflection` | 允許代我發表心得（`reflect`） |
| `like_reflection`、`comment_reflection` | 允許代我按讚與留言（`interact`） |

工具規則：

- 沒有對應勾選的連線，呼叫寫入工具時回傳錯誤與說明（「你在授權時沒有允許代你簽到，可以在 app 設定頁開啟或重新連線」）以及設定頁連結。讀取工具不受影響。
- 讀取工具標 `readOnlyHint: true`。寫入工具的描述要寫明「會用你的帳號簽到」「心得會公開給社群」，讓用戶端在執行前提醒使用者。
- `submit_reflection` 的描述要求 AI 先把要送出的內容給使用者看過。
- `search_reflections` 絕不回傳 `user_id`；匿名心得作者一律顯示「匿名」；內容截斷 400 字、每次最多 30 筆（與網頁版一致）。
- `get_note`、`get_today` 在 `approval_mode` 開啟時，跟筆記頁一樣擋住未審核的筆記。
- 錯誤訊息沿用現有 route 的中文訊息（例如「只能補簽 3 天內的紀錄」「今天已經簽到過了」）。

不開放的功能與原因：

- **後台（`api/admin/*`）**：使用 service role，等於最高權限。
- **搶答測驗（`api/quiz`、`api/play`）**：房間表沒有 RLS，且是現場倒數作答。
- **AI 下筆建議（`reflection/prompt`）**：會花 AI 費用，外部 AI 本身就能給建議。
- **群組管理、推播、revalidate、notify**：內部用途或邀請碼容易外流。

## 5. 前置修正：心得讀取權限

依 migration 推論（線上資料庫需實測確認）：

- `002_rls_policies.sql`：`reflections_select_all ... USING (true)`，未限定 `TO authenticated`。
- `005_checkins_public_read.sql`：`checkins_select_all ... USING (true)`。
- `002_rls_policies.sql`：`profiles_select_all ... USING (true)`。

影響：持有公開的 anon key、不必登入，就能讀到所有心得與 `user_id`。匿名心得只在畫面上隱藏名字，資料層仍可對回作者。MCP 會把心得送到第三方 AI，所以必須先修。

修正方向（`028_reflections_privacy.sql`）：

1. 三個讀取政策改成 `TO authenticated`。
2. 新增 view 或 `SECURITY DEFINER` RPC（例如 `fn_public_reflections`），只回傳 `id, note_date, content, bible_range, is_anonymous, created_at, display_name`，匿名者 `display_name` 為 null，不回傳 `user_id`。
3. 社群頁與 MCP 都改用這個 view／RPC；`reflections` 本表的 SELECT 改成只能讀自己的。
4. 確認按讚、留言、排行榜等依賴 `user_id` 的查詢仍正常（社群頁與群組頁目前以 `user_id` 統計本月點數）。

## 6. 登入與授權

### 6.1 Supabase 設定

1. Authentication > OAuth Server：開啟 OAuth 2.1 server；授權頁路徑設為 `/oauth/consent`；Site URL 設為正式網域。
2. 開啟 **動態註冊（Dynamic Client Registration）**。Supabase 文件未提及 CIMD，Claude 與 ChatGPT 在沒有 CIMD 時都會改用動態註冊。
3. JWT 簽章改用非對稱金鑰（RS256 或 ES256），讓 MCP route 以 JWKS 驗證。切換前確認現有網頁登入不會被登出。
4. 若要調整 audience，評估 Custom Access Token Hook（見 6.4）。

`src/proxy.ts` 調整：

- matcher 目前會攔下 `/.well-known/oauth-protected-resource`，未登入時導向 `/login`，用戶端會拿到 HTML，必須排除。
- `/oauth/consent` 需要登入；未登入時導向 `/login?next=/oauth/consent?authorization_id=...`，登入後跳回。

### 6.2 連線流程

1. 使用者在 AI 用戶端新增連接器，填入 `https://<正式網域>/api/mcp`。
2. `/api/mcp` 回 `401`，`WWW-Authenticate` 帶 `resource_metadata`。
3. 用戶端讀 `/.well-known/oauth-protected-resource`，找到 Supabase 授權伺服器 `https://<project-ref>.supabase.co/auth/v1`。
4. 用戶端動態註冊、產生 PKCE，開瀏覽器到授權網址。
5. Supabase 導到 `/oauth/consent?authorization_id=...`；未登入先登入。
6. 同意頁顯示用戶端名稱、跳轉網域、會存取的資料；使用者按「允許」。
7. 用戶端以 code + PKCE 換到 access token（約 1 小時）與 refresh token。
8. 之後每次呼叫帶 `Authorization: Bearer <token>`；過期時用戶端在背景用 refresh token 換新。

### 6.3 同意頁

- 顯示：用戶端名稱、跳轉網域、「將可讀取你的讀經進度與心得、搜尋社群心得」。
- 讀取為基本權限，不需勾選；按「允許」即可連線。
- 寫入權限是分開的勾選項，預設都不勾：
    - [ ] 允許代我簽到（`checkin`）
    - [ ] 允許代我發表或修改心得（`reflect`）
    - [ ] 允許代我按讚與留言（`interact`，第 3 階段才出現）
- 勾選結果存在自己的資料表，按「允許」時寫入：

```sql
create table mcp_grants (
  user_id    uuid not null references profiles(id) on delete cascade,
  client_id  text not null,
  scopes     text[] not null default '{}',  -- 'checkin' | 'reflect' | 'interact'
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, client_id)
);
-- RLS：使用者只能讀、改、刪自己的列
```

- 伺服器端把關：每次呼叫寫入工具，用 token 裡的 `sub`（user_id）與 `client_id` 查 `mcp_grants.scopes`，沒有對應項目就拒絕。查詢走使用者自己的 Supabase client，受 RLS 保護。
- 為什麼不用 OAuth scope：Supabase 文件只列出 `openid`、`email`、`profile`，沒有自訂 scope，所以勾選結果由 app 自己存、自己檢查。若日後 Supabase 支援自訂 scope，可改成寫進 token。
- 使用者之後可以在設定頁「已連結的 AI 應用」逐項開關，不必重新連線（見 6.6）。
- 提醒文字：社群心得會被其他使用者透過 AI 搜尋，並送到對方使用的 AI 服務。

### 6.4 MCP route 驗證 token

| 檢查 | 做法 | 失敗時 |
| --- | --- | --- |
| 簽章與期限 | Supabase JWKS（或 `supabase.auth.getClaims`） | 401 |
| 是 OAuth 發的 token | 必須帶 `client_id` claim；擋掉網頁版一般登入 token | 401 |
| audience | 理想是 `aud` 等於 MCP 網址（RFC 8707）。Supabase 預設 `aud = authenticated`，只能用 Custom Access Token Hook 改；改了之後 PostgREST 與 RLS 是否仍接受需實測。不行就只檢查 `client_id`，並記為已知落差 | 401 |
| 寫入權限 | 寫入工具查 `mcp_grants.scopes` 是否含該工具需要的項目 | 工具錯誤 + 說明與設定頁連結 |
| 總開關 | `app_settings.mcp_enabled` | 503 |

通過後：

```ts
createClient<Database>(SUPABASE_URL, ANON_KEY, {
  global: { headers: { Authorization: `Bearer ${token}` } },
  auth: { persistSession: false },
})
```

所有查詢都經過 RLS，不使用 `createAdminClient()`。

### 6.5 登入多久要重來一次

- Supabase 的 access token 預設 1 小時；refresh token 不會因時間過期，但只能用一次，每次換新都會拿到新的一組。
- Claude 會在 token 到期前 5 分鐘內或收到 401 時自動 refresh，使用者不會察覺。
- 結論：使用者通常只需授權一次，之後每天使用都不必重新登入。
- 例外：使用者撤銷授權、改密碼或登出所有裝置，或 AI 用戶端自己弄丟了 token。
- 若日後要設閒置逾時（Inactivity timeout），建議 7 到 14 天。注意這是 Supabase Pro 方案以上才有的設定，而且會同時套用到網頁版登入。

### 6.6 「已連結的 AI 應用」

設定頁新增一個區塊：

- 用 `supabase.auth.oauth.getUserGrants()` 列出已授權的用戶端（名稱、授權時間）。
- 每筆一個「中斷連結」按鈕，呼叫 `supabase.auth.oauth.revokeGrant(clientId)`，該用戶端的 session 與 refresh token 會立即失效。
- 每筆旁邊列出已勾選的寫入權限（簽到、心得、按讚留言），可逐項開關，直接更新 `mcp_grants.scopes`，下一次呼叫就生效。
- 中斷連結時同時刪除對應的 `mcp_grants` 列。

## 7. 開啟 app

### 7.1 第 1 階段：深層連結（所有用戶端都能用）

- 每個工具回傳 `app_url`，以 `NEXT_PUBLIC_SITE_URL` 組成，例如 `https://<網域>/notes/2026-12-11`。
- 工具描述請 AI 在回覆最後附上「在 app 中打開」連結。
- 手機上若已安裝 PWA，連結會依系統行為開在瀏覽器或 PWA。

### 7.2 第 4 階段（選配）：MCP Apps 對話內畫面

- MCP Apps 是 MCP 官方的第一個擴充：工具在 `_meta.ui.resourceUri` 指向一個 `ui://` resource，用戶端把它放在沙盒 iframe 裡顯示，透過 `postMessage` 溝通。SDK 為 `@modelcontextprotocol/ext-apps`。
- 官方公告列出的支援用戶端：Claude（網頁與桌面）、ChatGPT、Goose、VS Code Insiders。Claude Duet、Meta 的 Muse 是否支援尚未確認。
- 候選畫面：今日讀經卡（經文範圍、筆記摘要、簽到按鈕）、本月生命樹進度。
- 不支援的用戶端會退回文字加連結，所以第 1 階段的連結要保留。

## 8. 濫用、成本與維運

- 第 1 至 3 階段的工具都不呼叫 AI，Gemini／OpenAI 費用不會增加。
- 速率限制：以 `user_id + client_id` 計數，初始值每分鐘 30 次、每天 500 次，存在 Supabase 計數表或改用 Vercel WAF；上線後依實際用量調整。
- 筆記沿用 `fetchMarkdown` 的 1 小時快取與 GitHub Pages 優先，不直接打 `raw.githubusercontent.com`。
- 寫入本身已有資料庫限制：簽到一天一次、最多補 3 天；心得一人一天一篇、1 到 1000 字。留言目前無上限，第 3 階段開放前要加。
- 每次工具呼叫留一行 log：工具名、`user_id`、`client_id`、耗時、結果（比照 `recap/summary`）。
- 緊急開關：`app_settings.mcp_enabled`，後台可一鍵關閉，比照 recap 的 kill switch。

## 9. 分階段計畫

工作量以一人、非全職估算，合計約 2 到 3 週（第 4 階段另計）。每個階段先在 `develop` 的 Vercel preview 測過再合進 `main`。

### 第 0 階段：前置（3–5 天）

任務：

- [ ] `028_reflections_privacy.sql`，社群頁改用新的 view／RPC
- [ ] Supabase：開 OAuth server、動態註冊、非對稱金鑰、授權頁路徑
- [ ] `/oauth/consent` 同意頁（先只有讀取）、登入頁支援 `?next=`
- [ ] `029_mcp_settings.sql`：`mcp_grants` 表與 RLS（同意頁按「允許」時寫入一列，`scopes` 先為空）
- [ ] `/.well-known/oauth-protected-resource`、`proxy.ts` matcher 調整
- [ ] `src/lib/mcp/auth.ts`：token 驗證與 per-user client
- [ ] 實測 Custom Access Token Hook 改 `aud` 後 RLS 是否正常

完成條件：

- 未登入以 anon key 查 `reflections` 拿不到 `user_id`；社群頁顯示正常。
- 用 MCP Inspector 走完登入，只有一個 `ping`／`whoami` 工具，回傳的是自己的 `user_id`。
- 網頁版一般登入的 token 打 `/api/mcp` 會被拒。

### 第 1 階段：唯讀工具（3–4 天）

任務：

- [ ] `get_today`、`get_note`、`list_note_dates`、`get_my_progress`、`get_my_reflections`、`search_reflections`
- [ ] 抽出共用查詢到 `src/lib/queries/`
- [ ] `app_url` 深層連結
- [ ] 速率限制、log、`mcp_enabled` 開關

完成條件：

- 在 Claude 與 ChatGPT 各連線成功，問「今天讀哪裡」能得到正確筆記與連結。
- 審核模式下未審核的筆記拿不到。
- 搜尋結果沒有 `user_id`，匿名者顯示「匿名」。
- 先只給開發者與幾位成年同工試用一週，沒有錯誤與隱私問題。

### 第 2 階段：寫入工具（3–4 天）

任務：

- [ ] `check_in`、`submit_reflection`
- [ ] 同意頁加勾選項「允許代我簽到」「允許代我發表心得」，預設不勾，寫入 `mcp_grants.scopes`
- [ ] 寫入工具執行前檢查 `scopes`
- [ ] 設定頁「已連結的 AI 應用」：列出連線、逐項開關寫入權限、中斷連結

完成條件：

- 透過 AI 簽到後，點數、連續天數、徽章與網頁版簽到結果一致。
- 只勾「簽到」的連線能簽到，但呼叫 `submit_reflection` 會被拒並看到說明；兩項都沒勾時，所有寫入工具都被拒，讀取工具照常。
- 在設定頁關掉某一項後，下一次呼叫就被拒；不需要重新連線。
- 同一位使用者在另一個 AI 用戶端（不同 `client_id`）的連線，不會沿用這條連線的勾選。
- 中斷連結後，該 AI 用戶端下一次呼叫就要重新授權。

### 第 3 階段：擴充與公告（2–4 天）

任務：

- [ ] `like_reflection`、`comment_reflection`（加留言速率上限），同意頁與設定頁加「允許代我按讚與留言」勾選項
- [ ] 評估群組本月進度（唯讀）、月度回顧摘要
- [ ] 使用說明頁：如何在 Claude／ChatGPT 加入連接器
- [ ] 公告給所有使用者

完成條件：依第 1、2 階段的實際使用量決定是否進行。

### 第 4 階段（選配）：MCP Apps 對話內畫面

任務：

- [ ] 今日讀經卡 `ui://` resource（`@modelcontextprotocol/ext-apps`）
- [ ] 確認 Claude Duet、Muse 等目標用戶端是否支援

完成條件：支援的用戶端顯示卡片；不支援的用戶端仍有文字與連結。

## 10. 風險

- **Supabase OAuth server 仍是 beta**：行為可能改變；CIMD 與 `resource` 參數文件未提及。
- **audience 驗證可能不完整**：若改 `aud` 會影響 RLS，只能靠 `client_id` 檢查，與 MCP 規格有落差。
- **動態註冊可被濫用**：任何人都能註冊假用戶端騙使用者授權，只能靠同意頁清楚顯示名稱與跳轉網域。
- **Prompt injection**：別人的心得會進入使用者的 AI 對話，內容可能藏有指令；按讚、留言因此放在第 3 階段。
- **使用者年齡**：已決定 app 端不限年齡。服務對象多為青少年，而各家 AI 用戶端有自己的年齡規定（例如 Claude 要求滿 18 歲），實際能連線的人可能比使用者總數少。社群心得（包含青少年寫的）會透過搜尋送到第三方 AI，同意頁與使用說明要寫清楚。
- **維護成本**：MCP 規格 2025 到 2026 年改版快（mcp-handler 2.0 有不相容變更），需定期升級。

## 11. 已決定與待決定事項

已決定（2026-12-11）：

- **不限年齡**：MCP server 開放給所有使用者，app 端不做年齡檢查；各 AI 用戶端依自己的規定把關。
- **寫入需勾選同意**：簽到、發表心得、按讚留言各自是同意頁上的勾選項，預設不勾，由伺服器依每條連線的勾選結果把關（見 6.3）。

待決定：

1. 要不要讓使用者選擇「我的心得不出現在 AI 搜尋」？
2. 速率限制的初始數字是否合適？
3. 是否需要 Supabase Pro 的閒置逾時？若要，7 天或 14 天？
4. 第 4 階段要支援哪些用戶端（Claude Duet、Muse 是否在名單內）？

## 12. 參考資料

- [MCP 規格 2026-07-28：Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
- [Supabase：Getting Started with OAuth 2.1 Server](https://supabase.com/docs/guides/auth/oauth-server/getting-started)
- [Supabase：OAuth 2.1 Flows](https://supabase.com/docs/guides/auth/oauth-server/oauth-flows)
- [Supabase：Model Context Protocol (MCP) Authentication](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication)
- [Supabase：User sessions](https://supabase.com/docs/guides/auth/sessions)
- [Supabase changelog：OAuth 2.1 Server Capabilities](https://supabase.com/changelog/38022-oauth-2-1-server-capabilities-for-supabase-auth)
- [Vercel changelog：mcp-handler 2.0 支援最新 MCP 規格](https://vercel.com/changelog/latest-mcp-spec-now-supported-in-mcp-handler-4jLhfbd5qlwkl2lcu5R2oU)
- [mcp-handler 文件](https://docsearch.algolia.com/mcp/docs/repo/vercel/mcp-handler)
- [MCP TypeScript SDK v2](https://ts.sdk.modelcontextprotocol.io/v2/)
- [MCP Apps 公告](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/)
- [Claude 連接器的驗證方式](https://www.claude.com/docs/connectors/building/authentication)
- [ChatGPT（OpenAI）的驗證方式](https://developers.openai.com/plugins/build/auth)

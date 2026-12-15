-- Migration 031: MCP 登入授權（開啟 Supabase OAuth server「之前」執行）
--
-- AI 用戶端拿到的是一般的 Supabase token，只差多了 client_id。
-- 它可以不經過 /api/mcp 直接呼叫資料庫 API，所以限制必須做在這裡。
-- 網頁版登入的 token 沒有 client_id，不受任何影響。

BEGIN;

-- ── 使用者授權過哪些 AI 用戶端，以及允許的寫入項目 ──────────────
CREATE TABLE mcp_grants (
  user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  client_id  TEXT NOT NULL,
  scopes     TEXT[] NOT NULL DEFAULT '{}',  -- 'checkin' | 'reflect' | 'interact'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, client_id)
);

ALTER TABLE mcp_grants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "mcp_grants_select_own" ON mcp_grants
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- 只有網頁版登入能寫：AI 用戶端不能幫自己加權限
CREATE POLICY "mcp_grants_write_web_only" ON mcp_grants
  FOR ALL TO authenticated
  USING (auth.uid() = user_id AND (auth.jwt() ->> 'client_id') IS NULL)
  WITH CHECK (auth.uid() = user_id AND (auth.jwt() ->> 'client_id') IS NULL);

-- 總開關：改成 'false' 就擋下所有 AI 用戶端
INSERT INTO app_settings (key, value) VALUES ('mcp_enabled', 'true')
ON CONFLICT (key) DO NOTHING;

-- ── 每個資料庫 API 請求執行前的檢查 ─────────────────────────────
-- 用這個而不是逐表加 RLS：SECURITY DEFINER 函式（簽到、心得）會繞過 RLS。
CREATE OR REPLACE FUNCTION fn_guard_oauth_requests()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_client TEXT := NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'client_id';
  v_method TEXT := current_setting('request.method', true);
  v_path   TEXT := current_setting('request.path', true);
BEGIN
  -- 網頁版、訪客、service role：直接放行
  IF v_client IS NULL THEN RETURN; END IF;

  IF EXISTS (SELECT 1 FROM app_settings WHERE key = 'mcp_enabled' AND value = 'false') THEN
    RAISE insufficient_privilege USING MESSAGE = 'mcp_disabled';
  END IF;

  -- 目前 AI 用戶端只能讀。fn_reflection_points 雖然用 POST 呼叫，但只讀資料。
  IF v_method IN ('GET', 'HEAD') OR v_path LIKE '%/rpc/fn_reflection_points' THEN
    RETURN;
  END IF;

  RAISE insufficient_privilege USING MESSAGE = 'oauth_client_read_only';
END;
$$;

GRANT EXECUTE ON FUNCTION fn_guard_oauth_requests() TO anon, authenticated, service_role;

-- 掛上去。如果專案原本就有設定別的檢查函式，停下來不覆蓋。
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_roles r, unnest(r.rolconfig) c
    WHERE r.rolname = 'authenticator'
      AND c LIKE 'pgrst.db_pre_request=%'
      AND c NOT LIKE '%fn_guard_oauth_requests'
  ) THEN
    RAISE EXCEPTION '已經有其他 pgrst.db_pre_request，請先確認內容';
  END IF;
END;
$$;

ALTER ROLE authenticator SET pgrst.db_pre_request = 'public.fn_guard_oauth_requests';

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

COMMIT;

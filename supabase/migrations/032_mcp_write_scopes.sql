-- Migration 032: AI 用戶端依使用者勾選的項目開放寫入（步驟 5，部署「之前」執行）
--
-- 031 讓帶 client_id 的 token 只能讀。這裡改成：
--   - 勾了「簽到」（checkin）的連線，可以呼叫 fn_checkin
--   - 勾了「發表心得」（reflect）的連線，可以呼叫 fn_submit_reflection
-- 其他寫入照舊擋下。勾選存在 mcp_grants.scopes，只有網頁版登入能改（見 031 的 RLS）。
-- 網頁版登入的 token 沒有 client_id，不受影響。

BEGIN;

-- 這條連線（使用者 + AI 用戶端）有沒有勾某一項
CREATE OR REPLACE FUNCTION fn_mcp_has_scope(p_client_id TEXT, p_scope TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM mcp_grants
    WHERE user_id = auth.uid()
      AND client_id = p_client_id
      AND p_scope = ANY (scopes)
  );
$$;

REVOKE EXECUTE ON FUNCTION fn_mcp_has_scope(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_mcp_has_scope(TEXT, TEXT) TO authenticated, service_role;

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

  -- 讀取。fn_reflection_points 雖然用 POST 呼叫，但只讀資料。
  IF v_method IN ('GET', 'HEAD') OR v_path LIKE '%/rpc/fn_reflection_points' THEN
    RETURN;
  END IF;

  -- 寫入：每次都查 mcp_grants，使用者在設定頁關掉後，下一個請求就生效
  IF v_method = 'POST' AND v_path LIKE '%/rpc/fn_checkin' THEN
    IF fn_mcp_has_scope(v_client, 'checkin') THEN RETURN; END IF;
    RAISE insufficient_privilege USING MESSAGE = 'oauth_scope_missing:checkin';
  END IF;

  IF v_method = 'POST' AND v_path LIKE '%/rpc/fn_submit_reflection' THEN
    IF fn_mcp_has_scope(v_client, 'reflect') THEN RETURN; END IF;
    RAISE insufficient_privilege USING MESSAGE = 'oauth_scope_missing:reflect';
  END IF;

  RAISE insufficient_privilege USING MESSAGE = 'oauth_client_read_only';
END;
$$;

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

COMMIT;

-- 還原成 031 的「只能讀」：重新執行 031 裡 CREATE OR REPLACE FUNCTION fn_guard_oauth_requests 那一段。

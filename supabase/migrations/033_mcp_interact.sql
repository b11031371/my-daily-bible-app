-- Migration 033: 留言上限，以及 AI 用戶端代按讚、留言（部署「之前」執行）
--
-- 1. 留言長度與頻率上限：網頁版與 AI 都適用。原本留言沒有任何上限。
-- 2. 勾了「按讚與留言」（interact）的 AI 連線，可以按讚、取消讚、新增留言。
--    改、刪留言仍然只能在 App 裡做。

BEGIN;

-- ── 留言上限 ─────────────────────────────────────────────────
-- 先確認現有留言都不超過 500 字，否則下面的 VALIDATE 會失敗：
--   SELECT count(*) FROM reflection_comments WHERE char_length(content) > 500;
ALTER TABLE reflection_comments
  ADD CONSTRAINT reflection_comments_content_max CHECK (char_length(content) <= 500) NOT VALID;
ALTER TABLE reflection_comments VALIDATE CONSTRAINT reflection_comments_content_max;

CREATE INDEX IF NOT EXISTS reflection_comments_user_created
  ON reflection_comments (user_id, created_at DESC);

-- 每人每分鐘 5 則、每天 50 則
CREATE OR REPLACE FUNCTION fn_limit_reflection_comments()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM reflection_comments
      WHERE user_id = NEW.user_id AND created_at > NOW() - INTERVAL '1 minute') >= 5 THEN
    RAISE EXCEPTION 'comment_rate_limited' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM reflection_comments
      WHERE user_id = NEW.user_id AND created_at > NOW() - INTERVAL '1 day') >= 50 THEN
    RAISE EXCEPTION 'comment_daily_limit' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_limit_reflection_comments ON reflection_comments;
CREATE TRIGGER trg_limit_reflection_comments
  BEFORE INSERT ON reflection_comments
  FOR EACH ROW EXECUTE FUNCTION fn_limit_reflection_comments();

-- ── AI 用戶端的寫入把關（032 再加上 interact）─────────────────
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

  -- 按讚／取消讚、新增留言。RLS 仍限定只能用自己的 user_id
  IF (v_method IN ('POST', 'DELETE') AND v_path LIKE '%/reflection_likes')
     OR (v_method = 'POST' AND v_path LIKE '%/reflection_comments') THEN
    IF fn_mcp_has_scope(v_client, 'interact') THEN RETURN; END IF;
    RAISE insufficient_privilege USING MESSAGE = 'oauth_scope_missing:interact';
  END IF;

  RAISE insufficient_privilege USING MESSAGE = 'oauth_client_read_only';
END;
$$;

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

COMMIT;

-- 還原 AI 的按讚留言：重新執行 032（fn_guard_oauth_requests 回到只放行簽到與心得）。
-- 還原留言上限：
--   DROP TRIGGER trg_limit_reflection_comments ON reflection_comments;
--   ALTER TABLE reflection_comments DROP CONSTRAINT reflection_comments_content_max;

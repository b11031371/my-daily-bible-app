-- Migration 029: 心得的公開讀取管道（只新增，部署新程式「之前」執行）
--
-- reflections 目前任何人（含未登入）都讀得到，匿名心得也查得到 user_id。
-- 這裡先準備替代的讀取方式，030 再收緊原表。單獨執行 029 不影響現有網站。

BEGIN;

-- ── 社群用的心得清單：別人的匿名心得看不到作者 ──────────────────
-- 刻意不設 security_invoker：view 以擁有者身分讀原表，030 收緊後仍讀得到。
-- Supabase 後台的 Advisor 會對此提出警告，屬預期行為。
CREATE OR REPLACE VIEW reflection_feed AS
SELECT
  id,
  CASE WHEN is_anonymous AND user_id IS DISTINCT FROM auth.uid()
       THEN NULL ELSE user_id END AS user_id,
  note_date,
  content,
  is_anonymous,
  points_earned,
  bible_range,
  created_at,
  updated_at
FROM reflections;

-- 這種 view 可以被寫入且會繞過 RLS，一定要先收回全部權限，只開放讀取
REVOKE ALL ON reflection_feed FROM PUBLIC, anon, authenticated;
GRANT SELECT ON reflection_feed TO authenticated;

-- 讓 API 能寫 reflection_feed.select('*, profiles(...)')。
-- 作者被隱藏時 user_id 是 NULL，自然帶不出 profile。
CREATE OR REPLACE FUNCTION profiles(reflection_feed)
RETURNS SETOF profiles ROWS 1
LANGUAGE sql STABLE AS $$
  SELECT * FROM profiles WHERE id = $1.user_id
$$;

-- ── 群組樹用的點數：只給每人整月加總，看不出是哪一篇 ────────────
-- 限定以「月」為單位：若能指定任意日期區間，就能推出匿名心得是誰寫的。
CREATE OR REPLACE FUNCTION fn_reflection_points(p_user_ids UUID[], p_month DATE)
RETURNS TABLE (user_id UUID, points_earned INTEGER)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.user_id, SUM(r.points_earned)::INTEGER
  FROM reflections r
  WHERE r.user_id = ANY (p_user_ids)
    AND r.note_date >= date_trunc('month', p_month)::DATE
    AND r.note_date <  (date_trunc('month', p_month) + INTERVAL '1 month')::DATE
  GROUP BY r.user_id
$$;

REVOKE ALL ON FUNCTION fn_reflection_points(UUID[], DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_reflection_points(UUID[], DATE) TO authenticated;

-- 讓 REST API 立刻認得上面的新物件
NOTIFY pgrst, 'reload schema';

COMMIT;

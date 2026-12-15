-- Migration 030: 收緊讀取權限（新程式部署到正式站「之後」才能執行）
--
-- 需要 029 已執行。舊版程式直接讀 reflections，太早執行會讓
-- 社群頁只看得到自己的心得、群組樹點數變少。

BEGIN;

-- 心得原表只能讀自己的；別人的一律走 reflection_feed
DROP POLICY "reflections_select_all" ON reflections;
CREATE POLICY "reflections_select_own" ON reflections
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- 以下資料改成要登入才讀得到
ALTER POLICY "profiles_select_all"   ON profiles            TO authenticated;
ALTER POLICY "checkins_select_all"   ON checkins            TO authenticated;
ALTER POLICY "Anyone can read likes"    ON reflection_likes    TO authenticated;
ALTER POLICY "Anyone can read comments" ON reflection_comments TO authenticated;

COMMIT;

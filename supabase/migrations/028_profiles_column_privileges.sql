-- Migration 028: 限制使用者能自行修改的 profiles 欄位
--
-- profiles_update_self 只限制「改哪一列」，沒限制「改哪些欄位」，
-- 登入者因此能直接呼叫 REST API 改自己的 role、total_points、streak_*。
-- 這裡收回整表 UPDATE，只開放網頁版實際會寫的欄位。
--
-- 不受影響：SECURITY DEFINER 函式（簽到、心得、徽章）與 service role。
-- 之後若新增可由使用者修改的欄位，要在這裡的清單補一筆 GRANT。

BEGIN;

REVOKE UPDATE ON profiles FROM anon, authenticated;

GRANT UPDATE (display_name, avatar_seed, language, notification_hour)
  ON profiles TO authenticated;

COMMIT;

-- Chạy MỘT LẦN cho database đã có tài khoản từ trước khi thêm cột email_canonical (11/12/2026).
-- Database mới tạo không cần chạy: bảng được tạo đúng ngay từ đầu.
--
-- Cách chạy (từ thư mục gốc repo):
--   docker compose exec -T postgres psql -U postgres -d account_trial_db < apps/account-trial-service/prisma/backfill-email-canonical.sql
--   rồi: cd apps/account-trial-service && ACCOUNT_DATABASE_URL=postgresql://account_svc:account_pass@127.0.0.1:5432/account_trial_db npx prisma db push
--   (nếu Prisma hỏi về unique constraint: kiểm tra truy vấn "trùng" ở cuối file trả 0 dòng rồi thêm --accept-data-loss)
--
-- Quy tắc phải giống canonicalEmail() trong src/auth/email-rules.ts.

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS email_canonical TEXT;

WITH parts AS (
  SELECT user_id,
         substring(email_normalized FROM '^(.*)@[^@]*$') AS name,
         substring(email_normalized FROM '@([^@]*)$')    AS domain
  FROM accounts
  WHERE email_canonical IS NULL
), stripped AS (
  SELECT user_id,
         CASE WHEN position('+' IN name) > 1 THEN split_part(name, '+', 1) ELSE name END AS name,
         CASE WHEN domain IN ('gmail.com', 'googlemail.com') THEN 'gmail.com' ELSE domain END AS domain
  FROM parts
)
UPDATE accounts a
SET email_canonical = CASE WHEN s.domain = 'gmail.com' THEN replace(s.name, '.', '') ELSE s.name END
                      || '@' || s.domain,
    email_domain_key = s.domain
FROM stripped s
WHERE a.user_id = s.user_id;

-- Trùng (phải trả 0 dòng trước khi thêm unique):
SELECT email_canonical, count(*) FROM accounts GROUP BY 1 HAVING count(*) > 1;

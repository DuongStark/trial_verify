#!/usr/bin/env bash
# Đưa dữ liệu về trạng thái sạch trước khi demo:
# xóa dữ liệu nghiệp vụ trong S1, S3, Neo4j, hộp thư Mailpit và message trong queue.
# Giữ nguyên: bảng, campaign, tài khoản admin (seed lại khi S1 khởi động).
# CẢNH BÁO: xóa toàn bộ tài khoản người dùng, claim, hồ sơ. Chỉ dùng cho máy demo.
set -euo pipefail
cd "$(dirname "$0")/.."

read -r -p "Xóa toàn bộ dữ liệu demo (tài khoản, claim, hồ sơ, đồ thị)? [y/N] " answer
[[ "$answer" == "y" ]] || { echo "Đã hủy."; exit 0; }

echo "[1/5] S1: xóa claim, mã xác minh, outbox, tài khoản USER"
docker compose exec -T postgres psql -U postgres -d account_trial_db -v ON_ERROR_STOP=1 -c \
  "TRUNCATE s1_outbox, verification_codes, trial_claims; DELETE FROM accounts WHERE role = 'USER';"

echo "[2/5] S3: xóa hồ sơ, lịch sử hồ sơ, inbox"
docker compose exec -T postgres psql -U postgres -d fraud_case_db -v ON_ERROR_STOP=1 -c \
  "TRUNCATE case_events, fraud_cases, s3_inbox;"

echo "[3/5] S2: xóa toàn bộ node trong Neo4j (giữ ràng buộc)"
docker compose exec -T neo4j cypher-shell -u neo4j -p neo4j_pass "MATCH (n) DETACH DELETE n"

echo "[4/5] RabbitMQ: xóa message đang chờ trong các queue"
for q in risk.trial-events case.trial-events fraud.dlq; do
  docker compose exec -T rabbitmq rabbitmqctl purge_queue "$q" >/dev/null 2>&1 || true
done

echo "[5/5] Mailpit: xóa hộp thư"
curl -s -X DELETE http://127.0.0.1:8025/api/v1/messages >/dev/null || true

echo "Xong. Admin: admin@trial.local / Admin@123456 (mặc định)."

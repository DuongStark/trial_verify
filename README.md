# Multi-Account Fraud Detection Platform

Đồ án môn **Phát triển phần mềm hướng dịch vụ (SOA)**.

Hệ thống phát hiện lạm dụng trial đa tài khoản bằng browser fingerprinting, graph analysis và auto decision.

## Trạng thái

Đã hoàn thành toàn bộ phạm vi MVP:

- 3 service nghiệp vụ (S1 Account & Trial, S2 Graph & Risk, S3 Fraud Case), mỗi service có mã nguồn, dữ liệu, Dockerfile và OpenAPI riêng.
- NGINX gateway là điểm vào duy nhất (`localhost:8080`): định tuyến, giới hạn tốc độ đăng ký, chặn `/internal/`.
- Luồng claim S1 → S2 có timeout, circuit breaker, trạng thái `PENDING_RISK_CHECK` và retry worker.
- RabbitMQ: outbox (S1), consumer idempotent bằng inbox (S2, S3), DLQ.
- Giao diện React cho người dùng và quản trị viên (`apps/web`).
- Unit test, CI (GitHub Actions), Postman 30 request, 3 thử nghiệm lỗi có số liệu (`docs/fault-tests/`).

## Kiến trúc

```text
Browser → NGINX Gateway
              ├── S1 Account & Trial   (PostgreSQL)
              ├── S2 Graph & Risk      (Neo4j)
              └── S3 Fraud Case        (PostgreSQL)

S1 → REST → S2 (risk assessment)
S3 → REST → S2 (graph)
S1 → RabbitMQ → S2/S3 (events)
```

## Cấu trúc repo

```text
apps/
  account-trial-service/   # S1
  graph-risk-service/      # S2
  fraud-case-service/      # S3
  web/                     # React
infra/
  nginx/                   # Gateway config
  postgres/init/           # Tạo 2 database + user
docs/                      # Tài liệu thiết kế (nếu tách riêng)
```

## Yêu cầu môi trường

- Node.js 24 LTS
- npm
- Docker Engine + Docker Compose
- Git

Kiểm tra:

```bash
node -v
npm -v
docker --version
docker compose version
```

## Chạy dự án

Một lệnh, không cần chuẩn bị gì thêm:

```bash
docker compose up --build
```

- Các service tự tạo bảng và seed dữ liệu khi khởi động.
- Biến môi trường có giá trị dev mặc định trong `docker-compose.yml`. Muốn đổi thì
  `cp .env.example .env` rồi sửa; giá trị trong `.env` được ưu tiên.
- Giao diện: `http://localhost:8080` (admin mặc định: `admin@trial.local` / `Admin@123456`).
- Kiểm tra nhanh: `http://localhost:8080/api/health/account`, `/api/health/risk`, `/api/health/case`.
- Mã xác minh email (và SMS giả lập) hiện trong hộp thư thử nghiệm: `http://127.0.0.1:8025`.

## Tài liệu và kiểm thử

- `THIET_KE_CHOT.md` — thiết kế chốt (nguồn chân lý khi code).
- `docs/openapi/` — OpenAPI của 3 service (xuất bằng `scripts/export-openapi.sh`).
- `docs/postman/` — Postman collection.
- `docs/fault-tests/` — kết quả thử nghiệm lỗi và đánh giá bộ luật.
- `scripts/demo.mjs` — kịch bản demo 10 cảnh (chạy `bash scripts/reset-demo.sh` trước; script này xóa dữ liệu demo).
- `scripts/fault-tests.mjs`, `scripts/evaluate-rules.mjs`, `scripts/device-rule-tests.mjs` — thử nghiệm lỗi và đánh giá.
- Mỗi service: `npm test`, `npm run lint`, `npm run build`.

## Ghi chú

- Không commit file `.env`.
- Không commit `node_modules/`.
- Không query database của service khác.

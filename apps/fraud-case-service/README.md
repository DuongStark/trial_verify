# S3 — Fraud Case Service

Nhận event kết quả trial từ RabbitMQ, lập hồ sơ gian lận, hỏi S2 tài khoản liên quan,
xếp mức ưu tiên và cho ADMIN kết luận. Thiết kế: `THIET_KE_CHOT.md` mục 5–6.

## Cấu trúc

| File | Vai trò |
|---|---|
| `prisma/schema.prisma` | Bảng `fraud_cases`, `case_events` (chỉ ghi thêm), `s3_inbox` |
| `src/events/trial-event.ts` | Kiểm tra format event, quyết định loại hồ sơ (mục 5.1) |
| `src/events/trial-event.handler.ts` | Một transaction: inbox → hồ sơ → `CASE_CREATED` |
| `src/events/trial-events.consumer.ts` | Kết nối RabbitMQ, khai báo topology, ack/nack, tự kết nối lại |
| `src/cases/enrichment.service.ts` | Gọi S2 `/neighbors`, worker thử lại mỗi 10 giây (hẹn 30 giây sau lỗi) |
| `src/cases/severity.ts` | Tính P1/P2/P3 (hàm thuần) |
| `src/cases/graph-client.service.ts` | Gọi S2, timeout 3 giây, đồ thị thử lại 1 lần |
| `src/cases/cases.service.ts` | Lọc, xem, hồ sơ liên quan, kết luận, dashboard |
| `src/auth/admin.guard.ts` | JWT (cùng `JWT_SECRET` với S1) + bắt buộc role ADMIN |

## RabbitMQ

- Exchange `fraud.events` (topic) → queue `case.trial-events`, binding `trial.#`
  (routing key là eventType như `trial.rejected.v1`; `trial.*` sẽ không khớp vì có 3 từ).
- Dead letter: `fraud.dlx` (fanout) → `fraud.dlq`.
- Message sai format → DLQ ngay. Lỗi khác → giao lại 1 lần, lần 2 → DLQ.

## API (chỉ ADMIN, header `Authorization: Bearer <token>`)

| Method | Endpoint | Lỗi |
|---|---|---|
| GET | `/api/cases?severity=&type=&status=&limit=&offset=` | 422 `INVALID_FILTER` |
| GET | `/api/cases/:id` | 404 `CASE_NOT_FOUND` |
| GET | `/api/cases/:id/events` | 404 |
| GET | `/api/cases/:id/related` | 404 |
| GET | `/api/cases/:id/graph` | 404 `USER_NOT_IN_GRAPH`, 503 `RISK_SERVICE_UNAVAILABLE`, 504 `RISK_SERVICE_TIMEOUT` |
| POST | `/api/cases/:id/conclusion` | 409 `CASE_NOT_READY`, 409 `CASE_ALREADY_CLOSED` |
| GET | `/api/dashboard/overview` | — |
| GET | `/health` | public |

Swagger: `/docs` (JSON `/docs-json`, YAML `/docs-yaml`) — chỉ gọi được trong mạng Docker.

## Biến môi trường

`PORT`, `CASE_DATABASE_URL`, `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN`, `GRAPH_SERVICE_URL`,
`GRAPH_HTTP_TIMEOUT_MS`, `RABBITMQ_URL` (mặc định có sẵn trong `docker-compose.yml`).

## Chạy

```bash
npm install
npm run prisma:generate
npm test && npm run lint && npm run build
# Trong Docker (ở thư mục gốc repo): tự tạo bảng khi khởi động
docker compose up -d --build fraud-case
```

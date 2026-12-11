# Multi-Account Fraud Detection Platform

Đồ án môn **Phát triển phần mềm hướng dịch vụ (SOA)**.

Hệ thống phát hiện lạm dụng trial đa tài khoản bằng browser fingerprinting, graph analysis và auto decision.

## Trạng thái

- [x] M0 — Cài môi trường (Node, Docker, Git, VS Code)
- [x] M1 — Bộ xương 3 service + gateway + health  
  - [x] S1 NestJS + `GET /health`  
  - [x] S2 NestJS + `GET /health`  
  - [x] S3 NestJS + `GET /health`  
  - [x] Dockerfile + `.dockerignore` cho 3 service  
  - [x] Build và chạy thử từng container  
  - [x] `docker-compose.yml` + PostgreSQL + Neo4j + RabbitMQ  
  - [x] Kiểm tra DB isolation, Neo4j, RabbitMQ health  
  - [x] NGINX gateway tại `localhost:8080`  
  - [x] Chỉ gateway mở port public; 3001–3003 là nội bộ
- [ ] M2 — S1 Account & Trial  
  - [x] Prisma schema, đăng ký/đăng nhập JWT, `/users/me`, campaign  
  - [x] Tạo claim (idempotency, outbox), gọi S2, auto policy ALLOW/VERIFY/REJECT
- [ ] B1 — Dọn schema S1, email chuẩn hóa, chặn tempmail, xác minh email (Mailpit), giới hạn tốc độ NGINX
- [ ] B2 — Dấu vân tay/IP khi claim, outbox kết quả, `GET /claims/{id}`, xác minh số điện thoại
- [ ] B3 — Outbox publisher, RabbitMQ, S3 tạo hồ sơ (inbox, DLQ)
- [ ] B4 — S2 thật: Neo4j + luật quyết định, nhận event trial
- [ ] B5 — Circuit breaker, retry worker, FAULT-01/02/03
- [ ] B6 — S3 enrichment, hồ sơ liên quan, mức ưu tiên, dashboard
- [ ] B7 — React
- [ ] B8 — Swagger, Postman, script đánh giá, CI

## Kiến trúc mục tiêu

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
- Mở `http://localhost:8080/api/health/account` để kiểm tra.
- Mã xác minh email (và SMS giả lập) hiện trong hộp thư thử nghiệm: `http://127.0.0.1:8025`.

## Tài liệu thiết kế

- `THIET_KE_CHOT.md` — **bản chốt v5 rút gọn (nguồn chân lý khi code)**
- `docs/archive/` — thiết kế v2, v4 và đặc tả S3 cũ (chỉ để tham khảo)
- `M0_CHECKLIST.md` — checklist môi trường
- `explanations/s1-database-design.html` — tài liệu HTML thiết kế database S1

## Ghi chú

- Không commit file `.env`.
- Không commit `node_modules/`.
- Không query database của service khác.

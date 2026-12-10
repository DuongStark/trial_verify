# THIẾT KẾ CHỐT — Hệ thống chống lạm dụng trial đa tài khoản

**Phiên bản:** v5 rút gọn — chốt ngày 10/12/2026
**Hạn nộp:** 22/12/2026
**Thay thế:** thiết kế v4 và đặc tả S3 cũ (đã chuyển vào `docs/archive/`).

> Tài liệu này là **nguồn chân lý duy nhất** khi code. Bản v4 chỉ để tham khảo lịch sử.

---

## 0. Tóm tắt

- Công ty có gói Premium dùng thử 7 ngày. Kẻ gian tạo nhiều tài khoản để nhận trial liên tục.
- Ý tưởng chính: **mỗi bản trial gian lận phải tốn một thứ khó kiếm** — một email thật, một thiết bị khác, có khi cả một số điện thoại mới.
- 3 service: **S1** cấp trial, **S2** chấm rủi ro bằng đồ thị, **S3** lập hồ sơ điều tra.
- Tự động 100%: không có admin duyệt trial.
- **REST** khi cần câu trả lời ngay. **RabbitMQ** khi không cần chờ và nhiều nơi cùng cần biết.
- **Circuit breaker** trên lời gọi đồng bộ duy nhất nằm trên đường đi chính: S1 → S2.

---

## 1. Bốn lớp rào

| Lớp | Chặn cái gì | Ở đâu |
|---|---|---|
| 1. Email thật | Tempmail, email bịa, biến thể Gmail, bot đăng ký hàng loạt | S1 + NGINX |
| 2. Một thiết bị một trial | Một máy tạo nhiều tài khoản | S2 |
| 3. Số điện thoại cho ca nghi ngờ | Ca chưa đủ chứng cứ để từ chối | S1 |
| 4. Không lộ lý do | Kẻ gian dò luật | S1 trả thông báo chung; lý do chi tiết chỉ ở S3 |

### Lớp 1 — Email thật (S1, NGINX)

- **Chặn tempmail** khi đăng ký: so domain với danh sách tĩnh trong S1 → `422 DISPOSABLE_EMAIL_NOT_ALLOWED`.
- **Bắt xác minh email**: đăng ký xong gửi mã 6 số qua email. Chưa xác minh thì không được claim → `403 EMAIL_NOT_VERIFIED`.
- **Gộp biến thể email** thành một dạng chuẩn để kiểm tra trùng:
  - Mọi domain: chữ thường, bỏ phần `+...` trong tên (`an+1@x.com` → `an@x.com`).
  - Riêng `gmail.com` / `googlemail.com`: bỏ thêm dấu chấm, đổi `googlemail.com` → `gmail.com`.
  - Dạng chuẩn là **duy nhất** → `409 EMAIL_ALREADY_EXISTS`.
  - Vẫn lưu email người dùng gõ (chữ thường) để hiển thị và gửi thư.
- **Giới hạn tốc độ ở NGINX** cho `/api/auth/`: mỗi IP dồn tối đa 20 request, sau đó 10 request/phút. Vượt → `429`, chờ là được. Chỉ để chặn bot, **không** dùng để chặn người (IP công cộng có thể dùng chung cho cả nghìn người).

### Lớp 2 — Một thiết bị một trial (S2)

- Frontend lấy **dấu vân tay trình duyệt** (FingerprintJS bản mã nguồn mở) và gửi kèm khi claim.
- IP lấy từ NGINX (`X-Real-IP`), **không tin IP do client gửi**.
- S2 băm (HMAC) dấu vân tay và IP trước khi lưu vào Neo4j. Không lưu bản gốc.
- Luật quyết định ở **mục 4**.

### Lớp 3 — Số điện thoại (S1)

- Claim bị đánh giá **VERIFY** → user phải nhập số điện thoại, nhận mã 6 số, nhập lại.
- **Mỗi số điện thoại chỉ nhận trial một lần cho mỗi campaign** → `409 PHONE_ALREADY_USED`.
- SMS là **giả lập**: thư chứa mã được gửi vào Mailpit (hộp thư thử nghiệm).
- Đúng mã → `ACTIVE`. Sai 5 lần → `REJECTED`. Mã hết hạn sau 10 phút; gửi lại mã sau ít nhất 60 giây.
- Đúng mã thì **không chấm điểm lại**: số điện thoại chính là bằng chứng mới, và đã được kiểm tra trùng.

### Lớp 4 — Không lộ lý do

- User bị từ chối chỉ thấy: *"Hiện chưa thể cấp bản dùng thử. Tài khoản của bạn vẫn hoạt động bình thường."*
- Từ chối là **từ chối mềm**: không khóa tài khoản.
- Lý do chi tiết chỉ admin xem trong S3.

### Chưa chặn được (nói thẳng khi vấn đáp)

- Kẻ gian có nhiều số điện thoại thật + phần mềm giả dấu vân tay. Ngoài đời cần xác minh thẻ ngân hàng — ngoài phạm vi.
- Mục tiêu không phải chặn tuyệt đối, mà **làm mỗi bản trial gian lận đắt hơn giá trị 7 ngày dùng thử**.

---

## 2. Kiến trúc

```text
Browser (React + FingerprintJS)
   │
NGINX gateway :8080  (định tuyến, giới hạn tốc độ, chặn /internal/)
   ├── S1 Account & Trial ── PostgreSQL account_trial_db
   ├── S2 Graph & Risk ───── Neo4j
   └── S3 Fraud Case ─────── PostgreSQL fraud_case_db

S1 ──REST──► S2   chấm điểm claim (có circuit breaker)
S3 ──REST──► S2   lấy tài khoản liên quan để lập hồ sơ

S1 ──outbox──► RabbitMQ "fraud.events" ──► S2 (ghi nhớ ai đã nhận trial)
                                       └─► S3 (tạo hồ sơ)

S1 ──SMTP──► Mailpit   (email xác minh, SMS giả lập)
```

| Service | Trả lời câu hỏi | Sở hữu dữ liệu |
|---|---|---|
| S1 | Ai được dùng trial? | Tài khoản, campaign, claim, mã xác minh, outbox |
| S2 | Claim này đáng ngờ không? Liên quan tới ai? | Đồ thị user–thiết bị–IP, kết quả chấm |
| S3 | Hồ sơ nào cần điều tra trước? | Hồ sơ, lịch sử hồ sơ, inbox |

Không service nào đọc database của service khác.

### Vì sao dùng REST ở đây, RabbitMQ ở kia

| Luồng | Cách | Lý do |
|---|---|---|
| S1 hỏi S2 chấm điểm | REST | Cần kết quả ngay mới quyết định được |
| S3 hỏi S2 tài khoản liên quan | REST | Truy vấn đọc, cần dữ liệu trả về |
| S1 báo kết quả trial | RabbitMQ | User không cần chờ; S3 sập không được làm hỏng claim; không được mất event; một event, hai nơi nhận |

### Vì sao S2 phải nhận event trial

S2 tự nhớ ngay các claim nó chấm **ALLOW**. Nhưng claim **VERIFY → xác minh số điện thoại → ACTIVE** chỉ diễn ra ở S1. Không có event, S2 không biết thiết bị đó đã nhận trial, và tài khoản thứ hai trên cùng máy sẽ lọt.

---

## 3. S1 — Account & Trial

### 3.1. Dữ liệu (PostgreSQL)

**`accounts`**: `user_id`, `email` (chữ thường, để gửi thư), `email_canonical` (unique), `email_domain`, `email_verified`, `password_hash` (bcrypt 12), `role` (USER/ADMIN), `created_at`.

**`verification_codes`** — dùng chung cho email và điện thoại: `id`, `user_id`, `purpose` (EMAIL / PHONE), `claim_id` (chỉ với PHONE), `target` (email hoặc số điện thoại), `code_hash` (SHA-256, không lưu mã gốc), `expires_at`, `attempts`, `created_at`, `used_at`.

**`trial_campaigns`**: `campaign_id`, `name`, `duration_days`, `active`.

**`trial_claims`**:
- `claim_id`, `user_id`, `campaign_id`, `idempotency_key`
- `status`: `PENDING_RISK_CHECK` | `VERIFY_REQUIRED` | `ACTIVE` | `REJECTED`
- `visitor_id`, `client_ip` — giữ lại để retry worker gửi lại cho S2
- `assessment_id`, `decision`, `risk_level`, `reasons_json`
- `phone_number` — chỉ ghi khi xác minh thành công
- `requested_at`, `activated_at`, `expires_at`
- `retry_count`, `next_retry_at`, `last_error`
- Unique: (`user_id`, `campaign_id`), (`user_id`, `idempotency_key`), (`campaign_id`, `phone_number`)

**`s1_outbox`**: `event_id`, `event_type`, `aggregate_id`, `payload_json`, `status` (NEW/SENT), `retry_count`, `last_error`, `created_at`, `sent_at`.

`EXPIRED` không lưu: khi đọc claim, `ACTIVE` mà `expires_at` đã qua thì hiển thị `EXPIRED`.

### 3.2. API

| Method | Endpoint | Auth | Lỗi nghiệp vụ |
|---|---|---|---|
| POST | `/api/auth/register` | public | 409 `EMAIL_ALREADY_EXISTS`, 422 `DISPOSABLE_EMAIL_NOT_ALLOWED` |
| POST | `/api/auth/login` | public | 401 `INVALID_CREDENTIALS` |
| POST | `/api/auth/email/verify` | USER | 422 `INVALID_CODE`, 422 `CODE_EXPIRED` |
| POST | `/api/auth/email/resend` | USER | 429 `RESEND_TOO_SOON` |
| GET | `/api/users/me` | USER | 401 |
| GET | `/api/trials/campaigns` | USER | 401 |
| POST | `/api/trials/claims` | USER | 403 `EMAIL_NOT_VERIFIED`, 409 `TRIAL_ALREADY_CLAIMED`, 409 `IDEMPOTENCY_KEY_REUSED`, 422 `CAMPAIGN_INACTIVE` |
| GET | `/api/trials/claims/{id}` | USER | 404 `CLAIM_NOT_FOUND` (claim của người khác cũng trả 404) |
| POST | `/api/trials/claims/{id}/phone` | USER | 409 `CLAIM_NOT_AWAITING_VERIFICATION`, 409 `PHONE_ALREADY_USED`, 429 `RESEND_TOO_SOON` |
| POST | `/api/trials/claims/{id}/phone/verify` | USER | 409 `CLAIM_NOT_AWAITING_VERIFICATION`, 422 `INVALID_CODE`, 422 `CODE_EXPIRED` |
| GET | `/health` | public | — |

- Format lỗi: `{ "code": "...", "message": "...", "details"?: [...] }`.
- Tạo claim luôn trả **202** kèm trạng thái hiện tại (có thể đã `ACTIVE`/`REJECTED`, hoặc đang `PENDING_RISK_CHECK`).

### 3.3. Luồng claim

1. Kiểm tra JWT, email đã xác minh, campaign còn bật, `Idempotency-Key` có mặt.
2. Trong **một transaction**: tạo claim `PENDING_RISK_CHECK`.
   - Trùng (user, key) cùng campaign → trả claim cũ. Khác campaign → 409 `IDEMPOTENCY_KEY_REUSED`.
   - Trùng (user, campaign) với key khác → 409 `TRIAL_ALREADY_CLAIMED`.
3. Gọi S2 qua circuit breaker (timeout 2 giây).
   - Lỗi/timeout/cầu dao đang ngắt → giữ `PENDING_RISK_CHECK`, ghi `last_error`, hẹn `next_retry_at`.
4. Áp kết quả — **chỉ khi claim vẫn còn `PENDING_RISK_CHECK`** (chống ghi đè), trong một transaction cùng outbox:
   - `ALLOW` → `ACTIVE` + outbox `trial.activated.v1`
   - `VERIFY` → `VERIFY_REQUIRED` (chưa phát event)
   - `REJECT` → `REJECTED` + outbox `trial.rejected.v1`
   - Decision lạ → coi như lỗi, giữ PENDING.
5. Xác minh số điện thoại thành công → `ACTIVE` + `trial.activated.v1`. Sai 5 lần → `REJECTED` + `trial.rejected.v1`.

**Mỗi claim phát đúng một event kết quả cuối.** Nhờ vậy S3 không phải xử lý event đến sai thứ tự.

### 3.4. Circuit breaker S1 → S2

| Trạng thái | Hành vi |
|---|---|
| CLOSED | Gọi bình thường. Lỗi hạ tầng liên tiếp 3 lần → OPEN |
| OPEN | Không gọi S2 15 giây; claim vào PENDING ngay |
| HALF_OPEN | Cho đúng 1 request thử. Thành công → CLOSED; lỗi → OPEN |

- "Lỗi hạ tầng" = timeout, lỗi mạng, HTTP 5xx. HTTP 4xx là lỗi dữ liệu, **không** tính.
- Tự viết (~40 dòng), không dùng thư viện, để đọc hiểu được.
- Có biến môi trường tắt cầu dao, để đo so sánh trong FAULT-03.

### 3.5. Retry worker

- Mỗi 10 giây: lấy claim `PENDING_RISK_CHECK` có `next_retry_at <= now()`.
- Cầu dao đang OPEN → bỏ qua lượt này.
- Gọi lại S2 với cùng `claimId` (S2 idempotent theo `claimId`). Lỗi → `retry_count + 1`, hẹn lại sau 15 giây.
- Không bao giờ tự cấp trial khi S2 lỗi.

### 3.6. Outbox publisher

- Mỗi 2 giây: lấy tối đa 50 dòng `NEW` theo thứ tự tạo.
- Gửi RabbitMQ (message persistent, **publisher confirm**). RabbitMQ xác nhận xong mới đánh dấu `SENT`.
- Lỗi → `retry_count + 1`, giữ `NEW`, lượt sau gửi lại.
- Có thể gửi trùng (gửi xong nhưng chưa kịp đánh dấu) → bên nhận chống trùng bằng inbox. Đây là **at-least-once**.

---

## 4. S2 — Graph & Risk

### 4.1. Đồ thị (Neo4j)

```text
(:User {userId, createdAt})
(:Device {key})                 key = HMAC(visitorId)
(:Ip {key})                     key = HMAC(ip)
(:Assessment {claimId, campaignId, decision, riskLevel, reasons, evaluatedAt})
(:Trial {claimId, campaignId, at})        -- ghi khi nhận event trial.activated
(:ProcessedEvent {eventId})

(User)-[:USED_DEVICE {firstSeen, lastSeen}]->(Device)
(User)-[:USED_IP {firstSeen, lastSeen}]->(Ip)
(User)-[:HAS_ASSESSMENT]->(Assessment)
(User)-[:GOT_TRIAL]->(Trial)
```

Unique: `User.userId`, `Device.key`, `Ip.key`, `Assessment.claimId`, `Trial.claimId`, `ProcessedEvent.eventId`.

### 4.2. Luật quyết định

"Người đã nhận trial" = có event `trial.activated` **hoặc** đã được S2 chấm `ALLOW` cho cùng campaign.
"Mạng công cộng" = IP có từ 10 tài khoản trở lên trong 30 ngày. Mọi phép đếm chỉ xét 30 ngày gần nhất.

| Thứ tự | Điều kiện | Nhóm | Kết quả | Mã lý do |
|---|---|---|---|---|
| 1 | Thiết bị đã có tài khoản khác nhận trial campaign này | D | **REJECT** | `DEVICE_ALREADY_USED_FOR_TRIAL` |
| 2 | Thiết bị gắn với ≥ 3 tài khoản khác | D | **REJECT** | `DEVICE_MANY_ACCOUNTS` |
| 3 | Không có dấu vân tay thiết bị | D | VERIFY | `DEVICE_MISSING` |
| 4 | Thiết bị gắn với 1–2 tài khoản khác | D | VERIFY | `DEVICE_SHARED` |
| 5 | IP (không phải mạng công cộng) có tài khoản khác nhận trial | N | VERIFY | `IP_RECENT_TRIAL` |
| 6 | Tài khoản tạo chưa đầy 10 phút | V | VERIFY | `ACCOUNT_TOO_NEW` |
| — | Còn lại | — | ALLOW | — |

- Ghi **tất cả** mã lý do khớp, quyết định lấy mức nặng nhất.
- Mức rủi ro: ALLOW = LOW, VERIFY = MEDIUM, REJECT = HIGH.
- Nhóm **I** (danh tính) nằm ở S1: tempmail, biến thể email, số điện thoại trùng.
- IP **một mình không bao giờ dẫn tới REJECT**.

### 4.3. API

| Method | Endpoint | Auth | Ghi chú |
|---|---|---|---|
| POST | `/internal/risk/assessments` | internal token | Idempotent theo `claimId`: đã chấm thì trả lại kết quả cũ |
| GET | `/internal/graph/users/{userId}/neighbors` | internal token | Tài khoản chung thiết bị/IP (bỏ mạng công cộng), tối đa 50 |
| GET | `/api/risk/assessments/{claimId}` | ADMIN | 404 `ASSESSMENT_NOT_FOUND` |
| GET | `/api/risk/users/{userId}/graph` | ADMIN | Đồ thị 1 bước quanh user, tối đa 100 node |
| GET | `/health` | public | |

- Đầu vào chấm điểm: `claimId`, `userId`, `campaignId`, `accountCreatedAt`, `visitorId` (có thể null), `ip`.
- S2 kiểm tra JWT admin bằng cùng `JWT_SECRET` với S1.

### 4.4. Nhận event

- Queue `risk.trial-events` nhận `trial.activated.v1`, `trial.rejected.v1`.
- `trial.activated` → ghi "user này đã nhận trial campaign X".
- Chống trùng: `ProcessedEvent` ghi trong cùng transaction Neo4j.

---

## 5. S3 — Fraud Case

### 5.1. Khi nào tạo hồ sơ

| Event | Hồ sơ |
|---|---|
| `trial.rejected.v1`, lý do rủi ro | `AUTO_REJECT` |
| `trial.rejected.v1`, sai mã điện thoại quá lượt | `PHONE_VERIFICATION_FAILED` |
| `trial.activated.v1` sau xác minh điện thoại | `PHONE_VERIFIED` |
| `trial.activated.v1` được ALLOW thẳng | Không tạo |

### 5.2. Dữ liệu (PostgreSQL)

- **`fraud_cases`**: `case_id`, `claim_id` (unique), `user_id`, `campaign_id`, `case_type`, `risk_level`, `reasons_json`, `severity` (P1/P2/P3), `related_user_ids` (json), `enrichment_status` (PENDING/DONE), `enrichment_attempts`, `last_error`, `created_at`.
- **`case_events`**: `id`, `case_id`, `event_type` (`CASE_CREATED`, `CASE_ENRICHED`…), `payload_json`, `created_at`. **Chỉ ghi thêm, không sửa/xóa.**
- **`s3_inbox`**: `event_id`, `processed_at`.

### 5.3. Xử lý event

Trong **một transaction**: inbox đã có `eventId` → bỏ qua. Chưa có → tạo hồ sơ (nếu cần) + ghi `CASE_CREATED` + ghi inbox. Commit xong mới **ack**.

### 5.4. Bổ sung thông tin (enrichment)

- Tạo hồ sơ xong → gọi S2 `/neighbors` (timeout 3 giây) → lưu `related_user_ids`, `DONE`, ghi `CASE_ENRICHED`, tính lại severity.
- S2 lỗi → hồ sơ **vẫn còn**, giữ `PENDING`. Worker mỗi 30 giây thử lại.

### 5.5. Mức ưu tiên

- `AUTO_REJECT` → P1, `PHONE_VERIFICATION_FAILED` → P2, `PHONE_VERIFIED` → P3.
- Có ≥ 2 hồ sơ liên quan (của các user trong `related_user_ids`) → tăng một mức (tối đa P1).
- Mức ưu tiên **chỉ để điều tra**, không ảnh hưởng tới việc cấp trial.

### 5.6. API (chỉ ADMIN)

| Method | Endpoint | Lỗi nghiệp vụ |
|---|---|---|
| GET | `/api/cases?severity=&type=` | 422 `INVALID_FILTER` |
| GET | `/api/cases/{id}` | 404 `CASE_NOT_FOUND` |
| GET | `/api/cases/{id}/events` | 404 `CASE_NOT_FOUND` |
| GET | `/api/cases/{id}/related` | 404 `CASE_NOT_FOUND` — tính lúc đọc từ `related_user_ids` |
| GET | `/api/dashboard/overview` | — số hồ sơ theo loại, mức ưu tiên, số hồ sơ chờ enrichment |
| GET | `/health` | — |

USER gọi → 403 `NOT_ADMIN`.

---

## 6. RabbitMQ

- Exchange `fraud.events` (topic, durable).
- Queue `case.trial-events` (S3) và `risk.trial-events` (S2), cùng nhận routing key `trial.*`.
- Mỗi queue có dead-letter sang exchange `fraud.dlx` → queue `fraud.dlq`.
- Message persistent; consumer ack thủ công; prefetch 5.
- Message sai định dạng → **đưa thẳng vào DLQ**. Lỗi khác → giao lại một lần; lần hai vẫn lỗi → DLQ.

Event mẫu:

```json
{
  "eventId": "uuid",
  "eventType": "trial.rejected.v1",
  "occurredAt": "2026-12-12T10:00:00Z",
  "payload": {
    "claimId": "uuid", "userId": "uuid", "campaignId": "PREMIUM_7_DAYS",
    "decision": "REJECT", "riskLevel": "HIGH",
    "reasons": ["DEVICE_ALREADY_USED_FOR_TRIAL"],
    "rejectReason": "RISK"
  }
}
```

`trial.activated.v1` có thêm `verifiedByPhone`, `activatedAt`, `expiresAt`. `rejectReason` là `RISK` hoặc `PHONE_VERIFICATION_FAILED`.

---

## 7. Hạ tầng

- Container: `gateway`, `account-trial`, `graph-risk`, `fraud-case`, `web`, `postgres`, `neo4j`, `rabbitmq`, `mailpit`.
- Chỉ `gateway` mở cổng public `8080`. Mailpit mở giao diện web tại `127.0.0.1:8025` để xem thư khi demo.
- NGINX: định tuyến như hiện tại, chặn `/internal/`, giới hạn tốc độ `/api/auth/`, `/` → web.
- Seed: campaign `PREMIUM_7_DAYS` và một tài khoản ADMIN.

---

## 8. Kiểm thử

### 8.1. Fault test (có số liệu)

| Mã | Làm gì | Đo gì |
|---|---|---|
| FAULT-01 | Tắt S2, tạo claim, bật lại S2 | Claim trả 202 PENDING, không ACTIVE; thời gian tới khi worker xử lý xong |
| FAULT-02 | Tắt S3, tạo claim bị từ chối, bật lại S3; gửi event trùng; gửi message hỏng | Số message chờ trong queue; đúng 1 hồ sơ; event trùng bị bỏ qua; message hỏng nằm trong DLQ |
| FAULT-03 | `docker compose pause graph-risk` (S2 treo) | Thời gian phản hồi claim khi tắt và khi bật cầu dao (~2000 ms so với ~10 ms) |

### 8.2. Kịch bản đánh giá

Script tạo dữ liệu theo 5 nhóm: người bình thường, sinh viên chung wifi trường, gia đình chung máy, kẻ gian một máy nhiều tài khoản, bot đăng ký hàng loạt. So sánh **chỉ dùng IP** với **4 lớp**: số trial gian lận bị chặn, số người thật bị từ chối oan.

### 8.3. Khác

- Unit test cho từng service.
- Postman ≥ 10 request (thành công + lỗi nghiệp vụ).
- OpenAPI: sinh bằng `@nestjs/swagger`, xuất ra `docs/openapi/*.yaml`.
- CI: GitHub Actions chạy lint + test cả 3 service.

---

## 9. Frontend (React, tối thiểu)

- **User:** đăng ký → xác minh email → đăng nhập → xem campaign → claim (gửi dấu vân tay) → nhập số điện thoại nếu được yêu cầu → xem trạng thái.
- **Admin:** dashboard, danh sách hồ sơ, chi tiết hồ sơ + hồ sơ liên quan.
- Đồ thị (Cytoscape): làm nếu còn thời gian.

---

## 10. Kế hoạch

Mỗi bước: code → test → người dùng đọc hiểu, trả lời 2–3 câu hỏi → commit.

| Ngày | Bước | Nội dung |
|---|---|---|
| 10–11/12 | B1 | Tài liệu chốt; dọn schema S1; email chuẩn hóa + chặn tempmail; Mailpit + xác minh email; NGINX giới hạn tốc độ |
| 12 | B2 | Claim gửi dấu vân tay/IP; outbox kết quả; `GET /claims/{id}`; xác minh số điện thoại |
| 13 | B3 | Outbox publisher; RabbitMQ; S3 nhận event, tạo hồ sơ, inbox, DLQ |
| 14–15 | B4 | S2 thật: Neo4j, luật mục 4.2; S2 nhận event trial |
| 16 | B5 | Circuit breaker + retry worker; FAULT-01/02/03 |
| 17 | B6 | S3 enrichment, hồ sơ liên quan, mức ưu tiên, dashboard; API admin của S2 |
| 18–19 | B7 | React |
| 20 | B8 | Swagger, Postman, script đánh giá, CI |
| 21–22 | — | Dự phòng, ôn vấn đáp |

**Nếu trễ, cắt theo thứ tự:** đồ thị Cytoscape → CI → API admin của S2 → trang admin React.
**Không cắt:** 4 lớp rào, RabbitMQ + outbox + inbox + DLQ, circuit breaker, 3 fault test, OpenAPI, Postman.

---

## 11. Những gì đã bỏ so với v4 (và vì sao)

| Bỏ | Vì sao |
|---|---|
| Công thức cộng điểm có trọng số, rarity dạng log, time decay, độ ổn định thiết bị | Thay bằng luật rõ ràng: chặt hơn (không lách được bằng cách giữ mỗi tín hiệu dưới ngưỡng), dễ giải thích hơn |
| Chấm điểm lại sau OTP | Số điện thoại duy nhất đã là bằng chứng mới; bỏ được 5 cột và cả trang luật |
| OTP qua email cho ca nghi ngờ | Tempmail vẫn đọc được mã; thay bằng số điện thoại |
| Event `account.registered`, `trial.claim_audit`, `trial.expired` | Không service nào thật sự cần; `EXPIRED` tính lúc đọc |
| Xử lý event sai thứ tự ở S3 | Mỗi claim chỉ phát một event cuối |
| Ghép cụm cố định, gộp cụm, `case_links` | Thay bằng hồ sơ liên quan tính lúc đọc |
| Retention, job đóng hồ sơ, bảng audit an ninh riêng | Ngoài trọng tâm SOA; ghi vào phần hạn chế |
| Backoff nhiều bậc, metric Prometheus, `/ready`, `/api/admin/stats` | Số liệu lấy bằng script; health là đủ |
| `request_hash`, `evaluation_version`, `version`, `monitored`… | Không còn cần sau khi đơn giản hóa |

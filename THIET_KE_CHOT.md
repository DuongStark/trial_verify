# THIẾT KẾ CHỐT — Hệ thống chống lạm dụng trial đa tài khoản

**Phiên bản:** v5.2 — chốt ngày 10/12/2026, rà lại với đề bài gốc ngày 11/12/2026 (mục 12), cập nhật theo code ngày 15/12/2026 (mục 13)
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
- **Giới hạn tốc độ ở NGINX** cho `/api/auth/register`: mỗi IP dồn tối đa 20 request, sau đó 10 request/phút. Vượt → `429`, chờ là được. Chỉ để chặn bot, **không** dùng để chặn người (IP công cộng có thể dùng chung cho cả nghìn người).

### Lớp 2 — Một thiết bị một trial (S2)

- Frontend lấy **dấu vân tay trình duyệt** (FingerprintJS bản mã nguồn mở) và gửi kèm khi claim.
- IP lấy từ NGINX (`X-Real-IP`), **không tin IP do client gửi**.
- S2 băm (HMAC) dấu vân tay và IP trước khi lưu vào Neo4j. Không lưu bản gốc.
- Luật quyết định ở **mục 4**.

### Lớp 3 — Số điện thoại (S1)

- Claim bị đánh giá **VERIFY** → user phải nhập số điện thoại, nhận mã 6 số, nhập lại.
- **Mỗi số điện thoại chỉ nhận trial một lần cho mỗi campaign** → `409 PHONE_ALREADY_USED`.
- SMS là **giả lập**: thư chứa mã được gửi vào Mailpit (hộp thư thử nghiệm).
- Chỉ nhận số di động Việt Nam `0xxxxxxxxx` hoặc `+84xxxxxxxxx`; lưu một dạng chuẩn `+84…` để kiểm tra trùng chính xác.
- Đúng mã → `ACTIVE`. Sai 5 lần → `REJECTED` (`422 TOO_MANY_ATTEMPTS`). Số lần sai **cộng dồn mọi mã của cùng claim**, nên xin mã mới không xóa được số lần sai. Mã hết hạn sau 10 phút; gửi lại mã sau ít nhất 60 giây.
- Đúng mã thì **không chấm điểm lại**: số điện thoại chính là bằng chứng mới, và đã được kiểm tra trùng.

### Lớp 4 — Không lộ lý do

- User bị từ chối chỉ thấy: *"Hiện chưa thể cấp bản dùng thử. Tài khoản của bạn vẫn hoạt động bình thường."*
- Claim trả cho user chỉ có trạng thái + câu thông báo (`message`), **không** có `decision`, `riskLevel`, `reasons`, `assessmentId`.
- Từ chối là **từ chối mềm**: không khóa tài khoản.
- Lý do chi tiết chỉ admin xem trong S3.

### Quy tắc nghiệp vụ (đề bài yêu cầu ít nhất 5)

| Mã | Quy tắc | Vi phạm thì |
|---|---|---|
| BR-01 | Một hộp thư chỉ đăng ký được một tài khoản, kể cả khi viết dưới dạng biến thể | 409 `EMAIL_ALREADY_EXISTS` |
| BR-02 | Không nhận email dùng một lần | 422 `DISPOSABLE_EMAIL_NOT_ALLOWED` |
| BR-03 | Phải xác minh email mới được xin trial | 403 `EMAIL_NOT_VERIFIED` |
| BR-04 | Mỗi tài khoản chỉ nhận một trial cho mỗi campaign | 409 `TRIAL_ALREADY_CLAIMED` |
| BR-05 | Gửi lại cùng một yêu cầu không tạo claim thứ hai | Trả claim cũ; dùng lại key cho campaign khác → 409 `IDEMPOTENCY_KEY_REUSED` |
| BR-06 | Không cấp trial khi chưa có kết quả chấm rủi ro | Claim giữ `PENDING_RISK_CHECK`, trả 202 |
| BR-07 | Mỗi thiết bị chỉ nhận một trial cho mỗi campaign | Claim `REJECTED` (từ chối mềm) |
| BR-08 | Ca nghi ngờ phải xác minh số điện thoại; mỗi số chỉ dùng một lần cho mỗi campaign | 409 `PHONE_ALREADY_USED` |
| BR-09 | Nhập sai mã điện thoại 5 lần thì claim bị từ chối | Claim `REJECTED` |
| BR-10 | Một claim chỉ có một kết quả chấm, không chấm lại bằng dữ liệu khác | 409 `ASSESSMENT_CONFLICT` (S2) |
| BR-11 | Mỗi claim có tối đa một hồ sơ điều tra | Event lặp bị bỏ qua (S3) |
| BR-12 | Hồ sơ chỉ được kết luận một lần, và chỉ khi đã có đủ thông tin liên quan | 409 `CASE_ALREADY_CLOSED`, 409 `CASE_NOT_READY` (S3) |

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

### Timeout và quy tắc thử lại của từng lời gọi

| Lời gọi | Timeout | Thử lại | Khi vẫn lỗi |
|---|---|---|---|
| S1 → S2 chấm điểm (POST) | 2 giây | Không thử lại ngay (user đang chờ). Retry worker quét mỗi 10 giây, mỗi claim hẹn lại sau 15 giây (S2 trả 4xx: 5 phút) | Claim giữ PENDING, trả 202 |
| S3 → S2 tài khoản liên quan (GET, chạy nền) | 3 giây | Worker thử lại mỗi 30 giây | Hồ sơ vẫn còn, enrichment `PENDING` |
| S3 → S2 đồ thị (GET, admin đang chờ) | 3 giây | Thử lại ngay 1 lần (GET không gây tác dụng phụ) | 503 `RISK_SERVICE_UNAVAILABLE` hoặc 504 `RISK_SERVICE_TIMEOUT` |
| S1 → RabbitMQ | 2 giây (chờ xác nhận) | Outbox gửi lại mỗi 2 giây | Event nằm trong outbox, không mất |
| S1 → Mailpit (SMTP) | 3 giây kết nối, 5 giây gửi | Không tự thử lại; user bấm "gửi lại mã" sau 60 giây | Mã email: đăng ký vẫn thành công. Mã SMS: `503 SMS_SEND_FAILED` |

- S2 chạy thử các câu truy vấn chấm điểm một lần lúc khởi động (warm-up). Lần chạy đầu Neo4j phải biên dịch câu truy vấn mất khoảng 8 giây, vượt timeout 2 giây của S1.

**Phân biệt hai loại lỗi:** lỗi nghiệp vụ trả 4xx (người gọi sai, gọi lại cũng vô ích). Lỗi hạ tầng trả 503 (service kia không trả lời được) hoặc 504 (service kia trả lời quá chậm).

### Vì sao dùng REST ở đây, RabbitMQ ở kia

| Luồng | Cách | Lý do |
|---|---|---|
| S1 hỏi S2 chấm điểm | REST | Cần kết quả ngay mới quyết định được |
| S3 hỏi S2 tài khoản liên quan | REST | Truy vấn đọc, cần dữ liệu trả về |
| S3 hỏi S2 đồ thị để admin xem | REST | Admin đang chờ trên màn hình; S2 lỗi thì báo 503/504 |
| S1 báo kết quả trial | RabbitMQ | User không cần chờ; S3 sập không được làm hỏng claim; không được mất event; một event, hai nơi nhận |

### Vì sao S2 phải nhận event trial

S2 tự nhớ ngay các claim nó chấm **ALLOW**. Nhưng claim **VERIFY → xác minh số điện thoại → ACTIVE** chỉ diễn ra ở S1. Không có event, S2 không biết thiết bị đó đã nhận trial, và tài khoản thứ hai trên cùng máy sẽ lọt.

---

## 3. S1 — Account & Trial

### 3.1. Dữ liệu (PostgreSQL)

**`accounts`**: `user_id`, `email_normalized` (email người dùng gõ, chữ thường, để hiển thị và gửi thư), `email_canonical` (unique, dạng chuẩn để kiểm tra trùng), `email_domain_key`, `email_verified`, `password_hash` (bcrypt 12), `role` (USER/ADMIN), `created_at`.

Danh sách tempmail: `apps/account-trial-service/data/disposable-email-domains.txt` (10.520 domain, nguồn và commit ghi ở đầu file). Đăng nhập tìm theo dạng chuẩn, nên gõ biến thể nào của cùng hộp thư cũng vào được.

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
| POST | `/api/auth/register` | public | 409 `EMAIL_ALREADY_EXISTS`, 422 `DISPOSABLE_EMAIL_NOT_ALLOWED`, 429 `TOO_MANY_REQUESTS` (NGINX) |
| POST | `/api/auth/login` | public | 401 `INVALID_CREDENTIALS` |
| POST | `/api/auth/email/verify` | USER | 422 `INVALID_CODE`, 422 `CODE_EXPIRED`, 422 `TOO_MANY_ATTEMPTS`, 409 `EMAIL_ALREADY_VERIFIED` |
| POST | `/api/auth/email/resend` | USER | 429 `RESEND_TOO_SOON`, 409 `EMAIL_ALREADY_VERIFIED` |
| GET | `/api/users/me` | USER | 401 |
| GET | `/api/trials/campaigns` | USER | 401 |
| POST | `/api/trials/claims` | USER | 400 `IDEMPOTENCY_KEY_REQUIRED`, 403 `EMAIL_NOT_VERIFIED`, 409 `TRIAL_ALREADY_CLAIMED`, 409 `IDEMPOTENCY_KEY_REUSED`, 422 `CAMPAIGN_INACTIVE` |
| GET | `/api/trials/claims` | USER | — (danh sách claim của tôi, để giao diện hiện lại trạng thái khi tải lại trang) |
| GET | `/api/trials/claims/{id}` | USER | 404 `CLAIM_NOT_FOUND` (claim của người khác cũng trả 404) |
| POST | `/api/trials/claims/{id}/phone` | USER | 409 `CLAIM_NOT_AWAITING_VERIFICATION`, 409 `PHONE_ALREADY_USED`, 429 `RESEND_TOO_SOON`, 503 `SMS_SEND_FAILED` |
| POST | `/api/trials/claims/{id}/phone/verify` | USER | 409 `CLAIM_NOT_AWAITING_VERIFICATION`, 409 `PHONE_ALREADY_USED`, 422 `INVALID_CODE` (kèm `remainingAttempts`), 422 `CODE_EXPIRED`, 422 `TOO_MANY_ATTEMPTS` |
| GET | `/health` | public | — |

- Format lỗi: `{ "code": "...", "message": "...", "details"?: [...] }`.
- Tạo claim luôn trả **202** kèm trạng thái hiện tại (có thể đã `ACTIVE`/`REJECTED`, hoặc đang `PENDING_RISK_CHECK`).
- Claim trả cho user: `{ claimId, campaignId, status, message, requestedAt, activatedAt, expiresAt }`.
- Thiếu/sai JWT ở **cả 3 service** → 401 `AUTH_TOKEN_MISSING` / `AUTH_TOKEN_INVALID`. Dữ liệu sai định dạng → 400 `VALIDATION_ERROR`, `details: [{ field, errors }]`.
- Tài liệu OpenAPI: mỗi service phục vụ `/docs` (nội bộ); `scripts/export-openapi.sh` xuất ra `docs/openapi/*.yaml`.

### 3.3. Luồng claim

1. Kiểm tra JWT, email đã xác minh, campaign còn bật, `Idempotency-Key` có mặt.
2. Tạo claim `PENDING_RISK_CHECK`, lưu kèm `visitor_id` và `client_ip` (lấy từ header `X-Real-IP` do NGINX ghi). Chỉ là một lệnh insert; unique constraint của PostgreSQL là chốt chặn khi hai request trùng chạy song song.
   - Trùng (user, key) cùng campaign → trả claim cũ. Khác campaign → 409 `IDEMPOTENCY_KEY_REUSED`.
   - Trùng (user, campaign) với key khác → 409 `TRIAL_ALREADY_CLAIMED`.
3. Gọi S2 qua circuit breaker (timeout 2 giây).
   - Lỗi hạ tầng (timeout, mất kết nối, 5xx) hoặc cầu dao đang ngắt → giữ `PENDING_RISK_CHECK`, ghi `last_error`, hẹn `next_retry_at` = bây giờ + 15 giây.
   - S2 trả 4xx → cũng giữ PENDING, ghi `last_error`, nhưng hẹn thử lại **thưa hơn** (5 phút) và không tính vào cầu dao. 4xx chỉ xảy ra khi code/cấu hình của chính hệ thống sai (client không tự gây ra được, vì S1 kiểm tra `visitorId` chặt hơn S2); sửa xong thì claim tự chạy tiếp, không kẹt PENDING mãi. Không chuyển REJECTED, vì như vậy là phạt người dùng vì lỗi của hệ thống.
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
- Gọi lại S2 với cùng `claimId` (S2 idempotent theo `claimId`). Lỗi → `retry_count + 1`, hẹn lại sau 15 giây (S2 trả 4xx: sau 5 phút).
- Không bao giờ tự cấp trial khi S2 lỗi.

### 3.6. Outbox publisher

- Mỗi 2 giây: lấy tối đa 50 dòng `NEW` theo thứ tự tạo.
- Gửi RabbitMQ (message persistent, **publisher confirm**). RabbitMQ xác nhận xong mới đánh dấu `SENT`.
- Chỉ gửi `trial.activated.v1` và `trial.rejected.v1`. Các dòng `trial.claim_audit.v1` cũ (trước v5) bị bỏ qua.
- Lỗi → `retry_count + 1`, giữ `NEW`, **dừng lượt này** để giữ đúng thứ tự; lượt sau gửi lại.
- S1 chỉ khai báo exchange `fraud.events`; queue do bên nhận (S2, S3) tự khai báo.
- Có thể gửi trùng (gửi xong nhưng chưa kịp đánh dấu) → bên nhận chống trùng bằng inbox. Đây là **at-least-once**.

---

## 4. S2 — Graph & Risk

### 4.1. Đồ thị (Neo4j)

```text
(:User {userId})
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
"Mạng công cộng" = IP có từ 10 tài khoản trở lên trong 30 ngày. Các phép đếm chỉ xét 30 ngày gần nhất, **trừ luật 1**: lịch sử trial của thiết bị giữ suốt vòng đời campaign (nếu không, sau 30 ngày cùng thiết bị lại xin được trial).

| Thứ tự | Điều kiện | Nhóm | Kết quả | Mã lý do |
|---|---|---|---|---|
| 1 | Thiết bị đã có tài khoản khác nhận trial campaign này | D | **REJECT** | `DEVICE_ALREADY_USED_FOR_TRIAL` |
| 2 | Thiết bị gắn với ≥ 3 tài khoản khác | D | **REJECT** | `DEVICE_MANY_ACCOUNTS` |
| 3 | Không có dấu vân tay thiết bị | D | VERIFY | `DEVICE_MISSING` |
| 4 | Thiết bị gắn với 1–2 tài khoản khác | D | VERIFY | `DEVICE_SHARED` |
| 5 | IP (không phải mạng công cộng) có tài khoản khác nhận trial | N | VERIFY | `IP_RECENT_TRIAL` |
| 6 | IP này có ≥ 3 tài khoản khác gửi claim trong 10 phút qua (tính cả mạng công cộng) | V | VERIFY | `CLAIM_BURST` |
| — | Còn lại | — | ALLOW | — |

- Ghi **tất cả** mã lý do khớp, quyết định lấy mức nặng nhất.
- Mức rủi ro: ALLOW = LOW, VERIFY = MEDIUM, REJECT = HIGH.
- Nhóm **I** (danh tính) nằm ở S1: tempmail, biến thể email, số điện thoại trùng.
- IP **một mình không bao giờ dẫn tới REJECT**.
- **Không** dùng luật "tài khoản mới tạo thì nghi ngờ": người thật thường đăng ký xong là xin trial ngay, luật đó sẽ bắt gần như mọi người xác minh số điện thoại.
- Đánh đổi của luật 1: người thứ hai dùng chung máy (gia đình), hoặc hai máy cùng cấu hình bị FingerprintJS cho trùng dấu vân tay, sẽ bị từ chối oan. Chấp nhận vì từ chối là mềm (tài khoản vẫn dùng được) và hồ sơ ở S3 cho admin thấy để kết luận "từ chối oan".

### 4.3. API

| Method | Endpoint | Auth | Ghi chú |
|---|---|---|---|
| POST | `/internal/risk/assessments` | internal token | Idempotent theo `claimId`: gửi lại y hệt thì trả kết quả cũ. Cùng `claimId` nhưng khác user/campaign → 409 `ASSESSMENT_CONFLICT` |
| GET | `/internal/graph/users/{userId}/neighbors` | internal token | Tài khoản chung thiết bị/IP (bỏ mạng công cộng), tối đa 50 |
| GET | `/internal/graph/users/{userId}/graph` | internal token | Đồ thị 1 bước quanh user, tối đa 100 node; 404 `USER_NOT_IN_GRAPH` |
| GET | `/api/risk/assessments/{claimId}` | ADMIN | 404 `ASSESSMENT_NOT_FOUND` |
| GET | `/health` | public | |

- Đầu vào chấm điểm: `claimId`, `userId`, `campaignId`, `visitorId` (có thể null), `ip`.
- Kết quả chấm: `{ assessmentId, claimId, userId, campaignId, level, decision, reasons, evaluatedAt }` (HTTP 201).
- `/neighbors` trả `{ userId, neighbors: [{ userId, sharedDevices, sharedIps }] }`, chỉ xét 30 ngày; user chưa có trong đồ thị → `neighbors: []` (không 404, để enrichment của S3 vẫn xong được).
- `/graph` trả `{ nodes: [{ id, type: USER|DEVICE|IP, label }], edges: [{ source, target, type }] }` (dùng thẳng cho Cytoscape). Lấy toàn bộ hàng xóm một bước, không lọc 30 ngày. `id` dạng `user:<userId>`, `device:<key>`, `ip:<key>`; nhãn thiết bị/IP là 8 ký tự đầu của HMAC, không lộ giá trị gốc.
- Admin xem đồ thị qua S3 (`/api/cases/{id}/graph`), không gọi thẳng S2.
- S2 kiểm tra JWT admin bằng cùng `JWT_SECRET` với S1.

### 4.4. Nhận event

- Queue `risk.trial-events` chỉ nhận `trial.activated.v1` — S2 chỉ nghe thứ nó cần.
- Nhận được → ghi "user này đã nhận trial campaign X".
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

- **`fraud_cases`**: `case_id`, `claim_id` (unique), `user_id`, `campaign_id`, `case_type`, `risk_level`, `reasons_json`, `severity` (P1/P2/P3), `related_user_ids` (json), `enrichment_status` (PENDING/DONE), `enrichment_attempts`, `next_enrichment_at`, `last_error`, `status` (OPEN/CLOSED), `conclusion` (CONFIRMED_FRAUD / FALSE_POSITIVE), `conclusion_note`, `closed_at`, `created_at`.
- **`case_events`**: `id`, `case_id`, `event_type` (`CASE_CREATED`, `CASE_ENRICHED`, `CASE_CLOSED`), `payload_json`, `created_at`. **Chỉ ghi thêm, không sửa/xóa.**
- **`s3_inbox`**: `event_id`, `processed_at`.

### 5.3. Xử lý event

Trong **một transaction**: inbox đã có `eventId` → bỏ qua. Chưa có → tạo hồ sơ (nếu cần) + ghi `CASE_CREATED` + ghi inbox. Commit xong mới **ack**.

### 5.4. Bổ sung thông tin (enrichment)

- Tạo hồ sơ xong → gọi S2 `/neighbors` (timeout 3 giây) → lưu `related_user_ids`, `DONE`, ghi `CASE_ENRICHED`, tính lại severity.
- S2 lỗi → hồ sơ **vẫn còn**, giữ `PENDING`, hẹn `next_enrichment_at` = bây giờ + 30 giây. Worker quét mỗi 10 giây, xử lý hồ sơ đã đến hạn.
- Mức ưu tiên chỉ tính lại lúc enrichment. Danh sách hồ sơ liên quan (`/related`) thì tính lúc đọc, nên luôn mới.

### 5.5. Mức ưu tiên

- `AUTO_REJECT` → P1, `PHONE_VERIFICATION_FAILED` → P2, `PHONE_VERIFIED` → P3.
- Có ≥ 2 hồ sơ liên quan (của các user trong `related_user_ids`) → tăng một mức (tối đa P1).
- Mức ưu tiên **chỉ để điều tra**, không ảnh hưởng tới việc cấp trial.

### 5.6. Kết luận hồ sơ

- Admin đọc hồ sơ rồi ghi kết luận: `CONFIRMED_FRAUD` (đúng là gian lận) hoặc `FALSE_POSITIVE` (từ chối oan), kèm ghi chú.
- Chỉ kết luận được khi hồ sơ đã có đủ thông tin liên quan (enrichment `DONE`) → nếu chưa: 409 `CASE_NOT_READY`.
- Mỗi hồ sơ chỉ kết luận một lần → kết luận lại: 409 `CASE_ALREADY_CLOSED`.
- Kết luận **không đổi trạng thái trial** — quyết định cấp trial vẫn tự động 100%. Kết luận dùng để đo **tỷ lệ từ chối oan** trên dashboard, tức là đo chất lượng của bộ luật.

### 5.7. API (chỉ ADMIN)

| Method | Endpoint | Lỗi |
|---|---|---|
| GET | `/api/cases?severity=&type=&status=&limit=&offset=` | 422 `INVALID_FILTER` (cả `limit` ngoài 1–100). Trả `{ items, total, limit, offset }`, P1 trước rồi mới nhất trước |
| GET | `/api/cases/{id}` | 404 `CASE_NOT_FOUND` |
| GET | `/api/cases/{id}/events` | 404 `CASE_NOT_FOUND` |
| GET | `/api/cases/{id}/related` | 404 `CASE_NOT_FOUND` — tính lúc đọc từ `related_user_ids` |
| GET | `/api/cases/{id}/graph` | Gọi S2 trực tiếp. S2 không trả lời hoặc trả 5xx/4xx lạ → **503** `RISK_SERVICE_UNAVAILABLE`; quá 3 giây → **504** `RISK_SERVICE_TIMEOUT`; S2 trả 404 → 404 `USER_NOT_IN_GRAPH` |
| POST | `/api/cases/{id}/conclusion` | 409 `CASE_NOT_READY`, 409 `CASE_ALREADY_CLOSED`, 404 `CASE_NOT_FOUND` |
| GET | `/api/dashboard/overview` | — số hồ sơ theo loại, mức ưu tiên, trạng thái; số hồ sơ chờ enrichment; tỷ lệ từ chối oan |
| GET | `/health` | — |

USER gọi → 403 `NOT_ADMIN`.

---

## 6. RabbitMQ

- Exchange `fraud.events` (topic, durable).
- Queue `case.trial-events` (S3) nhận routing key `trial.#` (`#` khớp nhiều từ; `trial.*` chỉ khớp một từ nên không nhận được `trial.rejected.v1`). Queue `risk.trial-events` (S2) chỉ nhận `trial.activated.v1`.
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
- Cổng chỉ dành cho máy phát triển, chỉ nghe trên `127.0.0.1` (máy khác không vào được): Postgres 5432, Neo4j 7687, RabbitMQ 5672 + giao diện quản trị 15672.
- NGINX: định tuyến, chặn `/internal/`, giới hạn tốc độ `/api/auth/register` (mỗi IP dồn 20, sau đó 10 request/phút, vượt → 429 JSON), `/` → web (làm cùng React).
- Seed: campaign `PREMIUM_7_DAYS` và một tài khoản ADMIN.
- **Chạy bằng đúng một lệnh `docker compose up`** (đề bài bắt buộc, demo chiếm 3 điểm):
  - S1 và S3 tự tạo bảng và seed khi container khởi động. S2 tự tạo ràng buộc Neo4j. Các service tự khai báo exchange/queue.
  - `docker-compose.yml` có sẵn giá trị mặc định cho biến môi trường, nên không cần tạo `.env` mới chạy được.
- Script trong `scripts/`:
  - `reset-demo.sh`: đưa dữ liệu về trạng thái sạch trước khi demo (hỏi xác nhận trước khi xóa).
  - `demo.mjs`: chạy kịch bản demo 10 cảnh (lời thoại ở `explanations/kich-ban-demo.md`).
  - `fault-tests.mjs`, `evaluate-rules.mjs`, `device-rule-tests.mjs` (luật 1 khi chạy đồng thời và khi trial cũ hơn 30 ngày): mục 8; kết quả lưu ở `docs/fault-tests/`.
  - `export-openapi.sh`: xuất OpenAPI.

---

## 8. Kiểm thử

### 8.1. Fault test (có số liệu)

| Mã | Làm gì | Đo gì |
|---|---|---|
| FAULT-01 | Tắt S2, tạo claim, bật lại S2 | Claim trả 202 PENDING, không ACTIVE. So sánh tắt và bật retry worker: số claim còn kẹt PENDING sau khi S2 sống lại, thời gian tới khi xử lý xong |
| FAULT-02 | Tắt S3, tạo claim bị từ chối, bật lại S3; gửi event trùng; gửi message hỏng | Số message chờ trong queue; đúng 1 hồ sơ; event trùng bị bỏ qua; message hỏng nằm trong DLQ |
| FAULT-03 | `docker compose pause graph-risk` (S2 treo) | Thời gian phản hồi claim khi tắt và khi bật cầu dao (~2000 ms so với ~10 ms) |

### 8.2. Kịch bản đánh giá

Script tạo dữ liệu theo 5 nhóm: người bình thường, sinh viên chung wifi trường, gia đình chung máy, kẻ gian một máy nhiều tài khoản, bot gửi claim dồn dập. So sánh **chỉ dùng IP** với **bộ luật mục 4.2**: số trial gian lận bị chặn, số người thật bị từ chối oan.

Script gọi thẳng API chấm điểm của S2 trong mạng Docker, vì phải tự đặt IP và dấu vân tay cho từng tài khoản giả lập. Đi qua gateway thì mọi request đều mang IP của máy chạy script.

Với kẻ gian, `VERIFY` được tính là "đã chặn", vì muốn nhận trial họ phải có thêm một số điện thoại chưa dùng.

Hệ quả khi demo trên một máy: mọi request mang cùng IP, nên từ người dùng thứ hai trở đi thường bị `VERIFY` (luật 5, 6). Đây là hành vi đúng; trước khi demo phải chạy `reset-demo.sh`.

### 8.3. Khác

- Unit test cho từng service.
- Postman ≥ 10 request (thành công + lỗi nghiệp vụ): `docs/postman/` (30 request).
- OpenAPI: sinh bằng `@nestjs/swagger`, xuất ra `docs/openapi/*.yaml`.
- CI: GitHub Actions chạy lint + test + build cả 3 service, và kiểm tra `docker-compose.yml` hợp lệ.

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
| 11–12/12 | B1 | Dọn schema S1; S1 tự tạo bảng + seed khi khởi động; email chuẩn hóa + chặn tempmail; Mailpit + xác minh email; NGINX giới hạn tốc độ |
| 13 | B2 | Claim gửi dấu vân tay/IP; outbox kết quả; `GET /claims/{id}`; xác minh số điện thoại |
| 14 | B3 | Outbox publisher; RabbitMQ; S3 nhận event, tạo hồ sơ, inbox, DLQ |
| 15–16 | B4 | S2 thật: Neo4j, luật mục 4.2; S2 nhận event trial |
| 17 | B5 | Circuit breaker + retry worker; FAULT-01/02/03 có số liệu |
| 18 | B6 | S3 enrichment, hồ sơ liên quan, mức ưu tiên, đồ thị (503/504), kết luận hồ sơ, dashboard |
| 19 | B7 | React |
| 20 | B8 | Swagger → OpenAPI, Postman, script đánh giá, CI |
| 21 | B9 | Báo cáo PDF ≥ 30 trang (viết lại theo v5, có khai báo dùng AI), slide ≤ 10 |
| 22 | — | Dự phòng, tập demo, ôn vấn đáp |

**Nếu trễ, cắt theo thứ tự:** đồ thị Cytoscape trên giao diện → trang admin React (demo bằng Postman) → script đánh giá.
**Không cắt:** 4 lớp rào, RabbitMQ + outbox + inbox + DLQ, circuit breaker, CI (ba mục này cộng lại đủ +1,0 điểm cộng tối đa), 3 fault test, OpenAPI, Postman, chạy bằng một lệnh.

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

---

## 12. Đối chiếu với đề bài gốc (rà ngày 11/12)

Nguồn: `bai-tap-lon-yeu-cau-gui-sinh-vien_1.docx`.

| # | Đề bài yêu cầu | Đáp ứng ở đâu |
|---|---|---|
| 1 | Bài toán, người dùng, ≥ 5 quy tắc nghiệp vụ | Mục 0, 1; 12 quy tắc BR-01…BR-12 |
| 2 | Nhóm 2 người: ≥ 2 service, mã nguồn và dữ liệu riêng, giải thích vì sao chia | 3 service, 3 kho dữ liệu; mục 2 |
| 3 | Mỗi service ≥ 4 endpoint REST, ≥ 1 lỗi 4xx thể hiện quy tắc nghiệp vụ, có OpenAPI | S1: 10 endpoint; S2: 4 (409 `ASSESSMENT_CONFLICT`); S3: 7 (409 `CASE_ALREADY_CLOSED`, `CASE_NOT_READY`); mục 8.3 |
| 4 | Gateway là điểm vào duy nhất, chỉ định tuyến và áp chính sách | NGINX: định tuyến, giới hạn tốc độ, chặn `/internal/`; không có luật nghiệp vụ |
| 5 | Mọi lời gọi có timeout + quy tắc thử lại; phân biệt 4xx với 503/504; địa chỉ từ biến môi trường; `/health` | Bảng timeout ở mục 2; 503/504 ở `/api/cases/{id}/graph` |
| 6 | Luồng ≥ 2 service, xử lý lỗi giữa chừng (PENDING) | Luồng claim S1 → S2 → S3; `PENDING_RISK_CHECK` + retry worker |
| 7 | Dockerfile từng service, chạy bằng một lệnh | Mục 7 |
| 8 | Postman ≥ 10 request; ≥ 2 tình huống lỗi có số liệu trước và sau | Mục 8.1 (3 tình huống), 8.3 |
| + | RabbitMQ luồng phụ, consumer idempotent, DLQ (+0,5) | Mục 6 |
| + | Circuit breaker (+0,25) | Mục 3.4 |
| + | CI chạy test tự động (+0,25) | Mục 8.3 |
| + | JWT tại gateway (+0,25) | Không làm: điểm cộng tối đa là +1,0 và ba mục trên đã đủ |

Sản phẩm nộp: báo cáo PDF ≥ 30 trang, mã nguồn trên Git, tệp OpenAPI, Postman collection, slide ≤ 10, khai báo dùng AI trong báo cáo. Vấn đáp chấm **riêng từng thành viên**: cả hai người phải giải thích được phần mình phụ trách.

---

## 13. Thay đổi khi code (cập nhật 15/12)

Không đổi kiến trúc, bốn lớp rào hay 12 quy tắc nghiệp vụ. Chỉ sửa một lỗi thiết kế và ghi rõ các chi tiết bản v5.1 chưa nói.

| Loại | Thay đổi | Lý do |
|---|---|---|
| Sửa lỗi thiết kế | Queue S3 bind `trial.#` thay cho `trial.*` (mục 6) | `*` chỉ khớp một từ, không nhận được `trial.rejected.v1` (3 từ) |
| Thêm | `GET /api/trials/claims` (mục 3.2) | Giao diện cần hiện lại trạng thái claim khi tải lại trang |
| Thêm | Mã lỗi `TOO_MANY_ATTEMPTS`, `SMS_SEND_FAILED`, `TOO_MANY_REQUESTS`; graph trả 404 `USER_NOT_IN_GRAPH` | Có tình huống thật cần báo riêng |
| Thêm | Thống nhất mã 401 cho cả 3 service: `AUTH_TOKEN_MISSING` / `AUTH_TOKEN_INVALID` | Frontend xử lý một kiểu |
| Thêm | `GET /api/cases` có phân trang, cột `next_enrichment_at` (mục 5.2, 5.7) | Danh sách dài; worker biết khi nào thử lại |
| Thêm | S2 warm-up lúc khởi động (mục 2) | Lần chấm đầu ~8 giây vượt timeout 2 giây |
| Chốt chi tiết | Response claim chỉ có `status` + `message` (lớp rào 4) | Không lộ cách chấm |
| Chốt chi tiết | Số điện thoại Việt Nam, lưu dạng `+84…`; sai 5 lần cộng dồn mọi mã của claim (lớp rào 3) | Kiểm tra trùng chính xác; không lách bằng cách xin mã mới |
| Chốt chi tiết | Tạo claim là một lệnh insert (mục 3.3); outbox dừng lượt khi lỗi (mục 3.6) | Đã bỏ outbox audit nên không cần transaction; giữ thứ tự event |
| Chốt chi tiết | `/graph` của S2 không lọc 30 ngày, `/neighbors` có lọc (mục 4.3) | Admin xem toàn cảnh; hồ sơ liên quan chỉ tính gần đây |
| Chưa làm | Container `web`, `location /` ở gateway | Làm cùng React (B7) |
| Sửa lỗi (18/12) | S2 trả 4xx: claim hẹn thử lại sau 5 phút thay vì không bao giờ thử lại (mục 3.3, 3.5) | Trước đây claim kẹt PENDING vĩnh viễn và người dùng không xin lại được (BR-04) |
| Sửa lỗi (18/12) | Luật 1 xét trial của thiết bị trong cả campaign, không chỉ 30 ngày (mục 4.2) | Rà soát báo cáo phát hiện: sau 30 ngày cùng thiết bị xin được trial lần hai, vi phạm BR-07. Kiểm tra bằng `scripts/device-rule-tests.mjs` |
| Sửa lỗi (19/12) | Ghi sẵn `next_retry_at` ngay khi tạo claim (mục 3.3, 3.5) | Rà soát cuối: nếu S1 dừng sau khi ghi claim mà chưa kịp gọi S2, claim PENDING không có lịch hẹn nên retry worker không bao giờ nhặt lại |

# Bàn giao API cho Frontend (React)

Cập nhật 15/12/2026. Backend đã chạy đủ: `docker compose up -d --build`.
Chi tiết từng field: `docs/openapi/*.yaml` (mở bằng https://editor.swagger.io hoặc extension OpenAPI của VS Code).
Gọi thử nhanh: `docs/postman/trial-fraud.postman_collection.json`.

## 1. Kết nối

- Mọi API đi qua gateway: `http://localhost:8080`. Không gọi thẳng cổng 3001–3003 (không mở ra ngoài).
- Dev bằng Vite: proxy `/api` → `http://localhost:8080` để cùng origin, không phải xử lý CORS:
  ```ts
  // vite.config.ts
  server: { proxy: { '/api': 'http://localhost:8080' } }
  ```
- Khi đóng gói: container `web` (NGINX phục vụ file build), gateway sẽ chuyển `/` → `web`. Phần này chưa làm, cần thêm service `web` vào `docker-compose.yml` và một `location /` trong `infra/nginx/nginx.conf`.
- Đăng nhập trả JWT, hạn **1 giờ**. Gửi kèm header `Authorization: Bearer <accessToken>`. Gặp 401 thì đưa về trang đăng nhập.
- Tài khoản admin có sẵn: `admin@trial.local` / `Admin@123456`. Role đọc từ `GET /api/users/me` → `role: 'USER' | 'ADMIN'`.

## 2. Format lỗi (mọi service)

```json
{ "code": "EMAIL_ALREADY_EXISTS", "message": "Email đã được đăng ký", "details": [] }
```

- Rẽ nhánh theo `code`, không theo `message`. `message` là tiếng Việt, hiển thị được luôn.
- `400 VALIDATION_ERROR` có `details: [{ field, errors: string[] }]` → hiện lỗi dưới từng ô nhập.
- `429` khi đăng ký quá nhanh (NGINX), `code: TOO_MANY_REQUESTS`.

## 3. Luồng người dùng

### 3.1. Đăng ký → xác minh email → đăng nhập

| Bước | API | Body | Thành công | Lỗi cần xử lý |
|---|---|---|---|---|
| Đăng ký | `POST /api/auth/register` | `{ email, password }` (mật khẩu 8–72 ký tự) | 201 `{ userId, email, role, createdAt }` | 409 `EMAIL_ALREADY_EXISTS`, 422 `DISPOSABLE_EMAIL_NOT_ALLOWED`, 429 |
| Đăng nhập | `POST /api/auth/login` | `{ email, password }` | 200 `{ accessToken, tokenType: 'Bearer', expiresIn: 3600 }` | 401 `INVALID_CREDENTIALS` |
| Xác minh email | `POST /api/auth/email/verify` (cần token) | `{ code: '123456' }` | 200 `{ emailVerified: true }` | 422 `INVALID_CODE` / `CODE_EXPIRED` / `TOO_MANY_ATTEMPTS`, 409 `EMAIL_ALREADY_VERIFIED` |
| Gửi lại mã | `POST /api/auth/email/resend` (cần token) | — | 202 `{ sent: true }` | 429 `RESEND_TOO_SOON` (đợi 60 giây) |
| Hồ sơ | `GET /api/users/me` | — | 200 `{ userId, email, role, status, emailVerified, createdAt }` | 401 |

- Đăng ký xong, mã 6 số được gửi vào email. Khi dev, xem thư ở Mailpit: http://127.0.0.1:8025.
- Đăng ký **không** trả token: gọi login ngay sau đó, rồi chuyển sang màn nhập mã nếu `emailVerified = false`.

### 3.2. Xin trial

| API | Ghi chú |
|---|---|
| `GET /api/trials/campaigns` | `[{ campaignId, name, durationDays, active }]` (hiện có `PREMIUM_7_DAYS`) |
| `POST /api/trials/claims` | Header **`Idempotency-Key`** bắt buộc. Body `{ campaignId, visitorId? }`. Luôn trả **202** + claim |
| `GET /api/trials/claims` | Danh sách claim của tôi (mới nhất trước), để hiện lại trạng thái khi tải lại trang |
| `GET /api/trials/claims/:id` | Một claim. 404 `CLAIM_NOT_FOUND` |

Claim trả về (mọi API trên):

```json
{
  "claimId": "uuid", "campaignId": "PREMIUM_7_DAYS",
  "status": "PENDING_RISK_CHECK | VERIFY_REQUIRED | ACTIVE | EXPIRED | REJECTED",
  "message": "Câu thông báo hiển thị cho user",
  "requestedAt": "...", "activatedAt": null, "expiresAt": null
}
```

**Dấu vân tay thiết bị (bắt buộc làm, là lớp rào 2):**

```bash
npm i @fingerprintjs/fingerprintjs   # bản mã nguồn mở, miễn phí
```
```ts
import FingerprintJS from '@fingerprintjs/fingerprintjs';
const fp = await FingerprintJS.load();
const { visitorId } = await fp.get();   // gửi visitorId trong body claim
```

Không gửi `visitorId` vẫn được, nhưng user sẽ luôn bị bắt xác minh số điện thoại.

**Idempotency-Key:** sinh **một lần** khi user bấm nút (`crypto.randomUUID()`), giữ nguyên nếu phải gửi lại do mạng lỗi. Gửi lại cùng key thì nhận lại đúng claim cũ, không tạo claim mới.

Lỗi khi tạo claim: 403 `EMAIL_NOT_VERIFIED` (đưa sang màn xác minh email), 409 `TRIAL_ALREADY_CLAIMED`, 409 `IDEMPOTENCY_KEY_REUSED`, 422 `CAMPAIGN_INACTIVE`, 400 `IDEMPOTENCY_KEY_REQUIRED`.

### 3.3. Giao diện theo trạng thái claim

| `status` | Hiển thị | Việc FE làm |
|---|---|---|
| `PENDING_RISK_CHECK` | `message` + spinner | Hỏi lại `GET /api/trials/claims/:id` mỗi 3 giây, dừng khi trạng thái đổi (tối đa vài phút) |
| `VERIFY_REQUIRED` | Form nhập số điện thoại | Xem 3.4 |
| `ACTIVE` | "Đang dùng thử đến `expiresAt`" | — |
| `EXPIRED` | "Đã hết hạn" | — |
| `REJECTED` | Đúng `message` server trả về | **Không** gợi ý lý do, không hiện nút thử lại. Tài khoản vẫn dùng bình thường |

### 3.4. Xác minh số điện thoại (khi `VERIFY_REQUIRED`)

| Bước | API | Body | Thành công | Lỗi |
|---|---|---|---|---|
| Gửi số | `POST /api/trials/claims/:id/phone` | `{ phoneNumber: '0912345678' }` (dạng `0xxxxxxxxx` hoặc `+84xxxxxxxxx`) | 202 `{ claimId, phoneNumber, expiresInSeconds: 600, resendAfterSeconds: 60 }` | 409 `PHONE_ALREADY_USED`, 409 `CLAIM_NOT_AWAITING_VERIFICATION`, 429 `RESEND_TOO_SOON`, 503 `SMS_SEND_FAILED` |
| Nhập mã | `POST /api/trials/claims/:id/phone/verify` | `{ code: '123456' }` | 200 + claim (`ACTIVE`) | 422 `INVALID_CODE` (`details[0].remainingAttempts`), 422 `CODE_EXPIRED`, 422 `TOO_MANY_ATTEMPTS` (claim đã bị từ chối → tải lại claim), 409 `CLAIM_NOT_AWAITING_VERIFICATION` |

- "SMS" là giả lập: khi dev, mã nằm trong Mailpit, thư tiêu đề `[SMS giả lập]`.
- Nút "Gửi lại mã" = gọi lại API gửi số, sau 60 giây. Đếm ngược theo `resendAfterSeconds`.

## 4. Trang admin (chỉ role ADMIN)

User thường gọi các API này nhận 403 `NOT_ADMIN`.

| Màn hình | API | Response |
|---|---|---|
| Dashboard | `GET /api/dashboard/overview` | `{ totalCases, byType: { AUTO_REJECT, PHONE_VERIFICATION_FAILED, PHONE_VERIFIED }, bySeverity: { P1, P2, P3 }, byStatus: { OPEN, CLOSED }, pendingEnrichment, concluded: { confirmedFraud, falsePositive }, falsePositiveRate }` |
| Danh sách hồ sơ | `GET /api/cases?severity=P1&type=AUTO_REJECT&status=OPEN&limit=50&offset=0` | `{ items: Case[], total, limit, offset }`. Lọc sai → 422 `INVALID_FILTER`. Đã sắp P1 trước |
| Chi tiết | `GET /api/cases/:id` | `Case`. 404 `CASE_NOT_FOUND` |
| Lịch sử | `GET /api/cases/:id/events` | `[{ id, caseId, eventType: CASE_CREATED/CASE_ENRICHED/CASE_CLOSED, payload, createdAt }]` |
| Hồ sơ liên quan | `GET /api/cases/:id/related` | `{ caseId, relatedUserIds, relatedCases: Case[] }` |
| Đồ thị | `GET /api/cases/:id/graph` | `{ nodes: [{ id, type: USER/DEVICE/IP, label }], edges: [{ source, target, type }] }`, dùng thẳng cho Cytoscape. **503** `RISK_SERVICE_UNAVAILABLE` / **504** `RISK_SERVICE_TIMEOUT` → hiện "Không tải được đồ thị", phần còn lại của trang vẫn hiển thị |
| Kết luận | `POST /api/cases/:id/conclusion` | Body `{ conclusion: 'CONFIRMED_FRAUD' \| 'FALSE_POSITIVE', note? }` → 200 + Case. 409 `CASE_NOT_READY` (đang bổ sung thông tin, thử lại sau), 409 `CASE_ALREADY_CLOSED` |
| Kết quả chấm (tùy chọn) | `GET /api/risk/assessments/:claimId` | `{ assessmentId, claimId, userId, campaignId, level, decision, reasons, evaluatedAt }` |

`Case`:

```json
{
  "caseId": "uuid", "claimId": "uuid", "userId": "uuid", "campaignId": "PREMIUM_7_DAYS",
  "caseType": "AUTO_REJECT | PHONE_VERIFICATION_FAILED | PHONE_VERIFIED",
  "riskLevel": "HIGH", "reasons": ["DEVICE_ALREADY_USED_FOR_TRIAL"],
  "severity": "P1 | P2 | P3", "relatedUserIds": ["uuid"],
  "enrichmentStatus": "PENDING | DONE", "status": "OPEN | CLOSED",
  "conclusion": null, "conclusionNote": null, "closedAt": null, "createdAt": "..."
}
```

Nút "Kết luận" chỉ bật khi `enrichmentStatus = DONE` và `status = OPEN`.

Bảng dịch mã lý do để hiển thị cho admin:

| Mã | Nghĩa |
|---|---|
| `DEVICE_ALREADY_USED_FOR_TRIAL` | Thiết bị đã có tài khoản khác nhận trial |
| `DEVICE_MANY_ACCOUNTS` | Thiết bị gắn với từ 3 tài khoản khác |
| `DEVICE_MISSING` | Không có dấu vân tay thiết bị |
| `DEVICE_SHARED` | Thiết bị dùng chung với 1–2 tài khoản khác |
| `IP_RECENT_TRIAL` | Mạng này vừa có tài khoản khác nhận trial |
| `CLAIM_BURST` | Nhiều tài khoản xin trial dồn dập từ cùng mạng |

## 5. Lưu ý khi test FE trên một máy

Mọi request từ máy dev đều có cùng IP, nên từ user thứ hai trở đi thường bị `VERIFY_REQUIRED` (luật IP). Đây là hành vi đúng. Muốn quay về trạng thái sạch: `bash scripts/reset-demo.sh`.

# Thiết kế Frontend — VeriTrial & VeriTrial Radar (Stripe Radar Edition)

- **Ngày:** 2026-12-17
- **Phạm vi:** Ứng dụng Frontend React + TypeScript + TailwindCSS đặt tại `apps/web`, tích hợp Docker & NGINX gateway (`http://localhost:8080`).
- **Nguồn hợp đồng API:** `docs/ban-giao-fe.md`, `docs/openapi/s1-account-trial.yaml`, `docs/openapi/s2-graph-risk.yaml`, `docs/openapi/s3-fraud-case.yaml`.

---

## 1. Mục tiêu và lý do (Intent & Why)

Xây dựng giao diện hoàn chỉnh cho đồ án SOA **Multi-Account Fraud Detection**, nối đủ cả 3 microservice (S1 Account & Trial, S2 Graph & Risk, S3 Fraud Case) qua NGINX gateway.

Giao diện được thiết kế theo cảm hứng **Stripe / Stripe Radar** ở mức độ trau chuốt cao hơn bản tiêu chuẩn: nền sáng sắc nét (tối ưu cả khi dùng hằng ngày lẫn trình chiếu báo cáo trên máy chiếu), phân cấp thông tin rõ ràng, đồ thị điều tra tương tác trực quan, biểu tượng đồng nhất 100% từ thư viện icon (`lucide-react`) kết hợp **ảnh minh họa tạo riêng bằng Gemini** cho các vị trí trọng điểm (thương hiệu, hero đăng nhập, thẻ gói Premium, trạng thái rỗng).

Hệ thống phục vụ 2 nhóm người dùng trên cùng một ngôn ngữ thiết kế thống nhất:
1. **Người dùng cuối (USER):** Đăng ký tài khoản, xác minh email 6 số, xin gói dùng thử 7 ngày (`PREMIUM_7_DAYS`) kèm dấu vân tay thiết bị (`FingerprintJS`), xác minh SĐT khi hệ thống yêu cầu, và theo dõi trạng thái dùng thử mà không bị lộ lý do từ chối.
2. **Quản trị viên rủi ro (ADMIN):** Theo dõi tổng quan gian lận qua Dashboard, rà soát hàng đợi hồ sơ ưu tiên (`P1`/`P2`/`P3`), điều tra đồ thị liên kết `USER–DEVICE–IP` bằng Cytoscape, xem bằng chứng chấm rủi ro và ra kết luận thẩm định.

---

## 2. Mục tiêu, ngoài phạm vi và điều cấm kỵ

### Mục tiêu (Goals)
- Phủ 100% luồng nghiệp vụ và xử lý lỗi trong `docs/ban-giao-fe.md`.
- **Không dùng bất kỳ emoji Unicode nào** trong giao diện, thông báo hay mã nguồn; toàn bộ icon UI dùng `lucide-react`, kết hợp ảnh asset sinh riêng đặt tại `apps/web/public/assets/`.
- Giao diện chuẩn **Stripe Radar**: nền `#F6F9FC`, bề mặt `#FFFFFF`, viền mảnh `#E3E8EE`, chữ xanh mực `#0A2540`, màu nhấn tím chàm `#635BFF`, số liệu dùng `tabular-nums`, font `Inter` + `JetBrains Mono`.
- Chịu lỗi thanh lịch (graceful degradation): khi đồ thị trả `503`/`504`, chỉ khối đồ thị hiện cảnh báo và nút tải lại; toàn bộ thông tin hồ sơ, lịch sử, hồ sơ liên quan và khung kết luận vẫn hoạt động bình thường.
- Chạy được ở cả 2 chế độ:
  - Dev: `npm run dev` tại `apps/web` với Vite proxy `/api` → `http://localhost:8080`.
  - Full-stack Docker: `docker compose up -d --build` truy cập trực tiếp tại `http://localhost:8080`.

### Ngoài phạm vi (Non-Goals)
- Không có màn hình "Admin duyệt trial thủ công" (chính sách dự án là tự động 100%).
- Không sửa logic hay hợp đồng API backend (S1, S2, S3).
- Không làm nút chuyển Dark Mode (ưu tiên giao diện sáng độ tương phản cao, đồng nhất toàn cục).
- Không thêm thư viện UI nặng (MUI/AntD) làm phá vỡ phong cách Stripe; tự xây bộ component Tailwind gọn nhẹ, sắc nét.

### Điều cấm kỵ (Anti-Goals)
- **Tuyệt đối không lộ lý do từ chối cho user** khi claim ở trạng thái `REJECTED`; chỉ hiển thị đúng chuỗi `message` backend trả về, **không** gợi ý nguyên nhân, **không** hiện nút thử lại.
- **Không dùng emoji** dưới mọi hình thức.
- **Không gọi trực tiếp cổng 3001–3003** từ trình duyệt; mọi API gọi đường dẫn tương đối `/api/...`.
- **Không tự sinh `Idempotency-Key` mới khi thử lại cùng một lần bấm xin trial** do lỗi mạng; chỉ sinh key mới cho một lần chủ động bắt đầu claim mới.

---

## 3. Phương án triển khai đã chọn (Approaches)

### Các phương án đã cân nhắc
1. **Phương án A (Đã chọn): Vite + React (TypeScript) + TailwindCSS tại `apps/web`, tích hợp luôn Docker + NGINX gateway**
   - *Ưu điểm:* Khớp hoàn toàn cấu trúc repo (`apps/web`), kiểm soát kiểu dữ liệu chặt theo OpenAPI, vừa dev nhanh bằng Vite proxy vừa đóng gói thành 1 địa chỉ duy nhất `http://localhost:8080` khi bảo vệ đồ án.
   - *Đánh đổi:* Có chỉnh sửa nhẹ `docker-compose.yml` và `infra/nginx/nginx.conf` để thêm service `web` và `location /`.
2. **Phương án B (Loại): Thư mục FE độc lập, chỉ chạy `npm run dev` (không sửa Docker/NGINX)**
   - *Ưu điểm:* Không chạm vào file cấu hình hạ tầng.
   - *Đánh đổi:* Chưa hoàn thiện bước đóng gói container `web` đã ghi trong `AGENTS.md` và `docs/ban-giao-fe.md`; khi demo phải mở thêm terminal chạy Vite riêng.

**Quyết định:** Chọn **Phương án A**, bổ sung ảnh asset thiết kế riêng sinh bằng Gemini để tạo điểm nhấn cao cấp hơn bản gốc.

---

## 4. Hệ thống thiết kế & Tài nguyên ảnh (Design System & Assets)

### Thương hiệu & Bảng màu
- **Tên hiển thị:** **VeriTrial** (Cổng người dùng) & **VeriTrial Radar** (Bảng điều khiển quản trị rủi ro).
- **Bảng màu Stripe Radar:**
  - Nền trang (`canvas`): `#F6F9FC`
  - Bề mặt thẻ/bảng (`surface`): `#FFFFFF`
  - Nền phụ (`surface-subtle`): `#F7FAFC` / `#EFF3F9`
  - Viền mảnh (`border`): `#E3E8EE` (hover `#CBD5E1`)
  - Chữ chính (`ink-primary`): `#0A2540`
  - Chữ phụ (`ink-secondary`): `#425466`
  - Chữ mờ (`ink-muted`): `#697386`
  - Nhấn thương hiệu (`brand`): `#635BFF` (hover `#5449F5`, nền nhạt `#F0EFFF`)
  - Ngữ nghĩa trạng thái:
    - Thành công / `ACTIVE` / `ALLOW` / `P3` / `FALSE_POSITIVE`: chữ `#067647`, nền `#ECFDF5`, viền `#A7F3D0`
    - Cảnh báo / `VERIFY_REQUIRED` / `PENDING` / `P2`: chữ `#B45309`, nền `#FFFBEB`, viền `#FDE68A`
    - Nguy cơ cao / `P1` / `AUTO_REJECT` / `CONFIRMED_FRAUD`: chữ `#C81E1E`, nền `#FEF2F2`, viền `#FECACA`
    - Trung tính / `EXPIRED` / `CLOSED` / `REJECTED` (phía user): chữ `#334155`, nền `#F1F5F9`, viền `#CBD5E1`

### Kiểu chữ & Chiều sâu
- Font chính: `Inter` (UI) + `JetBrains Mono` (UUID, Claim ID, mã lỗi, ô nhập OTP 6 số).
- Áp dụng `font-variant-numeric: tabular-nums` cho mọi số đếm KPI, tỷ lệ %, bộ đếm ngược 60 giây, bảng dữ liệu và thời gian.
- Đổ bóng tinh tế kiểu Stripe: `0 2px 5px -1px rgba(50, 50, 93, 0.08), 0 1px 3px -1px rgba(0, 0, 0, 0.05)`.

### Ảnh asset sinh riêng bằng Gemini (`apps/web/public/assets/`)
Toàn bộ ảnh dùng phong cách đồng nhất: đồ họa 3D/isometric thủy tinh mờ tối giản (glassmorphism + ánh sáng indigo `#635BFF` và cyan trên nền sáng sạch), không chữ thừa:
1. `brand-mark.png`: Biểu tượng khiên-radar hình học tối giản cho logo navbar và tiêu đề đăng nhập.
2. `auth-hero-shield.png`: Minh họa hero cho khung bên phải trang Đăng nhập / Đăng ký (mạng lưới nút bảo mật phát sáng + khiên phân tích rủi ro trên nền xanh đen/tím chàm Stripe).
3. `trial-premium-card.png`: Hình khối lăng kính thủy tinh tím chàm cho thẻ giới thiệu gói `PREMIUM_7_DAYS`.
4. `empty-cases-clear.png`: Minh họa radar quét sạch cho trạng thái danh sách hồ sơ trống.

---

## 5. Kiến trúc kỹ thuật & Định tuyến

### Stack công nghệ (`apps/web`)
- **Build & Core:** Vite + React 19 + TypeScript (strict)
- **Styling:** TailwindCSS v4 (`@tailwindcss/vite`)
- **Routing:** `react-router-dom` (v7)
- **Icons:** `lucide-react` (duy nhất cho UI icons, `strokeWidth={1.75}`)
- **Device Fingerprint:** `@fingerprintjs/fingerprintjs` (lớp rào 2)
- **Graph Visualization:** `cytoscape` (đồ thị User–Device–IP tương tác)
- **Charts:** `recharts` (biểu đồ phân bổ Dashboard)

### Quản lý phiên & Tầng gọi API
- Lưu JWT trong `localStorage` (`veritrial_access_token`).
- Khi khởi động app có token, gọi `GET /api/users/me` để đồng bộ `{ userId, email, role, status, emailVerified, createdAt }`.
- Wrapper `apiClient` tự gắn `Authorization: Bearer <token>`, chuẩn hóa lỗi trả về `{ status, code, message, details }`.
- Khi gặp `401` trên endpoint yêu cầu đăng nhập (trừ `/api/auth/login`), tự xóa token và chuyển về `/login` kèm thông báo "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại".
- Rẽ nhánh xử lý hoàn toàn theo `code`; lỗi `400 VALIDATION_ERROR` gắn `details[{ field, errors }]` trực tiếp dưới từng trường nhập.

### Bảng điều hướng (Routes)
| Đường dẫn | Quyền | Mục đích |
|---|---|---|
| `/` | Công khai | Chuyển hướng thông minh: chưa đăng nhập → `/login`; `ADMIN` → `/admin`; `USER` chưa xác minh email → `/verify-email`; `USER` đã xác minh → `/trial`. |
| `/login` | Khách | Đăng nhập (`POST /api/auth/login`). |
| `/register` | Khách | Đăng ký (`POST /api/auth/register`) → tự động login → chuyển `/verify-email`. |
| `/verify-email` | Đã đăng nhập | Nhập mã OTP 6 số xác minh email (`POST /api/auth/email/verify`, `resend`). Nếu đã `emailVerified=true`, tự chuyển `/trial` (hoặc `/admin`). |
| `/trial` | Đã đăng nhập | Cổng người dùng: xem gói `PREMIUM_7_DAYS`, xin trial, polling kết quả, xác minh SĐT nếu `VERIFY_REQUIRED`, xem lịch sử claim. |
| `/admin` | Chỉ `ADMIN` | Radar Overview Dashboard (`GET /api/dashboard/overview` + top 5 hồ sơ OPEN). |
| `/admin/cases` | Chỉ `ADMIN` | Danh sách hồ sơ gian lận có lọc theo URL query & phân trang (`GET /api/cases`). |
| `/admin/cases/:id` | Chỉ `ADMIN` | Bàn điều tra chi tiết hồ sơ (Đồ thị Cytoscape, Hồ sơ liên quan, Lịch sử sự kiện, Kết quả chấm S2, Khung kết luận). |

---

## 6. Đặc tả từng màn hình & Luồng tương tác

### 6.1. Đăng nhập (`/login`) & Đăng ký (`/register`)
- Bố cục **2 cột bất đối xứng** kiểu Stripe:
  - **Cột trái (Form):** Logo `brand-mark.png` + tiêu đề rõ ràng, input email/mật khẩu (8–72 ký tự khi đăng ký), nút hiện/ẩn mật khẩu (`Eye`/`EyeOff`), thông báo lỗi inline theo từng trường (`VALIDATION_ERROR`) và banner lỗi chung (`INVALID_CREDENTIALS`, `EMAIL_ALREADY_EXISTS`, `DISPOSABLE_EMAIL_NOT_ALLOWED`, `429 TOO_MANY_REQUESTS`).
  - **Cột phải (Visual Showcase — ẩn trên màn nhỏ):** Nền gradient xanh mực sâu `#0A2540` → `#132F4C` kết hợp hình `auth-hero-shield.png` và 3 điểm nổi bật của hệ thống (Xác minh đa lớp, Đồ thị thiết bị–IP, Thẩm định tự động).
- Sau `POST /api/auth/register` thành công (201), frontend gọi ngay `POST /api/auth/login` với đúng email/mật khẩu vừa tạo để lấy JWT rồi chuyển sang `/verify-email`.

### 6.2. Xác minh Email (`/verify-email`)
- Thẻ trung tâm gọn gàng hiển thị địa chỉ email đang xác minh.
- **Bộ nhập OTP 6 ô rời** (`OtpInput` component): hỗ trợ gõ tự nhảy ô, dán (paste) cả chuỗi 6 số, phím Backspace lùi ô, Enter để gửi.
- Nút **"Gửi lại mã"** (`POST /api/auth/email/resend`) có đồng hồ đếm ngược 60 giây; xử lý `429 RESEND_TOO_SOON`.
- Ghi chú nhỏ dành cho môi trường thử nghiệm: liên kết mở Mailpit (`http://127.0.0.1:8025`) để lấy mã 6 số.
- Xử lý đủ mã lỗi: `INVALID_CODE`, `CODE_EXPIRED`, `TOO_MANY_ATTEMPTS` (nhắc bấm gửi lại mã mới), `EMAIL_ALREADY_VERIFIED` (tải lại `/api/users/me` và chuyển `/trial`).

### 6.3. Cổng Dùng Thử Người Dùng (`/trial`)
- Thanh điều hướng trên cùng tối giản: Logo `VeriTrial`, email tài khoản + nhãn đã xác minh, nút chuyển nhanh sang `Radar Console` (chỉ hiện nếu `role === 'ADMIN'`), nút Đăng xuất.
- Khi vào trang: tải song song `GET /api/trials/campaigns`, `GET /api/trials/claims`, và nạp `FingerprintJS.load()` → `visitorId` (nếu FingerprintJS lỗi vì trình duyệt chặn, vẫn cho gửi claim không có `visitorId` đúng như hợp đồng).
- **Khối Trạng Thái Claim Hiện Tại (chọn claim mới nhất của campaign `PREMIUM_7_DAYS`):**
  1. **Chưa có claim:** Hiển thị thẻ chiến dịch `PREMIUM_7_DAYS` kèm ảnh `trial-premium-card.png`, thời lượng dùng thử (`durationDays` ngày), nút CTA **"Nhận gói dùng thử 7 ngày"**.
     - **Quy tắc `Idempotency-Key`:** Sinh 1 UUID bằng `crypto.randomUUID()` cho lần thử hiện tại và giữ trong ref/state nếu request bị lỗi mạng để bấm thử lại gửi đúng key đó; chỉ xóa key sau khi nhận phản hồi `202` hoặc lỗi nghiệp vụ cố định (`409`/`422`/`403`).
     - Xử lý lỗi `403 EMAIL_NOT_VERIFIED` (chuyển sang `/verify-email`), `409 TRIAL_ALREADY_CLAIMED` (tải lại danh sách claim), `409 IDEMPOTENCY_KEY_REUSED`, `422 CAMPAIGN_INACTIVE`.
  2. **`PENDING_RISK_CHECK`:** Hiển thị `claim.message` + icon `Loader2` xoay mượt. Tự động poll `GET /api/trials/claims/:id` mỗi **3 giây**, dừng ngay khi trạng thái khác `PENDING_RISK_CHECK` hoặc sau tối đa 60 lần (3 phút — khi đó hiện nút "Kiểm tra lại trạng thái").
  3. **`VERIFY_REQUIRED`:** Khung xác minh SĐT 2 bước ngay trong thẻ:
     - *Bước 1 (Gửi SĐT):* Nhập SĐT Việt Nam (`0xxxxxxxxx` hoặc `+84xxxxxxxxx`) → `POST /api/trials/claims/:id/phone`. Xử lý `409 PHONE_ALREADY_USED`, `429 RESEND_TOO_SOON`, `503 SMS_SEND_FAILED`, `409 CLAIM_NOT_AWAITING_VERIFICATION`.
     - *Bước 2 (Nhập mã OTP 6 số):* Dùng lại `OtpInput`, hiển thị bộ đếm ngược gửi lại mã theo `resendAfterSeconds` (60s) và ghi chú tìm thư tiêu đề `[SMS giả lập]` trong Mailpit (`http://127.0.0.1:8025`). Gửi `POST /api/trials/claims/:id/phone/verify`:
       - Thành công (`200`): cập nhật claim sang `ACTIVE`.
       - `422 INVALID_CODE`: hiện thông báo kèm số lần thử còn lại (`details[0]?.remainingAttempts`).
       - `422 CODE_EXPIRED`: nhắc bấm gửi lại mã.
       - `422 TOO_MANY_ATTEMPTS`: gọi lại `GET /api/trials/claims/:id` để đồng bộ trạng thái `REJECTED`.
  4. **`ACTIVE`:** Thẻ xanh ngọc hiển thị thời hạn (`activatedAt` → `expiresAt`) và thanh tiến độ số ngày còn lại.
  5. **`EXPIRED`:** Thẻ xám trung tính thông báo gói dùng thử đã hết hạn cùng thời điểm `expiresAt`.
  6. **`REJECTED`:** Thẻ trung tính hiển thị **nguyên văn `claim.message`**, kèm ghi chú ngắn tài khoản vẫn sử dụng bình thường các tính năng cơ bản. **Không nút thử lại, không nêu lý do, không cảnh báo gian lận.**
- **Lịch sử yêu cầu dùng thử:** Bảng gọn liệt kê toàn bộ kết quả `GET /api/trials/claims` (mã yêu cầu rút gọn, gói, thời gian gửi, trạng thái, ngày hết hạn).

### 6.4. Giao diện Quản trị — Khung Shell Stripe Radar (`/admin/*`)
- **Sidebar cố định bên trái (`240px`, ẩn thành drawer trên mobile):**
  - Header thương hiệu `VeriTrial Radar`.
  - Menu chính: `Tổng quan` (`/admin`), `Hồ sơ gian lận` (`/admin/cases`), đường dẫn chuyển nhanh `Cổng người dùng` (`/trial`).
  - **Khối trạng thái dịch vụ (Service Health):** Gọi `GET /api/health/account`, `/api/health/risk`, `/api/health/case` hiển thị 3 chỉ báo gọn (`S1 Account`, `S2 Risk`, `S3 Case`) kèm nút làm mới — rất hữu ích khi demo fault-test (tắt S2 để thấy S3 vẫn sống).
  - Chân sidebar: Email admin, vai trò `ADMIN`, nút Đăng xuất.

### 6.5. Radar Overview Dashboard (`/admin`)
- Dữ liệu từ `GET /api/dashboard/overview` + `GET /api/cases?status=OPEN&limit=5`.
- **Hàng 1 — 4 thẻ KPI chính (`tabular-nums`):**
  1. Tổng hồ sơ (`totalCases`)
  2. Hồ sơ đang mở (`byStatus.OPEN`, phụ chú đã đóng `byStatus.CLOSED`)
  3. Đang chờ bổ sung đồ thị (`pendingEnrichment`)
  4. Tỷ lệ từ chối oan (`(falsePositiveRate * 100).toFixed(1)%`, phụ chú `falsePositive / (confirmedFraud + falsePositive)`)
- **Hàng 2 — Dải mức độ ưu tiên (`P1`, `P2`, `P3`):** 3 thẻ bấm được để nhảy thẳng sang `/admin/cases?severity=P1` (hoặc P2/P3), hiển thị rõ số lượng `bySeverity.P1/P2/P3`.
- **Hàng 3 — 2 biểu đồ Recharts:**
  - Biểu đồ cột ngang: Phân bổ theo loại hồ sơ (`AUTO_REJECT`, `PHONE_VERIFICATION_FAILED`, `PHONE_VERIFIED`).
  - Biểu đồ vòng (Donut): Kết quả thẩm định (`CONFIRMED_FRAUD`, `FALSE_POSITIVE`, và `OPEN` chưa kết luận).
- **Hàng 4 — Hồ sơ ưu tiên cần xử lý:** Bảng nhanh tối đa 5 hồ sơ `OPEN` sắp theo `P1` trước, bấm vào dòng mở ngay `/admin/cases/:id`.

### 6.6. Danh sách Hồ sơ Gian lận (`/admin/cases`)
- Gọi `GET /api/cases` với query params đồng bộ lên URL (`status`, `severity`, `type`, `limit=20`, `offset`).
- **Thanh lọc kiểu Stripe Radar:**
  - Tabs trạng thái: `Tất cả`, `Đang mở (OPEN)`, `Đã đóng (CLOSED)`.
  - Chọn nhanh mức độ: `Tất cả`, `P1`, `P2`, `P3`.
  - Dropdown loại hồ sơ: `Tất cả`, `Tự động từ chối (AUTO_REJECT)`, `Xác minh SĐT thất bại`, `Đã xác minh SĐT`.
  - Nút đặt lại bộ lọc & làm mới dữ liệu.
- **Bảng hồ sơ:** Cột gồm Mức ưu tiên (`P1`/`P2`/`P3`), Mã hồ sơ (monospace + nút copy), Loại hồ sơ, Tín hiệu rủi ro (dịch sang tiếng Việt theo bảng chuẩn, tối đa 2 tag + `+N`), Liên quan (`relatedUserIds.length` tài khoản), Trạng thái bổ sung (`enrichmentStatus`), Trạng thái / Kết luận, Thời gian tạo.
- Trạng thái rỗng: hiển thị ảnh `empty-cases-clear.png` + thông điệp gọn gàng.
- Phân trang: `Trang trước / Trang sau` hiển thị rõ "Hiển thị X–Y trong tổng số Z hồ sơ".

### 6.7. Bàn Điều Tra Hồ Sơ (`/admin/cases/:id`)
Tải song song 5 nguồn dữ liệu độc lập (lỗi 1 nguồn không làm sập các nguồn khác):
- `GET /api/cases/:id` (bắt buộc; 404 hiện màn không tìm thấy hồ sơ)
- `GET /api/cases/:id/graph` (độc lập; 503/504/404 hiển thị cảnh báo tại riêng khối đồ thị)
- `GET /api/cases/:id/related`
- `GET /api/cases/:id/events`
- `GET /api/risk/assessments/:claimId` (gọi sau khi có `case.claimId`; nếu 404 hoặc lỗi vẫn không chặn trang)

**Bố cục 2 cột trên desktop (trái ~65%, phải ~35%):**
- **Thanh tiêu đề:** Breadcrumb quay lại danh sách, mã hồ sơ + nút sao chép, badge `P1`/`P2`/`P3`, badge `OPEN`/`CLOSED`, badge `enrichmentStatus`.
- **Cột trái:**
  1. **Đồ thị liên kết User–Device–IP (Cytoscape.js):**
     - Phân biệt hình dạng & màu rõ ràng:
       - `USER`: Hình tròn màu tím chàm `#635BFF` (nút `userId` trung tâm của hồ sơ có viền đôi đậm nổi bật).
       - `DEVICE`: Hình chữ nhật bo góc màu xanh dương `#0284C7`.
       - `IP`: Hình thoi/lục giác màu cam hổ phách `#D97706`.
     - Thanh công cụ góc trên: Phóng to, Thu nhỏ, Căn vừa khung, Chuyển bố cục (`Lực đẩy COSE` / `Đồng tâm`), Tải lại đồ thị.
     - Chú giải (Legend) cho 3 loại nút và số lượng nút/cạnh.
     - **Thanh xem chi tiết nút (Node Inspector):** Bấm vào bất kỳ nút nào trên đồ thị để xem Loại nút, Nhãn, ID đầy đủ (có nút copy) và số kết nối.
     - **Xử lý lỗi `503 RISK_SERVICE_UNAVAILABLE` / `504 RISK_SERVICE_TIMEOUT`:** Hiện khung trạng thái degraded chuẩn Stripe ("Không tải được đồ thị — dịch vụ Risk tạm thời không phản hồi") + nút thử lại; phần còn lại của trang giữ nguyên đầy đủ.
  2. **Hồ sơ & Tài khoản liên quan:** Danh sách chip `relatedUserIds` + bảng `relatedCases` bấm chuyển nhanh sang `/admin/cases/:relatedId`.
  3. **Dòng thời gian sự kiện (Timeline):** Hiển thị `CASE_CREATED`, `CASE_ENRICHED`, `CASE_CLOSED` theo thứ tự thời gian kèm nút mở rộng xem `payload` chi tiết.
- **Cột phải (Sticky):**
  1. **Khung Kết Luận Thẩm Định:**
     - Chỉ bật khi `enrichmentStatus === 'DONE'` và `status === 'OPEN'`.
     - Nếu `enrichmentStatus === 'PENDING'`: hiện thông báo trạng thái đang chờ bổ sung dữ liệu từ S2 + nút kiểm tra lại.
     - Khi sẵn sàng: 2 thẻ chọn `CONFIRMED_FRAUD` ("Xác nhận gian lận") và `FALSE_POSITIVE` ("Từ chối oan"), ô ghi chú tùy chọn (tối đa 1000 ký tự, có bộ đếm), nút "Lưu kết luận". Xử lý `409 CASE_NOT_READY`, `409 CASE_ALREADY_CLOSED`.
     - Khi đã `CLOSED`: hiện khung tóm tắt kết luận, ghi chú và thời gian đóng hồ sơ.
  2. **Tín hiệu Rủi ro & Kết quả chấm (S2):**
     - Hiển thị `riskLevel`, `decision`, `evaluatedAt` (từ S2 nếu có), `campaignId`, `claimId`, `userId`.
     - Danh sách `reasons` dịch chuẩn theo từ điển:
       - `DEVICE_ALREADY_USED_FOR_TRIAL` → Thiết bị đã có tài khoản khác nhận trial
       - `DEVICE_MANY_ACCOUNTS` → Thiết bị gắn với từ 3 tài khoản khác
       - `DEVICE_MISSING` → Không có dấu vân tay thiết bị
       - `DEVICE_SHARED` → Thiết bị dùng chung với 1–2 tài khoản khác
       - `IP_RECENT_TRIAL` → Mạng này vừa có tài khoản khác nhận trial
       - `CLAIM_BURST` → Nhiều tài khoản xin trial dồn dập từ cùng mạng
     - Mỗi lý do kèm mã gốc in monospace mờ phía dưới để tiện đối chiếu kỹ thuật.

---

## 7. Đóng gói Docker & Cấu hình NGINX Gateway

- **`apps/web/Dockerfile`:**
  - Stage 1 (`node:22-alpine`): cài dependencies (`npm ci`) và build Vite (`npm run build`).
  - Stage 2 (`nginx:1.27-alpine`): copy thư mục `dist/` vào `/usr/share/nginx/html` và dùng cấu hình nội bộ `apps/web/nginx.conf` có `try_files $uri $uri/ /index.html;` cùng cache dài hạn cho `/assets/*`.
- **`docker-compose.yml`:**
  - Thêm service `web` build từ `./apps/web` (không mở cổng trực tiếp ra host, chỉ mở cổng 80 trong mạng nội bộ Docker), có `healthcheck`.
  - Cập nhật `gateway.depends_on` chờ `web` ở trạng thái `service_healthy`.
- **`infra/nginx/nginx.conf`:**
  - Thêm `upstream web_upstream { server web:80; }`.
  - Thay thế `location / { return 404; }` bằng proxy chuyển về `http://web_upstream`.
  - Giữ nguyên toàn bộ route `/api/*` và giữ `location /internal/ { return 404; }`.

---

## 8. Phần để lại cho bước lập kế hoạch & cài đặt (Left to the Builder)

- Tổ chức cây thư mục chi tiết trong `apps/web/src/` (`api/`, `auth/`, `components/`, `pages/`, `types/`, `utils/`).
- Chiến lược sinh ảnh bằng tool `image-generator` và tối ưu dung lượng/tỷ lệ khung hình cho 4 asset trong `apps/web/public/assets/`.
- Bộ unit test với Vitest cho các hàm xử lý cốt lõi (API error parser, từ điển dịch mã lý do, idempotency helper, `OtpInput`, trạng thái nút kết luận).
- Tinh chỉnh responsive chi tiết cho mobile/tablet và kiểm thử end-to-end với backend thật qua gateway `http://localhost:8080`.

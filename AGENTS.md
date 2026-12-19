# AGENTS.md — Dự án Multi-Account Fraud Detection

## 1. Người dùng đang học từ đầu

- Người dùng chưa có nhiều kinh nghiệm, đang **vừa làm vừa học**.
- **Không cần code quá vội.** Ưu tiên hiểu trước, code sau.
- Mỗi lần chỉ làm **một bước nhỏ**, chạy được rồi mới sang bước tiếp.
- Không đưa ra quá nhiều file/thay đổi lớn trong một lần.
- Khi người dùng có vẻ chưa hiểu, dừng lại giải thích đơn giản hơn; không chạy tiếp.

## 2. Cách hướng dẫn mỗi bước

Mỗi bước nên có:

1. **Mục tiêu** của bước.
2. **Khái niệm mới** giải thích bằng ví dụ đời thường.
3. **Lệnh ngắn**, copy-paste được.
4. **Kết quả mong đợi**.
5. **Lỗi thường gặp** và cách sửa.
6. Yêu cầu người dùng chạy và gửi output.
7. Chỉ sau khi bước đó chạy được mới sang bước tiếp.

## 3. Cách giải thích

- Trả lời bằng tiếng Việt, câu ngắn, dễ hiểu.
- Kết luận trước, giải thích sau.
- Thuật ngữ mới phải được định nghĩa ngay.
- Dùng ví dụ cụ thể, gần gũi.
- Tránh thuật ngữ không cần thiết.
- Nếu câu trả lời dài, mở đầu bằng 3–5 dòng tóm tắt.
- Khi người dùng hỏi lại, giải thích lại từ đầu bằng cách đơn giản hơn, không lặp y nguyên.

## 4. Nguyên tắc code

- Code đơn giản, dễ đọc, đúng scope.
- Không over-engineer, không thêm feature ngoài yêu cầu.
- Không đổi kiến trúc lớn nếu chưa giải thích và được đồng ý.
- Giữ code nhất quán với cấu trúc hiện có.
- Mỗi thay đổi phải nêu rõ:
  - File nào sửa.
  - Để làm gì.
  - Chạy thử thế nào.
  - Kết quả mong đợi.
- Ưu tiên **vertical slice**: làm một luồng nhỏ chạy được trước, rồi mở rộng.

## 5. Bối cảnh dự án

- Môn **Phát triển phần mềm hướng dịch vụ (SOA)**.
- Nhóm 2 người, MVP đồ án. **Hạn nộp 22/12/2026.**
- Người dùng code bằng AI; thời gian chủ yếu dành cho **đọc hiểu**. Sau mỗi bước: hỏi 2–3 câu
  (1 câu khái niệm SOA, 1 câu "chỉ chỗ này trong code") rồi mới commit.
- Ưu tiên **đơn giản nhưng chặt chẽ, đủ công nghệ**. Mỗi công nghệ phải đặt ở chỗ có lý do thật,
  để trả lời được câu "sao phải dùng cái này".
- 3 service:
  - **S1 — Account & Trial**: tài khoản, xác minh email/điện thoại, claim, auto policy, outbox, circuit breaker.
  - **S2 — Graph & Risk**: thiết bị, IP, đồ thị Neo4j, luật quyết định D/N/V.
  - **S3 — Fraud Case**: hồ sơ, hồ sơ liên quan, mức ưu tiên, dashboard.
- Công nghệ: NestJS + TypeScript, PostgreSQL, Neo4j, RabbitMQ, NGINX, React, Mailpit.
- **Auto 100%**, không admin duyệt trial.
- **4 lớp rào**: email thật đã xác minh → một thiết bị một trial → số điện thoại cho ca nghi ngờ → không lộ lý do.
- **Thiết kế chốt: `THIET_KE_CHOT.md`** (v5.2; mục 13 ghi các thay đổi khi code ngày 15/12; v5.1 đã rà với đề bài gốc `bai-tap-lon-yeu-cau-gui-sinh-vien_1.docx` ngày 11/12;
  mục 12 là bảng đối chiếu). Bản đọc hiểu đầy đủ: `explanations/bao-cao-tong-the-v5.html`. Bản v2/v4 và đặc tả S3 cũ nằm trong `docs/archive/`,
  chỉ để tham khảo.

## 6. Trạng thái hiện tại

- **M0 xong**:
  - Node 24 LTS.
  - Docker Engine + Docker Compose.
  - Git, VS Code.
  - Repo skeleton, commit đầu tiên.
- **M1 hoàn thành**:
  - 3 service NestJS: S1, S2, S3; mỗi service có `GET /health`.
  - Unit test health pass cho cả 3.
  - Mỗi service có `Dockerfile` + `.dockerignore`.
  - `docker-compose.yml` chạy 3 service + PostgreSQL + Neo4j + RabbitMQ.
  - NGINX gateway tại `localhost:8080`; 3001–3003 chỉ nội bộ.
  - Đã kiểm tra health qua gateway, DB isolation, Neo4j, RabbitMQ.
- **M2.1 xong**:
  - Prisma schema: accounts, trial_campaigns, trial_claims, s1_outbox.
  - PrismaModule + PrismaService đã nối vào AppModule.
  - Đã tạo bảng trong PostgreSQL bằng `prisma db push`.
  - Service vẫn health OK; chưa có API nghiệp vụ.
- **M2.2 xong một phần**:
  - Seed campaign `PREMIUM_7_DAYS` bằng `prisma/seed.js` + `prisma db seed`.
  - `AuthModule` với `POST /api/auth/register`.
  - Chuẩn hóa email, hash bcrypt 12 rounds, trả 409 `EMAIL_ALREADY_EXISTS`.
  - `ValidationPipe` toàn cục, lỗi 400 `VALIDATION_ERROR` thống nhất.
  - `POST /api/auth/login` trả JWT 1 giờ; sai thông tin trả 401 `INVALID_CREDENTIALS`.
  - `JwtAuthGuard` kiểm tra Bearer token; `GET /api/users/me` trả hồ sơ hiện tại.
  - `GET /api/trials/campaigns` trả campaign active, có guard.
  - `POST /api/trials/claims` tạo claim `PENDING_RISK_CHECK` + outbox audit, idempotency bằng `Idempotency-Key`.
  - S1 gọi S2 `POST /internal/risk/assessments`; S2 có stub trả ALLOW/LOW, bảo vệ bằng `X-Internal-Token`.
  - S1 lưu `assessmentId`, `riskScore`, `riskLevel`, `decision` vào claim; S2 lỗi thì giữ PENDING và ghi `lastError`.
  - Unit test AuthService, guard, UsersService, TrialsService, RiskClient và S2 pass; đã test qua gateway.
- **Đã xong thêm (10/12)**: auto policy 3c (commit `3f6e16a`), xóa code mẫu Hello World,
  bỏ `try/catch` nuốt lỗi trong `keepPending`, viết `THIET_KE_CHOT.md`.
- **Bước tiếp theo — B1** (xem `THIET_KE_CHOT.md` mục 10):
  - [x] Dọn schema S1: bỏ `request_hash`, `evaluation_version`, `risk_score` và các cột/enum thừa;
    idempotency so `campaignId` trực tiếp; hợp đồng S1→S2 chỉ còn `claimId`, `userId`, `campaignId` (11/12).
  - [x] S1 tự tạo bảng + seed khi container khởi động (`prisma db push` không `--accept-data-loss`,
    nên schema mới làm mất dữ liệu thì container dừng thay vì xóa). `prisma` đã chuyển sang dependencies.
  - [x] Compose chạy được khi chưa có `.env`: bỏ `env_file`, mỗi service chỉ nhận biến nó dùng,
    dạng `${BIEN:-mac_dinh}`. Thêm biến mới cho service nào thì khai báo ở đúng service đó.
  - [x] Gộp biến thể email + chặn tempmail (`src/auth/email-rules.ts`, danh sách CC0 10.520 domain
    trong `data/`). DB cũ cần chạy `prisma/backfill-email-canonical.sql` một lần (đã chạy trên máy này).
  - [x] Mailpit + xác minh email (`src/auth/email-verification.service.ts`, `src/mail/`, `src/common/verification-code.ts`).
    Mã 6 số, chỉ lưu SHA-256, hạn 10 phút, sai 5 lần phải xin mã mới, xin lại sau 60 giây. Claim chặn 403 khi chưa xác minh.
    Gửi mail lỗi không làm hỏng đăng ký (timeout 3 giây, ghi log). Xem thư: http://127.0.0.1:8025.
  - [x] NGINX giới hạn tốc độ `/api/auth/register` (dồn 20, sau đó 10/phút, trả 429 JSON).
- **Đã xong toàn bộ backend (15/12, B2–B6, B8)**. Người dùng chọn "làm hết để bàn giao FE, học từng phần sau";
  khi người dùng quay lại học thì giải thích lại từng phần theo mục 2–3, không cần code thêm.
  - S1: claim gửi `visitorId` + IP (`X-Real-IP`); outbox `trial.activated.v1`/`trial.rejected.v1` cùng transaction;
    `GET /api/trials/claims[/:id]` (ẩn lý do, EXPIRED tính lúc đọc); xác minh SĐT (`phone-verification.service.ts`);
    circuit breaker tự viết (`src/common/circuit-breaker.ts`); retry worker (`claim-retry.worker.ts`);
    outbox publisher có publisher confirm (`src/outbox/`); seed admin `admin@trial.local / Admin@123456`.
  - S2: Neo4j + luật 4.2 (`risk-rules.ts` hàm thuần), neighbors/graph nội bộ, API admin, consumer `risk.trial-events`.
  - S3: Prisma, consumer `case.trial-events` (binding `trial.#`, không phải `trial.*`), inbox, DLQ, enrichment worker,
    mức ưu tiên, kết luận, dashboard, graph 503/504.
  - Swagger cả 3 service (`/docs-yaml`), xuất ra `docs/openapi/` bằng `scripts/export-openapi.sh`.
  - Postman `docs/postman/` (30 request); CI `.github/workflows/ci.yml`.
  - Script: `scripts/fault-tests.mjs` (kết quả `docs/fault-tests/`), `scripts/evaluate-rules.mjs`,
    `scripts/demo.mjs` (kịch bản `explanations/kich-ban-demo.md`), `scripts/reset-demo.sh` (xóa dữ liệu, hỏi y/N).
  - Bàn giao FE: `docs/ban-giao-fe.md`.
- **B7 xong (17–18/12)**: React `apps/web`, container `web`, `location /` ở gateway; CI chạy thêm `web`.
- **B9 (19/12)**: báo cáo cuối kỳ `Bao_cao_cuoi_ky_BTL_SOA_Nhom1.docx` + `.pdf` (60 trang, dựng từ bản giữa kỳ
  `Bao_cao_BTL_SOA_Nhom1_cap_nhat.docx`, thêm chương 3–6 và kết luận). Sửa nội dung thì sửa thẳng file docx trong Word,
  cập nhật mục lục (Update field) rồi xuất lại PDF.
- **Còn lại:** slide bảo vệ (tối đa 10 slide), tập demo và ôn vấn đáp.
- Lưu ý: S1 chạy `prisma db push` không `--accept-data-loss`; thêm ràng buộc unique mới thì phải tự push một lần
  từ host (`ACCOUNT_DATABASE_URL=...@127.0.0.1:5432/... npx prisma db push --accept-data-loss`) sau khi kiểm tra an toàn.

## 6b. Lệnh kiểm tra

- Mỗi service: `npm test`, `npm run lint`, `npm run build` (S1, S3 cần `npx prisma generate` trước).
- Toàn hệ thống: `docker compose up -d --build` → `bash scripts/reset-demo.sh` → `node scripts/demo.mjs --auto` (mọi dòng ✔).
- Sau khi chạy demo/fault test chờ ~2 phút mới đăng ký tiếp được (rate limit).

## 7. Quy ước kỹ thuật

- Node 24 LTS, npm.
- Dùng **Docker Engine**, không dùng Docker Desktop.
- Repo root: thư mục `sercure/`.
- Tài liệu giải thích do người dùng yêu cầu tạo (HTML/MD) đặt trong `explanations/`.
  - Không đặt code, Dockerfile, migration hay config vào đây.
  - Cập nhật `explanations/README.md` khi thêm file mới.
  - Tài liệu HTML mới chọn ngẫu nhiên phong cách trong `explanations/brand-styles.md`.
- Apps:
  - `apps/account-trial-service`
  - `apps/graph-risk-service`
  - `apps/fraud-case-service`
  - `apps/web`
- Infra:
  - `infra/nginx`
  - `infra/postgres/init`
- Không commit:
  - `.env`
  - `node_modules`
  - build output
- Dùng `.env.example` làm mẫu.
- Git branch `main`; commit nhỏ, rõ nghĩa.

## 8. An toàn

- Không chạy lệnh xóa dữ liệu nếu chưa giải thích và được đồng ý:
  - `rm -rf`
  - `apt purge`
  - `docker system prune -a`
  - `docker compose down -v`
- Không đọc hoặc ghi log secret.
- Không commit secret.
- Không sửa file ngoài phạm vi nếu không cần.

## 9. Khi người dùng nói "tiếp"

- Tiếp tục đúng bước tiếp theo trong checklist.
- Không nhảy cóc sang phần khác.
- Nhắc lại ngắn gọn bước trước đã xong gì.
- Đưa đúng **một bước nhỏ** tiếp theo.
- Chờ người dùng chạy và phản hồi rồi mới đi tiếp.

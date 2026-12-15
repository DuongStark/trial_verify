# Kịch bản demo hệ thống

Cập nhật: 15/12/2026 · Script chạy: `scripts/demo.mjs` · Thiết kế: `THIET_KE_CHOT.md`

## Tóm tắt

- Demo khoảng **12–15 phút**, gồm 10 cảnh. Mỗi cảnh: nói 1–2 câu → nhấn Enter → máy tự gọi API qua gateway và in kết quả.
- Cảnh 0–5: luồng nghiệp vụ và **4 lớp rào**. Cảnh 6–8: **xử lý lỗi** (PENDING + retry, circuit breaker, RabbitMQ giữ event). Cảnh 9: giới hạn tốc độ ở gateway.
- Script tự kiểm tra kết quả: mỗi dòng có ✔ (đúng như mong đợi) hoặc ✘ (sai, kèm mã mong đợi).
- **Bắt buộc reset dữ liệu trước khi demo.** Lý do: mọi request đều đi ra từ cùng một máy, nên đồ thị cũ làm luật IP bắt nhầm ngay từ người đầu tiên.

## Chuẩn bị (trước giờ demo 10 phút)

```bash
docker compose up -d --build          # một lệnh dựng cả hệ thống
docker compose ps                     # cả 8 container phải "healthy"
bash scripts/reset-demo.sh            # gõ y để xác nhận
node scripts/demo.mjs --auto          # tập dượt một lượt, mọi dòng phải là ✔
bash scripts/reset-demo.sh            # reset lại cho lần demo thật
```

Mở sẵn trên trình duyệt:

| Tab | Địa chỉ | Dùng ở cảnh |
|---|---|---|
| Mailpit (hộp thư thử nghiệm) | http://127.0.0.1:8025 | 1, 4: cho thầy thấy thư mã xác minh và "SMS giả lập" |
| RabbitMQ (app / app_pass) | http://127.0.0.1:15672 → Queues | 5, 8: queue `case.trial-events`, `fraud.dlq` |
| Terminal | `node scripts/demo.mjs` | mọi cảnh |

Phân công gợi ý (vấn đáp chấm riêng từng người): người phụ trách S1 nói cảnh 0–4, 6, 7, 9; người phụ trách S2 + S3 nói cảnh 5, 8.

## Các cảnh

Trong bảng, cột "Ý cần nói" là để nói; cột "Kết quả trên màn hình" là thứ script in ra cho mọi người xem.

### Cảnh 0 — Một cửa vào (≈ 30 giây)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| Cả hệ thống chạy bằng **một lệnh** `docker compose up`. Client chỉ thấy cổng 8080 của NGINX. | 3 health check: 200 |
| Đường `/internal/...` là API nội bộ giữa các service, gateway không cho ra ngoài. | `/internal/...` → 404 |

### Cảnh 1 — Lớp rào 1: email thật (≈ 1,5 phút)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| Email dùng một lần bị chặn ngay khi đăng ký (danh sách hơn 10.000 domain). | `mailinator.com` → 422 `DISPOSABLE_EMAIL_NOT_ALLOWED` |
| `an.nguyen@gmail.com`, `annguyen+trial2@googlemail.com`… là **cùng một hộp thư**. Hệ thống gộp chúng thành một dạng chuẩn. | Biến thể → 409 `EMAIL_ALREADY_EXISTS` |
| Chưa xác minh email thì không được xin trial. | 403 `EMAIL_NOT_VERIFIED` |
| Mở Mailpit cho xem thư mã 6 số. DB chỉ lưu bản băm SHA-256 của mã. | Xác minh → 200 |

### Cảnh 2 — Người dùng thật nhận trial (≈ 1 phút)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| S1 **cần câu trả lời ngay** nên gọi S2 bằng REST (timeout 2 giây, có circuit breaker). | 202 `ACTIVE`, có `expiresAt` sau 7 ngày |
| S2 chấm bằng đồ thị Neo4j: thiết bị mới, IP sạch → ALLOW. | |
| `Idempotency-Key`: bấm 2 lần (mạng chậm) không tạo 2 claim. | Cùng key → đúng claim cũ |
| Mỗi tài khoản một trial cho mỗi campaign (BR-04). | Key khác → 409 `TRIAL_ALREADY_CLAIMED` |

### Cảnh 3 — Lớp rào 2 + 4: kẻ gian dùng lại máy (≈ 1 phút)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| Cường tạo tài khoản mới, email thật, nhưng dùng **cùng laptop** với An. | 202 `REJECTED` |
| Từ chối là **từ chối mềm**: user chỉ thấy câu chung chung, không biết bị bắt vì luật nào, nên không dò được luật. | `message`: "Hiện chưa thể cấp bản dùng thử…" |
| Tài khoản vẫn dùng bình thường. | `/api/users/me` → 200 |

### Cảnh 4 — Lớp rào 3: số điện thoại (≈ 2 phút)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| Bình dùng máy riêng nhưng chung mạng với An (vừa nhận trial). Như vậy chưa đủ chứng cứ để từ chối, nên bắt xác minh số điện thoại. | 202 `VERIFY_REQUIRED` |
| SMS là giả lập: thư "[SMS giả lập]" vào Mailpit. Mở cho xem. | Gửi số → 202 |
| Sai mã thì báo còn mấy lần. Sai 5 lần → claim bị từ chối (BR-09). | 422 `INVALID_CODE`, `remainingAttempts: 4` |
| Đúng mã → ACTIVE, **không chấm lại**: số điện thoại chính là bằng chứng mới. | 200 `ACTIVE` |
| Dũng chặn dấu vân tay → VERIFY. Dũng mượn số của Bình thì không được: mỗi số một trial cho mỗi campaign. | 409 `PHONE_ALREADY_USED` |

### Cảnh 5 — Luồng bất đồng bộ đến S3 (≈ 2,5 phút)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| Kết quả claim được ghi **cùng transaction** với bảng outbox. Worker đẩy event lên RabbitMQ và chỉ đánh dấu đã gửi khi RabbitMQ xác nhận. Nhờ vậy không mất event. | Hồ sơ Cường: `AUTO_REJECT`, P1, lý do `DEVICE_ALREADY_USED_FOR_TRIAL` |
| Vì sao RabbitMQ chứ không REST: user không cần chờ; S3 sập không được làm hỏng claim; một event có hai nơi nhận (S2 và S3). | Hồ sơ Bình: `PHONE_VERIFIED`, P3 |
| Chỉ ADMIN xem hồ sơ. | User thường → 403 `NOT_ADMIN` |
| S3 hỏi S2 "ai liên quan" để lập hồ sơ, và xin đồ thị để admin xem. | `related` có An; đồ thị có USER/DEVICE/IP |
| Mỗi hồ sơ kết luận một lần. Kết luận **không đổi trial**, chỉ để đo tỷ lệ từ chối oan. | 200, rồi 409 `CASE_ALREADY_CLOSED` |
| Dashboard đếm hồ sơ theo loại, mức, trạng thái, tỷ lệ từ chối oan. | 200 |

### Cảnh 6 — S2 sập: PENDING + retry worker (≈ 1,5 phút)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| Tắt S2. Claim **không lỗi 500 và không tự cấp trial**, mà trả 202 `PENDING_RISK_CHECK`. | 202 `PENDING_RISK_CHECK` |
| Phân biệt lỗi: admin xem đồ thị khi S2 chết nhận **503** (lỗi hạ tầng), khác hẳn 4xx (lỗi nghiệp vụ). | 503 `RISK_SERVICE_UNAVAILABLE` |
| Bật lại S2. Retry worker 10 giây quét một lần, tự chấm lại, user không phải bấm lại. | Claim rời PENDING (thường là `VERIFY_REQUIRED` vì chung mạng) |
| Số liệu đầy đủ: `docs/fault-tests/fault01.json`. Không có worker: 5/5 claim kẹt. Có worker: xử lý xong sau ~27 giây. | |

### Cảnh 7 — S2 treo: circuit breaker (≈ 1 phút)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| S2 không chết mà **treo** (`docker compose pause`). Mỗi request phải chờ hết timeout 2 giây. | Claim 1–3: ~2000 ms (màu đỏ) |
| 3 lỗi liên tiếp → cầu dao ngắt 15 giây. Request sau trả PENDING ngay, không chờ. | Claim 4–5: ~10 ms (màu xanh) |
| Bật lại S2. Sau 15 giây cầu dao cho thử đúng 1 request (HALF_OPEN), thành công thì đóng lại; retry worker chấm nốt 5 claim. | "Sau ~20 giây: VERIFY_REQUIRED × 5" |
| Số liệu: `docs/fault-tests/fault03.json`, trung bình 2036 ms khi không có cầu dao, so với vài chục ms khi có. | |

### Cảnh 8 — S3 sập: event chờ trong RabbitMQ (≈ 1 phút)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| Tắt S3. Việc cấp trial vẫn bình thường: S3 chỉ nằm ở luồng phụ. | Giang (máy của An) → 202 `REJECTED` |
| Event nằm chờ trong queue bền vững. Mở RabbitMQ cho xem. | Queue `case.trial-events`: 1 message |
| Bật lại S3 → xử lý tiếp và lập hồ sơ. Event trùng bị bỏ qua nhờ bảng inbox; message hỏng vào `fraud.dlq` (`docs/fault-tests/fault02.json`). | Có hồ sơ `AUTO_REJECT`; queue về 0 |

### Cảnh 9 — Gateway chặn bot đăng ký (≈ 30 giây, để cuối)

| Ý cần nói | Kết quả trên màn hình |
|---|---|
| NGINX giới hạn `/api/auth/register`: dồn tối đa 20, sau đó 10 request/phút cho mỗi IP. Đây là chính sách ở gateway, không phải luật nghiệp vụ. | 30 request: khoảng 20 × 201, 10 × 429 |
| Để cuối vì sau cảnh này máy demo bị chặn đăng ký khoảng 1 phút. | |

## Khi có sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| Cảnh 2: An ra `VERIFY_REQUIRED` thay vì `ACTIVE` | Quên reset. Ctrl+C → `bash scripts/reset-demo.sh` → chạy lại. |
| Một dòng ✘ ở cảnh 6–8 | Kiểm tra `docker compose ps`. Nếu còn container dừng hoặc pause: `docker compose start graph-risk fraud-case && docker compose unpause graph-risk`. |
| Đăng ký báo 429 ngay từ đầu | Vừa chạy cảnh 9 hoặc script test. Chờ khoảng 2 phút (bucket 20 lượt hồi lại với tốc độ 10 lượt/phút). |
| Không thấy thư | Kiểm tra container `mailpit`, rồi mở http://127.0.0.1:8025. |
| Muốn demo bằng Postman | Import `docs/postman/trial-fraud.postman_collection.json` (30 request, có test tự kiểm tra). |

## Câu hỏi hay gặp khi demo

- **Tại sao user thứ hai trên cùng mạng bị bắt xác minh?** Luật 5 (`IP_RECENT_TRIAL`): IP mới có người nhận trial thì người sau phải xác minh số điện thoại. IP **một mình không bao giờ dẫn tới từ chối**, vì nhiều người thật dùng chung wifi.
- **S2 chết thì sao không cho trial luôn để khỏi mất khách?** Cho luôn thì kẻ gian chỉ cần chờ lúc S2 lỗi. Giữ PENDING rồi retry thì user chỉ phải chờ thêm vài chục giây.
- **Outbox để làm gì, sao không gửi RabbitMQ ngay trong request?** Gửi ngay thì có lúc DB ghi xong nhưng RabbitMQ chết, và event mất. Ghi outbox cùng transaction thì hoặc có cả hai, hoặc không có gì.
- **Gửi trùng event thì sao?** Outbox là at-least-once (có thể gửi hai lần). S2 chống trùng bằng node `ProcessedEvent`, S3 bằng bảng `s3_inbox`.

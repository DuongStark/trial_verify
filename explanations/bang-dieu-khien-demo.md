# Demo trên trình duyệt: thanh demo + bảng điều khiển

Dùng khi thuyết trình, thay cho việc gõ lệnh. Kịch bản chạy bằng terminal cũ vẫn còn ở `kich-ban-demo.md`.

## Chuẩn bị

```bash
docker compose up -d --build     # chờ mọi container healthy
node scripts/demo-panel.mjs      # giữ cửa sổ này mở suốt buổi demo
```

Mở 2 cửa sổ trình duyệt đặt cạnh nhau:

| Cửa sổ | Địa chỉ | Dùng để |
|---|---|---|
| Trang web | http://localhost:8080 | Đóng vai người dùng: đăng ký, xin dùng thử, xác minh số điện thoại |
| Bảng điều khiển | http://localhost:9090 | Tắt/bật/treo dịch vụ, xem outbox, queue, claim, hồ sơ S3 |

Mã xác minh email và số điện thoại đọc ở Mailpit: http://127.0.0.1:8025.

Bấm **Xóa dữ liệu demo** ở bảng điều khiển trước khi bắt đầu. Xong buổi demo nhấn `Ctrl+C` ở cửa sổ lệnh: gateway tự trở về chế độ bình thường.

## Thanh "Chế độ demo" trên trang web

Thanh màu vàng ở đầu trang, chỉ hiện khi `demo-panel.mjs` đang chạy.

- **Thiết bị**: dấu vân tay gửi cho S2. Chọn thiết bị mẫu, nhập mã khác, hoặc "Chặn dấu vân tay".
- **Mạng**: IP mà S2 nhìn thấy. Chọn IP mẫu hoặc nhập IP khác.

Lựa chọn áp dụng cho lần xin dùng thử tiếp theo. Đổi người: đăng xuất, chọn thiết bị + mạng mới, đăng ký tài khoản mới.

## Kịch bản gợi ý

| # | Trên trang web | Kết quả người dùng thấy | Chỉ cho người xem ở bảng điều khiển |
|---|---|---|---|
| 1 | An: "Laptop của An" + "Wifi nhà An" | Được dùng thử | Claim `ACTIVE / ALLOW`, outbox `SENT` |
| 2 | Cường: "Laptop của An" + "4G Viettel" | Không khả dụng | `REJECT`, lý do `DEVICE_ALREADY_USED_FOR_TRIAL`; S3 có hồ sơ `P1` |
| 3 | Bình: "Điện thoại của Bình" + "Wifi nhà An" | Phải xác minh số điện thoại | `VERIFY`, lý do `IP_RECENT_TRIAL` |
| 4 | Dũng: "Chặn dấu vân tay" + "Ký túc xá" | Phải xác minh số điện thoại | `VERIFY`, lý do `DEVICE_MISSING` |
| 5 | Tắt **RabbitMQ**, rồi một người mới xin dùng thử | Vẫn được dùng thử | Outbox `NEW`, số lần lỗi tăng dần. Bật lại: tự chuyển `SENT` |
| 6 | **Treo S2**, rồi một người mới xin dùng thử | "Đang xử lý" | Claim `PENDING_RISK_CHECK`. Bỏ treo: claim tự có kết quả |
| 7 | Tắt **S3**, làm lại cảnh 2 với thiết bị khác đã dùng | Không khả dụng | Queue `case.trial-events` có message chờ. Bật lại S3: queue về 0, hồ sơ xuất hiện |

Điểm cần nói: người dùng chỉ thấy thông báo chung, còn lý do thật chỉ có ở dữ liệu nội bộ.

## Câu hỏi hay gặp: "Client tự khai IP được à?"

Không. Bình thường gateway ghi IP từ kết nối thật (`infra/nginx/client-ip/real.conf`) và bỏ qua mọi header client gửi.
`demo-panel.mjs` khởi động lại riêng gateway với `GATEWAY_IP_MODE=demo` (`demo.conf`), khi đó gateway mới nhận header `X-Demo-IP`.
Mục đích duy nhất: mô phỏng nhiều mạng trên một máy. Không bật chế độ này ở môi trường thật.

## Bảng điều khiển làm việc thế nào

`scripts/demo-panel.mjs` là một chương trình Node nhỏ chạy trên máy demo, không phải service của hệ thống:

- Nút dịch vụ gọi `docker compose stop|start|pause|unpause` cho đúng 4 dịch vụ: S1, S2, S3, RabbitMQ.
- Các bảng đọc thẳng PostgreSQL và RabbitMQ qua `docker compose exec`, làm mới mỗi 2,5 giây.
- Chỉ nghe ở `127.0.0.1:9090`. Đổi cổng bằng biến `DEMO_PANEL_PORT`.

## Lỗi hay gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Không thấy thanh demo trên web | `demo-panel.mjs` chưa chạy, hoặc web chưa build lại: `docker compose up -d --build web` rồi tải lại trang |
| "Không bật được gateway" | Chạy `docker compose up -d` trước |
| Bật lại RabbitMQ mà outbox vẫn `NEW` | Chờ khoảng 20-30 giây để RabbitMQ khởi động xong |
| Mọi claim kẹt `PENDING_RISK_CHECK` | S2 đang bị treo hoặc tắt: xem đèn ở bảng điều khiển |

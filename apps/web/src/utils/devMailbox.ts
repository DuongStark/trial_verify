// Mã xác minh email và SMS giả lập đều gửi vào Mailpit (hộp thư nội bộ khi chạy thử).
// Khung hướng dẫn mở Mailpit chỉ có ích lúc demo, nên cho phép tắt khi build:
//   VITE_SHOW_DEV_MAILBOX=false npm run build
export const SHOW_DEV_MAILBOX = import.meta.env.VITE_SHOW_DEV_MAILBOX !== 'false';

export const DEV_MAILBOX_URL = import.meta.env.VITE_DEV_MAILBOX_URL || 'http://127.0.0.1:8025';

export const DEV_MAILBOX_LABEL = DEV_MAILBOX_URL.replace(/^https?:\/\//, '');

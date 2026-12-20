/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Đặt "false" khi build để ẩn khung hướng dẫn mở hộp thư Mailpit. */
  readonly VITE_SHOW_DEV_MAILBOX?: string;
  /** Địa chỉ Mailpit, mặc định http://127.0.0.1:8025. */
  readonly VITE_DEV_MAILBOX_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

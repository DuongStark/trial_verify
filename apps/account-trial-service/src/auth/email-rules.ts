import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Những domain coi dấu chấm trong tên là vô nghĩa: a.b@gmail.com = ab@gmail.com.
const GMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

// Đưa mọi cách viết của cùng một hộp thư về một dạng để kiểm tra trùng.
export function canonicalEmail(email: string): string {
  const lower = email.trim().toLowerCase();
  const at = lower.lastIndexOf('@');
  let name = lower.slice(0, at);
  let domain = lower.slice(at + 1);

  // Bỏ phần "+..." (an+promo@x.com → an@x.com). Tên chỉ có "+..." thì giữ nguyên.
  const plus = name.indexOf('+');
  if (plus > 0) {
    name = name.slice(0, plus);
  }

  if (GMAIL_DOMAINS.has(domain)) {
    domain = 'gmail.com';
    name = name.replaceAll('.', '');
  }

  return `${name}@${domain}`;
}

let disposableDomains: Set<string> | undefined;

// Đọc danh sách một lần, giữ trong bộ nhớ. Nguồn và commit ghi ở đầu file.
function loadDisposableDomains(): Set<string> {
  disposableDomains ??= new Set(
    readFileSync(join(process.cwd(), 'data', 'disposable-email-domains.txt'), 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#')),
  );
  return disposableDomains;
}

// Kiểm tra cả domain cha: abc.mailinator.com cũng là mailinator.com.
export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@').pop() ?? '';
  const parts = domain.split('.');
  const list = loadDisposableDomains();

  for (let i = 0; i < parts.length - 1; i++) {
    if (list.has(parts.slice(i).join('.'))) {
      return true;
    }
  }
  return false;
}

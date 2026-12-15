// Hàm dùng chung cho các script kiểm thử: gọi API qua gateway, đọc mã xác minh từ Mailpit.
import { execSync } from 'node:child_process';

export const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';
const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025/api/v1';
const RABBIT = process.env.RABBIT_API ?? 'http://127.0.0.1:15672/api';
const RABBIT_AUTH = 'Basic ' + Buffer.from('app:app_pass').toString('base64');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function api(method, path, { body, token, headers = {} } = {}) {
  const started = performance.now();
  const res = await fetch(GATEWAY + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, ms: Math.round(performance.now() - started) };
}

export async function readCode(to) {
  for (let i = 0; i < 30; i++) {
    const r = await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    if (r.messages?.length) {
      const m = await (await fetch(`${MAILPIT}/message/${r.messages[0].ID}`)).json();
      return m.Text.match(/\d{6}/)[0];
    }
    await sleep(300);
  }
  throw new Error(`Không thấy thư gửi tới ${to}`);
}

// Tạo user đã xác minh email, trả access token.
export async function createVerifiedUser() {
  const email = `test.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
  const password = 'Matkhau@123';
  for (;;) {
    const reg = await api('POST', '/api/auth/register', { body: { email, password } });
    if (reg.status === 201) break;
    // NGINX giới hạn tốc độ đăng ký: chờ rồi thử lại.
    if (reg.status === 429) await sleep(6500);
    else throw new Error(`Đăng ký lỗi ${reg.status}: ${JSON.stringify(reg.data)}`);
  }
  const login = await api('POST', '/api/auth/login', { body: { email, password } });
  const token = login.data.accessToken;
  await api('POST', '/api/auth/email/verify', { body: { code: await readCode(email) }, token });
  return { email, token };
}

export function claim(token, visitorId) {
  return api('POST', '/api/trials/claims', {
    token,
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    body: { campaignId: 'PREMIUM_7_DAYS', ...(visitorId ? { visitorId } : {}) },
  });
}

export async function adminToken() {
  const r = await api('POST', '/api/auth/login', {
    body: {
      email: process.env.ADMIN_EMAIL ?? 'admin@trial.local',
      password: process.env.ADMIN_PASSWORD ?? 'Admin@123456',
    },
  });
  return r.data.accessToken;
}

export function compose(args) {
  execSync(`docker compose ${args}`, { stdio: 'ignore' });
}

export async function waitHealthy(path, timeoutMs = 90_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      if ((await api('GET', path)).status === 200) return;
    } catch {
      // gateway có thể chưa sẵn sàng
    }
    await sleep(1000);
  }
  throw new Error(`${path} không healthy sau ${timeoutMs} ms`);
}

export async function rabbit(method, path, body) {
  const res = await fetch(RABBIT + path, {
    method,
    headers: { Authorization: RABBIT_AUTH, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

// Hỏi thẳng rabbitmqctl: số liệu của management API chỉ cập nhật mỗi 5 giây.
export function queueDepth(queue) {
  const out = execSync('docker compose exec -T rabbitmq rabbitmqctl -q list_queues name messages').toString();
  const line = out.split('\n').find((l) => l.split(/\s+/)[0] === queue);
  return line ? Number(line.trim().split(/\s+/)[1]) : 0;
}

export function publishRaw(routingKey, payload) {
  return rabbit('POST', '/exchanges/%2F/fraud.events/publish', {
    properties: { delivery_mode: 2, content_type: 'application/json' },
    routing_key: routingKey,
    payload,
    payload_encoding: 'string',
  });
}

export const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const avg = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
  return { min: sorted[0], avg, max: sorted[sorted.length - 1] };
};

// Demo từ một máy: mọi request cùng IP nên user thứ hai trở đi thường bị VERIFY (luật IP).
// Hàm này đi hết bước xác minh số điện thoại để claim thành ACTIVE.
export async function activateByPhone(token, claimId) {
  const phone = '09' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const sent = await api('POST', `/api/trials/claims/${claimId}/phone`, { token, body: { phoneNumber: phone } });
  if (sent.status !== 202) throw new Error(`Gửi số điện thoại lỗi ${sent.status}: ${JSON.stringify(sent.data)}`);
  const code = await readCode(`sms${sent.data.phoneNumber.replace('+', '')}@sms.trial.local`);
  return api('POST', `/api/trials/claims/${claimId}/phone/verify`, { token, body: { code } });
}

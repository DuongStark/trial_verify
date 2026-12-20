// Bảng điều khiển demo trên trình duyệt (xem explanations/bang-dieu-khien-demo.md).
//   node scripts/demo-panel.mjs        # mở http://localhost:9090
// Việc nó làm:
//   - Bật chế độ demo ở gateway (chọn được IP mẫu trên web). Ctrl+C thì trả gateway về bình thường.
//   - Tắt / bật / treo từng service bằng `docker compose`, thay cho việc gõ lệnh lúc thuyết trình.
//   - Đọc outbox S1, queue RabbitMQ, claim, hồ sơ S3 để người xem thấy hệ thống phản ứng.
// Đây là công cụ trình bày chạy trên máy demo, KHÔNG phải một service của hệ thống.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const PORT = Number(process.env.DEMO_PANEL_PORT ?? 9090);
const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025/api/v1';

// Chỉ cho phép đúng các service và hành động này (không nhận lệnh tùy ý từ trình duyệt).
const SERVICES = ['account-trial', 'graph-risk', 'fraud-case', 'rabbitmq'];
const ACTIONS = ['stop', 'start', 'pause', 'unpause'];

async function compose(args, env = {}) {
  const { stdout } = await run('docker', ['compose', ...args], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    maxBuffer: 8 * 1024 * 1024,
    timeout: 120_000,
  });
  return stdout;
}

// Chạy SQL trong container postgres, trả về mảng dòng (JSON).
async function sql(db, query) {
  const out = await compose([
    'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', db, '-At', '-v', 'ON_ERROR_STOP=1',
    '-c', `select coalesce(json_agg(t), '[]') from (${query}) t`,
  ]);
  return JSON.parse(out.trim() || '[]');
}

const safe = (promise) => promise.catch(() => null);

async function containers() {
  const out = await compose(['ps', '-a', '--format', 'json']);
  // Compose in mỗi container một dòng JSON (bản cũ in một mảng).
  const rows = out.trim().startsWith('[')
    ? JSON.parse(out)
    : out.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  return rows.map((c) => ({ service: c.Service, state: c.State, health: c.Health, status: c.Status }));
}

async function queues() {
  const out = await compose([
    'exec', '-T', 'rabbitmq', 'rabbitmqctl', '-q', 'list_queues', 'name', 'messages', 'consumers', '--formatter', 'json',
  ]);
  return JSON.parse(out);
}

async function demoMode() {
  const res = await fetch('http://localhost:8080/api/demo/mode', { signal: AbortSignal.timeout(1500) });
  return (await res.json()).demo === true;
}

async function readState() {
  const [services, queueList, outbox, claims, cases, ipDemo] = await Promise.all([
    safe(containers()),
    safe(queues()),
    safe(sql('account_trial_db', `
      select event_type, status, retry_count, last_error, aggregate_id, created_at, sent_at
      from s1_outbox order by created_at desc limit 8`)),
    safe(sql('account_trial_db', `
      select c.claim_id, a.email_normalized as email, c.status, c.decision, c.risk_level, c.reasons_json as reasons,
             c.visitor_id, c.client_ip, c.phone_number, c.retry_count, c.last_error, c.requested_at
      from trial_claims c join accounts a on a.user_id = c.user_id
      order by c.requested_at desc limit 8`)),
    safe(sql('fraud_case_db', `
      select claim_id, case_type, severity, risk_level, enrichment_status, status, related_user_ids, created_at
      from fraud_cases order by created_at desc limit 8`)),
    safe(demoMode()),
  ]);
  return { at: new Date().toISOString(), services, queues: queueList, outbox, claims, cases, ipDemo };
}

// Nhiều tab cùng hỏi thì dùng chung một lượt đọc.
let pending = null;
function state() {
  pending ??= readState().finally(() => { pending = null; });
  return pending;
}

// Giống scripts/reset-demo.sh nhưng không cần bash (chạy được trên Windows).
async function reset() {
  await compose(['exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'account_trial_db', '-v', 'ON_ERROR_STOP=1', '-c',
    "TRUNCATE s1_outbox, verification_codes, trial_claims; DELETE FROM accounts WHERE role = 'USER';"]);
  await compose(['exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'fraud_case_db', '-v', 'ON_ERROR_STOP=1', '-c',
    'TRUNCATE case_events, fraud_cases, s3_inbox;']);
  await compose(['exec', '-T', 'neo4j', 'cypher-shell', '-u', 'neo4j', '-p', process.env.NEO4J_PASSWORD ?? 'neo4j_pass',
    'MATCH (n) DETACH DELETE n']);
  for (const queue of ['risk.trial-events', 'case.trial-events', 'fraud.dlq']) {
    await safe(compose(['exec', '-T', 'rabbitmq', 'rabbitmqctl', 'purge_queue', queue]));
  }
  await safe(fetch(`${MAILPIT}/messages`, { method: 'DELETE' }));
}

// Đổi file cấu hình IP của gateway rồi tạo lại riêng container gateway.
async function setGatewayMode(mode) {
  await compose(['up', '-d', '--no-deps', '--force-recreate', 'gateway'], { GATEWAY_IP_MODE: mode });
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(await readFile(join(HERE, 'demo-panel.html')));
    }
    if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, await state());

    if (req.method === 'POST') {
      // Chỉ nhận lệnh từ chính trang này, không cho trang web khác gọi hộ.
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { message: 'Sai nguồn gọi' });
      const body = await readBody(req);
      if (url.pathname === '/api/service') {
        if (!SERVICES.includes(body.service) || !ACTIONS.includes(body.action)) {
          return send(res, 400, { message: 'Service hoặc hành động không hợp lệ' });
        }
        await compose([body.action, body.service]);
        console.log(`[demo] ${body.action} ${body.service}`);
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/reset') {
        await reset();
        console.log('[demo] reset dữ liệu');
        return send(res, 200, { ok: true });
      }
    }
    send(res, 404, { message: 'Không có đường dẫn này' });
  } catch (error) {
    const message = (error?.stderr || error?.message || String(error)).trim().split('\n').slice(-3).join(' ');
    send(res, 500, { message });
  }
});

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  console.log('\nĐang trả gateway về chế độ bình thường (IP thật)...');
  await safe(setGatewayMode('real'));
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log('Đang bật chế độ demo ở gateway (cho phép chọn IP mẫu)...');
try {
  await setGatewayMode('demo');
} catch (error) {
  console.error('Không bật được gateway. Hãy chạy `docker compose up -d` trước rồi thử lại.');
  console.error((error?.stderr || error?.message || '').trim());
  process.exit(1);
}
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Bảng điều khiển demo: http://localhost:${PORT}`);
  console.log('Trang web (có thanh "Chế độ demo"): http://localhost:8080');
  console.log('Nhấn Ctrl+C để dừng và trả gateway về chế độ bình thường.');
});

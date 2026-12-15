// Kịch bản demo toàn hệ thống (xem explanations/kich-ban-demo.md).
//   bash scripts/reset-demo.sh        # BẮT BUỘC chạy trước: demo cần đồ thị sạch
//   node scripts/demo.mjs             # mỗi cảnh dừng lại, nhấn Enter để đi tiếp
//   node scripts/demo.mjs --auto      # chạy liền một mạch (tập dượt / kiểm tra)
// Mọi request đi qua gateway http://localhost:8080 như người dùng thật.
import { createInterface } from 'node:readline/promises';
import {
  adminToken, api, compose, queueDepth, readCode, sleep, waitHealthy,
} from './lib/api.mjs';

const AUTO = process.argv.includes('--auto');
const rl = createInterface({ input: process.stdin, output: process.stdout });
const C = { dim: '\x1b[2m', bold: '\x1b[1m', green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', cyan: '\x1b[36m', reset: '\x1b[0m' };
const RUN = Date.now().toString(36);
const PASSWORD = 'Matkhau@123';
const DEVICE_AN = `device-laptop-an-${RUN}`;

async function scene(title, say) {
  console.log(`\n${C.bold}${C.cyan}━━━ ${title} ━━━${C.reset}`);
  if (say) console.log(`${C.yellow}Ý cần nói:${C.reset} ${say}`);
  if (!AUTO) await rl.question(`${C.dim}[Enter để chạy]${C.reset}`);
}

function show(label, res, expect) {
  const ok = expect === undefined || res.status === expect;
  const color = res.status < 300 ? C.green : res.status < 500 ? C.yellow : C.red;
  const body = typeof res.data === 'string' ? res.data.replace(/<[^>]+>|\s+/g, ' ').trim() : JSON.stringify(res.data);
  console.log(`${ok ? '✔' : `${C.red}✘ (mong đợi ${expect})${C.reset}`} ${label}`);
  console.log(`   ${color}HTTP ${res.status}${C.reset} ${C.dim}${res.ms} ms${C.reset}  ${body.length > 220 ? body.slice(0, 220) + '…' : body}`);
  return res;
}

const note = (text) => console.log(`   ${C.dim}→ ${text}${C.reset}`);

async function register(email) {
  return api('POST', '/api/auth/register', { body: { email, password: PASSWORD } });
}

// Đăng ký + đăng nhập + xác minh email (đọc mã từ Mailpit), in gọn một dòng.
async function newUser(name, email) {
  const reg = await register(email);
  if (reg.status !== 201) show(`Đăng ký ${name}`, reg, 201);
  const token = (await api('POST', '/api/auth/login', { body: { email, password: PASSWORD } })).data.accessToken;
  await api('POST', '/api/auth/email/verify', { token, body: { code: await readCode(email) } });
  note(`${name} (${email}) đã đăng ký + xác minh email`);
  return token;
}

function claim(token, visitorId, key = crypto.randomUUID()) {
  return api('POST', '/api/trials/claims', {
    token,
    headers: { 'Idempotency-Key': key },
    body: { campaignId: 'PREMIUM_7_DAYS', ...(visitorId ? { visitorId } : {}) },
  });
}

async function waitStatus(token, claimId, notStatus, timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const r = await api('GET', `/api/trials/claims/${claimId}`, { token });
    if (r.data.status !== notStatus || Date.now() > end) return r;
    await sleep(2000);
  }
}

async function caseOf(admin, claimId, timeoutMs = 20_000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const r = await api('GET', '/api/cases?limit=100', { token: admin });
    const found = (r.data.items ?? []).find((c) => c.claimId === claimId);
    if (found || Date.now() > end) return found;
    await sleep(1000);
  }
}

async function main() {
  console.log(`${C.bold}DEMO — Hệ thống chống lạm dụng trial đa tài khoản${C.reset}`);
  console.log(`${C.dim}Mở sẵn: Mailpit http://127.0.0.1:8025 · RabbitMQ http://127.0.0.1:15672 (app/app_pass)${C.reset}`);

  // ── Cảnh 0 ──────────────────────────────────────────────
  await scene('Cảnh 0. Một cửa vào duy nhất: NGINX gateway',
    'Cả hệ thống chạy bằng một lệnh docker compose up. Client chỉ thấy cổng 8080; 3 service không mở cổng ra ngoài; đường /internal bị gateway chặn.');
  for (const s of ['account', 'risk', 'case']) show(`GET /api/health/${s}`, await api('GET', `/api/health/${s}`), 200);
  show('GET /internal/graph/... (API nội bộ S2) qua gateway', await api('GET', '/internal/graph/users/x/graph'), 404);

  // ── Cảnh 1 ──────────────────────────────────────────────
  await scene('Cảnh 1. Lớp rào 1 — email thật',
    'Tempmail bị chặn; mọi biến thể của cùng một hộp Gmail bị gộp làm một; phải xác minh email mới được xin trial.');
  show('Đăng ký bằng email dùng một lần', await register(`abc.${RUN}@mailinator.com`), 422);
  const anEmail = `an.nguyen.${RUN}@gmail.com`;
  show(`Đăng ký An: ${anEmail}`, await register(anEmail), 201);
  show(`Đăng ký lại bằng biến thể: annguyen${RUN}+trial2@googlemail.com`, await register(`annguyen${RUN}+trial2@googlemail.com`), 409);
  const an = (await api('POST', '/api/auth/login', { body: { email: anEmail, password: PASSWORD } })).data.accessToken;
  show('An xin trial khi CHƯA xác minh email', await claim(an, DEVICE_AN), 403);
  const code = await readCode(anEmail);
  note(`Mã 6 số trong Mailpit: ${code} (DB chỉ lưu SHA-256 của mã)`);
  show('An xác minh email', await api('POST', '/api/auth/email/verify', { token: an, body: { code } }), 200);

  // ── Cảnh 2 ──────────────────────────────────────────────
  await scene('Cảnh 2. Người dùng bình thường nhận trial — S1 gọi S2 bằng REST',
    'S1 cần câu trả lời ngay nên gọi S2 đồng bộ (timeout 2s, có cầu dao). S2 chấm bằng đồ thị Neo4j: thiết bị mới, IP sạch → ALLOW → ACTIVE 7 ngày. Idempotency-Key: bấm 2 lần không tạo 2 claim.');
  const anKey = `an-key-${RUN}`;
  const anClaim = show('An xin trial (gửi kèm dấu vân tay thiết bị)', await claim(an, DEVICE_AN, anKey), 202);
  show('An bấm lại (cùng Idempotency-Key) → trả lại đúng claim cũ', await claim(an, DEVICE_AN, anKey), 202);
  show('An xin lần nữa bằng key khác', await claim(an, DEVICE_AN), 409);

  // ── Cảnh 3 ──────────────────────────────────────────────
  await scene('Cảnh 3. Lớp rào 2 + 4 — kẻ gian dùng lại máy của An',
    'Cùng thiết bị đã nhận trial → REJECT. Từ chối mềm: tài khoản vẫn dùng bình thường, và user chỉ thấy câu chung chung, không biết bị bắt vì luật nào.');
  const cuong = await newUser('Cường (kẻ gian)', `cuong.${RUN}@yahoo.com`);
  const cuongClaim = show('Cường xin trial trên CÙNG máy với An', await claim(cuong, DEVICE_AN), 202);
  show('Cường vẫn xem được hồ sơ tài khoản (không bị khóa)', await api('GET', '/api/users/me', { token: cuong }), 200);

  // ── Cảnh 4 ──────────────────────────────────────────────
  await scene('Cảnh 4. Lớp rào 3 — ca nghi ngờ phải xác minh số điện thoại',
    'Bình dùng máy riêng nhưng chung mạng với An (vừa có trial) → chưa đủ chứng cứ để từ chối → VERIFY. SMS giả lập gửi vào Mailpit. Mỗi số chỉ dùng được một lần cho mỗi campaign.');
  const binh = await newUser('Bình', `binh.${RUN}@outlook.com`);
  const binhClaim = show('Bình xin trial (máy khác, cùng mạng)', await claim(binh, `device-phone-binh-${RUN}`), 202);
  const phone = '09' + String(Date.now()).slice(-8);
  if (binhClaim.data.status === 'VERIFY_REQUIRED') {
    show(`Bình nhập số điện thoại ${phone}`, await api('POST', `/api/trials/claims/${binhClaim.data.claimId}/phone`, { token: binh, body: { phoneNumber: phone } }), 202);
    show('Bình nhập sai mã', await api('POST', `/api/trials/claims/${binhClaim.data.claimId}/phone/verify`, { token: binh, body: { code: '000000' } }), 422);
    const sms = await readCode(`sms84${phone.slice(1)}@sms.trial.local`);
    note(`Mã trong thư [SMS giả lập] ở Mailpit: ${sms}`);
    show('Bình nhập đúng mã → ACTIVE (không chấm lại)', await api('POST', `/api/trials/claims/${binhClaim.data.claimId}/phone/verify`, { token: binh, body: { code: sms } }), 200);
  }
  const dung = await newUser('Dũng', `dung.${RUN}@gmail.com`);
  const dungClaim = show('Dũng xin trial nhưng chặn dấu vân tay (không gửi visitorId)', await claim(dung), 202);
  show(`Dũng mượn số của Bình (${phone})`, await api('POST', `/api/trials/claims/${dungClaim.data.claimId}/phone`, { token: dung, body: { phoneNumber: phone } }), 409);

  // ── Cảnh 5 ──────────────────────────────────────────────
  await scene('Cảnh 5. Luồng bất đồng bộ: S1 → outbox → RabbitMQ → S3 lập hồ sơ',
    'Kết quả claim được ghi CÙNG transaction với bảng outbox, worker đẩy lên RabbitMQ (publisher confirm). S3 nhận event, chống trùng bằng inbox, tự lập hồ sơ và hỏi S2 các tài khoản liên quan. User không phải chờ phần này.');
  const admin = await adminToken();
  show('User thường gọi API admin', await api('GET', '/api/cases', { token: cuong }), 403);
  const cuongCase = await caseOf(admin, cuongClaim.data.claimId);
  const binhCase = await caseOf(admin, binhClaim.data.claimId);
  note(`Hồ sơ của Cường: ${cuongCase?.caseType} · mức ${cuongCase?.severity} · lý do ${JSON.stringify(cuongCase?.reasons)}`);
  note(`Hồ sơ của Bình: ${binhCase?.caseType} · mức ${binhCase?.severity}`);
  show('Admin xem danh sách hồ sơ P1 đang mở', await api('GET', '/api/cases?severity=P1&status=OPEN', { token: admin }), 200);
  show('Admin xem kết quả chấm của S2 cho claim của Cường', await api('GET', `/api/risk/assessments/${cuongClaim.data.claimId}`, { token: admin }), 200);
  if (cuongCase) {
    await sleep(1500);
    show('Hồ sơ liên quan (tài khoản chung thiết bị/IP với Cường)', await api('GET', `/api/cases/${cuongCase.caseId}/related`, { token: admin }), 200);
    const graph = show('Đồ thị quanh Cường (S3 gọi S2)', await api('GET', `/api/cases/${cuongCase.caseId}/graph`, { token: admin }), 200);
    note(`${graph.data.nodes?.length} node, ${graph.data.edges?.length} cạnh: ${graph.data.nodes?.map((n) => n.type).join(', ')}`);
    show('Lịch sử hồ sơ (chỉ ghi thêm)', await api('GET', `/api/cases/${cuongCase.caseId}/events`, { token: admin }), 200);
    show('Admin kết luận: đúng là gian lận', await api('POST', `/api/cases/${cuongCase.caseId}/conclusion`, { token: admin, body: { conclusion: 'CONFIRMED_FRAUD', note: 'Dùng lại máy của tài khoản đã nhận trial' } }), 200);
    show('Kết luận lần hai', await api('POST', `/api/cases/${cuongCase.caseId}/conclusion`, { token: admin, body: { conclusion: 'FALSE_POSITIVE' } }), 409);
  }
  show('Dashboard', await api('GET', '/api/dashboard/overview', { token: admin }), 200);

  // ── Cảnh 6 ──────────────────────────────────────────────
  await scene('Cảnh 6. S2 sập giữa chừng — PENDING + retry worker, và 503 cho admin',
    'S2 chết thì claim không lỗi 500 mà trả 202 PENDING_RISK_CHECK, KHÔNG tự cấp trial. Khi S2 sống lại, retry worker (mỗi 10s) tự chấm lại. Admin xem đồ thị lúc S2 chết nhận 503 rõ ràng.');
  const em = await newUser('Em', `em.${RUN}@gmail.com`);
  compose('stop graph-risk');
  note('Đã chạy: docker compose stop graph-risk');
  try {
    const emClaim = show('Em xin trial khi S2 đang chết', await claim(em, `device-em-${RUN}`), 202);
    if (cuongCase) show('Admin xem đồ thị khi S2 chết', await api('GET', `/api/cases/${cuongCase.caseId}/graph`, { token: admin }), 503);
    compose('start graph-risk');
    note('Đã chạy: docker compose start graph-risk — chờ retry worker…');
    await waitHealthy('/api/health/risk');
    show('Trạng thái claim của Em sau khi S2 sống lại', await waitStatus(em, emClaim.data.claimId, 'PENDING_RISK_CHECK'), 200);
  } finally {
    compose('start graph-risk');
  }

  // ── Cảnh 7 ──────────────────────────────────────────────
  await scene('Cảnh 7. S2 treo — circuit breaker',
    'S2 không chết mà treo (pause): mỗi request phải chờ hết timeout 2s. Sau 3 lần lỗi liên tiếp cầu dao ngắt 15s: request sau trả PENDING ngay, không chờ nữa.');
  const users = [];
  const khachClaims = [];
  for (let i = 1; i <= 5; i++) users.push(await newUser(`Khách ${i}`, `khach${i}.${RUN}@gmail.com`));
  compose('pause graph-risk');
  note('Đã chạy: docker compose pause graph-risk');
  try {
    for (const [i, token] of users.entries()) {
      const r = await claim(token, `device-khach-${i}-${RUN}`);
      khachClaims.push({ token, claimId: r.data.claimId });
      console.log(`   Claim ${i + 1}: ${r.data.status} — ${r.ms >= 1000 ? C.red : C.green}${r.ms} ms${C.reset}`);
    }
  } finally {
    compose('unpause graph-risk');
  }
  // Sau 15 giây cầu dao cho thử 1 request (HALF_OPEN); thành công thì đóng lại và retry worker xử lý nốt.
  note('Đã unpause S2 — chờ cầu dao đóng lại và retry worker chấm nốt 5 claim…');
  const started = Date.now();
  const after = await Promise.all(khachClaims.map((c) => waitStatus(c.token, c.claimId, 'PENDING_RISK_CHECK', 90_000)));
  note(`Sau ${Math.round((Date.now() - started) / 1000)} giây: ${after.map((r) => r.data.status).join(', ')}`);

  // ── Cảnh 8 ──────────────────────────────────────────────
  await scene('Cảnh 8. S3 sập — event không mất, chờ trong RabbitMQ',
    'S3 chết không ảnh hưởng việc cấp trial. Event nằm chờ trong queue bền vững; S3 sống lại thì xử lý tiếp và lập hồ sơ.');
  const giang = await newUser('Giang (kẻ gian)', `giang.${RUN}@gmail.com`);
  compose('stop fraud-case');
  note('Đã chạy: docker compose stop fraud-case');
  let giangClaim;
  try {
    giangClaim = show('Giang xin trial trên máy của An khi S3 đang chết', await claim(giang, DEVICE_AN), 202);
    await sleep(4000);
    note(`Số message chờ trong queue case.trial-events: ${queueDepth('case.trial-events')}`);
  } finally {
    compose('start fraud-case');
  }
  await waitHealthy('/api/health/case');
  const giangCase = await caseOf(admin, giangClaim.data.claimId);
  note(`S3 sống lại → hồ sơ: ${giangCase?.caseType} · ${giangCase?.severity} · queue còn ${queueDepth('case.trial-events')} message`);

  // ── Cảnh 9 ──────────────────────────────────────────────
  await scene('Cảnh 9. Gateway chặn bot đăng ký hàng loạt (để cuối vì sẽ khóa đăng ký ~1 phút)',
    'NGINX giới hạn /api/auth/register: mỗi IP dồn tối đa 20, sau đó 10 request/phút. Đây là chính sách ở gateway, không phải luật nghiệp vụ.');
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, i) => register(`bot${i}.${RUN}@gmail.com`)),
  );
  const count = (s) => results.filter((r) => r.status === s).length;
  note(`30 request đăng ký dồn dập: ${count(201)} × 201, ${count(429)} × 429`);

  console.log(`\n${C.bold}${C.green}Hết demo.${C.reset} Dashboard: GET /api/dashboard/overview · Thư: http://127.0.0.1:8025`);
}

try {
  await main();
} finally {
  rl.close();
}

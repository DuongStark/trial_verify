// Kịch bản đánh giá (THIET_KE_CHOT mục 8.2): so sánh "chỉ dùng IP" với bộ luật mục 4.2.
// Chạy BÊN TRONG container S2 để tự đặt IP + dấu vân tay cho từng tài khoản giả lập:
//   docker compose exec -T graph-risk node --input-type=module - < scripts/evaluate-rules.mjs
// Mỗi lần chạy dùng campaign, thiết bị, IP ngẫu nhiên mới nên không lẫn với dữ liệu cũ.
const S2 = 'http://127.0.0.1:3002/internal/risk/assessments';
const run = Math.random().toString(36).slice(2, 8);
const campaignId = `EVAL_${run}`;
const ipBase = `10.${Math.floor(Math.random() * 200) + 20}.${Math.floor(Math.random() * 250)}`;
let seq = 0;
const ip = (n) => `${ipBase}.${n}`;
const device = (name) => `${run}-${name}`;

// Mỗi request: một tài khoản mới xin trial. legit = người thật.
const requests = [];
const add = (group, legit, visitorId, clientIp) =>
  requests.push({ group, legit, visitorId, ip: clientIp, userId: crypto.randomUUID() });

for (let i = 0; i < 20; i++) add('1. Người bình thường', true, device(`normal-${i}`), ip(10 + i));
for (let i = 0; i < 15; i++) add('2. Sinh viên chung wifi trường', true, device(`student-${i}`), ip(100));
add('3. Gia đình chung máy', true, device('family'), ip(101));
add('3. Gia đình chung máy', true, device('family'), ip(101));
add('3. Gia đình chung máy', true, device('family'), ip(101));
// Kẻ gian: tài khoản đầu tiên coi như hợp lệ (lần đầu dùng thử), các tài khoản sau là gian lận.
add('4. Kẻ gian một máy nhiều tài khoản', true, device('fraud'), ip(150));
for (let i = 1; i < 10; i++) add('4. Kẻ gian một máy nhiều tài khoản', false, device('fraud'), ip(150 + (i % 3)));
for (let i = 0; i < 10; i++) add('5. Bot gửi claim dồn dập', false, null, ip(200));

// Cách cũ: mỗi IP chỉ một trial.
const ipGranted = new Set();
const ipOnly = (r) => {
  if (ipGranted.has(r.ip)) return 'REJECT';
  ipGranted.add(r.ip);
  return 'ALLOW';
};

const results = [];
for (const r of requests) {
  const res = await fetch(S2, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Token': process.env.INTERNAL_SERVICE_TOKEN },
    body: JSON.stringify({
      claimId: crypto.randomUUID(),
      userId: r.userId,
      campaignId,
      visitorId: r.visitorId,
      ip: r.ip,
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`S2 trả ${res.status}: ${JSON.stringify(body)}`);
  seq++;
  results.push({ ...r, rules: body.decision, reasons: body.reasons, ipOnly: ipOnly(r) });
}

// VERIFY coi như "đã chặn" với kẻ gian (phải có số điện thoại mới, chưa dùng).
const summarize = (key) => {
  const fraud = results.filter((r) => !r.legit);
  const legit = results.filter((r) => r.legit);
  return {
    fraudAttempts: fraud.length,
    fraudGranted: fraud.filter((r) => r[key] === 'ALLOW').length,
    fraudBlocked: fraud.filter((r) => r[key] !== 'ALLOW').length,
    legitUsers: legit.length,
    legitRejected: legit.filter((r) => r[key] === 'REJECT').length,
    legitAskedPhone: legit.filter((r) => r[key] === 'VERIFY').length,
    legitAllowed: legit.filter((r) => r[key] === 'ALLOW').length,
  };
};

const byGroup = {};
for (const r of results) {
  const g = (byGroup[r.group] ??= { total: 0, rules: {}, ipOnly: {}, reasons: {} });
  g.total++;
  g.rules[r.rules] = (g.rules[r.rules] ?? 0) + 1;
  g.ipOnly[r.ipOnly] = (g.ipOnly[r.ipOnly] ?? 0) + 1;
  for (const reason of r.reasons) g.reasons[reason] = (g.reasons[reason] ?? 0) + 1;
}

console.log(JSON.stringify({ campaignId, requests: seq, ipOnly: summarize('ipOnly'), rules: summarize('rules'), byGroup }, null, 2));

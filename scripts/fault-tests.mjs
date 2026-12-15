// Fault test có số liệu (THIET_KE_CHOT mục 8.1). Chạy khi cả hệ thống đang chạy bằng docker compose.
//   node scripts/fault-tests.mjs fault01   # S2 sập: so sánh bật/tắt retry worker
//   node scripts/fault-tests.mjs fault02   # S3 sập + event trùng + message hỏng
//   node scripts/fault-tests.mjs fault03   # S2 treo: so sánh bật/tắt circuit breaker
//   node scripts/fault-tests.mjs all
// Kết quả in ra màn hình và lưu vào docs/fault-tests/<tên>.json.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  activateByPhone, adminToken, api, claim, compose, createVerifiedUser, publishRaw,
  queueDepth, sleep, stats, waitHealthy,
} from './lib/api.mjs';

const save = (name, data) => {
  mkdirSync('docs/fault-tests', { recursive: true });
  writeFileSync(`docs/fault-tests/${name}.json`, JSON.stringify(data, null, 2));
  console.log(JSON.stringify(data, null, 2));
};

// Khởi động lại S1 với biến môi trường bật/tắt tính năng cần so sánh.
async function restartS1(env) {
  const prefix = Object.entries(env).map(([k, v]) => `${k}=${v}`).join(' ');
  execSync(`${prefix} docker compose up -d --force-recreate account-trial`, { stdio: 'ignore' });
  await sleep(3000);
  await waitHealthy('/api/health/account');
}

async function fault01Run(retryWorker, n = 5) {
  await restartS1({ RETRY_WORKER_ENABLED: retryWorker, CIRCUIT_BREAKER_ENABLED: true });
  const users = [];
  for (let i = 0; i < n; i++) users.push(await createVerifiedUser());
  compose('stop graph-risk');
  const claims = [];
  for (const u of users) {
    const r = await claim(u.token, `fault01-${crypto.randomUUID()}`);
    claims.push({ token: u.token, claimId: r.data.claimId, httpStatus: r.status, status: r.data.status });
  }
  const pendingWhileDown = claims.filter((c) => c.status === 'PENDING_RISK_CHECK').length;
  const activeWhileDown = claims.filter((c) => c.status === 'ACTIVE').length;
  compose('start graph-risk');
  const restartedAt = Date.now();
  await waitHealthy('/api/health/risk');
  let stillPending = n;
  let doneAfterMs = null;
  while (Date.now() - restartedAt < 90_000) {
    const statuses = await Promise.all(
      claims.map((c) => api('GET', `/api/trials/claims/${c.claimId}`, { token: c.token })),
    );
    stillPending = statuses.filter((s) => s.data.status === 'PENDING_RISK_CHECK').length;
    if (stillPending === 0) {
      doneAfterMs = Date.now() - restartedAt;
      break;
    }
    await sleep(2000);
  }
  return {
    retryWorker,
    claims: n,
    httpStatuses: [...new Set(claims.map((c) => c.httpStatus))],
    pendingWhileS2Down: pendingWhileDown,
    activeWhileS2Down: activeWhileDown,
    stillPendingAfter90s: stillPending,
    msUntilAllProcessedAfterS2Back: doneAfterMs,
  };
}

async function fault01() {
  const off = await fault01Run(false);
  const on = await fault01Run(true);
  await restartS1({ RETRY_WORKER_ENABLED: true, CIRCUIT_BREAKER_ENABLED: true });
  save('fault01', { test: 'FAULT-01 S2 sập rồi sống lại', withoutRetryWorker: off, withRetryWorker: on });
}

async function fault03Run(breaker, n = 8) {
  await restartS1({ CIRCUIT_BREAKER_ENABLED: breaker, RETRY_WORKER_ENABLED: true });
  const users = [];
  for (let i = 0; i < n; i++) users.push(await createVerifiedUser());
  compose('pause graph-risk');
  const latencies = [];
  const statuses = [];
  try {
    for (const u of users) {
      const r = await claim(u.token, `fault03-${crypto.randomUUID()}`);
      latencies.push(r.ms);
      statuses.push(r.data.status);
    }
  } finally {
    compose('unpause graph-risk');
  }
  return {
    circuitBreaker: breaker,
    claims: n,
    latenciesMs: latencies,
    ...stats(latencies),
    statuses: [...new Set(statuses)],
  };
}

async function fault03() {
  const off = await fault03Run(false);
  const on = await fault03Run(true);
  await restartS1({ RETRY_WORKER_ENABLED: true, CIRCUIT_BREAKER_ENABLED: true });
  save('fault03', { test: 'FAULT-03 S2 treo (docker compose pause)', withoutBreaker: off, withBreaker: on });
}

async function casesForClaim(token, claimId) {
  const r = await api('GET', '/api/cases?limit=100', { token });
  const list = Array.isArray(r.data) ? r.data : (r.data.items ?? r.data.data ?? []);
  return list.filter((c) => c.claimId === claimId);
}

async function fault02() {
  const admin = await adminToken();
  const visitorId = `fault02-${crypto.randomUUID()}`;
  const first = await createVerifiedUser();
  const second = await createVerifiedUser();
  // Người thứ nhất nhận trial trên thiết bị này.
  const a = await claim(first.token, visitorId);
  if (a.data.status === 'VERIFY_REQUIRED') await activateByPhone(first.token, a.data.claimId);
  // Chờ outbox gửi trial.activated.v1 và S2 ghi nhận "thiết bị này đã nhận trial".
  await sleep(4000);
  compose('stop fraud-case');
  // Người thứ hai dùng cùng thiết bị → S2 REJECT → event trial.rejected.v1.
  const b = await claim(second.token, visitorId);
  await sleep(5000);
  const queuedWhileS3Down = await queueDepth('case.trial-events');
  compose('start fraud-case');
  await waitHealthy('/api/health/case');
  await sleep(5000);
  const casesAfterRestart = (await casesForClaim(admin, b.data.claimId)).length;
  const queuedAfterRestart = await queueDepth('case.trial-events');

  // Gửi lại đúng event đó (cùng eventId), giống outbox gửi trùng.
  const raw = execSync(
    `docker compose exec -T postgres psql -U postgres -d account_trial_db -tA -c ` +
      `"select json_build_object('eventId', event_id, 'eventType', event_type, 'occurredAt', created_at, 'payload', payload_json) ` +
      `from s1_outbox where aggregate_id = '${b.data.claimId}' and event_type = 'trial.rejected.v1'"`,
  ).toString().trim();
  await publishRaw('trial.rejected.v1', raw);
  await sleep(3000);
  const casesAfterDuplicate = (await casesForClaim(admin, b.data.claimId)).length;

  // Message hỏng (không phải JSON) → phải nằm trong DLQ.
  const dlqBefore = await queueDepth('fraud.dlq');
  await publishRaw('trial.rejected.v1', 'day-khong-phai-json{');
  await sleep(3000);
  const dlqAfter = await queueDepth('fraud.dlq');

  save('fault02', {
    test: 'FAULT-02 S3 sập + event trùng + message hỏng',
    firstClaimStatus: a.data.status,
    secondClaimStatus: b.data.status,
    messagesQueuedWhileS3Down: queuedWhileS3Down,
    casesForRejectedClaimAfterS3Back: casesAfterRestart,
    messagesQueuedAfterS3Back: queuedAfterRestart,
    casesAfterDuplicateEvent: casesAfterDuplicate,
    dlqBefore,
    dlqAfterMalformedMessage: dlqAfter,
  });
}

const tests = { fault01, fault02, fault03 };
const which = process.argv[2] ?? 'all';
for (const [name, run] of Object.entries(tests)) {
  if (which === 'all' || which === name) {
    console.log(`=== ${name} ===`);
    await run();
  }
}

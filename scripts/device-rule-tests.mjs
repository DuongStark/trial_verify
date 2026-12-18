// Kiểm tra luật 1 (BR-07: mỗi thiết bị một trial cho mỗi campaign) trên S2 thật.
// Chạy BÊN TRONG container S2 (cần gọi API nội bộ và sửa thời gian trong Neo4j):
//   docker compose exec -T graph-risk node --input-type=module - < scripts/device-rule-tests.mjs
// Mỗi lần chạy dùng campaign, thiết bị, IP ngẫu nhiên mới nên không lẫn với dữ liệu cũ.
import neo4j from 'neo4j-driver';

const S2 = 'http://127.0.0.1:3002/internal/risk/assessments';
const run = Math.random().toString(36).slice(2, 8);
const campaignId = `DEVTEST_${run}`;
const octet = () => Math.floor(Math.random() * 250) + 1;
const randomIp = () => `172.${octet()}.${octet()}.${octet()}`;

async function assess(userId, visitorId) {
  const res = await fetch(S2, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Token': process.env.INTERNAL_SERVICE_TOKEN },
    body: JSON.stringify({ claimId: crypto.randomUUID(), userId, campaignId, visitorId, ip: randomIp() }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`S2 trả ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

// Test 1: nhiều tài khoản cùng thiết bị gửi claim cùng lúc → chỉ đúng 1 ALLOW.
async function concurrentSameDevice(n = 10) {
  const visitorId = `${run}-race`;
  const results = await Promise.all(
    Array.from({ length: n }, () => assess(crypto.randomUUID(), visitorId)),
  );
  const count = (d) => results.filter((r) => r.decision === d).length;
  return { claims: n, allow: count('ALLOW'), verify: count('VERIFY'), reject: count('REJECT'), pass: count('ALLOW') === 1 };
}

// Test 2: tài khoản A nhận trial; dời mọi mốc thời gian của A về 40 ngày trước;
// tài khoản B cùng thiết bị, cùng campaign → vẫn phải REJECT DEVICE_ALREADY_USED_FOR_TRIAL.
async function oldTrialStillCounts() {
  const visitorId = `${run}-old`;
  const userA = crypto.randomUUID();
  const first = await assess(userA, visitorId);
  const driver = neo4j.driver(
    process.env.NEO4J_URI,
    neo4j.auth.basic(process.env.NEO4J_USERNAME, process.env.NEO4J_PASSWORD),
  );
  try {
    await driver.executeQuery(
      `MATCH (u:User {userId: $userA})
       OPTIONAL MATCH (u)-[r:USED_DEVICE|USED_IP]->()
       SET r.firstSeen = datetime() - duration('P40D'), r.lastSeen = datetime() - duration('P40D')
       WITH DISTINCT u
       OPTIONAL MATCH (u)-[:HAS_ASSESSMENT]->(a:Assessment)
       SET a.evaluatedAt = datetime() - duration('P40D')`,
      { userA },
    );
  } finally {
    await driver.close();
  }
  const second = await assess(crypto.randomUUID(), visitorId);
  return {
    firstDecision: first.decision,
    secondDecision: second.decision,
    secondReasons: second.reasons,
    pass: first.decision === 'ALLOW' && second.decision === 'REJECT'
      && second.reasons.includes('DEVICE_ALREADY_USED_FOR_TRIAL'),
  };
}

const result = {
  campaignId,
  concurrentSameDevice: await concurrentSameDevice(),
  trialOlderThan30Days: await oldTrialStillCounts(),
};
console.log(JSON.stringify(result, null, 2));

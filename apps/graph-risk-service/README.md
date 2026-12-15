# S2 — Graph & Risk

Chấm rủi ro claim trial dựa trên đồ thị user–thiết bị–IP (Neo4j).
Thiết kế: `THIET_KE_CHOT.md` mục 4 và 6.

## Endpoint

| Method | Đường dẫn | Auth | Ghi chú |
|---|---|---|---|
| POST | `/internal/risk/assessments` | `X-Internal-Token` | S1 gọi. Trả 201. Idempotent theo `claimId`; khác user/campaign → 409 `ASSESSMENT_CONFLICT` |
| GET | `/internal/graph/users/:userId/neighbors` | `X-Internal-Token` | Tài khoản chung thiết bị/IP (30 ngày, bỏ mạng công cộng, tối đa 50). User lạ → `neighbors: []` |
| GET | `/internal/graph/users/:userId/graph` | `X-Internal-Token` | Đồ thị 1 bước, tối đa 100 node, dạng Cytoscape. User lạ → 404 `USER_NOT_IN_GRAPH` |
| GET | `/api/risk/assessments/:claimId` | JWT ADMIN | 401 `AUTH_TOKEN_MISSING`/`AUTH_TOKEN_INVALID`, 403 `NOT_ADMIN`, 404 `ASSESSMENT_NOT_FOUND` |
| GET | `/health` | public | |
| GET | `/docs`, `/docs-json`, `/docs-yaml` | public | Swagger / OpenAPI |

Body chấm điểm:

```json
{ "claimId": "...", "userId": "...", "campaignId": "PREMIUM_7_DAYS", "visitorId": "abc" , "ip": "203.0.113.7" }
```

`visitorId` có thể `null`, `ip` có thể rỗng. Kết quả:

```json
{ "assessmentId": "uuid", "claimId": "...", "userId": "...", "campaignId": "...",
  "level": "HIGH", "decision": "REJECT",
  "reasons": ["DEVICE_ALREADY_USED_FOR_TRIAL"], "evaluatedAt": "2026-12-12T10:00:00.000Z" }
```

## Code chính

- `src/risk/risk-rules.ts` — hàm thuần `decide(facts)`: bộ luật mục 4.2.
- `src/risk/risk.repository.ts` — đếm số liệu từ Neo4j + ghi Assessment trong một transaction.
- `src/graph/` — neighbors và graph.
- `src/messaging/trial-events.consumer.ts` — nghe `trial.activated.v1` từ queue `risk.trial-events`.
- `src/neo4j/neo4j.service.ts` — kết nối (thử lại khi Neo4j chưa lên), tạo constraint.

## Biến môi trường

| Biến | Ví dụ |
|---|---|
| `PORT` | `3002` |
| `INTERNAL_SERVICE_TOKEN` | `local_dev_internal_token` |
| `JWT_SECRET` | giống S1 |
| `FP_HMAC_SECRET` | khóa băm visitorId/IP |
| `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD` | `bolt://neo4j:7687`, `neo4j`, `neo4j_pass` |
| `RABBITMQ_URL` | `amqp://app:app_pass@rabbitmq:5672` |

RabbitMQ chưa lên hoặc rớt: consumer thử lại mỗi 5 giây, service vẫn chạy.

## Kiểm thử

```bash
npm test          # unit test (luật, guard, service, consumer)
npm run lint
npm run build
```

Chạy trong Docker (ở thư mục gốc repo):

```bash
docker compose up -d --build graph-risk
docker compose exec graph-risk node -e "fetch('http://127.0.0.1:3002/internal/risk/assessments',{method:'POST',headers:{'Content-Type':'application/json','X-Internal-Token':'local_dev_internal_token'},body:JSON.stringify({claimId:'c1',userId:'u1',campaignId:'PREMIUM_7_DAYS',visitorId:'v1',ip:'10.0.0.1'})}).then(r=>r.json()).then(console.log)"
```

Gọi lại với `claimId:'c2', userId:'u2'` cùng `visitorId:'v1'` → `REJECT` / `DEVICE_ALREADY_USED_FOR_TRIAL`.

#!/usr/bin/env bash
# Xuất OpenAPI của 3 service ra docs/openapi/*.yaml (service phải đang chạy bằng docker compose).
# Mỗi service sinh tài liệu bằng @nestjs/swagger và phục vụ ở /docs-yaml (chỉ trong mạng nội bộ).
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p docs/openapi
for pair in account-trial:3001:s1-account-trial graph-risk:3002:s2-graph-risk fraud-case:3003:s3-fraud-case; do
  IFS=: read -r service port name <<<"$pair"
  docker compose exec -T "$service" node -e \
    "fetch('http://127.0.0.1:${port}/docs-yaml').then(r=>r.text()).then(t=>process.stdout.write(t))" \
    > "docs/openapi/${name}.yaml"
  echo "docs/openapi/${name}.yaml"
done

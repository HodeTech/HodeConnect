#!/bin/bash
# Local only. Run in the repository's pinned development environment.
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm build
node --test scripts/platform/*.test.mjs
tofu_bin=${HC_TOFU:-tofu}
if [[ -z ${HC_TOFU:-} && -x .local/tofu/bin/tofu ]]; then tofu_bin="$PWD/.local/tofu/bin/tofu"; fi
"$tofu_bin" -chdir=infra/pair fmt -check
"$tofu_bin" -chdir=infra/pair init -backend=false -lockfile=readonly
"$tofu_bin" -chdir=infra/pair validate
"$tofu_bin" -chdir=infra/pair test
docker build -t hc-pair-test:local - < checks/pair.Dockerfile
bash checks/pair-linux.sh
pnpm observe:pair
node scripts/local.mjs platform
node scripts/local.mjs fleet
node scripts/local.mjs load smoke
echo "Local synthetic checks complete. Production capacity and delivery remain unverified."

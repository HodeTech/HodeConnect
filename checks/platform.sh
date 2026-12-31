#!/bin/bash
# Local only. Run in the repository's pinned development environment.
set -euo pipefail
cd "$(dirname "$0")/.."
# Pin one local socket before building or mounting any fixtures. A selected
# context or remote builder must not override it in nested checks.
DOCKER_HOST=$(node --input-type=module -e 'import {localDocker} from "./scripts/trusted-tool.mjs"; process.stdout.write(localDocker().env.DOCKER_HOST)')
docker_bin=$(node --input-type=module -e 'import {trustedTool} from "./scripts/trusted-tool.mjs"; process.stdout.write(trustedTool("docker"))')
run_local_docker() { (exec -a docker "$docker_bin" "$@"); }
export DOCKER_HOST
unset DOCKER_CONTEXT BUILDX_BUILDER BUILDKIT_HOST
pnpm build
node --test scripts/platform/*.test.mjs
tofu_bin=${HC_TOFU:-tofu}
if [[ -z ${HC_TOFU:-} && -x .local/tofu/bin/tofu ]]; then tofu_bin="$PWD/.local/tofu/bin/tofu"; fi
"$tofu_bin" -chdir=infra/pair fmt -check
"$tofu_bin" -chdir=infra/pair init -backend=false -lockfile=readonly
"$tofu_bin" -chdir=infra/pair validate
"$tofu_bin" -chdir=infra/pair test
python3 infra/pair/check-plan.py --test
run_local_docker build --builder default -t hc-pair-test:local - < checks/pair.Dockerfile
bash checks/pair-linux.sh
pnpm observe:pair
node scripts/local.mjs platform
node scripts/local.mjs fleet
node scripts/local.mjs load smoke
echo "Local synthetic checks complete. Production capacity and delivery remain unverified."

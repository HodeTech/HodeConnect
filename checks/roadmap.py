"""Check the phase/task/evidence chain, plus optional documentation impact."""
import argparse
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parents[1]
plan = root / "docs/roadmap"
states = {"planned", "active", "blocked", "local", "accepted"}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def rows(path):
    for line in path.read_text().splitlines():
        if line.startswith("| M"):
            yield [cell.strip() for cell in line.strip("|").split("|")]


def link(base, cell):
    match = re.fullmatch(r"\[[^\]]+\]\(([^)]+)\)", cell)
    require(match, f"Expected single link in {cell}")
    result = (base.parent / match.group(1)).resolve()
    require(root in result.parents and result.is_file(), f"Missing target {result}")
    return result


def changed(base):
    require(re.fullmatch(r"\w[\w./~-]{0,254}", base, flags=re.ASCII),
            "Expected a comparison revision")
    revision = subprocess.check_output(
        ["git", "rev-parse", "--verify", "--end-of-options", base + "^{tree}"],
        cwd=root, text=True).strip()
    require(re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", revision), "Unexpected tree ID")
    tracked = subprocess.check_output(
        ["git", "diff", "--name-only", "-z", revision, "--"], cwd=root, text=True, errors="surrogateescape")
    new = subprocess.check_output(
        ["git", "ls-files", "-z", "--others", "--exclude-standard"], cwd=root, text=True, errors="surrogateescape")
    return set((tracked + new).split("\0")) - {""}


def check_impact(base, records):
    paths = changed(base)
    shipping = ("infra/", "staff/", ".github/workflows/", "src/", "db/", "scripts/", "contracts/", "test/", "checks/", "prototype/", "observability/")
    if not any(p.startswith(shipping) or p in {"package.json", "pnpm-lock.yaml", "tsconfig.json", "pnpm-workspace.yaml"} for p in paths):
        return
    evidence = [p for p in records if p.relative_to(root).as_posix() in paths]
    require(evidence, "Add or update a linked implementation record under docs/roadmap/phases/")
    for path in evidence:
        require(path.parent.joinpath("README.md").relative_to(root).as_posix() in paths,
                f"Update the owning phase together with {path.name}")
    require("CHANGELOG.md" in paths, "Add change notes")
    if any(p.startswith(("contracts/", "src/api/", "src/delivery/", "src/messages/", "src/messaging/", "src/runtime.ts", "src/staff/", "src/access/", "scripts/integration/", "scripts/explorer/", "src/platform/", "src/observability/", "scripts/example.")) for p in paths):
        require(any(p.startswith("docs/integrations/") or p in {"docs/integration.md", "docs/application-api.md"} for p in paths),
                "Explain contract/client impact in the integration guides")
    if any(p.startswith(("db/", "src/access/", "src/storage/", "src/operator.", "src/observability/", "observability/")) for p in paths):
        require(any(p.startswith("docs/runbooks/") or p in {"docs/pilot.md", "docs/engineering/security.md", "docs/engineering/data.md"} for p in paths),
                "Update operational or security guidance")
    print(f"Documentation impact checked for {len(paths)} changed files against {base}")


def check_phase_state(phase, state, predecessors, dependencies):
    if phase in {"M3", "M4", "M4d"} and state in {"active", "local"}:
        require(all(predecessors[d] == "accepted" for d in dependencies), f"Premature start {phase}")
    if state == "accepted":
        require(all(predecessors[d] == "accepted" for d in dependencies), f"Open predecessor of {phase}")


def check_task_state(phase, state, task, status, predecessors, dependencies):
    if phase in {"M3", "M4", "M4d"} and status in {"active", "local", "accepted"}:
        require(all(predecessors[d] == "accepted" for d in dependencies), f"Premature start {task}")
    if state == "accepted":
        require(status == "accepted", f"Open task {task} in accepted phase")
    if state in {"planned", "blocked"}:
        require(status in {"planned", "blocked"}, f"Premature start {task} in {state} phase")
    if state == "local":
        require(status in {"local", "accepted"}, f"Unverified task {task} in local phase")


def implementation(path, target, status, task, records):
    record = link(path, target)
    if status in {"local", "accepted"} or record.parent == path.parent:
        require(record.parent == path.parent and record != path and task in record.read_text(),
                f"{task} needs a linked implementation record in the same phase")
        records.add(record)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base")
    options = parser.parse_args()
    catalog = plan / "README.md"
    tests = (plan / "acceptance.md").read_text()
    cases = set(re.findall(r"^\| (T\d{2,3}) \|", tests, re.M))
    require({f"T{n:02}" for n in range(1, 22)} <= cases, "Missing baseline acceptance scenario")
    tasks, linked, phases, indexes, records = set(), set(), {}, set(), set()
    gates = {"M2b": {"M1", "M2-07"}, "M2c": {"M0", "M1"}, "M3": {"M2", "M2b", "M2c"}, "M4d": {"M0","M2","M2b","M2c","M3"}, "M4": {"M2c", "M3","M4d"}, "M4e":{"M1","M2","M2b","M2c-01","M2c-03","M2c-04","M2c-09"},"M4f":{"M4e","M4d"}}
    task_states = {}
    for phase, name, state, parents, owner in rows(catalog):
        require(re.fullmatch(r"M\d+[a-z]?", phase) and phase not in phases, f"Invalid phase {phase}")
        require(state in states and owner, f"Invalid phase state or owner {phase}")
        dependencies = [] if parents == "—" else parents.split(", ")
        predecessors = phases | task_states
        require(all(dep in predecessors for dep in dependencies), f"Undefined or out-of-order dependency for {phase}")
        require(gates.get(phase, set()) <= set(dependencies), f"Release gate missing for {phase}")
        check_phase_state(phase, state, predecessors, dependencies)
        phases[phase] = state
        path = link(catalog, name)
        require(path not in indexes and path.read_text().startswith("# " + phase + " ·"), f"Phase ID mismatch in {path}")
        indexes.add(path)
        work = list(rows(path))
        require(work, f"No work defined in {phase}")
        for task, status, summary, references, target in work:
            require(re.fullmatch(phase + r"-\d{2}", task) and task not in tasks, f"Invalid task ID {task}")
            tasks.add(task)
            require(status in states and summary, f"Invalid task {task}")
            task_states[task] = status
            check_task_state(phase, state, task, status, predecessors, dependencies)
            mapped = set(references.split(", "))
            require(mapped and mapped <= cases, f"Bad case mapping in {task}")
            linked.update(mapped)
            # Some link labels contain a middle dot as well.
            for record in re.split(r"(?<=\)) · (?=\[)", target):
                implementation(path, record, status, task, records)
    require({f"M2c-{n:02}" for n in range(1, 9)} <= tasks, "Missing catalog deliverable")
    require({f"M4-{n:02}" for n in range(1, 5)} <= tasks, "Missing rollout deliverable")
    if task_states["M4-04"] in {"active", "local", "accepted"}:
        require(all(task_states[f"M4-{n:02}"] == "accepted" for n in range(1, 4)),
                "Canary requires production isolation, staging and restore acceptance")
    require(set(gates) <= set(phases), "Missing product release phase")
    require(indexes == set((plan / "phases").glob("*/README.md")), "Untracked phase directory")
    require(cases == linked, f"Unowned acceptance scenarios {cases - linked}")
    require(set((plan / "phases").glob("*/*.md")) == indexes | records,
            "Link each implementation record to its completed work item")
    for phase in phases:
        require(any(t.startswith(phase + "-") for t in tasks), f"No tasks in {phase}")
    print(f"{len(phases)} phases, {len(tasks)} tasks, {len(linked)} cases and {len(records)} implementation records checked")
    if options.base:
        check_impact(options.base, records)


if __name__ == "__main__":
    main()

"""Offline M4g-05 gate. Pipe tofu show -json here without logging the plan."""
import argparse
import json
import hashlib
import re
import sys


def expected(mode):
    resources = {"hcloud_network.private", "hcloud_network_subnet.pair"}
    if mode == "fresh":
        resources.add("hcloud_placement_group.spread[0]")
    for node in ("a", "b"):
        vm = "hcloud_server.fresh" if mode == "fresh" else "hcloud_firewall_attachment.existing"
        for resource in ("hcloud_firewall.host", "hcloud_server_network.private", vm):
            resources.add(f'{resource}["{node}"]')
    return resources


def verify_machine(resource, pinned):
    change = resource["change"]
    if not pinned:
        if change["actions"] != ["create"]:
            raise ValueError
        return
    if (change["actions"] != ["no-op"]
            or str(change["after"]["id"]) != str(pinned[resource["index"]])):
        raise ValueError


def verify_resources(resources, mode, settled, pinned):
    remaining = expected(mode)
    for resource in resources:
        change = resource["change"]
        if resource["mode"] == "data" and change["actions"] in (["read"], ["no-op"]):
            if not re.fullmatch(r'data\.hcloud_(?:servers\.project|image\.os|ssh_key\.key\["[ab]"\]|server\.existing\["[ab]"\])', resource["address"]):
                raise ValueError
            continue
        if (resource["mode"] != "managed" or "previous_address" in resource
                or change.get("importing") or "deposed" in resource
                or change["actions"] not in ([["no-op"]] if settled else [["create"], ["no-op"]])):
            raise ValueError
        remaining.remove(resource["address"])
        if resource["address"].startswith("hcloud_server.fresh["):
            verify_machine(resource, pinned)
    if remaining:
        raise ValueError


def verify(plan, mode, settled):
    pair = plan["variables"]["pair"]["value"]
    if (pair["mode"] != mode or plan.get("errored")
            or plan.get("complete") is False or plan.get("deferred_changes")
            or plan.get("resource_drift")):
        raise ValueError
    # On the second plan an empty or wrong backend must never create another pair.
    pinned = pair.get("fresh_ids") or {}
    if mode == "fresh" and settled and not pinned:
        raise ValueError
    if settled and plan["output_changes"]["pair_inventory"]["actions"] != ["no-op"]:
        raise ValueError
    verify_resources(plan["resource_changes"], mode, settled, pinned)


def approved_plan(plan, mode, settled, approved, allow_same_host=False):
    if bool(plan["variables"]["pair"]["value"].get("same_host_risk")) != allow_same_host:
        raise ValueError
    # This pin is supplied by the reviewer of this exact saved plan, not
    # generated from the possibly substituted input during application.
    wire = json.dumps(plan, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
    if hashlib.sha256(wire).hexdigest() != approved:
        raise ValueError
    verify(plan, mode, settled)


def rejected(plan, mode, settled):
    try:
        verify(plan, mode, settled)
    except ValueError:
        return
    raise AssertionError("Unsafe plan accepted")


def test():
    for mode in ("fresh", "retain"):
        pair = {"mode": mode}
        plan = {"variables": {"pair": {"value": pair}},
                "output_changes": {"pair_inventory": {"actions": ["no-op"]}},
                "resource_changes": [{"mode": "managed", "address": address,
                                      "change": {"actions": ["no-op"]}}
                                     for address in sorted(expected(mode))]}
        if mode == "fresh":
            servers = [r for r in plan["resource_changes"]
                       if r["address"].startswith("hcloud_server.fresh[")]
            for resource in servers:
                resource["change"]["actions"] = ["create"]
            verify(plan, mode, False)
            pair["fresh_ids"] = {"a": 91, "b": 92}
            rejected(plan, mode, False)
            for resource, (node, machine) in zip(servers, pair["fresh_ids"].items()):
                resource["index"] = node
                resource["change"] = {"actions": ["no-op"], "after": {"id": str(machine)}}
            pair["fresh_ids"]["a"] = 99
            rejected(plan, mode, True)
            pair["fresh_ids"]["a"] = 91
        verify(plan, mode, True)
        pin = hashlib.sha256(json.dumps(plan, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        approved_plan(plan, mode, True, pin)
        pair["same_host_risk"] = True
        exception = hashlib.sha256(json.dumps(plan, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        try:
            approved_plan(plan, mode, True, exception)
        except ValueError:
            approved_plan(plan, mode, True, exception, True)
        else:
            raise AssertionError("Placement exception not confirmed")
        del pair["same_host_risk"]
        for obj, key in [(pair, "admin"), (pair, "network"), (pair, "image_id"), (plan["resource_changes"][0], "unexpected")]:
            obj[key] = "changed"
            try:
                approved_plan(plan, mode, True, pin)
            except ValueError:
                del obj[key]
            else:
                raise AssertionError("Changed plan accepted")
        plan["output_changes"]["pair_inventory"]["actions"] = ["update"]
        rejected(plan, mode, True)
        plan["output_changes"]["pair_inventory"]["actions"] = ["no-op"]
        item = plan["resource_changes"][0]
        for actions in [["create"], ["delete"], ["create", "delete"], ["delete", "create"], ["update"]]:
            item["change"]["actions"] = actions
            if actions == ["create"]:
                verify(plan, mode, False)
            rejected(plan, mode, actions == ["create"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", nargs="?", choices=("retain", "fresh"))
    parser.add_argument("--settled", action="store_true")
    parser.add_argument("--approved")
    parser.add_argument("--allow-same-host", action="store_true")
    parser.add_argument("--test", action="store_true")
    args = parser.parse_args()
    if args.test:
        test()
    elif args.mode:
        try:
            approved_plan(json.load(sys.stdin), args.mode, args.settled, args.approved, args.allow_same_host)
        except (ValueError, TypeError, KeyError, AttributeError):
            sys.exit("Unexpected resource, drift or mutation. Stop and reconcile the plan.")
    else:
        parser.error("Specify a deployment mode.")

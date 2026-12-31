"""Offline M4g-05 gate. Pipe tofu show -json here without logging the plan."""
import argparse
import json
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


def verify(plan, mode, settled):
    if (plan["variables"]["pair"]["value"]["mode"] != mode or plan.get("errored")
            or plan.get("complete") is False or plan.get("deferred_changes")
            or plan.get("resource_drift")):
        raise ValueError
    remaining = expected(mode)
    for resource in plan["resource_changes"]:
        change = resource["change"]
        if resource["mode"] == "data" and change["actions"] in (["read"], ["no-op"]):
            continue
        if (resource["mode"] != "managed" or "previous_address" in resource
                or change.get("importing") or "deposed" in resource
                or change["actions"] not in ([["no-op"]] if settled else [["create"], ["no-op"]])):
            raise ValueError
        remaining.remove(resource["address"])
    if remaining:
        raise ValueError


def test():
    for mode in ("fresh", "retain"):
        plan = {"variables": {"pair": {"value": {"mode": mode}}},
                "resource_changes": [{"mode": "managed", "address": address,
                                      "change": {"actions": ["no-op"]}}
                                     for address in sorted(expected(mode))]}
        verify(plan, mode, True)
        item = plan["resource_changes"][0]
        for actions in [["create"], ["delete"], ["create", "delete"], ["delete", "create"], ["update"]]:
            item["change"]["actions"] = actions
            if actions == ["create"]:
                verify(plan, mode, False)
            try:
                verify(plan, mode, actions == ["create"])
            except ValueError:
                continue
            raise AssertionError(actions)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", nargs="?", choices=("retain", "fresh"))
    parser.add_argument("--settled", action="store_true")
    parser.add_argument("--test", action="store_true")
    args = parser.parse_args()
    if args.test:
        test()
    elif args.mode:
        try:
            verify(json.load(sys.stdin), args.mode, args.settled)
        except (ValueError, TypeError, KeyError, AttributeError):
            sys.exit("Unexpected resource, drift or mutation. Stop and reconcile the plan.")
    else:
        parser.error("Specify a deployment mode.")

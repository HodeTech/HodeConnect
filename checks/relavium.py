"""Compare the Relavium inventory with the published pilot and isolated proposals."""
from copy import deepcopy
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator, FormatChecker


def check_relavium(fixtures, accepts):
    path = Path(__file__).resolve().parents[1] / "contracts/proposals/relavium.yaml"
    proposal = yaml.safe_load(path.read_text())
    Draft202012Validator.check_schema(proposal)
    draft = Draft202012Validator(proposal, format_checker=FormatChecker())
    examples = {item["template"]["key"]: item for item in proposal["examples"]}
    for example, key, version in (("login", "sign-in-code", 1), ("renewal", "renewal-reminder", 2)):
        template = fixtures[example]["template"]
        if (template["key"], template["version"]) != (key, version):
            raise ValueError(f"Review Relavium compatibility before replacing {key} v{version}")
    for item in proposal["examples"]:
        if not draft.is_valid(item):
            raise ValueError("Invalid Relavium proposal example")

    def check(body, expected=True):
        # Only the sender and template are under review. No recipient in the draft.
        fields = {key: body[key] for key in ("sender", "template")}
        if draft.is_valid(fields) != expected:
            raise ValueError(f"Relavium candidate {fields['template']['key']} expected valid={expected}")
        # Avoid a false rejection due to optional fields on an older pilot example.
        accepts("Submission", {**fields, "to": body["to"], "expiresAt": body["expiresAt"]}, False)

    def reject(body, **variables):
        change = deepcopy(body)
        change["template"]["variables"].update(variables)
        check(change, False)

    for locale in ("en-US", "tr-TR"):
        login = deepcopy(fixtures["login"])
        login["template"]["locale"] = locale
        login["template"]["variables"]["validMinutes"] = 5
        accepts("Submission", login)
        for key, version in (("sign-in-code", 2), ("recovery-code", 1)):
            challenge = deepcopy(login)
            challenge["template"].update(key=key, version=version)
            check(challenge)
            reject(challenge, code=0)
            reject(challenge, validMinutes=6)
            reject(challenge, subject="override")
            check(dict(challenge, sender="billing"), False)

        for key in ("device-connected", "device-disconnected"):
            device = deepcopy(examples["device-connected"])
            device["template"].update(key=key, version=1, locale=locale)
            body = dict(login, **device)
            check(body)
            check(dict(body, sender="alerts"), False)
            reject(body, code=login["template"]["variables"]["code"])
            reject(body, deviceRef="full-identifier")
            reject(body, label="CLI\n")
            reject(body, accountPage="https://example.invalid")

        renewal = deepcopy(fixtures["renewal"])
        renewal["template"]["locale"] = locale
        accepts("Submission", renewal)
        candidate = deepcopy(examples["renewal-reminder"])
        candidate["template"].update(version=3, locale=locale)
        body = dict(renewal, **candidate)
        check(body)
        check(dict(body, sender="accounts"), False)
        check(dict(body, template=dict(body["template"], locale="tr")), False)
        reject(body, renewalDate="2027-02-29")
        reject(body, currency="TRY")
        reject(body, accountPage="https://example.invalid")
        for amount in (20, "-1.00", "01.00", "20.001", "20,00", "20.00\n", "2e1"):
            reject(body, expectedUsd=amount)
        # v3 requires an exact amount, including sub-dollar values. v2 must reject it.
        body["template"]["variables"]["expectedUsd"] = "0.01"
        check(body)
        amount = body["template"]["variables"].pop("expectedUsd")
        check(body, False)
        renewal["template"]["variables"]["expectedUsd"] = amount
        check(renewal, False)
    print("Relavium: 2 pilot templates and 5 offline candidates in en-US and tr-TR passed")

"""Offline checks for the pilot contract, fixtures and documentation links."""
import json
import re
from copy import deepcopy
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator, FormatChecker
from markdown_it import MarkdownIt
from openapi_spec_validator import validate

from relavium import check_relavium

root = Path(__file__).resolve().parents[1]
spec = yaml.safe_load((root / "contracts/openapi.yaml").read_text())
validate(spec)
for path, item in spec["paths"].items():
    for method in ("get", "post"):
        if method in item and item[method]["responses"].get("429") != {"$ref": "#/components/responses/Throttled"}:
            raise ValueError(f"Missing throttling contract on {method} {path}")
if not spec["components"]["responses"]["Throttled"]["headers"]["Retry-After"]["required"]:
    raise ValueError("Every throttled operation must include Retry-After")
if spec["info"]["version"] != json.loads((root / "package.json").read_text())["version"]:
    raise ValueError("Contract and service release metadata disagree")
checker = FormatChecker()


def accepts(name, item, expected=True):
    schema = {"components": spec["components"], "$ref": "#/components/schemas/" + name}
    errors = list(Draft202012Validator(schema, format_checker=checker).iter_errors(item))
    if (not errors) != expected:
        raise ValueError(f"{name} expected valid={expected}, got {len(errors)} errors")


examples = spec["paths"]["/v1/messages"]["post"]["requestBody"]["content"]["application/json"]["examples"]
fixtures = {}
for key, example in examples.items():
    sample = json.loads((root / "contracts" / example["externalValue"]).read_text())
    accepts("Submission", sample)
    fixtures[key] = sample

check_relavium(fixtures, accepts)

invalid = [
    ("login", "provider", "ses"),
    ("login", "project", "foreign"),
    ("login", "to.address", "two@example.net,other@example.org"),
    ("login", "to.address", "member@example.net\n"),
    ("login", "to.address", "a..b@example.org"),
    ("login", "to.name", "Alice\r"),
    ("login", "to.name", "Joe\nBcc: other@example.net"),
    ("login", "sender", "billing"),
    ("login", "template.variables.code", "12345"),
    ("login", "template.variables.code", 123456),
    ("login", "template.variables.validMinutes", 11),
    ("login", "template.variables.subject", "hi"),
    ("login", "replyTo", "support"),
    ("login", "sendAt", "2027-02-01T10:01:00Z"),
    ("login", "expiresAt", "2027-02-31T10:05:00Z"),
    ("login", "expiresAt", "2027-02-01T10:05:00+00:00"),
    ("renewal", "template.locale", "zz"),
    ("renewal", "template.version", 1),
    ("renewal", "template.variables.accountPage", "https://unapproved.example"),
    ("renewal", "template.variables.renewalDate", "2027-02-29"),
    ("renewal", "labels.feature", "monitoring"),
    ("renewal", "replyTo", "other@example.org"),
    ("incident", "template.variables.state", "unknown"),
    ("incident", "template.variables.monitor", "<b>html</b>"),
    ("incident", "reference", "member@example.org"),
    ("incident", "template.key", "sign-in-code"),
]
for key, path, value in invalid:
    changed = deepcopy(fixtures[key])
    parts = path.split(".")
    obj = changed
    for part in parts[:-1]:
        obj = obj[part]
    obj[parts[-1]] = value
    accepts("Submission", changed, False)

for field in ("sender", "to", "template", "expiresAt"):
    changed = deepcopy(fixtures["login"])
    del changed[field]
    accepts("Submission", changed, False)

guide = (root / "docs/application-api.md").read_text()
request, response = [block.split("\n\n", 1)[1] for block in re.findall(r"```http\n(.*?)\n```", guide, re.S)]
if json.loads(request) != fixtures["renewal"]:
    raise ValueError("The guide and the renewal example disagree")
receipt = json.loads(response)
accepts("Message", receipt)
accepts("Message", dict(receipt, to=fixtures["login"]["to"]), False)
accepts("Event", {"eventId": "evt_0123456789abcdef", "kind": "admission",
                  "recordedAt": receipt["acceptedAt"], "message": receipt})


# Keep the onboarding guide, endpoint responses and schema in step.
onboarding = (root / "docs/integration.md").read_text()
cap, login, queued, page = [json.loads(block) for block in re.findall(r"```json\n(.*?)\n```", onboarding, re.S)]
if login != fixtures["login"]:
    raise ValueError("Integration guide disagrees with the sign-in fixture")
responses = {}
for path, item in spec["paths"].items():
    operation = item.get("post", item.get("get"))
    result = operation["responses"]
    payload = (result.get("202") or result["200"])["content"]["application/json"]
    accepts(payload["schema"]["$ref"].split("/")[-1], payload["example"])
    responses[operation["operationId"]] = payload["example"]
if [responses[key] for key in ["getCapabilities", "submitMessage", "listEvents"]] != [cap, queued, page]:
    raise ValueError("Integration guide disagrees with OpenAPI responses")
if page["items"][0]["message"] != queued:
    raise ValueError("Admission event does not match the message")
for example in spec["components"]["responses"]["Conflict"]["content"]["application/json"]["examples"].values():
    accepts("Problem", example["value"])

accepts("Problem", spec["components"]["responses"]["Unavailable"]["content"]["application/json"]["example"])
links = 0
parser = MarkdownIt()
for path in [*sorted(root.glob("*.md")), *sorted((root / "docs").rglob("*.md"))]:
    for token in parser.parse(path.read_text()):
        for child in token.children or []:
            if child.type not in ("link_open", "image"):
                continue
            url = child.attrGet("href") or child.attrGet("src")
            if url.startswith("https://"):
                continue
            target = (path.parent / url.split("#")[0]).resolve()
            if root not in target.parents or not target.is_file():
                raise ValueError(f"Missing or external file in {path.name}: {url}")
            links += 1
print(f"OpenAPI, {len(fixtures)} fixtures, {len(invalid)+5} invalid cases, {len(responses)} responses, both guides and {links} local links passed")

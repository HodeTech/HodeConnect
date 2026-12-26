"""Offline checks for the pilot contract, fixtures and documentation links."""
import json
import unicodedata
import re
from copy import deepcopy
from pathlib import Path
from urllib.parse import unquote, urlsplit

import yaml
from jsonschema import Draft202012Validator, FormatChecker, ValidationError, validators
from markdown_it import MarkdownIt
from openapi_spec_validator import validate

from relavium import check_relavium

JSON_MEDIA = "application/json"
COPY_ADDRESS = "copy@example.org"
BCC_FIELD = "to.bcc"
ADDRESS_FIELD = "to.address"

root = Path(__file__).resolve().parents[1]
spec = yaml.safe_load((root / "contracts/openapi.yaml").read_text())
validate(spec)
library = yaml.safe_load((root / "contracts/templates.openapi.yaml").read_text())
validate(library)
v2 = json.loads((root / "contracts/v2.openapi.json").read_text())
validate(v2)
for path, methods in v2["paths"].items():
    for op in methods.values():
        for code, response in op["responses"].items():
            if "$ref" in response:
                response = v2["components"]["responses"][response["$ref"].split("/")[-1]]
            if not response.get("description", "").strip():
                raise ValueError(f"Missing explanation on {path} {code}")
            if code == "429" and response["headers"]["Retry-After"].get("required") is not True:
                raise ValueError(f"Missing delay on {path}")
        if "429" not in op["responses"]:
            raise ValueError(f"Missing throttling contract on {path}")
# Use the same Unicode category semantics as the JS validator for IDNs.
def address_pattern(validator, pattern, value, schema):
    if r"\p{L}" in pattern and isinstance(value,str):
        local, _, host = value.partition("@")
        # Translate the Unicode property classes to safe ASCII placeholders
        # and retain the contract's dot, hyphen and local-part constraints.
        normalized = "".join("x" if unicodedata.category(c)[0] in "LMN" else c for c in host)
        ascii_pattern = pattern.replace(r"\p{L}\p{M}\p{N}", "a-zA-Z0-9")
        if not re.fullmatch(ascii_pattern, local + "@" + normalized, re.ASCII):
            yield ValidationError("Invalid address")
        return
    yield from Draft202012Validator.VALIDATORS["pattern"](validator, pattern, value, schema)
v2_validator = validators.extend(Draft202012Validator, {"pattern": address_pattern})
def check_v2_example(schema, value):
    v2_validator({"components": v2["components"], "$ref": "#/components/schemas/" + schema},
                 format_checker=FormatChecker()).validate(value)

for value in v2["components"]["schemas"]["Submission"]["examples"]:
    check_v2_example("Submission", value)

for path, endpoint in v2["paths"].items():
    if not path.startswith("/v2/"):
        raise ValueError("Unexpected product API path " + path)
    body = endpoint.get("post", {}).get("requestBody")
    if body:
        media = body["content"][JSON_MEDIA]
        for example in media.get("examples", {}).values():
            check_v2_example(media["schema"]["$ref"].split("/")[-1], example["value"])

for guide in ("docs/roadmap/uptimefinch.md","docs/roadmap/relavium.md",
              "docs/roadmap/phases/04d-application-access/qualification.md","docs/pilot.md"):
    if re.search(r"(?:GET|POST|PUT|DELETE) /v1/|pnpm mail:check +(?!-)[a-zA-Z]", (root / guide).read_text()):
        raise ValueError(f"Closed operation in {guide}")
if "Existing v1 clients keep their contract" in (root / "CHANGELOG.md").read_text():
    raise ValueError("Outdated compatibility promise")
guides = root / "docs/integrations"
for path in [*guides.glob("*.md"), root / "README.md", root / "docs/integration.md",
             root / "docs/application-api.md", root / "docs/README.md"]:
    content = path.read_text()
    if re.search(r"\bv1\b|contracts/(?:templates\.)?openapi\.yaml|--probe-v2", content, re.I):
        raise ValueError(f"Retired product API in {path}")
    if path.stem not in ("v2", "template-library", "identity", "billing", "monitoring"):
        continue
    for block in MarkdownIt().parse(content):
        if block.type != "fence":
            continue
        if block.info == "json":
            value = json.loads(block.content)
            check_v2_example("TemplateCommand" if "action" in value else "Submission", value)
        elif block.info == "http" and block.content.startswith("HTTP/1.1 202 "):
            check_v2_example("Receipt", json.loads(block.content.split("\n\n", 1)[1]))

# Python's re does not implement the ECMA Unicode character classes in
# staff labels. Preserve the three accepted categories for this one rule.
def staff_pattern(validator, pattern, value, schema):
    if pattern == r"^[\p{L}\p{M}\p{N} ._()-]+$" and isinstance(value, str):
        if not value or any(unicodedata.category(c)[0] not in "LMN" and c not in " ._()-" for c in value):
            yield ValidationError("Invalid staff label")
        return
    yield from Draft202012Validator.VALIDATORS["pattern"](validator, pattern, value, schema)


staff = json.loads((root / "contracts/staff.openapi.json").read_text())
validate(staff)
command = staff["paths"]["/staff/v1/command"]["post"]
payload = command["requestBody"]["content"][JSON_MEDIA]
staff_validator = validators.extend(Draft202012Validator, {"pattern": staff_pattern})
requests = staff_validator(payload["schema"], format_checker=FormatChecker())
for example in payload["examples"].values():
    requests.validate(example["value"])
for response in command["responses"].values():
    media = response["content"][JSON_MEDIA]
    Draft202012Validator(media["schema"]).validate(media["example"])

if library["info"]["version"] != spec["info"]["version"]:
    raise ValueError("Template library release metadata disagree")
for name, schema in library["components"]["schemas"].items():
    shape = {"components": library["components"], "$ref": "#/components/schemas/" + name}
    for example in schema.get("examples", []):
        Draft202012Validator(shape, format_checker=FormatChecker()).validate(example)
for path, item in library["paths"].items():
    for method, operation in item.items():
        if method == "parameters":
            continue
        responses = operation["responses"]
        for code, response in (("429", "Throttled"), ("default", "Failure")):
            if responses.get(code) != {"$ref": "#/components/responses/" + response}:
                raise ValueError(f"Missing {code} response on {method} {path}")
        if "200" not in responses and "201" not in responses:
            raise ValueError(f"Missing success response on {method} {path}")
operations = [
    (path, method, operation)
    for path, item in spec["paths"].items()
    for method, operation in item.items()
    if method in ("get", "put", "post", "delete", "options", "head", "patch", "trace")
]
for path, method, operation in operations:
    if operation["responses"].get("429") != {"$ref": "#/components/responses/Throttled"}:
        raise ValueError(f"Missing throttling contract on {method} {path}")
throttled = spec["components"]["responses"]["Throttled"]
retry = throttled["headers"]["Retry-After"]
if not retry["required"] or retry["schema"] != {"type": "integer", "minimum": 1}:
    raise ValueError("Every throttled operation must include positive integer Retry-After seconds")
problem = throttled["content"][JSON_MEDIA]
if problem["schema"] != {"$ref": "#/components/schemas/Problem"} or problem["example"]["code"] != "throttled":
    raise ValueError("Expected a throttled Problem")
if spec["info"]["version"] != json.loads((root / "package.json").read_text())["version"]:
    raise ValueError("Contract and service release metadata disagree")
checker = FormatChecker()


def accepts(name, item, expected=True):
    schema = {"components": spec["components"], "$ref": "#/components/schemas/" + name}
    errors = list(Draft202012Validator(schema, format_checker=checker).iter_errors(item))
    if (not errors) != expected:
        raise ValueError(f"{name} expected valid={expected}, got {len(errors)} errors")


examples = spec["paths"]["/v1/messages"]["post"]["requestBody"]["content"][JSON_MEDIA]["examples"]
fixtures = {}
for key, example in examples.items():
    sample = json.loads((root / "contracts" / example["externalValue"]).read_text())
    accepts("Submission", sample)
    fixtures[key] = sample

check_relavium(fixtures, accepts)
addresses = json.loads((root / "contracts/examples/recipient-cases.json").read_text())
for address in addresses["accept"]:
    accepts("Recipient", {"address": address})
accepts("Problem", problem["example"])
accepts("Problem", dict(problem["example"], code="unsupported"), False)

invalid = [
    *(("login", ADDRESS_FIELD, address) for address in addresses["reject"]),
    ("login", "provider", "ses"),
    ("login", "channel", "sms"),
    ("copies", "channel", None),
    ("login", "to.cc", [{"address": COPY_ADDRESS}]),
    ("renewal", BCC_FIELD, [{"address": "blind@example.org"}]),
    ("copies", "sender.profile", "accounts"),
    ("copies", "sender.organization", "invalid/owner"),
    ("copies", "sender.from", "other@example.org"),
    ("copies", BCC_FIELD, []),
    ("copies", "to.cc", [{"address": COPY_ADDRESS}] * 5),
    ("copies", BCC_FIELD, [{"address": COPY_ADDRESS, "bcc": []}]),
    ("copies", "template.owner", "other/project/app/development"),
    ("login", "project", "foreign"),
    ("login", ADDRESS_FIELD, "two@example.net,other@example.org"),
    ("login", ADDRESS_FIELD, "member@example.net\n"),
    ("login", ADDRESS_FIELD, "a..b@example.org"),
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

# Archived examples remain independently checked for persisted records.
responses = {}
for path, method, operation in operations:
    result = operation["responses"]
    payload = (result.get("202") or result["200"])["content"][JSON_MEDIA]
    accepts(payload["schema"]["$ref"].split("/")[-1], payload["example"])
    responses[operation["operationId"]] = payload["example"]
queued = responses["submitMessage"]
page = responses["listEvents"]
accepts("Message", dict(queued, to=fixtures["login"]["to"]), False)
accepts("Event", {"eventId": "evt_0123456789abcdef", "kind": "admission",
                  "recordedAt": queued["acceptedAt"], "message": queued})
alert = responses["listTemplates"]["templates"][0]
visible = fixtures["copies"]
if alert["sender"] != visible["sender"] or alert["owner"] != "/".join(
    visible["sender"][field] for field in ("organization", "project", "application", "environment")
):
    raise ValueError("Scoped example and active template owner disagree")
if not Draft202012Validator(alert["variables"], format_checker=checker).is_valid(visible["template"]["variables"]):
    raise ValueError("Alert variables disagree with discovery")
if page["items"][0]["message"] != queued:
    raise ValueError("Admission event does not match the message")
for example in spec["components"]["responses"]["Conflict"]["content"][JSON_MEDIA]["examples"].values():
    accepts("Problem", example["value"])

accepts("Problem", spec["components"]["responses"]["Unavailable"]["content"][JSON_MEDIA]["example"])
links = 0
parser = MarkdownIt()
for path in [*sorted(root.glob("*.md")), *sorted((root / "docs").rglob("*.md"))]:
    for token in parser.parse(path.read_text()):
        for child in token.children or []:
            if child.type not in ("link_open", "image"):
                continue
            url = child.attrGet("href") or child.attrGet("src")
            link = urlsplit(url)
            if link.scheme in ("https", "http", "mailto") or not link.path:
                continue
            target = (path.parent / unquote(link.path)).resolve()
            if root not in target.parents or not target.is_file():
                raise ValueError(f"Missing or external file in {path.name}: {url}")
            links += 1
print(f"OpenAPI, {len(fixtures)} fixtures, {len(invalid)+6} invalid cases, {len(responses)} responses, REST v2 guides, console requests and {links} local links passed")

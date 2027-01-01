"""Offline checks for the pilot contract, fixtures and documentation links."""
import json
import re
import subprocess
import unicodedata
from copy import deepcopy
from datetime import datetime
from functools import lru_cache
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

def unique_fields(pairs):
    result = {}
    for name, value in pairs:
        if name in result:
            raise ValueError(f"Repeated JSON key {name}")
        result[name] = value
    return result


def read_json(raw):
    return json.loads(raw, object_pairs_hook=unique_fields)


def response_headers(headers):
    return unique_fields((name.lower(), value) for name, value in headers.items())


root = Path(__file__).resolve().parents[1]
spec = yaml.safe_load((root / "contracts/openapi.yaml").read_text())
validate(spec)
library = yaml.safe_load((root / "contracts/templates.openapi.yaml").read_text())
validate(library)
v2 = read_json((root / "contracts/v2.openapi.json").read_text())
validate(v2)


def v2_response(response):
    if "$ref" in response:
        return v2["components"]["responses"][response["$ref"].split("/")[-1]]
    return response


operation_ids = set()
for routes in [v2["paths"], v2["webhooks"]]:
    for methods in routes.values():
        for op in methods.values():
            if op["operationId"] in operation_ids:
                raise ValueError("Duplicate operationId " + op["operationId"])
            operation_ids.add(op["operationId"])

for path, methods in v2["paths"].items():
    for op in methods.values():
        for code, response in op["responses"].items():
            response = v2_response(response)
            if not response.get("description", "").strip():
                raise ValueError(f"Missing explanation on {path} {code}")
            headers = response_headers(response.get("headers", {}))
            if "x-request-id" not in headers:
                raise ValueError(f"Missing request correlation on {path} {code}")
            if code == "429" and headers["retry-after"].get("required") is not True:
                raise ValueError(f"Missing delay on {path}")
        if "429" not in op["responses"]:
            raise ValueError(f"Missing throttling contract on {path}")
# Use the same Unicode category semantics as the JS validator for IDNs.
def address_pattern(validator, pattern, value, schema):
    if r"\p{L}" in pattern and isinstance(value,str):
        local, _, host = value.partition("@")
        # Translate the Unicode property classes to safe ASCII placeholders
        # and retain the contract's dot, hyphen and local-part constraints.
        normalized = "".join("x" if not c.isascii() and unicodedata.category(c)[0] in "LMN" else c for c in host)
        ascii_pattern = pattern.replace(r"\p{L}\p{M}\p{N}", "a-zA-Z0-9")
        if not re.fullmatch(ascii_pattern, local + "@" + normalized, re.ASCII):
            yield ValidationError("Invalid address")
        return
    yield from Draft202012Validator.VALIDATORS["pattern"](validator, pattern, value, schema)
v2_validator = validators.extend(Draft202012Validator, {"pattern": address_pattern})
SCHEMA_REF = "#/components/schemas/"
def check_v2_example(schema, value):
    v2_validator({"components": v2["components"], "$ref": SCHEMA_REF + schema},
                 format_checker=FormatChecker()).validate(value)
    if schema == "Batch":
        for item in value["items"]:
            check_v2_example("Submission", item["message"])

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

    for operation in endpoint.values():
        for response in operation["responses"].values():
            media = v2_response(response).get("content", {}).get(JSON_MEDIA, {})
            if "example" in media:
                check_v2_example(media["schema"]["$ref"].split("/")[-1], media["example"])

webhook = v2["webhooks"]["deliveryEvent"]["post"]
media = webhook["requestBody"]["content"][JSON_MEDIA]
check_v2_example("Notification", media["example"])
vector = read_json((root / "contracts/notification-vector.json").read_text())
settings = webhook["x-hodeconnect-signature"]
if settings["vector"] != vector or read_json(vector["rawBody"]) != media["example"]:
    raise ValueError("Notification vector or webhook example differs")
subprocess.run(["node", "checks/notification-vector.mjs"], cwd=root, check=True)
signature = vector["signature"]
if not re.fullmatch(webhook["parameters"][0]["schema"]["pattern"], signature):
    raise ValueError("Invalid notification signature example")

for guide in ("docs/roadmap/uptimefinch.md","docs/roadmap/relavium.md",
              "docs/roadmap/phases/04d-application-access/qualification.md","docs/pilot.md"):
    if re.search(r"contracts/(?:templates\.)?openapi\.yaml|(?:GET|POST|PUT|DELETE) /v1/|pnpm mail:check +(?!-)[a-zA-Z]", (root / guide).read_text()):
        raise ValueError(f"Closed operation in {guide}")
if "Existing v1 clients keep their contract" in (root / "CHANGELOG.md").read_text():
    raise ValueError("Outdated compatibility promise")
for section in ("runbooks", "engineering"):
    for guide in (root / "docs" / section).glob("*.md"):
        if re.search(r"(?:GET|POST|PUT|DELETE) /v1/|pnpm mail:check +(?!-)[a-zA-Z]", guide.read_text()):
            raise ValueError(f"Closed product operation in {guide}")
guides = root / "docs/integrations"
reference = root / "docs/application-api.md"
parser = MarkdownIt()


def expected_permissions():
    expected = {}
    for route, methods in v2["paths"].items():
        for method, op in methods.items():
            permission = op["x-hodeconnect-console"]["permission"]
            if permission not in op["description"]:
                raise ValueError(f"Missing permission in OpenAPI description for {route}")
            expected[method.upper() + " " + route] = permission

    return expected


def permission_text(path, endpoint, explanation):
    rights = re.findall(r"`((?:messages|events|templates)\.[a-z]+)`", explanation)
    if not rights and "Geçerli v2 kimliği" in explanation:
        rights.append("Geçerli kimlik")
    if "/v2/assets" in endpoint and "`assets: true`" not in explanation:
        raise ValueError(f"Missing asset capability in {path}")
    return ", ".join(rights)


def check_permissions(path):
    expected = expected_permissions()
    actual = {}
    for line in path.read_text().splitlines():
        if not line.startswith("| `"):
            continue
        _, endpoints, explanation, *_ = line.split("|")
        for endpoint in re.findall(r"`([A-Z]+ /v2/[^`]+)`", endpoints):
            if endpoint in actual:
                raise ValueError(f"Duplicate {endpoint} in {path}")
            actual[endpoint] = permission_text(path, endpoint, explanation)
    if actual != expected:
        differences = actual.items() ^ expected.items()
        raise ValueError(f"Incorrect endpoint or permission in {path}: {differences}")


for path in (reference, guides / "v2.md"):
    check_permissions(path)

# Exercise both request and response examples, including the cross-guide
# relationship between an accepted recipient and its first event.
responses_by_guide = {
    "network": ("get", "/v2/capabilities", 200),
    "v2": ("post", "/v2/messages", 202),
    "events": ("get", "/v2/events", 200),
    "operations": ("post", "/v2/messages", 429),
}
samples = {}
for path in [*guides.glob("*.md"), root / "README.md", root / "docs/integration.md",
             reference, root / "docs/README.md"]:
    content = path.read_text()
    if re.search(r"\bv1\b|contracts/(?:templates\.)?openapi\.yaml|--probe-v2", content, re.I):
        raise ValueError(f"Retired product API in {path}")
    if path.parent != guides:
        continue
    for block in parser.parse(content):
        if block.type != "fence":
            continue
        if block.info == "json":
            value = read_json(block.content)
            if path.stem == "notifications":
                check_v2_example("Notification", value)
            elif path.stem == "batch":
                check_v2_example("Batch", value)
            elif path.stem == "observability":
                samples["log"] = value
            else:
                check_v2_example("TemplateCommand" if "action" in value else "Submission", value)
        elif block.info == "http" and block.content.startswith("HTTP/"):
            method, route, status = responses_by_guide[path.stem]
            response = v2_response(v2["paths"][route][method]["responses"][str(status)])
            schema = response["content"][JSON_MEDIA]["schema"]
            head, body = block.content.split("\n\n", 1)
            first, *lines = head.splitlines()
            headers = {}
            for line in lines:
                name, header_value = line.split(": ", 1)
                name = name.lower()
                if name in headers:
                    raise ValueError(f"Repeated response header {name} in {path}")
                headers[name] = header_value
            value = read_json(body)
            v2_validator({"components": v2["components"], **schema},
                         format_checker=FormatChecker()).validate(value)
            if int(first.split()[1]) != status or not headers.get("x-request-id"):
                raise ValueError(f"Wrong HTTP status or missing request ID in {path}")
            samples[path.stem] = value
            if status == 429:
                delay = int(headers["retry-after"])
                if delay < 1 or headers["x-request-id"] != value["requestId"]:
                    raise ValueError(f"Inconsistent throttle example in {path}")
                samples["retry_after"] = delay

log = samples["log"]
if (log["status"] != 429 or log["retryAfterSeconds"] != samples["retry_after"] or
        any(log[k] != samples["operations"][k] for k in ("requestId", "code"))):
    raise ValueError("The log entry must match the throttled request")
discovery = samples["network"]
receipt = samples["v2"]
selection = receipt["selection"]
validity = datetime.fromisoformat(receipt["expiresAt"]) - datetime.fromisoformat(receipt["acceptedAt"])
if (selection["senderProfile"] != discovery["defaultProfile"] or
        selection["policyRevision"] != discovery["policyRevision"] or
        selection["mode"] not in discovery["content"] or
        validity.total_seconds() != discovery["validitySeconds"]):
    raise ValueError("The receipt must match the discovery example")
recipient = receipt["recipients"][0]
event = samples["events"]["items"][0]
message = event["message"]
if (event["kind"] != "admission" or message["id"] != recipient["messageId"] or
        any(message[k] != recipient[k] for k in ("state", "revision")) or
        any(message[k] != receipt[k] for k in ("acceptedAt", "expiresAt"))):
    raise ValueError("The admission event must match the guide's receipt")

# Python's re does not implement the ECMA Unicode character classes in
# staff labels. Preserve the three accepted categories for this one rule.
def staff_pattern(validator, pattern, value, schema):
    if pattern == r"^[\p{L}\p{M}\p{N} ._()-]+$" and isinstance(value, str):
        if not value or any(unicodedata.category(c)[0] not in "LMN" and c not in " ._()-" for c in value):
            yield ValidationError("Invalid staff label")
        return
    yield from address_pattern(validator, pattern, value, schema)


staff = read_json((root / "contracts/staff.openapi.json").read_text())
if v2["info"]["version"] != "2.2.0" or staff["info"]["version"] != "1.7.0":
    raise ValueError("Unexpected product or staff contract revision")
validate(staff)
overview = staff["components"]["schemas"]["OverviewResponse"]
if len(overview.get("examples", [])) < 3:
    raise ValueError("Missing management, product or unavailable overview example")
for example in overview["examples"]:
    Draft202012Validator({"components": staff["components"], "$ref": "#/components/schemas/OverviewResponse"},
                         format_checker=FormatChecker()).validate(example)


def class_enums(node, document):
    if isinstance(node, list):
        for child in node:
            yield from class_enums(child, document)
    elif isinstance(node, dict):
        field = node.get("properties", {}).get("class")
        if field and "const" not in field and "pattern" not in field:
            if "$ref" in field:
                field = document["components"]["schemas"][field["$ref"].split("/")[-1]]
            yield field.get("enum", [])
        for child in node.values():
            yield from class_enums(child, document)


for document, minimum in ((v2, 4), (staff, 5)):
    definitions = list(class_enums([document["components"]["schemas"], document["paths"]], document))
    expected = {"identity", "notification", "transactional", "marketing"}
    if len(definitions) < minimum or any(len(values) != len(expected) or set(values) != expected for values in definitions):
        raise ValueError("Sender class contract drift")
    for methods in document["paths"].values():
        for op in methods.values():
            for response in op["responses"].values():
                response_headers(response.get("headers", {}))
command = staff["paths"]["/staff/v1/command"]["post"]
if not any(x["name"] == "Origin" and x["required"] for x in command["parameters"]):
    raise ValueError("Missing staff Origin header")
for status in ("429","503"):
    if command["responses"][status]["headers"]["Retry-After"]["schema"]["const"] != 30:
        raise ValueError("Incorrect retry delay")
payload = command["requestBody"]["content"][JSON_MEDIA]
staff_validator = validators.extend(Draft202012Validator, {"pattern": staff_pattern})
requests = staff_validator({"components": staff["components"], **payload["schema"]}, format_checker=FormatChecker())
for example in payload["examples"].values():
    requests.validate(example["value"])
commercial = payload["examples"]["applicationSave"]["value"]
publish = deepcopy(commercial)
publish["command"]["submit"] = True
rights = publish["command"]["spec"]["provision"]["rights"]
publish["command"]["spec"]["keys"] = rights
requests.validate(publish)
for right in rights:
    partial = deepcopy(publish)
    partial["command"]["spec"]["keys"] = [r for r in rights if r != right]
    if requests.is_valid(partial):
        raise ValueError(f"Commercial publication missing {right}")
closed = deepcopy(commercial)
closed["command"].update(submit=True, subject="hodetech/sample/new/development", confirm="hodetech/sample/new/development")
requests.validate(closed)
for change in ({"copies": True}, {"route":"ses-production"}, {"route": "ses-sandbox"}, {"provision": {"senders": [
        {"profile":"news", "address":"news@example.org", "class":"marketing"}
    ], "rights": ["messages.write"]}}):
    altered = {**commercial["command"]["spec"], **change}
    if requests.is_valid({**commercial, "command": {**commercial["command"], "spec": altered}}):
        raise ValueError("Invalid commercial setup accepted")
if command["responses"]["423"]["content"][JSON_MEDIA]["example"].get("field") != "publication":
    raise ValueError("Missing commercial publication hold")
if staff["components"]["schemas"]["Inventory"]["properties"]["oneClickOrigins"] != v2["paths"]["/v2/capabilities"]["get"]["responses"]["200"]["content"][JSON_MEDIA]["schema"]["properties"]["oneClickOrigins"]:
    raise ValueError("Staff and product origins disagree")
success = command["responses"]["200"]
by_action = success["x-command-responses"]
actions = {example["value"]["command"]["action"] for example in payload["examples"].values()}
if actions != set(by_action):
    raise ValueError("Each staff command needs a request example and a named response")


def staff_response(schema):
    return staff_validator({"components": staff["components"], **schema}, format_checker=FormatChecker())


media = success["content"][JSON_MEDIA]
if media["schema"]["anyOf"] != list(by_action.values()):
    raise ValueError("Staff response union and action map disagree")
for name, example in media["examples"].items():
    staff_response(by_action[name]).validate(example["value"])
    staff_response(media["schema"]).validate(example["value"])
for status, response in command["responses"].items():
    if status != "200":
        media = response["content"][JSON_MEDIA]
        staff_response(media["schema"]).validate(media["example"])

if library["info"]["version"] != spec["info"]["version"]:
    raise ValueError("Template library release metadata disagree")
for name, schema in library["components"]["schemas"].items():
    shape = {"components": library["components"], "$ref": SCHEMA_REF + name}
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
if spec["info"]["version"] != read_json((root / "package.json").read_text())["version"]:
    raise ValueError("Contract and service release metadata disagree")
checker = FormatChecker()


def accepts(name, item, expected=True):
    schema = {"components": spec["components"], "$ref": SCHEMA_REF + name}
    errors = list(Draft202012Validator(schema, format_checker=checker).iter_errors(item))
    if (not errors) != expected:
        raise ValueError(f"{name} expected valid={expected}, got {len(errors)} errors")


examples = spec["paths"]["/v1/messages"]["post"]["requestBody"]["content"][JSON_MEDIA]["examples"]
fixtures = {}
for key, example in examples.items():
    sample = read_json((root / "contracts" / example["externalValue"]).read_text())
    accepts("Submission", sample)
    fixtures[key] = sample

check_relavium(fixtures, accepts)
addresses = read_json((root / "contracts/examples/recipient-cases.json").read_text())
def rejected(component, value):
    try:
        check_v2_example(component, value)
    except ValidationError:
        return
    raise ValueError("Accepted invalid " + component)

for address in addresses["reject"]:
    rejected("Submission", {"to":[{"address":address}], "content":{"subject":"Test","text":"OK"}})
for subject in ["Title\n", "Title\rLine", "Title\u200f"]:
    rejected("Submission", {"to":[{"address":COPY_ADDRESS}], "content":{"subject":subject,"text":"OK"}})
asset_example = v2["components"]["schemas"]["Asset"]["examples"][0]
check_v2_example("Asset", asset_example)
rejected("Asset",{**asset_example,"data":""})
check_v2_example("TemplateResult",{"history":[],"more":False})
rejected("TemplateResult",{"history":[],"more":False,"unknown":42})
for address in addresses["accept"] + ["a@bücher.example.org"]:
    check_v2_example("Submission",{"to":[{"address":address}], "content":{"subject":"Test","text":"OK"}})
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


@lru_cache(maxsize=None)
def anchors(path):
    content = path.read_text()
    result = set(re.findall(r'<a id="([^"]+)"', content))
    tokens = parser.parse(content)
    for i, token in enumerate(tokens):
        if token.type != "heading_open":
            continue
        title = "".join(c.content for c in tokens[i + 1].children
                        if c.type in ("text", "code_inline")).lower()
        slug = "".join(c for c in title if c in "-_ " or unicodedata.category(c)[0] in "LMN")
        result.add(slug.replace(" ", "-"))
    return result


links = 0
for path in [*sorted(root.glob("*.md")), *sorted((root / "docs").rglob("*.md"))]:
    for token in parser.parse(path.read_text()):
        for child in token.children or []:
            if child.type not in ("link_open", "image"):
                continue
            url = child.attrGet("href") or child.attrGet("src")
            link = urlsplit(url)
            if link.scheme in ("https", "http", "mailto"):
                continue
            target = (path.parent / unquote(link.path)).resolve() if link.path else path
            if root not in target.parents or not target.is_file():
                raise ValueError(f"Missing or external file in {path.name}: {url}")
            if link.fragment and target.suffix == ".md" and unquote(link.fragment) not in anchors(target):
                raise ValueError(f"Missing section in {path.name}: {url}")
            links += 1
print(f"OpenAPI, {len(fixtures)} fixtures, {len(invalid)+6} invalid cases, {len(responses)} responses, REST v2 guides, console requests and {links} local links passed")

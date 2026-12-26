"""Second client for the disposable mTLS exercise. Never targets a remote host."""
import http.client
import json
from pathlib import Path
import secrets
import ssl
import sys


def exercise(lab):
    directory = Path(lab["dir"])
    context = ssl.create_default_context(cafile=directory / "ca.pem")
    context.load_cert_chain(directory / "client.pem", directory / "client-key.pem")
    scope = lab["scope"]
    key = secrets.token_urlsafe(24)

    def call(right, path, body=None, intent=None):
        headers = {"Authorization": "Bearer " + lab["tokens"][right],
                   "X-HodeConnect-Expected-Scope": scope}
        if intent:
            headers["Idempotency-Key"] = intent
        if body is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(body, ensure_ascii=False).encode()
        client = http.client.HTTPSConnection("127.0.0.1", lab["port"], timeout=5, context=context)
        try:
            client.request("GET" if body is None else "POST", "/v2/" + path, body, headers)
            response = client.getresponse()
            if response.status != (202 if path == "messages" else 200):
                raise ValueError(response.status)
            return json.loads(response.read())
        finally:
            client.close()

    policy = call("messages.write", "capabilities")
    if policy["scope"] != scope or "direct" not in policy["content"]:
        raise ValueError("scope or capability")
    request = lab["body"]
    validation = call("messages.write", "messages/validate", request)
    if not validation["valid"] or validation["recipientCount"] != 1:
        raise ValueError("validation")
    result = call("messages.write", "messages", request, key)
    if result != call("messages.write", "messages", request, key):
        raise ValueError("replay")
    if result != call("messages.read", "submissions/lookup", {"key": key}):
        raise ValueError("lookup")
    message = result["recipients"][0]["messageId"]
    events = call("events.read", "events")
    if not any(item["message"]["id"] == message for item in events["items"]):
        raise ValueError("event")
    if call("messages.cancel", "submissions/cancel", {"key": key})["results"][0]["state"] != "cancelled":
        raise ValueError("cancel")


if __name__ == "__main__":
    try:
        exercise(json.load(sys.stdin))
    except Exception:
        sys.exit("Synthetic mTLS exercise failed")

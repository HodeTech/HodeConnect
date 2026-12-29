"""Second client for the disposable mTLS exercise. Never targets a remote host."""
import http.client
import json
from pathlib import Path
import secrets
import ssl
import sys


WRITE = "messages.write"


def connection(lab):
    directory = Path(lab["dir"])
    context = ssl.create_default_context(cafile=directory / "ca.pem")
    context.minimum_version = ssl.TLSVersion.TLSv1_3
    context.load_cert_chain(directory / "client.pem", directory / "client-key.pem")
    scope = lab["scope"]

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

    return call


def verify_event(call, message):
    cursor = None
    for _ in range(100):
        path = "events?limit=100" + ("&after=" + cursor if cursor else "")
        events = call("events.read", path)
        if any(item["message"]["id"] == message for item in events["items"]):
            break
        if not events["items"] or events["nextCursor"] == cursor:
            raise ValueError("event")
        cursor = events["nextCursor"]
    else:
        raise ValueError("event")


def exercise(lab):
    call = connection(lab)
    scope = lab["scope"]
    key = secrets.token_urlsafe(24)
    policy = call(WRITE, "capabilities")
    if (policy["apiVersion"] != 2 or policy["scope"] != scope
            or policy["rights"] != [WRITE] or "direct" not in policy["content"]):
        raise ValueError("scope or capability")
    request = lab["body"]
    validation = call(WRITE, "messages/validate", request)
    if not validation["valid"] or validation["recipientCount"] != 1:
        raise ValueError("validation")
    result = call(WRITE, "messages", request, key)
    if result != call(WRITE, "messages", request, key):
        raise ValueError("replay")
    if result != call("messages.read", "submissions/lookup", {"key": key}):
        raise ValueError("lookup")
    message = result["recipients"][0]["messageId"]
    verify_event(call, message)
    cancellation = call("messages.cancel", "submissions/cancel", {"key": key})
    if (cancellation["id"] != result["id"] or cancellation["recipientCount"] != 1
            or len(cancellation["results"]) != 1 or cancellation["results"][0]["id"] != message
            or cancellation["results"][0]["state"] != "cancelled"):
        raise ValueError("cancel")
    if call("messages.read", "messages/" + message)["state"] != "cancelled":
        raise ValueError("status")


if __name__ == "__main__":
    try:
        exercise(json.load(sys.stdin))
    except Exception as error:
        # Keep response bodies, request data, credentials and file names private.
        sys.exit("Synthetic mTLS exercise failed (" + type(error).__name__ + ")")

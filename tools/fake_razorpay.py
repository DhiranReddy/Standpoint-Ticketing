"""Stands in for Razorpay on your own machine, for trying the whole booking without an account or a public address.

It makes orders, shows a small pay box, and sends the API the same signed webhook the real one would.
Run it, then start the API with the settings it prints.
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT, SECRET, KEY_SECRET = int(os.environ.get("PORT", 8011)), "local-webhook-secret", "local-key-secret"
SITE, WEBHOOK = os.environ.get("SITE", "http://localhost:3000"), os.environ.get("API", "http://localhost:8010") + "/api/razorpay/webhook"
HERE = f"http://localhost:{PORT}"
orders: dict[str, int] = {}
payments: dict[str, dict] = {}

CHECKOUT = """
window.Razorpay = class {
  constructor(o) { this.o = o; }
  open() {
    const o = this.o, d = document.createElement("dialog");
    d.style.cssText = "margin:auto;padding:24px;width:min(20rem,90vw);background:#fff;color:#1d1413;font:inherit";
    d.innerHTML = "<h2 style='font-size:1.5rem;font-weight:700'>Pretend payment</h2><p style='margin:8px 0 16px'>This stands in for Razorpay on your own machine. No money moves.</p>";
    const button = (text, css, go) => { const b = document.createElement("button"); b.textContent = text; b.style.cssText = "display:block;width:100%;min-height:48px;margin-top:8px;font-weight:600;" + css; b.onclick = go; d.append(b); };
    button("Pay \\u20b9" + (o.amount / 100).toLocaleString("en-IN"), "background:#1d1413;color:#fff", async () => {
      const r = await fetch("HERE/settle/" + o.order_id, { method: "POST" }); d.remove(); o.handler(await r.json());
    });
    const leave = () => { d.remove(); o.modal?.ondismiss?.(); };
    button("Cancel", "outline:1px solid #1d1413", leave);
    d.oncancel = leave;
    document.body.append(d); d.showModal();
  }
};
""".replace("HERE", HERE)


class Handler(BaseHTTPRequestHandler):
    def answer(self, body, kind="application/json", code=200):
        data = body.encode() if isinstance(body, str) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Access-Control-Allow-Origin", SITE)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/checkout.js":
            return self.answer(CHECKOUT, "text/javascript")
        if (payment := self.path.removeprefix("/v1/payments/")) in payments:
            return self.answer(payments[payment])
        if found := re.fullmatch(r"/v1/orders/(\w+)/payments", self.path):
            return self.answer({"items": [p for p in payments.values() if p["order_id"] == found[1]]})
        self.answer({}, code=404)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        if self.path == "/v1/orders":
            made = f"order_{secrets.token_hex(7)}"
            orders[made] = body["amount"]
            return self.answer({"id": made, "amount": body["amount"]})
        if re.fullmatch(r"/v1/payments/\w+/refund", self.path):
            print("Refunded", self.path.split("/")[3])
            return self.answer({"id": f"rfnd_{secrets.token_hex(7)}"})
        if (order := self.path.removeprefix("/settle/")) in orders:
            payment = f"pay_{secrets.token_hex(7)}"
            payments[payment] = {"id": payment, "order_id": order, "amount": orders[order], "currency": "INR", "status": "captured"}
            return self.answer({"webhook": send(payment), "razorpay_order_id": order, "razorpay_payment_id": payment,
                                "razorpay_signature": hmac.new(KEY_SECRET.encode(), f"{order}|{payment}".encode(), hashlib.sha256).hexdigest()})
        self.answer({}, code=404)


def send(payment: str) -> int:
    body = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": payments[payment]}}}).encode()
    sig = hmac.new(SECRET.encode(), body, hashlib.sha256).hexdigest()
    try:
        return urllib.request.urlopen(urllib.request.Request(WEBHOOK, body, {"Content-Type": "application/json", "X-Razorpay-Signature": sig})).status
    except urllib.error.HTTPError as e:
        return e.code


if __name__ == "__main__":
    print(f"""Start the API with:
  RAZORPAY_KEY_ID=rzp_test_local RAZORPAY_KEY_SECRET={KEY_SECRET} RAZORPAY_WEBHOOK_SECRET={SECRET} RAZORPAY_API={HERE}/v1 RAZORPAY_CHECKOUT={HERE}/checkout.js""", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

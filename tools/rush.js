// One simulated buyer each. Run it through tools/rush.py, which makes the accounts and checks the seats afterwards.
import http from "k6/http";
import crypto from "k6/crypto";
import { sleep } from "k6";
import { SharedArray } from "k6/data";
import { Counter, Trend } from "k6/metrics";

const { APIS, SHOW, BUYERS, OVER, DIR, SECRET } = __ENV;
const API = APIS.split(",")[__VU % APIS.split(",").length];
const tokens = new SharedArray("tokens", () => JSON.parse(open(`${DIR}/tokens.json`)));
const rows = new SharedArray("rows", () => JSON.parse(open(`${DIR}/rows.json`)));

const [holds, joins, looks, waits] = ["hold_ms", "line_ms", "seats_ms", "waited_ms"].map((n) => new Trend(n, true));
const [held, beaten, paid, gaveUp, broke, queued] = ["held", "beaten", "paid", "gave_up", "broke", "queued"].map((n) => new Counter(n));

export const options = {
  scenarios: { rush: { executor: "per-vu-iterations", vus: Number(BUYERS), iterations: 1, maxDuration: "7m" } },
  discardResponseBodies: true,
  thresholds: { hold_ms: ["p(95)<300"], broke: ["count==0"] },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};

const between = (a, b) => a + Math.random() * (b - a);

export default function () {
  const headers = { cookie: `standpoint_session=${tokens[__VU - 1]}`, "content-type": "application/json" };
  const ask = (method, path, body, times, text = true) => {
    const r = http.request(method, `${API}/api${path}`, body ? JSON.stringify(body) : null, { headers, responseType: text ? "text" : "none", timeout: "60s", tags: { name: path.replace(/[0-9a-f-]{9,}|\d+/g, "x") } });
    if (times) times.add(r.timings.duration);
    if (r.status === 0 || r.status >= 500) {
      broke.add(1, { why: `${path.split("/").pop()} ${r.status} ${r.error}` });
      if (Math.random() < 0.02) console.error(method, path, r.status, r.error);
    }
    return r;
  };

  sleep(between(0, Number(OVER)));
  const came = Date.now();
  let looked = 0;
  for (;;) {
    const r = ask("POST", `/shows/${SHOW}/line`, null, joins);
    const me = r.status === 200 ? r.json() : { waiting: 1, again: 3 };
    if (!me.waiting) break;
    if (!looked) queued.add(1);
    if (Date.now() - looked > 60000) {
      ask("GET", `/shows/${SHOW}/seats`, null, looks, false);
      looked = Date.now();
    }
    sleep(me.again * between(0.9, 1.1));
  }
  waits.add(Date.now() - came);

  // Looks around with the page open, then picks. People crowd towards the same few rows.
  const want = Math.ceil(between(0, 4));
  let order;
  for (let tries = 0; tries < 6 && !order; tries++) {
    for (let t = between(3, 9); t > 0; t -= 3) {
      ask("GET", `/shows/${SHOW}/seats`, null, looks, false);
      sleep(Math.min(3, t));
    }
    const now = ask("GET", `/shows/${SHOW}/seats`, null, looks);
    if (now.status !== 200) continue;
    // Searched as text: thousands of buyers unpacking 11,000 names each would test this machine, not the API.
    const taken = now.body;
    let seats;
    for (let k = 0; k < 40 && !seats; k++) {
      const row = rows[Math.floor(Math.random() ** 3 * rows.length)];
      const at = Math.floor(Math.random() * (row.length - want));
      const run = row.slice(at, at + want);
      if (!run.some((s) => taken.includes(`"${s}"`))) seats = run;
    }
    if (!seats) continue;
    sleep(between(1, 3));
    const r = ask("POST", `/shows/${SHOW}/hold`, { seats }, holds);
    if (r.status === 201) order = r.json();
    else if (r.status === 409) beaten.add(1);
  }
  if (!order) return gaveUp.add(1);
  held.add(1);

  const mood = Math.random();
  if (mood < 0.05) return; // Closes the page.
  if (mood < 0.12) return void ask("DELETE", `/orders/${order.id}`);
  const p = ask("POST", `/orders/${order.id}/pay`);
  if (p.status !== 200) return;
  sleep(between(2, 6));
  // Razorpay tells the API, not the buyer. Sometimes it says so twice.
  const { order_id, amount } = p.json();
  const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: `pay_${order_id.slice(6)}`, order_id, amount, currency: "INR", status: "captured" } } } });
  const send = () => http.post(`${API}/api/razorpay/webhook`, body, { headers: { "content-type": "application/json", "x-razorpay-signature": crypto.hmac("sha256", SECRET, body, "hex") }, tags: { name: "webhook" } });
  let r = send();
  for (let k = 0; k < 5 && r.status !== 200; k++) {
    broke.add(1, { why: "webhook" });
    sleep(2);
    r = send();
  }
  if (Math.random() < 0.1) send();
  if (r.status === 200) paid.add(1);
}

export function handleSummary(data) {
  return { [`${DIR}/summary.json`]: JSON.stringify(data.metrics) };
}

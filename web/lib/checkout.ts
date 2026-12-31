type Payment = { key: string; order_id: string; amount: number; checkout: string; expires_in: number; name: string; email: string };
type Checkout = new (options: object) => { open: () => void };

/** Opens Razorpay's own pay box. `onSent` only means the buyer finished; the server waits for the signed webhook. */
export async function openCheckout(p: Payment, description: string, onSent: () => void) {
  const w = window as unknown as { Razorpay?: Checkout };
  if (!w.Razorpay) {
    await new Promise((done, fail) => document.head.append(Object.assign(document.createElement("script"), { src: p.checkout, onload: done, onerror: fail })));
  }
  new w.Razorpay!({
    key: p.key, order_id: p.order_id, amount: p.amount, currency: "INR", name: "Standpoint", description,
    prefill: { name: p.name, email: p.email }, timeout: Math.floor(p.expires_in), theme: { color: "#1d1413" }, handler: onSent,
  }).open();
}

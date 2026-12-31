type Payment = { key: string; order_id: string; amount: number; checkout: string; expires_in: number; name: string; email: string };
type Checkout = new (options: object) => { open: () => void };

/** What Razorpay signs when the buyer finishes. Only the API can tell whether it is real. */
export type Receipt = { payment: string; signature: string };

/** Opens Razorpay's own pay box. */
export async function openCheckout(p: Payment, description: string, onSent: (r: Receipt) => void) {
  const w = window as unknown as { Razorpay?: Checkout };
  if (!w.Razorpay) {
    await new Promise((done, fail) => document.head.append(Object.assign(document.createElement("script"), { src: p.checkout, onload: done, onerror: fail })));
  }
  new w.Razorpay!({
    key: p.key, order_id: p.order_id, amount: p.amount, currency: "INR", name: "Standpoint", description,
    prefill: { name: p.name, email: p.email }, timeout: Math.floor(p.expires_in), theme: { color: "#1d1413" },
    handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) => onSent({ payment: r.razorpay_payment_id, signature: r.razorpay_signature }),
  }).open();
}

const format = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...o });
  return (iso: string) => f.format(new Date(iso));
};

export const clock = format({ hour: "numeric", minute: "2-digit", hour12: true });
export const longDay = format({ weekday: "long", day: "numeric", month: "long" });
export const shortDay = format({ weekday: "short", day: "numeric", month: "short" });
export const length = (minutes: number) => `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Only paths on this site, so a crafted link can't send people elsewhere after signing in. */
export const safePath = (p: string | undefined) => (p && /^\/(?![/\\])/.test(p) ? p : "/cities");

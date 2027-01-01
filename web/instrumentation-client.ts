import { tell } from "@/lib/oops";

window.addEventListener("error", (e) => tell(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => tell(e.reason));

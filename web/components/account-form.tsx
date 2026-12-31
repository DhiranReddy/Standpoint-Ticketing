"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type Mode = "in" | "join" | "forgot";
type Errors = Partial<Record<"name" | "email" | "password" | "form", string>>;
type Props = { next: string; /** The auth service, which this form talks to directly. */ auth: { url: string; project: string }; problem?: string };

const TITLES: Record<Mode, string> = { in: "Sign in", join: "Create your account", forgot: "Reset your password" };
const DOWN = "Sign-in isn't reachable right now. Try again in a minute.";
/** The service's own words for what went wrong, in ours. */
const WORDS: Record<string, string> = {
  invalid_credentials: "That email and password don't match.",
  email_taken: "That email already has an account. Sign in instead.",
  rate_limited: "Too many tries. Wait a few minutes.",
  unknown_project: "Sign-in hasn't been switched on for this copy of Standpoint yet.",
};

export default function AccountForm({ next, auth, problem }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("in");
  const [errors, setErrors] = useState<Errors>({ form: problem });
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  const [sent, setSent] = useState("");
  const joining = mode === "join";
  const turn = (m: Mode) => {
    setMode(m);
    setErrors({});
    setSent("");
  };

  /** Sends to the auth service. Returns its answer, or its name for what went wrong. */
  const ask = async (path: string, body: object): Promise<{ access_token?: string; error?: string }> => {
    const r = await fetch(`${auth.url}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project_id: auth.project, ...body }) });
    const answer = await r.json().catch(() => ({}));
    return r.ok ? answer : { error: r.status === 429 ? "rate_limited" : (answer.error ?? "down") };
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const { name = "", email = "", password = "" } = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const found: Errors = {
      name: joining && !name.trim() ? "Enter your name." : "",
      email: /^[^@\s]+@[^@\s]+\.[^@\s.]+$/.test(email.trim()) ? "" : "Enter an email like asha@example.com.",
      password: mode === "forgot" ? "" : !password ? "Enter your password." : joining && password.length < 8 ? "Use at least 8 characters." : "",
    };
    setErrors(found);
    const bad = (["name", "email", "password"] as const).find((k) => found[k]);
    if (bad) return form.querySelector<HTMLInputElement>(`[name=${bad}]`)?.focus();

    setBusy(true);
    try {
      const who = { email: email.trim(), password };
      if (mode === "forgot") {
        const { error } = await ask("password/forgot", { email: who.email });
        if (error) setErrors({ form: WORDS[error] ?? DOWN });
        else setSent(who.email);
      } else {
        let answer = await ask(joining ? "signup" : "login", joining ? { ...who, name: name.trim() } : who);
        // They have an account from another site that signs in the same way, so add this one to it.
        if (answer.error === "not_a_member") answer = await ask("signup", who);
        if (!answer.access_token) setErrors({ form: WORDS[answer.error ?? ""] ?? DOWN });
        else {
          const r = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ access_token: answer.access_token }) });
          if (r.ok) {
            router.push(next);
            router.refresh();
            return;
          }
          setErrors({ form: DOWN });
        }
      }
    } catch {
      setErrors({ form: navigator.onLine ? DOWN : "You seem to be offline. Check your connection and try again." });
    }
    setBusy(false);
  };

  const field = (name: "name" | "email" | "password", label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <div>
      <label htmlFor={name} className="font-semibold">{label}</label>
      <input
        id={name}
        name={name}
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? `${name}-error` : hint ? `${name}-hint` : undefined}
        className="mt-1 block h-12 w-full border-b-2 border-ink/60 bg-white/50 px-3 text-lg outline-none focus:border-ink focus:bg-white/85 aria-invalid:border-[#9b1420]"
        {...props}
      />
      {errors[name] ? <p id={`${name}-error`} className="mt-1 text-sm font-semibold text-[#8a0f1b]">{errors[name]}</p> : hint ? <p id={`${name}-hint`} className="mt-1 text-sm">{hint}</p> : null}
    </div>
  );
  const link = "min-h-11 font-semibold underline underline-offset-4";

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <h2 className="text-4xl leading-none font-bold [font-stretch:80%]">{TITLES[mode]}</h2>
      {mode !== "forgot" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            {(["google", "github"] as const).map((who) => (
              <a key={who} href={`/api/auth/${who}?next=${encodeURIComponent(next)}`} className="flex min-h-12 items-center justify-center gap-2.5 bg-white/70 font-semibold outline-1 -outline-offset-1 outline-ink/50 hover:bg-white focus-visible:outline-2 focus-visible:outline-ink">
                {LOGOS[who]}<span className="sr-only">Continue with </span>{who === "google" ? "Google" : "GitHub"}
              </a>
            ))}
          </div>
          <p className="text-center text-sm">or with your email</p>
        </>
      )}
      {joining && field("name", "Name", { autoComplete: "name", maxLength: 80 })}
      {field("email", "Email", { type: "email", autoComplete: "email", inputMode: "email", maxLength: 254 })}
      {mode !== "forgot" && (
        <div className="relative">
          {field("password", "Password", { type: shown ? "text" : "password", autoComplete: joining ? "new-password" : "current-password", maxLength: 128 }, joining ? "At least 8 characters." : undefined)}
          <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)} className="absolute top-0 right-0 -mt-2 min-h-10 px-1 text-sm underline underline-offset-4">
            {shown ? "Hide" : "Show"}<span className="sr-only"> password</span>
          </button>
        </div>
      )}
      {joining && <p className="text-sm leading-snug">Standpoint is a demo, so please use a password you don&apos;t use anywhere else. Your account is kept by <a href={auth.url} className="underline underline-offset-2">one sign-in service</a> shared with this developer&apos;s other projects. <a href="/privacy" className="underline underline-offset-2">What we keep about you</a>.</p>}
      <p role="alert" className="font-semibold text-[#8a0f1b] empty:hidden">{errors.form}</p>
      {sent && <p role="status" className="leading-snug font-semibold">If {sent} has an account, a reset link is on its way.</p>}
      <button type="submit" disabled={busy} className="min-h-12 w-full bg-ink px-4 text-lg font-semibold text-white hover:bg-black disabled:opacity-70">
        {busy ? "One moment…" : mode === "in" ? "Sign in" : joining ? "Create account" : "Send a reset link"}
      </button>
      <p className="-mt-1 flex flex-wrap justify-between gap-x-4">
        {mode === "in" ? (
          <>
            <button type="button" className={link} onClick={() => turn("join")}>Create an account</button>
            <button type="button" className={link} onClick={() => turn("forgot")}>Forgot password</button>
          </>
        ) : <button type="button" className={link} onClick={() => turn("in")}>{joining ? "I already have an account" : "Back to sign in"}</button>}
      </p>
    </form>
  );
}

const LOGOS = {
  google: (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  ),
  github: (
    <svg viewBox="0 0 16 16" aria-hidden className="size-5" fill="currentColor">
      <path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.49c-2.23.48-2.7-.95-2.7-.95-.36-.93-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0z" />
    </svg>
  ),
};

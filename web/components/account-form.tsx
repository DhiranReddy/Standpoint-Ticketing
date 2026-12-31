"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type Errors = Partial<Record<"name" | "email" | "password" | "form", string>>;

const CHECKS = {
  name: (v: string) => (v.trim() ? "" : "Enter your name."),
  email: (v: string) => (/^[^@\s]+@[^@\s]+\.[^@\s.]+$/.test(v.trim()) ? "" : "Enter an email like asha@example.com."),
};

export default function AccountForm({ next }: { next: string }) {
  const router = useRouter();
  const [joining, setJoining] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const found: Errors = {
      name: joining ? CHECKS.name(data.name) : "",
      email: CHECKS.email(data.email),
      password: !data.password ? "Enter your password." : joining && data.password.length < 8 ? "Use at least 8 characters." : "",
    };
    setErrors(found);
    const bad = (["name", "email", "password"] as const).find((k) => found[k]);
    if (bad) return form.querySelector<HTMLInputElement>(`[name=${bad}]`)?.focus();

    setBusy(true);
    try {
      const r = await fetch(joining ? "/api/sign-up" : "/api/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      if (r.ok) {
        router.push(next);
        router.refresh();
        return;
      }
      const body = await r.json().catch(() => null);
      setErrors({ form: typeof body?.detail === "string" ? body.detail : "Accounts aren't reachable right now. Try again in a minute." });
    } catch {
      setErrors({ form: "You seem to be offline. Check your connection and try again." });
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
        className="mt-1 block h-12 w-full border-b-2 border-ink/60 bg-white/45 px-3 text-lg outline-none focus:border-ink focus:bg-white/80 aria-invalid:border-[#9b1420]"
        {...props}
      />
      {errors[name] ? <p id={`${name}-error`} className="mt-1 text-sm font-semibold text-[#8a0f1b]">{errors[name]}</p> : hint ? <p id={`${name}-hint`} className="mt-1 text-sm">{hint}</p> : null}
    </div>
  );

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <h2 className="text-3xl leading-none font-bold [font-stretch:80%]">{joining ? "Create your account" : "Sign in"}</h2>
      {joining && field("name", "Name", { autoComplete: "name", maxLength: 80 })}
      {field("email", "Email", { type: "email", autoComplete: "email", inputMode: "email", maxLength: 254 })}
      <div className="relative">
        {field("password", "Password", { type: shown ? "text" : "password", autoComplete: joining ? "new-password" : "current-password", maxLength: 200 }, joining ? "At least 8 characters." : undefined)}
        <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)} className="absolute top-0 right-0 -mt-2 min-h-10 px-1 text-sm underline underline-offset-4">
          {shown ? "Hide" : "Show"}<span className="sr-only"> password</span>
        </button>
      </div>
      {joining && <p className="leading-snug">Standpoint is a demo. A made-up email works, and please don&apos;t use a password you use anywhere else.</p>}
      <p role="alert" className="font-semibold text-[#8a0f1b] empty:hidden">{errors.form}</p>
      <button type="submit" disabled={busy} className="min-h-12 w-full bg-ink px-4 text-lg font-semibold text-white hover:bg-black disabled:opacity-70">
        {busy ? "One moment…" : joining ? "Create account" : "Sign in"}
      </button>
      <p>
        {joining ? "Already have an account?" : "New here?"}{" "}
        <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => { setJoining(!joining); setErrors({}); }}>
          {joining ? "Sign in" : "Create an account"}
        </button>
      </p>
    </form>
  );
}

import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import AccountForm from "@/components/account-form";
import Mark from "@/components/mark";
import { getAuth, getUser } from "@/lib/api";
import { safePath } from "@/lib/when";
import hall from "@/public/hall.webp";

export const metadata: Metadata = { title: { absolute: "Standpoint: sit before you book" }, alternates: { canonical: "/" } };

const PROBLEMS: Record<string, string> = {
  cancelled: "You stopped before signing in. Try again, or use your email.",
  email: "That account's email hasn't been confirmed yet. Confirm it there, or use your email and a password here.",
  failed: "That sign-in didn't work. Try again.",
};

export default async function Welcome({ searchParams }: PageProps<"/">) {
  const { next: asked, problem } = await searchParams;
  const next = safePath(typeof asked === "string" ? asked : undefined);
  const [user, auth] = await Promise.all([getUser(), getAuth()]);
  if (user) redirect(next);

  return (
    <main className="relative min-h-dvh md:grid md:grid-cols-[1fr_auto] md:items-center">
      <div className="relative h-[36dvh] md:absolute md:inset-0 md:h-auto">
        <Image src={hall} alt="" fill priority placeholder="blur" sizes="100vw" className="object-cover object-[50%_45%]" />
        <div className="absolute inset-0 bg-linear-to-t from-black via-black/20 to-black/50 md:bg-linear-to-r md:from-black/80 md:via-black/30 md:to-black/20" />
      </div>

      <div className="relative -mt-[34dvh] flex min-h-[34dvh] flex-col justify-between px-4 pt-3 pb-5 md:mt-0 md:min-h-dvh md:p-12">
        <p className="flex items-center gap-3 text-3xl font-bold [font-stretch:80%] md:gap-4 md:text-5xl"><Mark className="h-8 md:h-12" />Standpoint</p>
        <div>
          <h1 className="text-5xl leading-[0.92] font-extrabold tracking-tight [font-stretch:75%] md:text-8xl">Sit before<br />you book</h1>
          <p className="mt-3 max-w-md text-lg leading-snug md:mt-5 md:text-xl">Try any seat in 3D, then take it. Films, cricket, football and Formula 1 in seven cities.</p>
        </div>
      </div>

      {/* An admission ticket: the part you keep, and the part torn off at the door. */}
      <div className="relative text-ink md:mr-12 md:w-[25rem]">
        <div className="stub-bottom flex items-center justify-between gap-4 bg-board px-6 pt-3 pb-3.5">
          <p className="flex items-center gap-2.5 text-xl font-bold [font-stretch:80%]">
            <svg viewBox="0 0 44 32" aria-hidden className="h-5"><path d="M12 13 L43 1 V25 Z" fill="none" stroke="currentColor" strokeWidth="2.5" /><path d="M2 3 H7.5 V19 H19 V25 H15.5 V31 H10.5 V25 H2 Z" fill="currentColor" /></svg>
            Standpoint
          </p>
          <p className="text-right text-sm leading-tight font-semibold">Admit one,<br />to any seat</p>
        </div>
        <div className="stub-both bg-blank px-6 pt-5 pb-5">
          <AccountForm next={next} auth={auth} problem={typeof problem === "string" ? PROBLEMS[problem] : undefined} />
        </div>
        <div className="stub-top bg-blank px-6 pt-2 pb-2.5">
          <Link href={next} className="flex min-h-11 items-center justify-between font-semibold underline-offset-4 hover:underline">Look around first<span aria-hidden>→</span></Link>
        </div>
      </div>
    </main>
  );
}

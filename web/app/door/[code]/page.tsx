import type { Metadata } from "next";
import LetIn from "@/components/let-in";
import { getAtDoor } from "@/lib/api";
import { clock, longDay } from "@/lib/when";

export const metadata: Metadata = { title: "Ticket check", robots: { index: false } };

export default async function Door({ params }: PageProps<"/door/[code]">) {
  const { code } = await params;
  const t = await getAtDoor(decodeURIComponent(code));
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm bg-blank px-6 py-6 text-ink">
        {t ? (
          <>
            <p className="text-lg leading-snug font-semibold">{t.title}<br />{t.venue}<br />{longDay(t.starts_at)}, {clock(t.starts_at)}</p>
            <h1 className="mt-6 text-8xl leading-[0.8] font-extrabold tracking-tight [font-stretch:75%]">{t.seat}</h1>
            <p className="mt-4 text-lg">{t.name}</p>
            <LetIn code={code} usedAt={t.used_at} cancelled={t.cancelled} />
          </>
        ) : (
          <>
            <h1 className="text-3xl leading-none font-bold [font-stretch:80%]">This is a Standpoint ticket</h1>
            <p className="mt-2 text-lg leading-snug">Door staff scan it to let you in. Opening it yourself doesn&apos;t use it up.</p>
          </>
        )}
      </div>
    </main>
  );
}

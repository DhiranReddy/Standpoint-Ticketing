import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import AccountForm from "@/components/account-form";
import { getUser } from "@/lib/api";
import { safePath } from "@/lib/when";
import hall from "@/public/hall.webp";

export default async function Welcome({ searchParams }: PageProps<"/">) {
  const asked = (await searchParams).next;
  const next = safePath(typeof asked === "string" ? asked : undefined);
  if (await getUser()) redirect(next);

  return (
    <main className="relative flex min-h-dvh flex-col md:flex-row md:items-center md:justify-between">
      <div className="relative h-[38dvh] shrink-0 md:absolute md:inset-0 md:h-auto">
        <Image src={hall} alt="" fill priority placeholder="blur" sizes="100vw" className="object-cover object-[50%_45%]" />
        <div className="absolute inset-0 bg-linear-to-t from-black via-black/10 to-black/40 md:bg-linear-to-r md:from-black/75 md:via-black/25 md:to-transparent" />
      </div>
      <div className="relative -mt-24 px-4 pb-6 md:mt-0 md:max-w-xl md:self-end md:p-12">
        <h1 className="text-5xl leading-[0.95] font-extrabold tracking-tight [font-stretch:75%] md:text-7xl">Sit before you book</h1>
        <p className="mt-3 max-w-md text-lg leading-snug">See the screen from any seat in the hall, then choose. Films, cricket and football in seven cities.</p>
      </div>
      <div className="relative w-full bg-blank text-ink md:mr-12 md:w-96 md:shrink-0">
        <div className="px-5 pt-5 pb-5 md:px-6"><AccountForm next={next} /></div>
        <div className="border-t-2 border-dashed border-ink/40 px-5 py-2 md:px-6">
          <Link href={next} className="flex min-h-11 items-center font-semibold underline underline-offset-4">Look around first</Link>
        </div>
      </div>
    </main>
  );
}

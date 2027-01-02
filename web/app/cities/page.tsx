import type { Metadata } from "next";
import Link from "next/link";
import { Loop } from "@/components/ground";
import Foot from "@/components/foot";
import TopBar from "@/components/top-bar";
import { getCities, getCity, getUser } from "@/lib/api";

export const metadata: Metadata = { title: "Choose a city", description: "Films, cricket and football in seven Indian cities, and Formula 1 near Delhi, with the view from every seat in 3D.", alternates: { canonical: "/cities" } };

export default async function Cities({ searchParams }: PageProps<"/cities">) {
  const [cities, user, mine, { kind }] = await Promise.all([getCities(), getUser(), getCity(), searchParams]);
  return (
    <>
      <TopBar user={user} here="/in" />
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-16 md:px-8 md:pt-12">
        <h1 className="text-4xl font-bold [font-stretch:80%] md:text-5xl">Where are you watching?</h1>
        <p className="mt-2 text-lg text-neutral-300">{mine ? `You're set to ${mine.name}. Pick another to change it.` : "We'll remember this. You can change it at the top of the page."}</p>
        <form action={user ? "/api/city" : "/city"} method="post">
          {typeof kind === "string" && <input type="hidden" name="kind" value={kind} />}
          <ul className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
            {cities.map((c, i) => (
              <li key={c.slug} className={i === 0 ? "col-span-2" : ""}>
                {/* Yellow with a black border and two scripts, as at every railway station. */}
                <button name="city" value={c.slug} aria-current={c.slug === mine?.slug ? "true" : undefined} className="group block w-full cursor-pointer bg-board p-1.5 text-black outline-offset-4 focus-visible:outline-2 focus-visible:outline-white">
                  <span className="flex h-32 flex-col items-center justify-center gap-1 border-[3px] border-black px-1 text-center group-hover:bg-black group-hover:text-board group-aria-[current]:bg-black group-aria-[current]:text-board md:h-40">
                    <span lang={c.lang} className={`leading-tight font-bold ${i === 0 ? "text-4xl md:text-6xl" : "text-2xl md:text-3xl"}`}>{c.local_name}</span>
                    <span className={`leading-tight font-bold [font-stretch:85%] ${i === 0 ? "text-3xl md:text-4xl" : "text-xl md:text-2xl"}`}>{c.name}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </form>
        <Link href="/in/delhi?kind=racing" className="group mt-4 block bg-board p-1.5 text-black outline-offset-4 focus-visible:outline-2 focus-visible:outline-white md:mt-6">
          <span className="flex min-h-32 items-center gap-5 border-[3px] border-black px-4 py-3 group-hover:bg-black group-hover:text-board md:min-h-40 md:gap-8 md:px-8">
            <Loop className="h-24 shrink-0 md:h-32" />
            <span className="leading-tight font-bold [font-stretch:85%]">
              <span className="block text-3xl md:text-5xl">Formula 1</span>
              <span className="mt-1 block text-lg md:text-2xl">Buddh International Circuit, near Delhi</span>
            </span>
          </span>
        </Link>
      </main>
      <Foot />
    </>
  );
}

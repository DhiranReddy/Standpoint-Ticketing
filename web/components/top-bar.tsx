import Link from "next/link";
import type { City, User } from "@/lib/api";
import Mark from "./mark";
import SignOut from "./sign-out";

export default function TopBar({ user, city, here }: { user: User | null; city?: City; here: string }) {
  return (
    <header className="mx-auto flex min-h-16 max-w-6xl items-center gap-x-5 px-4 md:px-8">
      <Link href={city ? `/in/${city.slug}` : "/cities"} className="flex min-h-11 items-center gap-2.5 text-xl font-bold [font-stretch:80%]"><Mark className="h-6" />Standpoint</Link>
      {city && (
        <Link href="/cities" className="flex min-h-11 items-center text-neutral-300 underline decoration-neutral-600 underline-offset-4 hover:text-white">
          {city.name}<span className="sr-only">, change city</span>
        </Link>
      )}
      <div className="ml-auto flex items-center gap-4">
        {user ? (
          <>
            <Link href="/tickets" className="flex min-h-11 items-center hover:underline">Tickets</Link>
            <span className="hidden max-w-48 truncate text-neutral-300 sm:block">{user.name}</span>
            <SignOut />
          </>
        ) : (
          <Link href={`/?next=${encodeURIComponent(here)}`} className="flex min-h-11 items-center hover:underline">Sign in</Link>
        )}
      </div>
    </header>
  );
}

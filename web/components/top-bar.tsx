import Link from "next/link";
import type { City, Kind, User } from "@/lib/api";
import Mark from "./mark";
import SignOut from "./sign-out";

/** Undefined: signed in, but we don't know as whom yet. */
export default function TopBar({ user, city, kind, here }: { user: User | null | undefined; city?: City | null; kind?: Kind; here: string }) {
  return (
    <header className="mx-auto flex min-h-16 max-w-6xl items-center gap-x-5 px-4 md:px-8">
      <Link href={city ? `/in/${city.slug}` : "/in"} className="flex min-h-11 items-center gap-2.5 text-xl font-bold [font-stretch:80%]"><Mark className="h-6" />{/* A signed-in phone has no room for the name as well. */}<span className={user !== null && city ? "max-sm:sr-only" : ""}>Standpoint</span></Link>
      {city && (
        <Link href={kind ? `/cities?kind=${kind}` : "/cities"} className="group flex min-h-11 items-center gap-2 text-neutral-300 hover:text-white">
          {city.name}<span className="sr-only">, </span><span className="text-sm underline decoration-neutral-500 underline-offset-4 group-hover:decoration-white">Change<span className="sr-only"> city</span></span>
        </Link>
      )}
      <div className="ml-auto flex items-center gap-4">
        {user !== null ? (
          <>
            <Link href="/tickets" className="flex min-h-11 items-center hover:underline">Tickets</Link>
            <span className="hidden max-w-48 truncate text-neutral-300 sm:block">{user?.name}</span>
            <SignOut />
          </>
        ) : (
          <Link href={`/?next=${encodeURIComponent(here)}`} className="flex min-h-11 items-center hover:underline">Sign in</Link>
        )}
      </div>
    </header>
  );
}

import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div>
        <h1 className="text-4xl font-bold [font-stretch:80%]">Nothing at this address</h1>
        <Link href="/cities" className="mt-3 flex min-h-11 items-center text-lg underline underline-offset-4">Choose a city</Link>
      </div>
    </main>
  );
}

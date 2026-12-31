import Link from "next/link";

export default function Foot() {
  return (
    <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 pb-6 text-sm text-neutral-300 md:px-8">
      <p>A demo. No real money or tickets.</p>
      <Link href="/privacy" className="flex min-h-11 items-center underline underline-offset-4 hover:text-white">Privacy and your account</Link>
    </footer>
  );
}

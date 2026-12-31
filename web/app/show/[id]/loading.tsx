export default function Loading() {
  return (
    <div className="flex h-dvh flex-col bg-black md:block">
      <main className="grid min-h-0 flex-1 place-items-center md:absolute md:inset-0"><p role="status" className="text-neutral-300">Finding your show…</p></main>
      <div aria-hidden className="h-24 shrink-0 animate-pulse bg-blank/20 motion-reduce:animate-none md:absolute md:top-6 md:right-6 md:w-80" />
    </div>
  );
}

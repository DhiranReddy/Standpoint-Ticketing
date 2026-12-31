import Mark from "./mark";

/** What shows the moment a link is tapped, shaped like the page that's coming. */
export default function Waiting({ say, children }: { say: string; children?: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-2.5 px-4 text-xl font-bold [font-stretch:80%] md:px-8"><Mark className="h-6" />Standpoint</div>
      <main className="mx-auto max-w-6xl px-4 pt-4 pb-20 md:px-8 md:pt-8">
        <p role="status" className="text-4xl font-bold [font-stretch:80%] text-neutral-400 md:text-6xl">{say}</p>
        <div aria-hidden className="animate-pulse motion-reduce:animate-none">{children}</div>
      </main>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import DeleteAccount from "@/components/delete-account";
import TopBar from "@/components/top-bar";
import { getAuth, getCity, getUser } from "@/lib/api";

export const metadata: Metadata = { title: "Privacy", description: "What Standpoint keeps about you, who else sees it, and how to delete it.", alternates: { canonical: "/privacy" } };

const H2 = "mt-12 text-3xl leading-none font-bold [font-stretch:80%] md:text-4xl";
const LINK = "underline underline-offset-4";
const LIST = "mt-3 list-disc space-y-2 pl-5 marker:text-neutral-500";

export default async function Privacy({ searchParams }: PageProps<"/privacy">) {
  const [user, city, auth, { deleted }] = await Promise.all([getUser(), getCity(), getAuth(), searchParams]);
  return (
    <>
      <TopBar user={user} city={city} here="/privacy" />
      <main className="mx-auto max-w-6xl px-4 pt-4 pb-20 text-lg leading-snug md:px-8 md:pt-8">
        <div className="max-w-prose">
          <h1 className="text-4xl leading-none font-bold [font-stretch:80%] md:text-6xl">What we know about you</h1>
          <p className="mt-4">Standpoint is one developer&apos;s demo, not a company. It has no adverts and no visitor tracking, and it doesn&apos;t sell anything about you. You can look at every show and seat without an account.</p>

          <h2 className={H2}>What Standpoint keeps</h2>
          <ul className={LIST}>
            <li><strong>Your name and email</strong>, from when you sign in. Door staff see the name, and the payment box is filled in with both, and emails about your bookings go to that address.</li>
            <li><strong>Your bookings</strong>: the show, seats, price, payment number, and when a ticket was used.</li>
            <li><strong>Your city</strong>, so it only has to ask once.</li>
            <li><strong>That you&apos;re signed in</strong>, for 30 days or until you sign out.</li>
            <li><strong>What broke</strong>, if the site goes wrong in your browser: the error, the kind of page and the browser, not who you are.</li>
          </ul>
          <p className="mt-3">It never sees your password or your card.</p>

          <h2 className={H2}>Cookies</h2>
          <p className="mt-3">Three, all needed for the site to work: one keeps you signed in for 30 days, one remembers your city for a year, and one lasts ten minutes while you sign in with Google or GitHub.</p>

          <h2 className={H2}>Who else sees something</h2>
          <ul className={LIST}>
            <li><strong><a href={auth.url} className={LINK}>The sign-in service</a></strong>, run by the same developer and shared with their other projects, keeps your name, email and a scrambled form of your password.</li>
            <li><strong>Google or GitHub</strong>, if you sign in with them. Google also gets the show, time and seats if you press Google Calendar.</li>
            <li><strong>Razorpay</strong>, if you press Pay. It gets your name and email, and what you type in its box. Payments here are tests, so use a test card and never a real one.</li>
            <li><strong>Resend</strong>, which delivers an email when you book and when you cancel. It gets your address and what the email says: the show, seats, time and price, but no entry codes. There are no other emails.</li>
            <li><strong>YouTube</strong>, if you play a trailer. It loads only when you ask, from YouTube&apos;s address that sets fewer cookies.</li>
            <li><strong>Vercel and Render</strong>, which run the site and its ticket office in Singapore, and see your internet address as any host does.</li>
            <li><strong>Neon</strong>, which keeps the database in Singapore.</li>
            <li><strong>Door staff</strong>, who see the name, show and seat when they scan your ticket.</li>
          </ul>

          <h2 id="delete" className={H2}>Delete your account</h2>
          {deleted && !user && <p role="status" className="mt-4 bg-[#1c5c33] px-4 py-3 font-semibold">Your Standpoint account is deleted.</p>}
          <p className="mt-3">Your name, email and city are erased at once and you&apos;re signed out everywhere. Past bookings and payments stay without your name, so the records still add up. If you have tickets for something that hasn&apos;t started, cancel them first.</p>
          {user ? <DeleteAccount email={user.email} /> : !deleted && <p className="mt-3"><Link href="/?next=/privacy" className={LINK}>Sign in</Link> to delete your account.</p>}
          <p className="mt-6">This doesn&apos;t remove your account at the sign-in service, because your other sites may use it. Razorpay keeps its own payment records too.</p>

          <h2 className={H2}>Ask about any of this</h2>
          <p className="mt-3"><a href="https://github.com/DhiranReddy/Standpoint-Ticketing/issues" className={LINK}>Open an issue on GitHub</a>, including to have your sign-in account removed. Anyone can read it, so leave your email out.</p>
          <p className="mt-10 text-base text-neutral-300">Last changed on 1 January 2027.</p>
        </div>
      </main>
    </>
  );
}

import { HeroDemo, HomeActions, HowItWorks, TrustStrip } from '@/features/landing';
import { isHosted } from '@/lib/hosting';

export default function HomePage() {
  return (
    <div className="flex animate-[rise-in_200ms_var(--ease-out)_both] flex-col gap-16">
      <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <h1 className="text-5xl leading-[1.05] font-extrabold tracking-tight text-balance sm:text-6xl">
            Share the data. Not the identities.
          </h1>
          <p className="max-w-xl text-lg text-muted">
            PrivacyGuard finds personal data in CSV and Excel files, hides what it finds and locks
            the result with a key.{' '}
            {isHosted()
              ? 'Files are deleted from the server automatically, and your keys stay in your browser.'
              : 'It all runs on your computer.'}
          </p>
          <HomeActions />
        </div>
        <HeroDemo />
      </section>
      <HowItWorks />
      <TrustStrip />
    </div>
  );
}

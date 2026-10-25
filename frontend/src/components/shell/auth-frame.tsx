import { Icon } from "@/components/icon";

/** Split editorial layout from the registration mockup: brand column + interactive canvas. */
export function AuthFrame({ headline, accent, blurb, children }: {
  headline: string; accent: string; blurb: string; children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-[1440px] flex-col md:flex-row">
      <section className="flex w-full flex-col justify-between bg-primary-container p-8 text-on-primary md:w-1/3 md:p-16">
        <div className="space-y-12">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary">
              <Icon name="psychology" filled className="text-white" />
            </span>
            <span className="font-headline text-2xl font-extrabold tracking-tighter text-white">RECRUITO</span>
          </div>
          <div className="space-y-6">
            <h1 className="font-headline text-4xl font-extrabold leading-[1.1] tracking-tight text-white md:text-5xl">
              {headline} <br />
              <span className="text-secondary-container">{accent}</span>
            </h1>
            <p className="max-w-sm text-lg leading-relaxed text-on-primary-container">{blurb}</p>
          </div>
        </div>
        <div className="mt-12 rounded-xl bg-secondary-container/10 p-6 backdrop-blur-md md:mt-0">
          <div className="flex items-start gap-4">
            <Icon name="auto_awesome" className="text-tertiary-fixed" />
            <div>
              <p className="mb-1 font-headline text-sm font-bold text-white">COGNITIVE ANALYSIS</p>
              <p className="text-xs leading-relaxed text-on-primary-container">
                Our AI parses technical capabilities and soft-skill markers directly from your professional narrative —
                with names and locations masked to reduce bias.
              </p>
            </div>
          </div>
        </div>
      </section>
      <section className="flex-1 bg-surface p-6 md:p-16">{children}</section>
    </main>
  );
}

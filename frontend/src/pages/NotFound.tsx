import { Dial } from '@/components/brand/Dial';
import { LineButton } from '@/components/ui/Buttons';
import { RevealText } from '@/components/ui/Reveal';

export default function NotFound() {
  return (
    <section data-theme="dark" className="grain relative grid min-h-svh place-items-center overflow-hidden bg-ink px-[var(--shell)] py-32 text-bone">
      <Dial className="absolute left-1/2 top-1/2 w-[min(110vh,120vw)] -translate-x-1/2 -translate-y-1/2 opacity-[0.08]" />
      <div className="relative text-center">
        <p className="label text-brass">404 — Out of tolerance</p>
        <RevealText as="h1" text="This room is not on the *plan*." className="display mx-auto mt-6 max-w-[14ch] text-[clamp(3rem,9vw,9rem)] leading-[0.92]" />
        <div className="mt-10 flex justify-center">
          <LineButton to="/" variant="light">
            Return to the house
          </LineButton>
        </div>
      </div>
    </section>
  );
}

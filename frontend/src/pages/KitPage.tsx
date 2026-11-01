import { ControlsSection } from '@/components/__kit/ControlsSection';
import { DisplaySection } from '@/components/__kit/DisplaySection';

export default function KitPage() {
  return (
    <div className="flex flex-col gap-10">
      <header className="flex max-w-prose flex-col gap-2">
        <h1 className="text-4xl">Component gallery</h1>
        <p className="text-muted">
          Every primitive in its states, rendered in both themes. Development builds only.
        </p>
      </header>
      <ControlsSection />
      <DisplaySection />
    </div>
  );
}

import { MonitorDown } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { isHosted } from '@/lib/hosting';
import { toast } from '@/lib/toast';

import { installGuide } from '../model/guide';
import { promptInstall, useInstallState } from '../model/install';

export function InstallButton() {
  const installed = useInstallState((state) => state.installed);
  const [open, setOpen] = useState(false);
  if (installed) return null;
  const guide = installGuide(navigator.userAgent, navigator.maxTouchPoints);

  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === null) setOpen(true);
    else if (outcome === 'accepted') toast.success('PrivacyGuard is being installed.');
  };

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        aria-label="Install app"
        className="shrink-0 max-sm:size-11 max-sm:px-0"
        icon={<MonitorDown aria-hidden className="size-4" strokeWidth={1.75} />}
        onClick={() => {
          void install();
        }}
      >
        <span className="max-sm:hidden">Install app</span>
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Install PrivacyGuard"
        description="Add PrivacyGuard to your home screen, dock or start menu. It opens in its own window, like any other app."
        footer={
          <Button
            variant="secondary"
            onClick={() => {
              setOpen(false);
            }}
          >
            Done
          </Button>
        }
      >
        <section aria-label={`Steps for ${guide.device}`} className="flex flex-col gap-2">
          <h3 className="text-base">{guide.device}</h3>
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            {guide.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>
        <p className="text-sm text-muted">
          {isHosted()
            ? 'The installed app opens this site in its own window and uses the same PrivacyGuard server. Keys saved in this browser stay in it.'
            : 'The installed app still uses PrivacyGuard running on this computer, so your files never leave it. A phone can install PrivacyGuard only when it opens it from a server it can reach over HTTPS.'}
        </p>
      </Dialog>
    </>
  );
}

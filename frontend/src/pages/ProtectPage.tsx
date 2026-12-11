import { useIsMutating } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { AuditPanel } from '@/features/audit';
import { DetectionPanel } from '@/features/detection';
import { DownloadCenter, EncryptPanel, PROCESS_KEY } from '@/features/download';
import { DatasetPreview } from '@/features/preview';
import { ProtectionPanel } from '@/features/protection';
import { RiskPanel } from '@/features/risk';
import { FileDropzone, useSheetPreview } from '@/features/upload';
import { StepFrame, WorkflowRail, useWorkflow } from '@/features/workflow';
import { isHosted } from '@/lib/hosting';

function UploadStep() {
  const goTo = useWorkflow((state) => state.goTo);
  const file = useWorkflow((state) => state.file);
  return (
    <StepFrame
      title="Upload a file"
      description={
        isHosted()
          ? 'Choose a CSV, TSV, text or Excel file. It goes over HTTPS to the PrivacyGuard server and is deleted within two hours.'
          : 'Choose a CSV, TSV, text or Excel file. It is read on this computer and never sent anywhere else.'
      }
      onNext={
        file
          ? () => {
              goTo('preview');
            }
          : undefined
      }
      nextLabel="Back to the current file"
    >
      <FileDropzone />
    </StepFrame>
  );
}

function PreviewStep() {
  const file = useWorkflow((state) => state.file);
  const goTo = useWorkflow((state) => state.goTo);
  const sheets = useSheetPreview();
  if (!file) return null;
  return (
    <StepFrame
      title="Check your data"
      description="Make sure the columns and rows look right before anything is analyzed."
      onBack={() => {
        goTo('upload');
      }}
      backLabel="Choose another file"
      onNext={() => {
        goTo('detect');
      }}
      nextLabel="Find sensitive data"
    >
      <DatasetPreview
        file={file}
        sheetPending={sheets.isPending}
        sheetError={sheets.error}
        onSheetChange={(sheet) => {
          sheets.mutate({ fileId: file.file_id, sheet });
        }}
      />
    </StepFrame>
  );
}

function DetectStep() {
  const analysis = useWorkflow((state) => state.analysis);
  const goTo = useWorkflow((state) => state.goTo);
  return (
    <StepFrame
      title="What was found"
      description="Review each column. Change a type if it is wrong, or mark a column as not sensitive."
      onBack={() => {
        goTo('preview');
      }}
      onNext={() => {
        goTo('risk');
      }}
      nextLabel="See the risk"
      nextDisabled={!analysis}
    >
      <DetectionPanel />
    </StepFrame>
  );
}

function RiskStep() {
  const goTo = useWorkflow((state) => state.goTo);
  return (
    <StepFrame
      title="Privacy risk"
      description="How easily this file could point to a person if it were shared as it is."
      onBack={() => {
        goTo('detect');
      }}
      onNext={() => {
        goTo('protect');
      }}
      nextLabel="Choose protection"
    >
      <RiskPanel />
    </StepFrame>
  );
}

function ProtectStep() {
  const goTo = useWorkflow((state) => state.goTo);
  return (
    <StepFrame
      title="Choose how to protect each column"
      description="Pick a preset or set each column yourself. The preview and the risk update as you go."
      onBack={() => {
        goTo('risk');
      }}
      onNext={() => {
        goTo('encrypt');
      }}
      nextLabel="Continue to encryption"
    >
      <ProtectionPanel />
    </StepFrame>
  );
}

function EncryptStep() {
  const goTo = useWorkflow((state) => state.goTo);
  return (
    <StepFrame
      title="Encrypt"
      description="One last look before the files are created."
      onBack={() => {
        goTo('protect');
      }}
    >
      <EncryptPanel />
    </StepFrame>
  );
}

function DownloadStep() {
  const result = useWorkflow((state) => state.result);
  if (!result) return null;
  return (
    <StepFrame
      title="Your files are ready"
      description="Download the files. The protected file expires on its own and you can purge it sooner; the key stays in your key history."
    >
      <DownloadCenter result={result} />
      <div className="flex flex-col gap-4">
        <h2 className="text-2xl">Audit summary</h2>
        <AuditPanel jobId={result.job_id} url={result.downloads.audit.url} />
      </div>
    </StepFrame>
  );
}

const STEPS = {
  upload: UploadStep,
  preview: PreviewStep,
  detect: DetectStep,
  risk: RiskStep,
  protect: ProtectStep,
  encrypt: EncryptStep,
  download: DownloadStep,
};

export default function ProtectPage() {
  const step = useWorkflow((state) => state.step);
  const busy = useIsMutating({ mutationKey: PROCESS_KEY }) > 0;
  const panel = useRef<HTMLDivElement>(null);
  const Current = STEPS[step];

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('#step-title')?.focus({ preventScroll: true });
  }, [step]);

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-4xl">Protect & Encrypt</h1>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside aria-label="Progress" className="lg:sticky lg:top-24 lg:self-start">
          <WorkflowRail busy={busy} />
        </aside>
        <div ref={panel} aria-live="polite" className="min-w-0">
          <Current />
        </div>
      </div>
    </div>
  );
}

import { CircleCheck, KeyRound, TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { Row, ThemePair } from '@/components/__kit/ThemePair';
import { Logo } from '@/components/brand/Logo';
import { RedactionBar, RedactionWipe } from '@/components/brand/RedactionBar';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { CountdownRing } from '@/components/ui/CountdownRing';
import { Dialog } from '@/components/ui/Dialog';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { RiskMeter } from '@/components/ui/RiskMeter';
import { Stamp } from '@/components/ui/Stamp';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { Tooltip } from '@/components/ui/Tooltip';
import { toast } from '@/lib/toast';

function Badges() {
  return (
    <>
      <Row label="Chips">
        <Chip>Neutral</Chip>
        <Chip tone="brand" icon={<KeyRound aria-hidden className="size-3.5" strokeWidth={1.75} />}>
          Brand
        </Chip>
        <Chip
          tone="success"
          icon={<CircleCheck aria-hidden className="size-3.5" strokeWidth={1.75} />}
        >
          Success
        </Chip>
        <Chip
          tone="warning"
          icon={<TriangleAlert aria-hidden className="size-3.5" strokeWidth={1.75} />}
        >
          Warning
        </Chip>
        <Chip
          tone="danger"
          icon={<TriangleAlert aria-hidden className="size-3.5" strokeWidth={1.75} />}
        >
          Danger
        </Chip>
      </Row>
      <Row label="Stamps">
        <Stamp label="CNIC" />
        <Stamp label="PHONE" tone="ink" tilt={2} />
        <Stamp label="PROTECTED" tone="success" />
        <Stamp label="CRITICAL" tone="danger" tilt={-2} />
      </Row>
      <Row label="Logos">
        <Logo variant="horizontal" />
        <Logo variant="mark" className="h-10" />
        <Logo variant="stacked" className="h-16" />
      </Row>
    </>
  );
}

function Meters() {
  const [value, setValue] = useState(92);
  return (
    <>
      <Row label="Risk meter, before and after">
        <div className="w-full max-w-md">
          <RiskMeter
            score={value}
            previous={value === 92 ? null : 92}
            scoreLabel={value === 92 ? 'Before' : 'After'}
          />
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setValue(value === 92 ? 27 : 92);
          }}
        >
          Toggle score
        </Button>
        <p className="text-4xl font-extrabold">
          <AnimatedNumber value={value} />
        </p>
      </Row>
      <Row label="Progress">
        <div className="w-full max-w-md">
          <ProgressBar label="Determinate" value={60} />
        </div>
        <div className="w-full max-w-md">
          <ProgressBar label="Indeterminate" />
        </div>
      </Row>
      <Row label="Countdown ring">
        <CountdownRing ratio={0.7} label="42 minutes left">
          42:10
        </CountdownRing>
        <CountdownRing ratio={0} expired label="Expired">
          00:00
        </CountdownRing>
      </Row>
      <Row label="Redaction">
        <RedactionBar width="8rem" />
        <RedactionWipe value="35202-*******-*" className="font-mono" />
        <Skeleton className="h-4 w-40" />
      </Row>
    </>
  );
}

function Overlays() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Row label="Tabs, tooltip, dialog, toast">
        <Tabs defaultValue="file">
          <TabsList aria-label="Key source">
            <TabsTrigger value="file">Key file</TabsTrigger>
            <TabsTrigger value="paste">Paste key</TabsTrigger>
          </TabsList>
          <TabsContent value="file">Choose the .key file.</TabsContent>
          <TabsContent value="paste">Paste the key text.</TabsContent>
        </Tabs>
        <Tooltip content="Sensitivity × Exposure × Confidence × Uniqueness">
          <Button variant="ghost">Tooltip</Button>
        </Tooltip>
        <Button
          variant="secondary"
          onClick={() => {
            setOpen(true);
          }}
        >
          Open dialog
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            toast.success('Key copied');
          }}
        >
          Show toast
        </Button>
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title="Purge this job?"
          description="The key and the encrypted file are deleted now."
          footer={
            <Button
              onClick={() => {
                setOpen(false);
              }}
            >
              Purge now
            </Button>
          }
        />
      </Row>
      <Card raised className="p-4">
        Raised card with a hard offset shadow.
      </Card>
      <EmptyState
        title="Nothing detected yet"
        description="Upload a file to see which columns hold personal data."
      />
      <ErrorState
        title="Decryption failed"
        message="Check the file and the key and try again."
        requestId="3f2a9c1e"
        onRetry={() => undefined}
      />
    </>
  );
}

export function DisplaySection() {
  return (
    <ThemePair title="Display, feedback and overlays">
      <Badges />
      <Meters />
      <Overlays />
    </ThemePair>
  );
}

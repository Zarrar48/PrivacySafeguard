import { Binary, CaseSensitive, Grid3x3, KeyRound, Lock } from 'lucide-react';
import { useState } from 'react';

import { Row, ThemePair } from '@/components/__kit/ThemePair';
import { Button, type ButtonVariant } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { SelectField } from '@/components/ui/SelectField';
import { SwitchField } from '@/components/ui/SwitchField';
import { TextAreaField, TextField } from '@/components/ui/TextField';

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger'];
const HOVER: Record<ButtonVariant, string> = {
  primary: 'bg-brand-hover',
  secondary: 'bg-sunken',
  ghost: 'bg-sunken',
  danger: 'opacity-85',
};
const FOCUS = 'outline-2 outline-offset-2 outline-brand';
const METHODS = [
  {
    value: 'fernet',
    label: 'Fernet',
    icon: <Lock aria-hidden className="size-4" strokeWidth={1.75} />,
  },
  {
    value: 'rsa',
    label: 'RSA',
    icon: <KeyRound aria-hidden className="size-4" strokeWidth={1.75} />,
  },
  {
    value: 'saes',
    label: 'S-AES',
    icon: <Binary aria-hidden className="size-4" strokeWidth={1.75} />,
  },
  {
    value: 'vigenere',
    label: 'Vigenère',
    icon: <Grid3x3 aria-hidden className="size-4" strokeWidth={1.75} />,
  },
  {
    value: 'monoalphabetic',
    label: 'Monoalphabetic',
    icon: <CaseSensitive aria-hidden className="size-4" strokeWidth={1.75} />,
  },
];

function ButtonStates({ variant }: { variant: ButtonVariant }) {
  return (
    <Row label={`Button, ${variant}`}>
      <Button variant={variant}>Default</Button>
      <Button variant={variant} className={HOVER[variant]}>
        Hover
      </Button>
      <Button variant={variant} className={FOCUS}>
        Focus
      </Button>
      <Button variant={variant} disabled>
        Disabled
      </Button>
      <Button variant={variant} loading>
        Loading
      </Button>
    </Row>
  );
}

function Fields() {
  const [method, setMethod] = useState('fernet');
  const [on, setOn] = useState(true);
  const [city, setCity] = useState('lahore');
  return (
    <>
      <Row label="Text field">
        <TextField label="Default" placeholder="Paste a value" />
        <TextField label="Focus" placeholder="Focused" className={FOCUS} />
        <TextField label="Disabled" disabled value="Locked" readOnly />
        <TextField label="Error" error="This key is not valid." defaultValue="abc" mono />
      </Row>
      <Row label="Text area">
        <TextAreaField label="Key" hint="Paste the key from your .key file." mono />
      </Row>
      <Row label="Select">
        <SelectField
          label="City"
          value={city}
          onValueChange={setCity}
          options={[
            { value: 'lahore', label: 'Lahore' },
            { value: 'karachi', label: 'Karachi' },
          ]}
        />
        <SelectField
          label="Disabled select"
          value="lahore"
          disabled
          options={[{ value: 'lahore', label: 'Lahore' }]}
          onValueChange={() => undefined}
        />
      </Row>
      <Row label="Switch">
        <SwitchField
          label="Keep keys in history"
          description="Saved on this computer behind your lock."
          checked={on}
          onCheckedChange={setOn}
        />
        <SwitchField label="Disabled" checked={false} disabled onCheckedChange={() => undefined} />
      </Row>
      <Row label="Segmented control">
        <SegmentedControl
          label="Cipher"
          value={method}
          options={METHODS}
          onValueChange={setMethod}
        />
      </Row>
    </>
  );
}

export function ControlsSection() {
  return (
    <ThemePair title="Buttons and form controls">
      {VARIANTS.map((variant) => (
        <ButtonStates key={variant} variant={variant} />
      ))}
      <Fields />
    </ThemePair>
  );
}

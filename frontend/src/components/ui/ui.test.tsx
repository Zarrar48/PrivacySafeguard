import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { CountdownRing } from '@/components/ui/CountdownRing';
import { Dialog } from '@/components/ui/Dialog';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { RiskMeter, levelOf } from '@/components/ui/RiskMeter';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { SelectField } from '@/components/ui/SelectField';
import { Stamp } from '@/components/ui/Stamp';
import { SwitchField } from '@/components/ui/SwitchField';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { TextAreaField, TextField } from '@/components/ui/TextField';
import { Toaster } from '@/components/ui/Toaster';
import { toast } from '@/lib/toast';

describe('Button', () => {
  it('calls onClick and supports icons', async () => {
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} icon={<svg data-testid="icon" />}>
        Save changes
      </Button>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByTestId('icon')).toBeInTheDocument();
  });

  it('is inert and busy while loading', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Encrypt
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Encrypt' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('stays disabled when asked and defaults to a non-submitting button', () => {
    render(<Button disabled>Off</Button>);
    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
  });
});

describe('Chip, Stamp and Card', () => {
  it('renders their content', () => {
    render(
      <>
        <Chip tone="success" icon={<span data-testid="chip-icon" />}>
          Backend connected
        </Chip>
        <Stamp label="CNIC" />
        <Card data-testid="card" raised>
          Body
        </Card>
      </>,
    );
    expect(screen.getByText('Backend connected')).toBeInTheDocument();
    expect(screen.getByTestId('chip-icon')).toBeInTheDocument();
    expect(screen.getByText('CNIC')).toBeInTheDocument();
    expect(screen.getByTestId('card').className).toContain('shadow-raised');
  });
});

describe('TextField', () => {
  it('labels the input and wires hint and error to it', () => {
    render(<TextField label="Key" hint="From your .key file" error="Not a valid key" />);
    const input = screen.getByLabelText('Key');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input.getAttribute('aria-describedby')).toContain('hint');
    expect(input.getAttribute('aria-describedby')).toContain('error');
    expect(screen.getByRole('alert')).toHaveTextContent('Not a valid key');
  });

  it('accepts typing in inputs and text areas', async () => {
    render(
      <>
        <TextField label="Name" />
        <TextAreaField label="Notes" />
      </>,
    );
    await userEvent.type(screen.getByLabelText('Name'), 'Ali');
    await userEvent.type(screen.getByLabelText('Notes'), 'hello');
    expect(screen.getByLabelText('Name')).toHaveValue('Ali');
    expect(screen.getByLabelText('Notes')).toHaveValue('hello');
    expect(screen.getByLabelText('Name')).not.toHaveAttribute('aria-invalid');
  });
});

describe('SwitchField', () => {
  it('toggles and shows its description', async () => {
    function Harness() {
      const [on, setOn] = useState(true);
      return (
        <SwitchField
          label="Salted hashes"
          description="Different every job"
          checked={on}
          onCheckedChange={setOn}
        />
      );
    }
    render(<Harness />);
    const toggle = screen.getByRole('switch', { name: 'Salted hashes' });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription('Different every job');
    await userEvent.click(toggle);
    expect(toggle).not.toBeChecked();
  });
});

describe('SegmentedControl', () => {
  const options = [
    { value: 'mask', label: 'Mask' },
    { value: 'redact', label: 'Redact' },
    { value: 'hash', label: 'Hash', disabled: true },
  ];

  it('selects with click and keyboard', async () => {
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        label="Method"
        value="mask"
        options={options}
        onValueChange={onValueChange}
      />,
    );
    expect(screen.getByRole('radiogroup', { name: 'Method' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Mask' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Redact' }));
    expect(onValueChange).toHaveBeenCalledWith('redact');
    expect(screen.getByRole('radio', { name: 'Hash' })).toBeDisabled();
  });

  it('keeps labels available to screen readers in icon-only mode', () => {
    render(
      <SegmentedControl
        iconOnly
        label="Theme"
        value="mask"
        options={options}
        onValueChange={() => undefined}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Mask' })).toBeInTheDocument();
  });
});

describe('Tabs', () => {
  it('switches panels', async () => {
    render(
      <Tabs defaultValue="file">
        <TabsList aria-label="Key source">
          <TabsTrigger value="file">Key file</TabsTrigger>
          <TabsTrigger value="paste">Paste key</TabsTrigger>
        </TabsList>
        <TabsContent value="file">File panel</TabsContent>
        <TabsContent value="paste">Paste panel</TabsContent>
      </Tabs>,
    );
    expect(screen.getByText('File panel')).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    expect(screen.getByText('Paste panel')).toBeVisible();
  });
});

describe('Dialog', () => {
  it('shows content and reports closing', async () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog
        open
        onOpenChange={onOpenChange}
        title="Purge this job?"
        description="The key is deleted now."
        footer={<Button>Purge now</Button>}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Purge this job?' })).toBeInTheDocument();
    expect(screen.getByText('The key is deleted now.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('Toaster', () => {
  it('renders queued toasts and lets the user dismiss them', async () => {
    render(<Toaster />);
    act(() => {
      toast.success('Key copied');
    });
    expect(await screen.findByText('Key copied')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => {
      expect(screen.queryByText('Key copied')).not.toBeInTheDocument();
    });
  });
});

describe('ProgressBar', () => {
  it('reports determinate and indeterminate progress', () => {
    render(
      <>
        <ProgressBar label="Uploading" value={40} />
        <ProgressBar label="Working" />
      </>,
    );
    expect(screen.getByRole('progressbar', { name: 'Uploading' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
    expect(screen.getByRole('progressbar', { name: 'Working' })).not.toHaveAttribute(
      'aria-valuenow',
    );
  });
});

describe('RiskMeter', () => {
  it('exposes the score as a meter with the level in words', () => {
    render(<RiskMeter score={92} previous={null} />);
    const meter = screen.getByRole('meter', { name: 'Privacy risk score' });
    expect(meter).toHaveAttribute('aria-valuenow', '92');
    expect(meter).toHaveAttribute('aria-valuetext', '92 out of 100, Critical risk');
  });

  it('shows the previous marker after protection', () => {
    render(<RiskMeter score={27} previous={92} previousLabel="Before" scoreLabel="After" />);
    expect(screen.getByText('Before')).toBeInTheDocument();
    expect(screen.getByText('After')).toBeInTheDocument();
  });

  it('maps scores to the brief levels', () => {
    expect([0, 25, 26, 50, 51, 75, 76, 100].map(levelOf)).toEqual([
      'low',
      'low',
      'medium',
      'medium',
      'high',
      'high',
      'critical',
      'critical',
    ]);
  });
});

describe('CountdownRing', () => {
  it('labels itself and shows its content', () => {
    render(
      <CountdownRing ratio={0.5} label="30 minutes left">
        30:00
      </CountdownRing>,
    );
    expect(screen.getByRole('img', { name: '30 minutes left' })).toHaveTextContent('30:00');
  });
});

describe('AnimatedNumber', () => {
  it('lands on the final value', async () => {
    const { rerender } = render(<AnimatedNumber value={92} duration={0.05} />);
    expect(screen.getByText('92')).toBeInTheDocument();
    rerender(<AnimatedNumber value={27} duration={0.05} />);
    await waitFor(() => {
      expect(screen.getByText('27')).toBeInTheDocument();
    });
  });
});

describe('SelectField', () => {
  it('shows the selected option under an accessible name', () => {
    render(
      <SelectField
        label="City"
        value="lahore"
        onValueChange={() => undefined}
        options={[
          { value: 'lahore', label: 'Lahore' },
          { value: 'karachi', label: 'Karachi' },
        ]}
      />,
    );
    const trigger = screen.getByRole('combobox', { name: 'City' });
    expect(trigger).toHaveTextContent('Lahore');
  });
});

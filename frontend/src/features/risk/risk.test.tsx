import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useWorkflow } from '@/features/workflow';
import { makeAnalysis, makeRisk } from '@/test/factories';
import { renderWithProviders } from '@/test/render';

import { RiskPanel, RiskScoreCard } from './index';

describe('RiskScoreCard', () => {
  it('states the score and level in words, not only color', () => {
    renderWithProviders(
      <RiskScoreCard title="Privacy risk before protection" risk={makeRisk(95, 'critical')} />,
    );
    expect(screen.getByText('Critical risk')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Privacy risk score' })).toHaveAttribute(
      'aria-valuenow',
      '95',
    );
    expect(screen.getByRole('button', { name: 'How the score is calculated' })).toBeInTheDocument();
  });

  it('explains the drivers in plain language', () => {
    const risk = makeRisk(95, 'critical');
    risk.drivers = [
      { column: 'cnic', entity_type: 'PK_CNIC', points: 99 },
      { column: 'email', entity_type: 'EMAIL_ADDRESS', points: 79 },
      { column: 'phone', entity_type: 'PK_PHONE', points: 76 },
    ];
    renderWithProviders(<RiskScoreCard title="Risk" risk={risk} />);
    expect(
      screen.getByText('Most of the risk comes from cnic (99), email (79) and phone (76).'),
    ).toBeInTheDocument();
  });

  it('lists each column contribution, largest first', () => {
    const risk = makeRisk(95, 'critical');
    risk.columns = [
      { ...risk.columns[0]!, column: 'age', points: 45 },
      { ...risk.columns[0]!, column: 'cnic', points: 99 },
    ];
    renderWithProviders(<RiskScoreCard title="Risk" risk={risk} />);
    const section = screen.getByRole('region', { name: 'Contribution by column' });
    const bars = within(section).getAllByRole('img');
    expect(bars.map((bar) => bar.getAttribute('aria-label'))).toEqual([
      'cnic: 99 points',
      'age: 45 points',
    ]);
  });

  it('handles a file with no risk', () => {
    renderWithProviders(
      <RiskScoreCard title="Risk" risk={{ score: 0, level: 'low', columns: [], drivers: [] }} />,
    );
    expect(screen.getByText('No column adds measurable risk.')).toBeInTheDocument();
    expect(screen.getByText('No sensitive columns were detected.')).toBeInTheDocument();
  });

  it('shows the before marker once a previous risk is supplied', () => {
    renderWithProviders(
      <RiskScoreCard
        title="After"
        risk={makeRisk(27, 'medium')}
        previous={makeRisk(95, 'critical')}
      />,
    );
    expect(screen.getByText('Before')).toBeInTheDocument();
    expect(screen.getByText('After', { selector: 'span' })).toBeInTheDocument();
  });
});

describe('RiskPanel', () => {
  beforeEach(() => {
    useWorkflow.getState().reset();
  });

  it('renders nothing until the analysis exists', () => {
    const { container } = renderWithProviders(<RiskPanel />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the risk before protection from the analysis', () => {
    useWorkflow.getState().setAnalysis(makeAnalysis());
    renderWithProviders(<RiskPanel />);
    expect(
      screen.getByRole('region', { name: 'Privacy risk before protection' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '95');
  });
});

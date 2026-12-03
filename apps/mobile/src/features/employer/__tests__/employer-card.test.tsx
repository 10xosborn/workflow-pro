import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { EmployerCardView, type EmployerCard } from '../EmployerCardView';

const company: EmployerCard = {
  orgId: 'org-1',
  type: 'company',
  name: 'Mensah Construction Ltd',
  logoUri: 'https://example.supabase.co/storage/v1/object/public/logos/org-1/logo.png',
  verified: true,
  areaLabel: 'Kasoa, Central',
};

describe('the employer card', () => {
  it('shows a verified company with its name, kind, area and tick', async () => {
    await render(<EmployerCardView card={company} testID="card" />);
    expect(screen.getByText('Mensah Construction Ltd')).toBeOnTheScreen();
    expect(screen.getByText('Company')).toBeOnTheScreen();
    expect(screen.getByText('Kasoa, Central')).toBeOnTheScreen();
    expect(screen.getByTestId('card-verified')).toHaveTextContent('Verified');
    expect(screen.queryByTestId('card-not-verified')).toBeNull();
  });

  it('says an individual is not verified yet, and leaves out an area not given', async () => {
    await render(<EmployerCardView card={{ ...company, type: 'individual', name: 'Mansa Boakye', logoUri: undefined, verified: false, areaLabel: null }} testID="card" />);
    expect(screen.getByText('Individual employer')).toBeOnTheScreen();
    expect(screen.getByTestId('card-not-verified')).toHaveTextContent('Not verified yet');
    expect(screen.queryByText('Kasoa, Central')).toBeNull();
  });

  it('says so when the employer has no name yet', async () => {
    await render(<EmployerCardView card={{ ...company, type: 'individual', name: null, verified: false }} />);
    expect(screen.getByText('No name yet')).toBeOnTheScreen();
  });
});

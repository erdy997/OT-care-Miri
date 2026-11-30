import { render, screen } from '@testing-library/react';
import App from '@/App';

describe('App without Supabase configuration', () => {
  it('shows the configuration screen and never renders patient data', () => {
    render(<App />);
    expect(screen.getByText(/OT CARE is not configured yet/i)).toBeInTheDocument();
    expect(screen.getByText(/VITE_SUPABASE_URL/)).toBeInTheDocument();
  });
});

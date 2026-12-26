import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DecisionBadge } from '../components/ui';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { LoginPage } from '../pages/LoginPage';
import api, { clearStoredToken, getErrorMessage, getStoredToken, setStoredToken } from '../services/api';
import { formatPercentChange } from '../utils/formatters';

describe('ReleaseGate Frontend Tests', () => {
  it('renders PROMOTE, HOLD, and REJECT badges', () => {
    const { rerender } = render(<DecisionBadge decision="PROMOTE" />);
    expect(screen.getByText('PROMOTE')).toBeInTheDocument();

    rerender(<DecisionBadge decision="HOLD" />);
    expect(screen.getByText('HOLD')).toBeInTheDocument();

    rerender(<DecisionBadge decision="REJECT" />);
    expect(screen.getByText('REJECT')).toBeInTheDocument();
  });

  it('formats zero-baseline percentage changes safely', () => {
    expect(formatPercentChange(null)).toMatch(/zero baseline/i);
    expect(formatPercentChange(300)).toBe('+300.0%');
    expect(formatPercentChange(-25)).toBe('-25.0%');
  });

  it('maps HTTP 401/403/404/409/429 error payloads cleanly', () => {
    expect(getErrorMessage({ response: { status: 401, data: {} } })).toMatch(/session expired/i);
    expect(getErrorMessage({ response: { status: 403, data: {} } })).toMatch(/permission/i);
    expect(getErrorMessage({ response: { status: 404, data: {} } })).toMatch(/not found/i);
    expect(getErrorMessage({ response: { status: 409, data: {} } })).toMatch(/conflict/i);
    expect(getErrorMessage({ response: { status: 429, data: {} } })).toMatch(/too many requests/i);
  });

  it('renders LoginPage form with email, password, and register link', () => {
    render(
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter>
            <LoginPage />
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    );

    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /create account/i })).toHaveAttribute('href', '/register');
  });

  it('RG-F02: ignores a late 401 from an expired token when a newer token is active', async () => {
    clearStoredToken();
    setStoredToken('new-active-token');

    const rejectedHandler = api.interceptors.response.handlers[0].rejected;
    let eventFired = false;
    const listener = () => { eventFired = true; };
    window.addEventListener('releasegate:unauthorized', listener);

    await rejectedHandler({
      response: { status: 401, data: {} },
      config: { url: '/projects', headers: { Authorization: 'Bearer old-expired-token' } },
    }).catch(() => {});

    expect(getStoredToken()).toBe('new-active-token');
    expect(eventFired).toBe(false);

    // Matching token SHOULD clear session
    await rejectedHandler({
      response: { status: 401, data: {} },
      config: { url: '/projects', headers: { Authorization: 'Bearer new-active-token' } },
    }).catch(() => {});

    expect(getStoredToken()).toBeNull();
    expect(eventFired).toBe(true);
    window.removeEventListener('releasegate:unauthorized', listener);
  });
});

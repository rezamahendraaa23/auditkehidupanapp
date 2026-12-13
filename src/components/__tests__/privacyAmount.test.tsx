// @vitest-environment jsdom
/**
 * Amounts show their final value at once. The old count-up from 0 measured every amount's
 * position as it appeared, which was the biggest cost when opening the app or a tab.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { AppProvider } from '../../store/useAppStore';
import { PrivacyAmount } from '../common/PrivacyAmount';

afterEach(() => cleanup());

describe('PrivacyAmount', () => {
  it('shows the final figure on first paint, even when animate is on', async () => {
    const { container } = render(
      <AppProvider>
        <PrivacyAmount amount={1_500_000} />
        <PrivacyAmount animate amount={250_000} />
      </AppProvider>
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const text = container.textContent ?? '';
    expect(text).toContain('Rp1.500.000');
    expect(text).toContain('Rp250.000');
    expect(text).not.toMatch(/Rp0(?!\d)/);
  });
});

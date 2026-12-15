import { createTheme, ThemeProvider } from '@mui/material';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { Logo } from './Brand';

function logoSrc(direction: 'ltr' | 'rtl', mode: 'light' | 'dark', props = {}) {
  const { container, unmount } = render(
    <MemoryRouter>
      <ThemeProvider theme={createTheme({ direction, palette: { mode } })}>
        <Logo to="/" {...props} />
      </ThemeProvider>
    </MemoryRouter>,
  );
  const src = container.querySelector('img')?.getAttribute('src') ?? '';
  const still = container.querySelector('source');
  expect(screen.getByRole('link')).toHaveAttribute('href', '/');
  expect(still).toHaveAttribute('media', '(prefers-reduced-motion: reduce)');
  unmount();
  return src;
}

describe('Logo', () => {
  it('uses the moving file that fits the language direction and the background', () => {
    expect(logoSrc('ltr', 'light')).toContain('logo-moving-light-ltr');
    expect(logoSrc('rtl', 'light')).toContain('logo-moving-light-rtl');
    expect(logoSrc('rtl', 'dark')).toContain('logo-moving-dark-rtl');
    expect(logoSrc('ltr', 'light', { light: true })).toContain('logo-moving-dark-ltr');
    expect(logoSrc('ltr', 'light', { onColor: true })).toContain('logo-moving-color-ltr');
  });
});

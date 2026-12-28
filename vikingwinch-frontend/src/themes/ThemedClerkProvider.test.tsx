import {ThemeProvider} from '@mui/material/styles';
import {fireEvent, render, screen} from '@testing-library/react';
import type {ReactNode} from 'react';
import {beforeEach, expect, it, vi} from 'vitest';
import {mocha} from './catppuccin';
import {primerLight} from './primer';
import {ThemedClerkProvider} from './ThemedClerkProvider';
import {ThemeToggle} from './ThemeToggle';
import {appThemeProps} from './theme';

vi.mock('@clerk/react', () => ({
    ClerkProvider: ({appearance, children}: { appearance: { variables: { colorBackground: string } }; children: ReactNode }) => (
        <div data-testid="clerk" data-background={appearance.variables.colorBackground}>{children}</div>
    ),
}));

beforeEach(() => localStorage.clear());

it("switches Clerk's sign-in window and account menu along with the app", () => {
    render(<ThemeProvider {...appThemeProps}><ThemedClerkProvider publishableKey="pk_test"><ThemeToggle/></ThemedClerkProvider></ThemeProvider>);
    expect(screen.getByTestId('clerk')).toHaveAttribute('data-background', mocha.base);

    fireEvent.click(screen.getByRole('button', {name: 'Switch to light mode'}));

    expect(screen.getByTestId('clerk')).toHaveAttribute('data-background', primerLight.bgDefault);
});

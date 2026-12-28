import {AppBar} from '@mui/material';
import CssBaseline from '@mui/material/CssBaseline';
import {hexToRgb, ThemeProvider} from '@mui/material/styles';
import {fireEvent, render, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {mocha} from './catppuccin';
import {primerLight} from './primer';
import {ThemeToggle} from './ThemeToggle';
import {appThemeProps} from './theme';

const openApp = () => render(
    <ThemeProvider {...appThemeProps}>
        <CssBaseline enableColorScheme/>
        <ThemeToggle/>
        <input aria-label="Remarks"/>
    </ThemeProvider>
);
const pageColour = () => getComputedStyle(document.body).backgroundColor;
const switchTo = (mode: 'light' | 'dark') => fireEvent.click(screen.getByRole('button', {name: `Switch to ${mode} mode`}));

describe('ThemeToggle', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => vi.unstubAllGlobals());

    it('opens in dark mode until light is chosen, even on a device set to light', () => {
        vi.stubGlobal('matchMedia', (query: string) => ({
            matches: query.includes('light'), addListener: vi.fn(), removeListener: vi.fn(),
        }));
        openApp();

        expect(pageColour()).toBe(hexToRgb(mocha.mantle));
    });

    it('switches to light and back with one press each', () => {
        openApp();

        switchTo('light');
        expect(pageColour()).toBe(hexToRgb(primerLight.bgMuted));

        switchTo('dark');
        expect(pageColour()).toBe(hexToRgb(mocha.mantle));
    });

    it.each([['light', primerLight.fgDefault], ['dark', mocha.text]] as const)('can be seen on the top bar in %s mode', (mode, colour) => {
        render(<ThemeProvider {...appThemeProps} defaultMode={mode}><AppBar><ThemeToggle/></AppBar></ThemeProvider>);

        expect(getComputedStyle(screen.getByRole('button')).color).toBe(hexToRgb(colour));
    });

    it('remembers the choice the next time the app opens', () => {
        const {unmount} = openApp();
        switchTo('light');
        unmount();

        openApp();

        expect(pageColour()).toBe(hexToRgb(primerLight.bgMuted));
        // index.html reads this before the app loads, so the page does not flash dark first.
        expect(localStorage.getItem('mui-mode')).toBe('light');
    });

    it('keeps what has been typed', () => {
        openApp();
        const remarks = screen.getByLabelText('Remarks');
        fireEvent.change(remarks, {target: {value: 'Slack cable'}});

        switchTo('light');

        expect(screen.getByLabelText('Remarks')).toBe(remarks);
        expect(remarks).toHaveValue('Slack cable');
    });
});

import {Alert} from '@mui/material';
import {getContrastRatio, ThemeProvider} from '@mui/material/styles';
import {render, screen} from '@testing-library/react';
import {describe, expect, it} from 'vitest';
import {DrumControl} from '../features/launch-ops/components/DrumControl';
import {getSlidingPillBackgroundSx, getTabButtonStyles, slidingPillSx, wingPanelButton} from './styles';
import {appTheme} from './theme';

const {palette} = appTheme;

/** The least that WCAG AA accepts for normal text. */
const READABLE = 4.5;

/** Looks up a colour the way `sx` does, such as `text.primary`. */
const colour = (name: string): string => {
    const found = name.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], palette);
    if (typeof found !== 'string') throw new Error(`The theme has no colour called ${name}`);
    return found;
};

const contrast = (text: string, background: string) => getContrastRatio(colour(text), colour(background));

type States = Record<string, { color: string; backgroundColor: string }>;

describe('Theme contrast', () => {
    it.each(['primary', 'secondary', 'success', 'warning', 'error', 'info'])('text on %s can be read', (name) => {
        expect(contrast(`${name}.contrastText`, `${name}.main`)).toBeGreaterThanOrEqual(READABLE);
    });

    it.each([
        ['text.primary', 'background.default'],
        ['text.primary', 'surface.card'],
        ['text.secondary', 'background.default'],
        ['text.secondary', 'surface.card'],
        ['text.secondary', 'secondary.main'],
        ['error.main', 'surface.card'],
        ['warning.main', 'surface.card'],
    ])('%s on %s can be read', (text, background) => {
        expect(contrast(text, background)).toBeGreaterThanOrEqual(READABLE);
    });

    // A phone leaves a button in its hover state after a tap.
    it.each([
        ['an open tab button', getTabButtonStyles(true)],
        ['a closed tab button', getTabButtonStyles(false)],
        ['the trainee button', wingPanelButton],
    ])('%s can be read after a tap', (_, styles) => {
        const hover = (styles as States)['&:hover'];
        expect(contrast(hover.color, hover.backgroundColor)).toBeGreaterThanOrEqual(READABLE);
    });

    it('the chosen half of a toggle can be read', () => {
        const pill = getSlidingPillBackgroundSx(false) as { backgroundColor: string };
        const chosen = (slidingPillSx as Record<string, States>)['& .MuiToggleButton-root']['&.Mui-selected'];
        expect(contrast(chosen.color, pill.backgroundColor)).toBeGreaterThanOrEqual(READABLE);
    });

    it.each([
        ['standard', 'error'],
        ['standard', 'success'],
        ['filled', 'error'],
    ] as const)('a %s %s message can be read', (variant, severity) => {
        render(<ThemeProvider theme={appTheme}><Alert variant={variant} severity={severity}>Message</Alert></ThemeProvider>);

        const {color, backgroundColor} = getComputedStyle(screen.getByRole('alert'));
        // A see-through colour would let the screen underneath show through the words.
        expect([color, backgroundColor].filter(value => value.startsWith('rgba'))).toEqual([]);
        expect(getContrastRatio(color, backgroundColor)).toBeGreaterThanOrEqual(READABLE);
    });

    it.each([[true, 'surface.card'], [false, 'success.main']])('the launch count can be read when used is %s', (isUsed, background) => {
        const nothing = () => undefined;
        render(
            <ThemeProvider theme={appTheme}>
                <DrumControl
                    drumType="right" launches={6} isLoading={false} isUsed={isUsed} isResetting={false} currentAnim="none"
                    onLaunch={nothing} onBurn={nothing} onUndo={nothing}
                />
            </ThemeProvider>
        );

        const count = screen.getByText('6 launches').parentElement!;
        expect(getContrastRatio(getComputedStyle(count).color, colour(background))).toBeGreaterThanOrEqual(READABLE);
    });
});

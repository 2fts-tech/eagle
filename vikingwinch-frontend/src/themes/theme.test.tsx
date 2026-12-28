import {Alert, Button} from '@mui/material';
import {decomposeColor, getContrastRatio, getLuminance, hexToRgb, type Palette, recomposeColor, ThemeProvider} from '@mui/material/styles';
import {render, screen} from '@testing-library/react';
import type {ReactNode} from 'react';
import {beforeEach, describe, expect, it} from 'vitest';
import {DrumControl} from '../features/launch-ops/components/DrumControl';
import {darkTextFieldStyles, errorBannerSx, getSlidingPillBackgroundSx, getTabButtonStyles, slidingPillSx, statusPillSx, wingPanelButton} from './styles';
import {appTheme, clerkAppearance} from './theme';

/** The least that WCAG AA accepts for normal text. */
const READABLE = 4.5;

// MUI only gives this a type when it is set to use CSS variables.
const {colorSchemes} = appTheme as unknown as { colorSchemes: Record<'dark' | 'light', { palette: Palette }> };

type States = Record<string, { color: string; backgroundColor: string }>;

describe.each(['dark', 'light'] as const)('The %s theme', (scheme) => {
    const {palette} = colorSchemes[scheme];

    /** Looks up a colour the way `sx` does, such as `text.primary`. */
    const colour = (name: string): string => {
        const found = name.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], palette);
        if (typeof found !== 'string') throw new Error(`The theme has no colour called ${name}`);
        return found;
    };

    /** A see-through colour as it looks on a card. */
    const onCard = (name: string): string => {
        const [red, green, blue, opacity = 1] = decomposeColor(colour(name)).values as unknown as number[];
        const card = decomposeColor(colour('surface.card')).values;
        const mixed = [red, green, blue].map((value, i) => value * opacity + card[i] * (1 - opacity));
        return recomposeColor({type: 'rgb', values: mixed as [number, number, number]});
    };

    const contrast = (text: string, background: string) => getContrastRatio(colour(text), onCard(background));

    const renderThemed = (children: ReactNode) =>
        render(<ThemeProvider theme={appTheme} defaultMode={scheme}>{children}</ThemeProvider>);

    beforeEach(() => localStorage.clear());

    it(`has a ${scheme} background`, () => {
        expect(getLuminance(colour('surface.card')) > 0.5).toBe(scheme === 'light');
    });

    it.each(['primary', 'secondary', 'success', 'warning', 'error', 'info'])('has text on %s that can be read', (name) => {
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
    ])('has %s that can be read on %s', (text, background) => {
        expect(contrast(text, background)).toBeGreaterThanOrEqual(READABLE);
    });

    it.each([
        ['the error banner', errorBannerSx],
        ['"Turn off winch"', statusPillSx('success')],
        ['"Don\'t turn off winch"', statusPillSx('error')],
    ])('has %s in colours that can be read', (_, styles) => {
        const {color, backgroundColor} = styles as States[string];
        expect(contrast(color, backgroundColor)).toBeGreaterThanOrEqual(READABLE);
    });

    // A phone leaves a button in its hover state after a tap.
    it.each([
        ['an open tab button', getTabButtonStyles(true)],
        ['a closed tab button', getTabButtonStyles(false)],
        ['the trainee button', wingPanelButton],
    ])('has %s that can be read after a tap', (_, styles) => {
        const hover = (styles as States)['&:hover'];
        expect(contrast(hover.color, hover.backgroundColor)).toBeGreaterThanOrEqual(READABLE);
    });

    it('has example text in empty fields that can be read', () => {
        const {'& .MuiInputBase-input::placeholder': example, '& .MuiOutlinedInput-root': field} = darkTextFieldStyles as Record<string, States[string] & { opacity?: number }>;
        // MUI fades it by default.
        expect(example.opacity).toBe(1);
        expect(contrast(example.color, field.backgroundColor)).toBeGreaterThanOrEqual(READABLE);
    });

    it('has a toggle whose chosen half can be read', () => {
        const pill = getSlidingPillBackgroundSx(false) as { backgroundColor: string };
        const chosen = (slidingPillSx as Record<string, States>)['& .MuiToggleButton-root']['&.Mui-selected'];
        expect(contrast(chosen.color, pill.backgroundColor)).toBeGreaterThanOrEqual(READABLE);
    });

    it.each([
        ['standard', 'error'],
        ['standard', 'success'],
        ['filled', 'error'],
    ] as const)('has a %s %s message that can be read', (variant, severity) => {
        renderThemed(<Alert variant={variant} severity={severity}>Message</Alert>);

        const {color, backgroundColor} = getComputedStyle(screen.getByRole('alert'));
        // A see-through colour would let the screen underneath show through the words.
        expect([color, backgroundColor].filter(value => value.startsWith('rgba'))).toEqual([]);
        expect(getContrastRatio(color, backgroundColor)).toBeGreaterThanOrEqual(READABLE);
    });

    it.each(['primary', 'success', 'error'] as const)('has a main button in %s with coloured text and a plain background', (color) => {
        renderThemed(<Button variant="contained" color={color}>Go</Button>);

        const style = getComputedStyle(screen.getByRole('button'));
        expect(style.color).toBe(hexToRgb(colour(`${color}.main`)));
        expect(style.backgroundColor).toBe(hexToRgb(colour('secondary.main')));
        expect(getContrastRatio(style.color, style.backgroundColor)).toBeGreaterThanOrEqual(READABLE);
    });

    it("gives Clerk's windows text that can be read", () => {
        const {colorForeground, colorMutedForeground, colorDanger, colorBackground, colorInputForeground, colorInput, colorPrimaryForeground, colorPrimary}
            = clerkAppearance(palette).variables;

        expect(colorBackground).toBe(colour('surface.card'));
        for (const [text, background] of [
            [colorForeground, colorBackground],
            [colorMutedForeground, colorBackground],
            [colorDanger, colorBackground],
            [colorInputForeground, colorInput],
            [colorPrimaryForeground, colorPrimary],
        ]) expect(getContrastRatio(text, background)).toBeGreaterThanOrEqual(READABLE);
    });

    describe('drum buttons', () => {
        const renderDrum = (drumType: 'left' | 'right', isUsed = false) => {
            const nothing = () => undefined;
            renderThemed(
                <DrumControl
                    drumType={drumType} launches={6} isLoading={false} isUsed={isUsed} isResetting={false} currentAnim="none"
                    onLaunch={nothing} onBurn={nothing} onUndo={nothing}
                />
            );
            return (name: RegExp) => getComputedStyle(screen.getByRole('button', {name}));
        };

        it.each([['left', 'primary.main'], ['right', 'success.main']] as const)('outline and name the %s drum in its own colour', (drumType, accent) => {
            const drum = renderDrum(drumType)(/drum/i);

            expect(drum.color).toBe(hexToRgb(colour(accent)));
            expect(drum.borderTopColor).toBe(hexToRgb(colour(accent)));
            expect(getContrastRatio(drum.color, drum.backgroundColor)).toBeGreaterThanOrEqual(READABLE);
        });

        it('stand out from Burn and Undo with a thicker outline', () => {
            const button = renderDrum('left');
            const [drum, burn, undo] = [button(/drum/i), button(/burn/i), button(/undo/i)];

            expect(parseFloat(drum.borderTopWidth)).toBeGreaterThan(parseFloat(burn.borderTopWidth));
            expect(parseFloat(drum.borderTopWidth)).toBeGreaterThan(parseFloat(undo.borderTopWidth));
            expect(burn.borderTopColor).toBe(hexToRgb(colour('surface.border')));
            expect(undo.borderTopColor).toBe(hexToRgb(colour('surface.border')));
        });

        it.each([true, false])('show a launch count that can be read when used is %s', (isUsed) => {
            renderDrum('right', isUsed);

            const count = getComputedStyle(screen.getByText('6 launches').parentElement!);
            expect(getContrastRatio(count.color, count.backgroundColor)).toBeGreaterThanOrEqual(READABLE);
        });
    });
});

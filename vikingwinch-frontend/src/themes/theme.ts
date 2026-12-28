import {alpha, createTheme} from '@mui/material/styles';
import {mocha} from './catppuccin';

declare module '@mui/material/styles' {
    interface Palette {
        surface: {
            card: string;
            cardLight: string; // <-- Added here
            border: string;
            borderStrong: string;
        };
    }

    interface PaletteOptions {
        surface?: {
            card?: string;
            cardLight?: string; // <-- Added here
            border?: string;
            borderStrong?: string;
        };
    }
}

/** Clerk draws its own sign-in window and account menu, so it needs the colours separately. */
export const clerkAppearance = {
    variables: {
        colorPrimary: mocha.blue,
        colorPrimaryForeground: mocha.crust,
        colorDanger: mocha.red,
        colorSuccess: mocha.green,
        colorWarning: mocha.yellow,
        colorNeutral: mocha.text,
        colorForeground: mocha.text,
        colorMuted: mocha.mantle,
        colorMutedForeground: mocha.subtext0,
        colorBackground: mocha.base,
        colorInput: mocha.mantle,
        colorInputForeground: mocha.text,
        colorModalBackdrop: mocha.crust,
    },
};

export const appTheme = createTheme({
    palette: {
        mode: 'dark',
        primary: {
            main: mocha.blue,
            light: mocha.lavender,
            dark: mocha.sapphire,
            contrastText: mocha.crust,
        },
        secondary: {
            main: mocha.surface0,
            light: mocha.overlay2,
            dark: mocha.surface1,
            contrastText: mocha.text,
        },
        success: {
            main: mocha.green,
            light: mocha.teal,
            dark: alpha(mocha.green, 0.2),
            contrastText: mocha.crust,
        },
        warning: {
            main: mocha.yellow,
            contrastText: mocha.crust,
        },
        info: {
            main: mocha.sky,
            contrastText: mocha.crust,
        },
        error: {
            main: mocha.red,
            light: mocha.maroon,
            dark: alpha(mocha.red, 0.2),
            contrastText: mocha.crust,
        },
        background: {
            default: mocha.mantle,
            paper: mocha.base,
        },
        surface: {
            card: mocha.base,
            cardLight: mocha.surface0, // <-- The slightly lighter color for nested panels
            border: mocha.surface1,
            borderStrong: mocha.surface2,
        },
        text: {
            primary: mocha.text,
            secondary: mocha.subtext0,
            disabled: mocha.overlay0,
        },
        divider: mocha.surface0,
        action: {
            active: mocha.text,
            hover: alpha(mocha.text, 0.08),
            selected: alpha(mocha.text, 0.16),
            disabled: mocha.overlay0,
            disabledBackground: mocha.surface0,
            focus: alpha(mocha.text, 0.12),
        },
    },
    typography: {
        fontFamily: '"Inter", system-ui, -apple-system, sans-serif',
        h2: {
            fontFamily: '"Outfit", sans-serif',
            fontSize: '48px',
            fontWeight: 700,
            letterSpacing: '-0.5px',
        },
        h3: {
            fontFamily: '"Outfit", sans-serif',
            fontSize: '32px',
            fontWeight: 700,
            letterSpacing: '-0.5px',
            textAlign: 'center',
        },
        h4: {
            fontSize: '16px',
            fontWeight: 500,
            color: mocha.subtext0,
            textAlign: 'center',
        },
        h6: {
            fontSize: '32px',
            fontWeight: 700,
            fontFamily: 'var(--mono), Consolas, monospace',
            fontVariantNumeric: 'slashed-zero',
            color: mocha.text,
            lineHeight: 1
        },
        subtitle1: {
            color: 'text.primary',
            textAlign: 'center'
        },
        subtitle2: {
            fontSize: '18px',
            fontWeight: 500,
            color: mocha.subtext0,
        },


    },
    components: {
        MuiButton: {
            styleOverrides: {
                root: {
                    textTransform: 'none',
                    borderRadius: '12px',
                },
                // Outlined, not filled: Mocha's colours are pale, so a filled button is glaring and needs black text.
                contained: ({ownerState, theme}) => {
                    const color = ownerState.color ?? 'primary';
                    const accent = color === 'inherit' ? theme.palette.text.primary : theme.palette[color].main;
                    return {
                        backgroundColor: theme.palette.secondary.main,
                        color: accent,
                        border: `2px solid ${accent}`,
                        boxShadow: 'none',
                        '&:hover, &:active, &.Mui-focusVisible': {
                            backgroundColor: theme.palette.background.default,
                            boxShadow: 'none',
                        },
                        '&.Mui-disabled': {borderColor: theme.palette.surface.border},
                    };
                },
            },
        },
        MuiToggleButton: {
            styleOverrides: {
                root: {
                    textTransform: 'none',
                    '&:hover': {
                        backgroundColor: mocha.surface0,
                    },
                },
            },
        },
        MuiAlert: {
            styleOverrides: {
                standard: ({ownerState, theme}) => ({
                    backgroundColor: mocha.mantle,
                    color: theme.palette[ownerState.severity ?? 'success'].main,
                }),
                // Solid, as it is shown on top of the screen.
                filled: ({ownerState, theme}) => {
                    const {main} = theme.palette[ownerState.severity ?? 'success'];
                    return {
                        backgroundColor: theme.palette.secondary.main,
                        border: `2px solid ${main}`,
                        color: theme.palette.text.primary,
                        '& .MuiAlert-icon': {color: main},
                    };
                },
            },
        },
        MuiPaper: {
            styleOverrides: {
                root: {
                    backgroundImage: 'none',
                },
            },
        },
    },
});
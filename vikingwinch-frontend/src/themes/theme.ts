import {alpha, createTheme, type Palette, type PaletteOptions} from '@mui/material/styles';
import {mocha} from './catppuccin';
import {primerLight} from './primer';

declare module '@mui/material/styles' {
    interface Palette {
        surface: {
            card: string;
            cardLight: string; // <-- Added here
            border: string;
            borderStrong: string;
        };
        winchStatus: {
            busy: string;
            finished: string;
        };
    }

    interface PaletteOptions {
        surface?: {
            card?: string;
            cardLight?: string; // <-- Added here
            border?: string;
            borderStrong?: string;
        };
        winchStatus?: {
            busy: string;
            finished: string;
        };
    }
}

/** Clerk draws its own sign-in window and account menu, so it needs the colours separately. */
export const clerkAppearance = ({primary, error, success, warning, text, background}: Palette) => ({
    variables: {
        colorPrimary: primary.main,
        colorPrimaryForeground: primary.contrastText,
        colorDanger: error.main,
        colorSuccess: success.main,
        colorWarning: warning.main,
        colorNeutral: text.primary,
        colorForeground: text.primary,
        colorMuted: background.default,
        colorMutedForeground: text.secondary,
        colorBackground: background.paper,
        colorInput: background.default,
        colorInputForeground: text.primary,
        colorModalBackdrop: mocha.crust,
    },
});

/** Catppuccin Mocha. */
const dark: PaletteOptions = {
    mode: 'dark', // Without this, MUI uses these colours for light mode too.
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
    winchStatus: {
        busy: mocha.peach,
        finished: mocha.mauve,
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
};

/** GitHub Light. */
const light: PaletteOptions = {
    mode: 'light',
    primary: {
        main: primerLight.accent,
        light: primerLight.accentStrong,
        dark: primerLight.accentStrong,
        contrastText: primerLight.bgDefault,
    },
    secondary: {
        main: primerLight.bgDefault,
        light: primerLight.fgMuted,
        dark: primerLight.bgHover,
        contrastText: primerLight.fgDefault,
    },
    success: {
        main: primerLight.success,
        light: primerLight.success,
        dark: primerLight.bgSuccessMuted,
        contrastText: primerLight.bgDefault,
    },
    warning: {
        main: primerLight.attention,
        contrastText: primerLight.bgDefault,
    },
    info: {
        main: primerLight.accent,
        contrastText: primerLight.bgDefault,
    },
    error: {
        main: primerLight.danger,
        light: primerLight.danger,
        dark: primerLight.bgDangerMuted,
        contrastText: primerLight.bgDefault,
    },
    background: {
        default: primerLight.bgMuted,
        paper: primerLight.bgDefault,
    },
    surface: {
        card: primerLight.bgDefault,
        cardLight: primerLight.bgMuted,
        border: primerLight.border,
        borderStrong: primerLight.borderEmphasis,
    },
    winchStatus: {
        busy: primerLight.severe,
        finished: primerLight.done,
    },
    text: {
        primary: primerLight.fgDefault,
        secondary: primerLight.fgMuted,
        disabled: primerLight.fgDisabled,
    },
    divider: primerLight.border,
    action: {
        active: primerLight.fgDefault,
        hover: alpha(primerLight.fgDefault, 0.08),
        selected: alpha(primerLight.fgDefault, 0.16),
        disabled: primerLight.fgDisabled,
        disabledBackground: primerLight.bgHover,
        focus: alpha(primerLight.fgDefault, 0.12),
    },
};

/** `useColorScheme` switches between the two, and saves the choice on the device. */
export const appTheme = createTheme({
    colorSchemes: {dark: {palette: dark}, light: {palette: light}},
    defaultColorScheme: 'dark',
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
            textAlign: 'center',
        },
        h6: {
            fontSize: '32px',
            fontWeight: 700,
            fontFamily: 'var(--mono), Consolas, monospace',
            fontVariantNumeric: 'slashed-zero',
            lineHeight: 1
        },
        subtitle1: {
            textAlign: 'center'
        },
        subtitle2: {
            fontSize: '18px',
            fontWeight: 500,
        },


    },
    components: {
        // These colours depend on the theme, which `typography` above can't do.
        MuiTypography: {
            styleOverrides: {
                h4: ({theme}) => ({color: theme.palette.text.secondary}),
                h6: ({theme}) => ({color: theme.palette.text.primary}),
                subtitle2: ({theme}) => ({color: theme.palette.text.secondary}),
            },
        },
        MuiButton: {
            styleOverrides: {
                root: {
                    textTransform: 'none',
                    borderRadius: '12px',
                },
                // Outlined, not filled: Mocha's colours are pale, so a filled button is glaring and needs black text. Light mode matches.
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
                root: ({theme}) => ({
                    textTransform: 'none',
                    '&:hover': {
                        backgroundColor: theme.palette.secondary.main,
                    },
                }),
            },
        },
        MuiAlert: {
            styleOverrides: {
                standard: ({ownerState, theme}) => ({
                    backgroundColor: theme.palette.background.default,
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

/** Opens in dark mode, whatever the device is set to, until the user picks light. */
export const appThemeProps = {
    theme: appTheme,
    defaultMode: 'dark',
    noSsr: true,
    disableTransitionOnChange: true,
} as const;

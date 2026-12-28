import {ClerkProvider} from '@clerk/react';
import {useTheme} from '@mui/material/styles';
import type {ReactNode} from 'react';
import {clerkAppearance} from './theme';

/** Clerk draws its own windows, so it has to be told when the theme changes. */
export const ThemedClerkProvider = ({publishableKey, children}: { publishableKey: string; children: ReactNode }) => (
    <ClerkProvider publishableKey={publishableKey} afterSignOutUrl="/" appearance={clerkAppearance(useTheme().palette)}>
        {children}
    </ClerkProvider>
);

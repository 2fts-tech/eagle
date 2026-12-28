import {useCallback, useEffect, useState} from 'react';
import {Show, SignOutButton, useAuth, UserButton, useUser} from '@clerk/react';
import {Box, Button, Typography} from '@mui/material';
import type {SxProps, Theme} from '@mui/material/styles';
import {WinchOpsPage} from './WinchOpsPage';
import {LoginPage} from './LoginPage';
import {appBackgroundSx} from '../themes/styles';
import {ThemeToggle} from '../themes/ThemeToggle';
import {setApiTokenProvider} from '../core/http/fetchClient';
import {getHome} from '../core/http/homeClient';
import type {Home} from '../core/types';

const CLERK_JWT_TEMPLATE = import.meta.env.VITE_CLERK_JWT_TEMPLATE || 'eagle_api';

/**
 * Root component. Clerk is the sole identity provider; Microsoft accounts sign in through Clerk's Microsoft connection.
 */
function App() {
    const {user, isLoaded, isSignedIn} = useUser();
    const {getToken} = useAuth();
    const [home, setHome] = useState<Home | null>(null);
    const [operatorError, setOperatorError] = useState<string | null>(null);

    const isUserSignedIn = isSignedIn ?? Boolean(user);
    const userId = user?.id ?? null;

    useEffect(() => {
        setApiTokenProvider(async () => getToken({template: CLERK_JWT_TEMPLATE}));
        return () => setApiTokenProvider(null);
    }, [getToken]);

    useEffect(() => {
        if (!isLoaded || !isUserSignedIn || !userId) {
            // oxlint-disable-next-line react/set-state-in-effect
            setHome(null);
            // oxlint-disable-next-line react/set-state-in-effect
            setOperatorError(null);
            return;
        }

        let isMounted = true;
        // oxlint-disable-next-line react/set-state-in-effect
        setHome(null);
        // oxlint-disable-next-line react/set-state-in-effect
        setOperatorError(null);
        getHome()
            .then((loaded) => {
                if (isMounted) setHome(loaded);
            })
            .catch((error: unknown) => {
                if (isMounted) {
                    console.error('Failed to load authenticated operator:', error);
                    // fetch throws a TypeError when it gets no answer.
                    setOperatorError(error instanceof Error && !(error instanceof TypeError)
                        ? error.message
                        : 'The server could not be reached.');
                }
            });
        return () => {
            isMounted = false;
        };
    }, [isLoaded, isUserSignedIn, userId]);

    // Keeps the old home until the new one arrives. Clearing it would close every open winch tab.
    const reloadHome = useCallback(async () => setHome(await getHome()), []);

    if (!isLoaded) {
        return (
            <div style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                height: '100vh'
            }}>
                Loading profile...
            </div>
        );
    }

    return (
        <>
            <Show when="signed-in">
                {home ? (
                    <WinchOpsPage home={home} reloadHome={reloadHome}/>
                ) : operatorError ? (
                    <Box sx={[appBackgroundSx, { minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 2, p: 3 }] as SxProps<Theme>}>
                        <ThemeToggle sx={{position: 'absolute', top: 16, right: 16}}/>
                        <Typography color="error">{operatorError}</Typography>
                        <Typography>If logging in again does not help, contact an administrator.</Typography>
                        <SignOutButton>
                            <Button variant="contained">Log out</Button>
                        </SignOutButton>
                    </Box>
                ) : (
                    <Box sx={[appBackgroundSx, { minHeight: '100vh', position: 'relative' }] as SxProps<Theme>}>
                        <Box sx={{ position: 'absolute', top: 16, right: 16 }}><UserButton/></Box>
                        <Typography sx={{ m: 'auto' }}>Loading operator profile...</Typography>
                    </Box>
                )}
            </Show>
            <Show when="signed-out">
                <LoginPage/>
            </Show>
        </>
    );
}

export default App;

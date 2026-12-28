import React from 'react';
import {Box, Button, Container, Paper, Typography} from '@mui/material';
import {alpha} from '@mui/material/styles';
import {SignInButton} from '@clerk/react';
import {mocha} from '../themes/catppuccin';
import winchLogo from '../assets/SkylaunchWinchPixel.png';

export const LoginPage: React.FC = () => {
    return (
        <Box
            sx={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: `radial-gradient(circle at 50% -20%, ${mocha.base}, ${mocha.crust})`,
                position: 'relative',
                overflow: 'hidden'
            }}
        >
            {/* Background Graphic - Left Drum (Primary Blue) */}
            <Box
                sx={{
                    position: 'absolute',
                    top: '-10%',
                    left: '-10%',
                    width: '40vw',
                    height: '40vw',
                    borderRadius: '50%',
                    border: `2px solid ${alpha(mocha.blue, 0.1)}`,
                    boxShadow: `0 0 100px ${alpha(mocha.blue, 0.05)}`,
                }}
            />
            {/* Background Graphic - Right Drum (Success Green) */}
            <Box
                sx={{
                    position: 'absolute',
                    bottom: '-20%',
                    right: '-10%',
                    width: '60vw',
                    height: '60vw',
                    borderRadius: '50%',
                    border: `2px solid ${alpha(mocha.green, 0.1)}`,
                    boxShadow: `0 0 100px ${alpha(mocha.green, 0.05)}`,
                }}
            />

            <Container maxWidth="sm" sx={{zIndex: 1}}>
                <Paper
                    elevation={24}
                    sx={{
                        p: 6,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        borderRadius: '24px',
                        backgroundColor: 'surface.card',
                        border: 1,
                        borderColor: 'surface.border',
                    }}
                >
                    {/* Winch Logo Graphic */}
                    <Box
                        component="img"
                        src={winchLogo}
                        alt="Winch Logo"
                        sx={{
                            width: 120,
                            height: 120,
                            mb: 3,
                            objectFit: 'contain'
                        }}
                    />

                    <Typography variant="h3" component="h1" gutterBottom
                                sx={{fontFamily: '"Outfit", sans-serif', fontWeight: 700, color: 'text.primary'}}>
                        Winch Log Keeper
                    </Typography>

                    <Typography variant="body1" sx={{mb: 4, color: 'text.secondary', textAlign: 'center'}}>
                        Welcome back. Please sign in to continue to the winch operations dashboard.
                    </Typography>

                    <Box sx={{display: 'flex', flexDirection: 'column', gap: 2, width: '100%'}}>
                        <SignInButton mode="modal">
                            <Button
                                variant="contained"
                                size="large"
                                fullWidth
                                sx={{
                                    py: 1.5,
                                    px: 4,
                                    fontSize: '1.1rem',
                                    fontWeight: 600,
                                    borderRadius: '12px',
                                    background: `linear-gradient(to right, ${mocha.sapphire}, ${mocha.blue})`,
                                    boxShadow: `0 4px 20px ${alpha(mocha.blue, 0.4)}`,
                                    transition: 'all 0.2s',
                                    '&:hover': {
                                        transform: 'translateY(-2px)',
                                        boxShadow: `0 6px 24px ${alpha(mocha.blue, 0.6)}`,
                                        background: `linear-gradient(to right, ${mocha.sky}, ${mocha.sapphire})`,
                                    }
                                }}
                            >
                                Sign In
                            </Button>
                        </SignInButton>
                    </Box>
                </Paper>
            </Container>
        </Box>
    );
};

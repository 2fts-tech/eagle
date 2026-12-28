import React, {useState} from 'react';
import {AppBar, Box, IconButton, Tab, Tabs, Toolbar, Typography} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import AddIcon from '@mui/icons-material/Add';
import {UserButton} from '@clerk/react';
import {WinchTab} from './WinchTab';
import type {Home} from '../core/types';
import {DevResetDayControl} from '../features/winch-ops/components/DevResetDayControl';
import {WinchSelectPanel, type WinchLoadState} from '../features/winch-ops/components/WinchSelectPanel';
import {
    appBackgroundSx,
    compactAppBarSx,
    compactAppBarTitleSx,
    compactOperatorNameSx,
    compactTabBarSx,
    compactTabCloseButtonSx,
    compactTabLabelSx,
    compactTabSx,
    compactToolbarSx,
    compactUserButtonWrapperSx,
} from '../themes/styles.ts';
import {ThemeToggle} from '../themes/ThemeToggle';

interface WinchOpsPageProps {
    home: Home;
    reloadHome: () => Promise<void>;
}

interface TabData {
    id: string;
    winchId: number | null;
}

export const WinchOpsPage = ({ home, reloadHome }: WinchOpsPageProps) => {
    const { operator, winches } = home;
    const [tabs, setTabs] = useState<TabData[]>([{ id: '1', winchId: null }]);
    const [activeTabId, setActiveTabId] = useState<string>('1');
    const [winchLoad, setWinchLoad] = useState<WinchLoadState>('ready');

    const handleAddTab = () => {
        const newId = Date.now().toString();
        setTabs([...tabs, { id: newId, winchId: null }]);
        setActiveTabId(newId);
        setWinchLoad('loading');
        reloadHome()
            .then(() => setWinchLoad('ready'))
            .catch((err: unknown) => {
                console.error('Failed to load winches:', err);
                setWinchLoad('failed');
            });
    };

    const handleCloseTab = (e: React.MouseEvent | React.KeyboardEvent, idToClose: string) => {
        e.stopPropagation();
        const newTabs = tabs.filter(t => t.id !== idToClose);
        setTabs(newTabs);

        if (newTabs.length === 0) {
            setActiveTabId('');
        } else if (activeTabId === idToClose) {
            setActiveTabId(newTabs[newTabs.length - 1].id);
        }
    };

    const handleWinchSelect = (tabId: string, newWinchId: number) => {
        setTabs(tabs.map(t => t.id === tabId ? { ...t, winchId: newWinchId } : t));
    };

    return (
        <Box sx={{display: 'flex', flexDirection: 'column', minHeight: '100vh', bgcolor: 'background.default'}}>
            <AppBar
                position="static"
                elevation={0}
                sx={compactAppBarSx}
            >
                <Toolbar sx={compactToolbarSx}>
                    <Typography
                        variant="h6"
                        component="div"
                        sx={compactAppBarTitleSx}
                    >
                        Winch Log
                    </Typography>
                    <Typography variant="body1" sx={compactOperatorNameSx}>
                        {operator.service_no}
                    </Typography>
                    <DevResetDayControl/>
                    {/* Kept together, on the right, when the bar wraps on a narrow phone. */}
                    <Box sx={{display: 'flex', alignItems: 'center', gap: 1, ml: 'auto'}}>
                        <ThemeToggle/>
                        <Box sx={compactUserButtonWrapperSx}>
                            <UserButton/>
                        </Box>
                    </Box>
                </Toolbar>
            </AppBar>
            <Box sx={compactTabBarSx}>
                <Tabs
                    value={activeTabId}
                    onChange={(_, nv) => setActiveTabId(nv)}
                    variant="scrollable"
                    scrollButtons="auto"
                    textColor="inherit"
                    sx={{
                        minHeight: {xs: '36px', sm: '48px'},
                        '& .MuiTabs-indicator': {display: 'none'},
                    }}
                >
                    {tabs.map((tab) => (
                        <Tab
                            key={tab.id}
                            value={tab.id}
                            disableRipple
                            label={
                                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                    <Typography sx={{ ...compactTabLabelSx, fontWeight: activeTabId === tab.id ? 500 : 400, color: 'inherit' }}>
                                        {tab.winchId ? `Winch ${tab.winchId}` : 'New Winch'}
                                    </Typography>
                                    <Box
                                        component="span"
                                        role="button"
                                        tabIndex={0}
                                        onClick={(e) => handleCloseTab(e, tab.id)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                handleCloseTab(e, tab.id);
                                            }
                                        }}
                                        sx={compactTabCloseButtonSx}
                                    >
                                        <CloseIcon sx={{ width: 12, height: 12 }} />
                                    </Box>
                                </Box>
                            }
                            sx={{
                                ...compactTabSx,
                                backgroundColor: activeTabId === tab.id ? 'surface.card' : 'surface.card',
                                border: '1px solid',
                                borderColor: activeTabId === tab.id ? 'surface.border' : 'transparent',
                                borderBottom: 'none',
                                color: activeTabId === tab.id ? 'text.primary' : 'text.secondary',
                                opacity: 1,
                                '&:hover': {
                                    backgroundColor: activeTabId === tab.id ? 'surface.card' : 'surface.card',
                                    color: activeTabId === tab.id ? 'text.primary' : 'text.secondary',
                                },
                            }}
                        />
                    ))}
                </Tabs>
                <IconButton
                    onClick={handleAddTab}
                    disabled={winches.length > 0 && tabs.length >= winches.length}
                    sx={{
                        color: 'text.secondary', ml: 1, mb: 0.5,
                        transition: 'all 0.2s ease',
                        '&:hover': {
                            backgroundColor: 'secondary.dark',
                            color: 'text.primary',
                        },
                        '&.Mui-disabled': {color: 'text.disabled'},
                        width: {xs: 32, sm: 40},
                        height: {xs: 32, sm: 40},
                    }}
                >
                    <AddIcon fontSize="small" />
                </IconButton>
            </Box>

            <Box sx={{ flexGrow: 1, position: 'relative', display: 'flex', flexDirection: 'column' }}>
                {tabs.length === 0 ? (
                    <Box sx={{display: 'flex', justifyContent: 'center', alignItems: 'center', flexGrow: 1}}>
                        <Typography color="text.secondary">No active winches. Click &apos;+&apos; to open a new
                            tab.</Typography>
                    </Box>
                ) : (
                    tabs.map((tab) => (
                        <Box key={tab.id} sx={{
                            display: activeTabId === tab.id ? 'flex' : 'none',
                            flexDirection: 'column',
                            flexGrow: 1
                        }}>
                            {tab.winchId === null ? (
                                <Box sx={appBackgroundSx}>
                                    <WinchSelectPanel
                                        winches={winches}
                                        loadState={winchLoad}
                                        openWinchIds={tabs.map(t => t.winchId).filter((id): id is number => id !== null)}
                                        onSelectWinch={(winchId) => handleWinchSelect(tab.id, winchId)}
                                    />
                                </Box>
                            ) : (
                                <WinchTab
                                    squadronId={operator.squadron_id}
                                    operatorSn={operator.service_no}
                                    winchId={tab.winchId}
                                />
                            )}
                        </Box>
                    ))
                )}
            </Box>
        </Box>
    );
};

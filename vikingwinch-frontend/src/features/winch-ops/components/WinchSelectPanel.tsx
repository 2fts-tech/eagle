import {Box, Button, CircularProgress, Typography} from '@mui/material';
import type {HomeWinch, WinchStatus} from '../../../core/types';
import {darkBlueButton, glassPanelSx, singleLineCenterTitleSx} from '../../../themes/styles.ts';
import {alpha, type SxProps, type Theme} from '@mui/material/styles';
import {mocha} from '../../../themes/catppuccin';

export type WinchLoadState = 'ready' | 'loading' | 'failed';

export interface WinchSelectPanelProps {
    winches: HomeWinch[];
    loadState: WinchLoadState;
    openWinchIds: number[];
    onSelectWinch: (winchId: number) => void;
}

export const WinchSelectPanel = ({ winches, loadState, openWinchIds, onSelectWinch }: WinchSelectPanelProps) => {
    const availableWinches = winches.filter(winch => !openWinchIds.includes(winch.id));

    const statusLabel = (status: WinchStatus) => {
        if (status === 'di_complete') return 'DI Complete';
        if (status === 'in_use') return 'In use';
        if (status === 'day_finished') return 'Day finished';
        return null;
    };

    const statusButtonSx = (status: WinchStatus): SxProps<Theme> => {
        if (status === 'day_finished') {
            return {
                backgroundColor: mocha.mauve,
                borderColor: mocha.mauve,
                color: mocha.crust,
                '&:hover': {backgroundColor: mocha.lavender, borderColor: mocha.lavender},
            };
        }
        if (status === 'di_complete' || status === 'in_use') {
            return {
                backgroundColor: alpha(mocha.peach, 0.08),
                borderColor: mocha.peach,
                color: mocha.text,
                '&:hover': {backgroundColor: mocha.peach, borderColor: mocha.peach},
            };
        }
        return {};
    };

    return (
        <Box sx={[glassPanelSx, {maxWidth: 540, gap: 3}] as SxProps<Theme>}>
            <Typography variant="h2" sx={{...singleLineCenterTitleSx, mb: 1}}>
                Select a Winch
            </Typography>

            {loadState === 'loading' ? (
                <CircularProgress color="inherit" />
            ) : loadState === 'failed' ? (
                <Typography color="error">Failed to load winches</Typography>
            ) : availableWinches.length === 0 ? (
                <Typography>No winches available for this squadron.</Typography>
            ) : (
                <Box sx={{display: 'flex', flexWrap: 'wrap', gap: 2, width: '100%'}}>
                    {availableWinches.map(winch => (
                        <Button
                            key={winch.id}
                            variant="outlined"
                            onClick={() => onSelectWinch(winch.id)}
                            sx={([
                                darkBlueButton,
                                statusButtonSx(winch.status),
                                {
                                    flexGrow: 1,
                                    flexBasis: 'calc(33.333% - 16px)',
                                    py: 2.5,
                                },
                            ] as SxProps<Theme>)}
                        >
                            <Box sx={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
                                <Typography component="span" sx={{fontWeight: 700}}>
                                    Winch {winch.id}
                                </Typography>
                                {statusLabel(winch.status) && (
                                    <Typography component="span" variant="caption" sx={{mt: 0.5}}>
                                        {statusLabel(winch.status)}
                                    </Typography>
                                )}
                            </Box>
                        </Button>
                    ))}
                </Box>
            )}
        </Box>
    );
};

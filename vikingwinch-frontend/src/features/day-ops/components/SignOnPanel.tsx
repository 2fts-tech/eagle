import React, {useState} from 'react';
import {Box, Button, FormControl, MenuItem, Paper, Select, Typography} from '@mui/material';
import type {Person, SignedOn} from '../../../core/types';
import {useSessionIdentity} from '../../../app/hooks/useSessionIdentity.ts';
import {useDayOps} from '../hooks/useDayOps.ts';
import {
    actionLabelWrapSx,
    darkMenuStyles,
    darkSelectStyles,
    elevatedPanel,
    errorBannerSx,
    glassPanelSx,
    glowingPrimaryButtonSx
} from '../../../themes/styles.ts';
import type {SxProps, Theme} from '@mui/material/styles';

interface SignOnPanelProps {
    /** Whoever signed on last, even if it was someone else. */
    signedOn: SignedOn | null;
    crew: Person[];
}

export const SignOnPanel: React.FC<SignOnPanelProps> = ({signedOn, crew}) => {
    const {winchId, operatorSn} = useSessionIdentity();
    const {recordSignOn} = useDayOps();
    const [isLoading, setIsLoading] = useState(false);
    const [selectedTraineeSn, setSelectedTraineeSn] = useState<string>('');
    const [error, setError] = useState<string | null>(null);

    const handleSignOn = async () => {
        setIsLoading(true);
        setError(null);
        try {
            await recordSignOn(selectedTraineeSn || null);
        } catch (e) {
            console.error('Sign on failed', e);
            setError('Failed to record sign-on.');
        } finally {
            setIsLoading(false);
        }
    };

    const currentOperatorText = signedOn
        ? [signedOn.operator, signedOn.trainee].flatMap(person => person ? [person.name] : []).join(' & ')
        : 'None';

    return (
        <Box sx={[glassPanelSx, {maxWidth: 540, gap: 2}] as SxProps<Theme>}>
            {error && (
                <Typography variant="body2" sx={errorBannerSx}>
                    {error}
                </Typography>
            )}
            <Typography variant="h2">
                Winch {winchId}
            </Typography>

            <Typography variant="subtitle2" sx={{mb: 1}}>
                Current operator: {currentOperatorText}
            </Typography>

            <Typography variant="subtitle1">
                This winch has already been inspected today.
            </Typography>

            <Paper
                elevation={0}
                sx={[
                    elevatedPanel,
                    {
                        mb: 1,
                        width: '100%',
                    },
                ] as SxProps<Theme>}
            >
                <Typography variant="subtitle2" sx={{mb: 1}}>
                    Add trainee (optional)
                </Typography>
                <FormControl fullWidth size="small">
                    <Select
                        value={selectedTraineeSn}
                        onChange={(e) => setSelectedTraineeSn(e.target.value)}
                        displayEmpty
                        disabled={isLoading}
                        sx={darkSelectStyles}
                        MenuProps={darkMenuStyles}
                    >
                        <MenuItem value="">— None —</MenuItem>
                        {crew
                            .filter(op => op.service_no !== operatorSn)
                            .map(op => (
                                <MenuItem key={op.service_no} value={op.service_no}>
                                    {op.name}
                                </MenuItem>
                            ))}
                    </Select>
                </FormControl>
            </Paper>

            <Button
                variant="contained"
                fullWidth
                disabled={isLoading}
                onClick={handleSignOn}
                sx={glowingPrimaryButtonSx}
            >
                <Box component="span" sx={actionLabelWrapSx}>
                    Walkaround complete.
                    Sign on to winch
                </Box>
            </Button>
        </Box>
    );
};

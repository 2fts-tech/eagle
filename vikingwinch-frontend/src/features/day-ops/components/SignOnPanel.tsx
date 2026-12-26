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
    const {recordSignOn, isSaving} = useDayOps();
    const [selectedTraineeSn, setSelectedTraineeSn] = useState<string>('');

    const currentOperatorText = signedOn
        ? [signedOn.operator, signedOn.trainee].flatMap(person => person ? [person.name] : []).join(' & ')
        : 'None';

    return (
        <Box sx={[glassPanelSx, {maxWidth: 540, gap: 2}] as SxProps<Theme>}>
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
                        disabled={isSaving}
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
                disabled={isSaving}
                onClick={() => recordSignOn(selectedTraineeSn || null)}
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

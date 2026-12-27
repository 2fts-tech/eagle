import React from 'react';
import {Box, Button, Typography} from '@mui/material';
import type {SignedOn} from '../../../core/types';
import {useSessionIdentity} from '../../../app/hooks/useSessionIdentity.ts';
import {useDayOps} from '../hooks/useDayOps.ts';
import {
    actionLabelWrapSx,
    glassPanelSx,
    glowingPrimaryButtonSx
} from '../../../themes/styles.ts';
import type {SxProps, Theme} from '@mui/material/styles';

interface SignOnPanelProps {
    /** Whoever signed on last, even if it was someone else. */
    signedOn: SignedOn | null;
}

export const SignOnPanel: React.FC<SignOnPanelProps> = ({signedOn}) => {
    const {winchId} = useSessionIdentity();
    const {recordSignOn, isSaving} = useDayOps();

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

            <Button
                variant="contained"
                fullWidth
                disabled={isSaving}
                onClick={() => recordSignOn(null)}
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

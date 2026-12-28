import React from 'react';
import {Box, Typography} from '@mui/material';
import {TraineeForm} from '../../../core/components/TraineeForm';
import type {SignedOn} from '../../../core/types';
import {useSessionIdentity} from '../../../app/hooks/useSessionIdentity.ts';
import {useDayOps} from '../hooks/useDayOps.ts';
import {actionLabelWrapSx, glassPanelSx} from '../../../themes/styles.ts';
import type {SxProps, Theme} from '@mui/material/styles';

interface SignOnPanelProps {
    /** Whoever signed on last, even if it was someone else. */
    signedOn: SignedOn | null;
}

export const SignOnPanel: React.FC<SignOnPanelProps> = ({signedOn}) => {
    const {winchId, operatorSn} = useSessionIdentity();
    const {recordSignOn, isSaving} = useDayOps();

    const currentOperatorText = signedOn
        ? [signedOn.operator.name, signedOn.trainee_sn].filter(Boolean).join(' & ')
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

            <TraineeForm
                optional
                operatorSn={operatorSn}
                submitLabel={
                    <Box component="span" sx={actionLabelWrapSx}>
                        Walkaround complete.
                        Sign on to winch
                    </Box>
                }
                isSaving={isSaving}
                onSubmit={recordSignOn}
            />
        </Box>
    );
};

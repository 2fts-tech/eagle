import React, {useState} from 'react';
import {Box, Button, TextField, Typography} from '@mui/material';
import type {BroughtForward, Inspection} from '../../../core/types';
import {useSessionIdentity} from '../../../app/hooks/useSessionIdentity.ts';
import {
    darkTextFieldStyles,
    errorBannerSx,
    glassPanelSx,
    glowingPrimaryButtonSx,
    responsiveMetricColumnSx,
    responsiveMetricRowSx,
} from '../../../themes/styles.ts';
import type {SxProps, Theme} from '@mui/material/styles';

interface DailyInspectionPanelProps {
    broughtForward: BroughtForward;
    isSigning: boolean;
    onSign: (inspection: Inspection) => void;
}

const describeMissing = ({left, right, hours}: BroughtForward): string | null => {
    const missing = [
        left === null && 'left drum',
        right === null && 'right drum',
        hours === null && 'hours',
    ].filter(Boolean);
    return missing.length > 0 ? `Brought forward data missing: ${missing.join(', ')}.` : null;
};

export const DailyInspectionPanel: React.FC<DailyInspectionPanelProps> = ({
    broughtForward,
    isSigning,
    onSign,
}) => {
    const {winchId} = useSessionIdentity();
    const {left: cloudLeft, right: cloudRight, hours: cloudHours} = broughtForward;
    const [leftDrum, setLeftDrum] = useState<string>('');
    const [rightDrum, setRightDrum] = useState<string>('');
    const [hours, setHours] = useState<string>('');
    const missing = describeMissing(broughtForward);

    const handlePopulateFromCloud = () => {
        if (cloudLeft !== null) setLeftDrum(cloudLeft.toString());
        if (cloudRight !== null) setRightDrum(cloudRight.toString());
        if (cloudHours !== null) setHours(cloudHours.toString());
    };

    const handleDrumKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (['.', '-', '+', 'e', 'E'].includes(e.key)) {
            e.preventDefault();
        }
    };

    const handleLeftDrumChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        if (val === '' || /^\d+$/.test(val)) {
            setLeftDrum(val);
        }
    };

    const handleRightDrumChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        if (val === '' || /^\d+$/.test(val)) {
            setRightDrum(val);
        }
    };

    const handleHoursKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (['-', '+', 'e', 'E'].includes(e.key)) {
            e.preventDefault();
        }
    };

    const handleHoursChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        if (val === '' || (/^\d*\.?\d*$/.test(val) && !val.startsWith('-'))) {
            setHours(val);
        }
    };

    const parsedLeft = leftDrum !== '' ? parseInt(leftDrum, 10) : null;
    const parsedRight = rightDrum !== '' ? parseInt(rightDrum, 10) : null;
    const parsedHours = hours !== '' ? parseFloat(hours) : null;
    const hasRequiredValues = parsedLeft !== null && !isNaN(parsedLeft)
        && parsedRight !== null && !isNaN(parsedRight)
        && parsedHours !== null && !isNaN(parsedHours);

    const leftDiffers = cloudLeft !== null && parsedLeft !== null && !isNaN(parsedLeft) && parsedLeft !== cloudLeft;
    const rightDiffers = cloudRight !== null && parsedRight !== null && !isNaN(parsedRight) && parsedRight !== cloudRight;
    const hoursDiffers = cloudHours !== null && parsedHours !== null && !isNaN(parsedHours) && parsedHours !== cloudHours;

    return (
        <Box sx={[glassPanelSx, {maxWidth: 540, gap: 3}] as SxProps<Theme>}>
            {missing && (
                <Typography variant="body2" sx={errorBannerSx}>
                    {missing}
                </Typography>
            )}
            <Typography variant="h2">
                Winch {winchId}
            </Typography>

            <Typography variant="subtitle1">
                This winch has not been used today. A Daily Inspection is required.
            </Typography>

            <Typography variant="subtitle1">
                Enter the current drum totals.
            </Typography>

            <Button
                variant="outlined"
                color="primary"
                onClick={handlePopulateFromCloud}
                disabled={isSigning}
                sx={{
                    borderRadius: '20px',
                    px: 3,
                    '&:hover': {
                        backgroundColor: (theme) => `${theme.palette.primary.main}1a`,
                    },
                }}
            >
                Retrieve data from cloud
            </Button>

            <Box sx={responsiveMetricRowSx}>
                <Box sx={responsiveMetricColumnSx}>
                    <Typography variant="subtitle2" sx={{mb: 1}}>
                        Left drum total
                    </Typography>
                    <TextField
                        fullWidth
                        size="small"
                        placeholder="e.g. 12"
                        value={leftDrum}
                        onChange={handleLeftDrumChange}
                        onKeyDown={handleDrumKeyDown}
                        required
                        type="number"
                        slotProps={{ htmlInput: { min: 0, step: 1 } }}
                        sx={darkTextFieldStyles}
                    />
                    {leftDiffers && (
                        <Typography variant="caption" sx={{ color: 'warning.main', mt: 0.5, display: 'block' }}>
                            {`Entered: ${leftDrum}, cloud: ${cloudLeft}`}
                        </Typography>
                    )}
                </Box>
                <Box sx={responsiveMetricColumnSx}>
                    <Typography variant="subtitle2" sx={{mb: 1}}>
                        Right drum total
                    </Typography>
                    <TextField
                        fullWidth
                        size="small"
                        placeholder="e.g. 5"
                        value={rightDrum}
                        onChange={handleRightDrumChange}
                        onKeyDown={handleDrumKeyDown}
                        required
                        type="number"
                        slotProps={{ htmlInput: { min: 0, step: 1 } }}
                        sx={darkTextFieldStyles}
                    />
                    {rightDiffers && (
                        <Typography variant="caption" sx={{ color: 'warning.main', mt: 0.5, display: 'block' }}>
                            {`Entered: ${rightDrum}, cloud: ${cloudRight}`}
                        </Typography>
                    )}
                </Box>
            </Box>

            <Box sx={{width: '100%'}}>
                <Typography variant="subtitle2" sx={{mb: 1}}>
                    Hours
                </Typography>
                <TextField
                    fullWidth
                    size="small"
                    placeholder="e.g. 123.5"
                    value={hours}
                    onChange={handleHoursChange}
                    onKeyDown={handleHoursKeyDown}
                    disabled={isSigning}
                    required
                    type="number"
                    slotProps={{ htmlInput: { min: 0, step: 'any' } }}
                    sx={darkTextFieldStyles}
                />
                {hoursDiffers && (
                    <Typography variant="caption" sx={{ color: 'warning.main', mt: 0.5, display: 'block' }}>
                        {`Entered: ${hours}, cloud: ${cloudHours}`}
                    </Typography>
                )}
            </Box>

            <Button
                variant="contained"
                color="success"
                disabled={isSigning || !hasRequiredValues}
                onClick={() => {
                    if (hasRequiredValues) onSign({left: parsedLeft, right: parsedRight, hours: parsedHours});
                }}
                sx={[
                    glowingPrimaryButtonSx,
                    {py: 2, px: 5},
                ] as SxProps<Theme>}
            >
                {isSigning ? 'Signing...' : 'Sign DI'}
            </Button>
        </Box>
    );
};

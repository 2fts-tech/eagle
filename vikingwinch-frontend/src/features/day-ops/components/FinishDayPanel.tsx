import React, {useState} from 'react';
import {Alert, Box, Button, Stack, TextField, Typography} from '@mui/material';
import {PopUp} from '../../../core/components/PopUp';
import {darkTextFieldStyles, getTabButtonStyles} from '../../../themes/styles.ts';
import {useDayOps} from '../hooks/useDayOps.ts';

type FinishDayPanelProps = {
    diHours: number | null;
};

export const FinishDayPanel: React.FC<FinishDayPanelProps> = ({diHours}) => {
    const {finishDay, isSaving, actionError} = useDayOps();
    const [isOpen, setIsOpen] = useState(false);
    const [hoursStop, setHoursStop] = useState<string>('');
    // The error may also be from a launch, which has nothing to do with this form.
    const [hasSubmitted, setHasSubmitted] = useState(false);

    const handleSubmit = () => {
        setHasSubmitted(true);
        void finishDay(parsedHours);
    };

    const handleClose = () => {
        setIsOpen(false);
        setHasSubmitted(false);
    };

    const parsedDiHours = diHours === null ? NaN : Number(diHours);
    const parsedHours = hoursStop.trim() ? Number(hoursStop) : NaN;
    const hasDiHours = Number.isFinite(parsedDiHours);
    const isValidHours = hasDiHours && Number.isFinite(parsedHours) && parsedHours > parsedDiHours;
    const validationError = hoursStop.trim() && (!Number.isFinite(parsedHours) || !hasDiHours || parsedHours <= parsedDiHours)
        ? `Must be greater than DI hours ${hasDiHours ? parsedDiHours : ''}`
        : null;

    return (
        <>
            <Button
                fullWidth
                aria-haspopup="dialog"
                onClick={() => setIsOpen(true)}
                sx={getTabButtonStyles(false)}
            >
                Finish Day
            </Button>

            <PopUp open={isOpen} onClose={handleClose} title="Finish Day">
                <Stack spacing={2}>
                    {hasSubmitted && actionError && <Alert severity="error">{actionError}</Alert>}

                    <Box>
                        <Typography variant="subtitle2" sx={{color: 'text.secondary', mb: 1, textAlign: 'center'}}>
                            Hours Stop
                        </Typography>
                        <TextField
                            fullWidth
                            type="number"
                            placeholder="e.g. 126.2"
                            value={hoursStop}
                            onChange={(e) => setHoursStop(e.target.value)}
                            sx={darkTextFieldStyles}
                            slotProps={{ htmlInput: { step: '0.1' } }}
                        />
                        {validationError && (
                            <Typography variant="caption" color="error">
                                {validationError}
                            </Typography>
                        )}
                    </Box>

                    <Button
                        fullWidth
                        onClick={handleSubmit}
                        disabled={isSaving || !isValidHours}
                        variant="contained"
                        color="primary"
                        sx={{borderRadius: 2, py: 1.5}}
                    >
                        {isSaving ? 'Submitting...' : 'Finish Day'}
                    </Button>
                </Stack>
            </PopUp>
        </>
    );
};

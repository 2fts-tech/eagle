import React, {useState} from 'react';
import {Box, Button, Stack, TextField, Typography} from '@mui/material';
import {darkTextFieldStyles, getTabButtonStyles} from '../../../themes/styles.ts';
import {useDayOps} from '../hooks/useDayOps.ts';

type FinishDayPanelProps = {
    diHours: number | null;
};

export const FinishDayPanel: React.FC<FinishDayPanelProps> = ({diHours}) => {
    const {finishDay, isSaving} = useDayOps();
    const [isOpen, setIsOpen] = useState(false);
    const [hoursStop, setHoursStop] = useState<string>('');

    const handleToggle = () => {
        setIsOpen((prev) => !prev);
    };

    const parsedDiHours = diHours === null ? NaN : Number(diHours);
    const parsedHours = hoursStop.trim() ? Number(hoursStop) : NaN;
    const hasDiHours = Number.isFinite(parsedDiHours);
    const isValidHours = hasDiHours && Number.isFinite(parsedHours) && parsedHours > parsedDiHours;
    const validationError = hoursStop.trim() && (!Number.isFinite(parsedHours) || !hasDiHours || parsedHours <= parsedDiHours)
        ? `Must be greater than DI hours ${hasDiHours ? parsedDiHours : ''}`
        : null;

    return (
        <Box sx={{ width: '100%', p: 0 }}>
            <Button
                fullWidth
                onClick={handleToggle}
                sx={getTabButtonStyles(isOpen)}
            >
                Finish Day
            </Button>

            <Box
                sx={{
                    mt: 2,
                    p: 3,
                    backgroundColor: 'transparent',
                    border: 1,
                    borderColor: 'surface.border',
                    borderRadius: 3,
                    display: isOpen ? 'block' : 'none',
                }}
            >
                <Stack spacing={2}>
                    <Typography variant="h3">
                        Finish Day
                    </Typography>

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
                        onClick={() => finishDay(parsedHours)}
                        disabled={isSaving || !isValidHours}
                        variant="contained"
                        color="primary"
                        sx={{borderRadius: 2, py: 1.5}}
                    >
                        {isSaving ? 'Submitting...' : 'Finish Day'}
                    </Button>
                </Stack>
            </Box>
        </Box>
    );
};

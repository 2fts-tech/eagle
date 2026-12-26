import React, {useState} from 'react';
import {Alert, Box, Button, FormControl, Grid, MenuItem, Select, TextField, Typography} from '@mui/material';
import {DrumToggleGroup} from './DrumToggleGroup';
import {
    darkMenuStyles,
    darkSelectStyles,
    darkTextFieldStyles,
    responsiveActionRowSx,
} from '../../../themes/styles.ts';
import {postRepair} from '../api/remarksClient';
import {ApiError} from '../../../core/http/fetchClient';
import type {DrumPosition, Person} from '../../../core/types';
import type {DrumLaunchStatus} from '../types';

type RepairsPanelProps = {
    winchId: number;
    /** Called when the server refuses it, as the launches on the screen may be out of date. */
    onRefused: () => Promise<void>;
    derived: DrumLaunchStatus;
    crew: Person[];
};

export const RepairsPanel: React.FC<RepairsPanelProps> = ({ winchId, onRefused, derived, crew }) => {
    const [repair, setRepair] = useState<string>('');
    const [drum, setDrum] = useState<DrumPosition>('left');

    const [worker, setWorker] = useState<string>('');
    const [supervisor, setSupervisor] = useState<string>('');

    const [localError, setLocalError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const targetRecord = drum === 'left' ? derived.leftLastRecord : derived.rightLastRecord;

    const handleSubmit = async () => {
        if (!targetRecord) return;

        setLocalError(null);
        setIsSubmitting(true);
        try {
            await postRepair(winchId, targetRecord.id, {text: repair, worker_sn: worker, supervisor_sn: supervisor});
            setRepair('');
            setWorker('');
            setSupervisor('');
        } catch (err) {
            setLocalError(err instanceof Error ? err.message : 'Failed to submit repair');
            if (err instanceof ApiError) await onRefused();
        } finally {
            setIsSubmitting(false);
        }
    };

    const isSubmitDisabled = isSubmitting || !repair.trim() || !targetRecord || !worker || !supervisor || worker === supervisor;

    return (
        <Box sx={{ mt: 2 }}>
            <Typography variant="subtitle2" sx={{mb: 1}}>
                Repair details
            </Typography>
            {localError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {localError}
                </Alert>
            )}
            <TextField
                fullWidth
                multiline
                rows={3}
                placeholder="Describe the repair carried out..."
                value={repair}
                onChange={(e) => setRepair(e.target.value)}
                sx={darkTextFieldStyles}
            />

            <Grid container spacing={2} sx={{mt: 2}}>
                <Grid size={6}>
                    <Typography variant="subtitle2" sx={{mb: 1}}>Work c/o by (worker)</Typography>
                    <FormControl fullWidth size="small">
                        <Select
                            displayEmpty
                            value={worker ?? ''}
                            onChange={(e) => setWorker(e.target.value as string)}
                            sx={darkSelectStyles}
                            MenuProps={darkMenuStyles}
                        >
                            <MenuItem value="" disabled>
                                Select worker...
                            </MenuItem>
                            {crew.map(op => (
                                <MenuItem
                                    key={op.service_no}
                                    value={op.service_no}
                                    disabled={supervisor !== '' && op.service_no === supervisor}
                                >
                                    {op.name}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                </Grid>
                <Grid size={6}>
                    <Typography variant="subtitle2" sx={{mb: 1}}>Supervised by</Typography>
                    <FormControl fullWidth size="small">
                        <Select
                            displayEmpty
                            value={supervisor ?? ''}
                            onChange={(e) => setSupervisor(e.target.value as string)}
                            sx={darkSelectStyles}
                            MenuProps={darkMenuStyles}
                        >
                            <MenuItem value="" disabled>
                                Select supervisor...
                            </MenuItem>
                            {crew.map(op => (
                                <MenuItem
                                    key={op.service_no}
                                    value={op.service_no}
                                    disabled={worker !== '' && op.service_no === worker}
                                >
                                    {op.name}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                </Grid>
            </Grid>

            <Box sx={{...responsiveActionRowSx, mt: 3}}>
                <Box sx={{flex: 1}}>
                    <DrumToggleGroup value={drum} onChange={setDrum}/>
                </Box>

                {!targetRecord && (
                    <Typography variant="subtitle2">
                        No launches yet
                    </Typography>
                )}

                <Button
                    onClick={handleSubmit}
                    disabled={isSubmitDisabled}
                    variant="contained"
                    color="primary"
                    sx={{textTransform: 'none', borderRadius: 2}}
                >
                    {isSubmitting ? 'Submitting...' : 'Sign as Supervisor'}
                </Button>
            </Box>
        </Box>
    );
};

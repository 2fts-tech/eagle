import React, {useState} from 'react';
import {Alert, Box, Button, TextField, Typography} from '@mui/material';
import {type DrumChoice, DrumToggleGroup} from './DrumToggleGroup';
import {postRemark} from '../api/remarksClient';
import {ApiError} from '../../../core/http/fetchClient';
import type {DrumLaunches, Remark} from '../../../core/types';
import {darkTextFieldStyles, responsiveActionRowSx} from '../../../themes/styles.ts';

const MAX_LENGTH = 1000; // the server refuses more

type RemarksPanelProps = {
    winchId: number;
    launches: DrumLaunches;
    onAdded: (remark: Remark) => void;
    /** Called when the server refuses it, as the launches on the screen may be out of date. */
    onRefused: () => Promise<void>;
};

export const RemarksPanel: React.FC<RemarksPanelProps> = ({ winchId, launches, onAdded, onRefused }) => {
    const [remark, setRemark] = useState<string>('');
    const [drum, setDrum] = useState<DrumChoice>('left');

    // The latest launch on the drum, null for no launch, or undefined if the drum has none yet.
    const launchId = drum === 'none' ? null : launches[drum].at(-1)?.id;

    const [localError, setLocalError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async () => {
        if (!remark.trim() || launchId === undefined) return;

        if (remark.toLowerCase().startsWith('repair')) {
            setLocalError('Repairs cannot be recorded in the app yet');
            return;
        }

        setLocalError(null);
        setIsSubmitting(true);
        try {
            onAdded(await postRemark(winchId, launchId, remark));
            setRemark('');
        } catch (err) {
            setLocalError(err instanceof Error ? err.message : 'Failed to submit remark');
            if (err instanceof ApiError) await onRefused();
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <>
            {localError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {localError}
                </Alert>
            )}
            <TextField
                fullWidth
                multiline
                rows={3}
                placeholder="Enter remarks..."
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                slotProps={{htmlInput: {maxLength: MAX_LENGTH}}}
                sx={darkTextFieldStyles}
            />
            <Box sx={{...responsiveActionRowSx, mt: 2}}>
                <Box sx={{flex: 1}}>
                    <DrumToggleGroup value={drum} onChange={setDrum} />
                </Box>

                {launchId === undefined && (
                    <Typography variant="subtitle2">
                        No launches yet
                    </Typography>
                )}

                <Button
                    onClick={handleSubmit}
                    disabled={isSubmitting || !remark.trim() || launchId === undefined}
                    variant="contained"
                    color="primary"
                    sx={{textTransform: 'none', borderRadius: 2}}
                >
                    {isSubmitting ? 'Submitting...' : 'Submit Remark'}
                </Button>
            </Box>
        </>
    );
};

import React, {useState} from 'react';
import {Alert, Box, Button, TextField, Typography} from '@mui/material';
import {DrumToggleGroup} from './DrumToggleGroup';
import {postRemark} from '../api/remarksClient';
import {ApiError} from '../../../core/http/fetchClient';
import type {DrumPosition} from '../../../core/types';
import type {DrumLaunchStatus} from '../types';
import {darkTextFieldStyles, responsiveActionRowSx} from '../../../themes/styles.ts';

type RemarksPanelProps = {
    winchId: number;
    /** Called when the server refuses it, as the launches on the screen may be out of date. */
    onRefused: () => Promise<void>;
    derived: DrumLaunchStatus;
};

export const RemarksPanel: React.FC<RemarksPanelProps> = ({ winchId, onRefused, derived }) => {
    const [remark, setRemark] = useState<string>('');
    const [drum, setDrum] = useState<DrumPosition>('left');

    const targetRecord = drum === 'left' ? derived.leftLastRecord : derived.rightLastRecord;

    const [localError, setLocalError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async () => {
        if (!remark.trim() || !targetRecord) return;

        if (remark.toLowerCase().startsWith('repair')) {
            setLocalError('Repairs should be logged in the Repairs tab');
            return;
        }

        setLocalError(null);
        setIsSubmitting(true);
        try {
            await postRemark(winchId, targetRecord.id, remark);
            setRemark('');
        } catch (err) {
            setLocalError(err instanceof Error ? err.message : 'Failed to submit remark');
            if (err instanceof ApiError) await onRefused();
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Box sx={{ mt: 2 }}>
            <Typography variant="subtitle2" sx={{mb: 1}}>
                Launch remarks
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
                placeholder="Enter launch remarks..."
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                sx={darkTextFieldStyles}
            />
            <Box sx={{...responsiveActionRowSx, mt: 2}}>
                <Box sx={{flex: 1}}>
                    <DrumToggleGroup value={drum} onChange={setDrum} />
                </Box>

                {!targetRecord && (
                    <Typography variant="subtitle2">
                        No launches yet
                    </Typography>
                )}

                <Button
                    onClick={handleSubmit}
                    disabled={isSubmitting || !remark.trim() || !targetRecord}
                    variant="contained"
                    color="primary"
                    sx={{textTransform: 'none', borderRadius: 2}}
                >
                    {isSubmitting ? 'Submitting...' : 'Submit Remark'}
                </Button>
            </Box>
        </Box>
    );
};

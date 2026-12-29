import React, {useRef, useState} from 'react';
import {Alert, Button, Stack, TextField, Typography} from '@mui/material';
import {type DrumChoice, DrumToggleGroup} from './DrumToggleGroup';
import type {DrumLaunches, DrumPosition, Launch, NewRemark} from '../../../core/types';
import {darkTextFieldStyles} from '../../../themes/styles.ts';

const MAX_LENGTH = 1000; // the server refuses more

type RemarksPanelProps = {
    launches: DrumLaunches;
    /** Drums with a launch or an undo being sent, so their last launch is about to change. */
    pendingDrums: Record<DrumPosition, boolean>;
    /** Never throws. Resolves to why the remark was not saved, or null. */
    onSave: (remark: NewRemark) => Promise<string | null>;
};

const describeTarget = (launch: Launch | undefined): string => {
    if (!launch) return 'No launches yet';
    return launch.is_burn ? 'For the last burn' : `For launch ${launch.number}`;
};

export const RemarksPanel: React.FC<RemarksPanelProps> = ({ launches, pendingDrums, onSave }) => {
    const [remark, setRemark] = useState<string>('');
    const [drum, setDrum] = useState<DrumChoice>('left');
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    // The last one sent and not known to be saved. It keeps its ID, so sending it again cannot save it twice.
    const unsaved = useRef<NewRemark | null>(null);

    const launch = drum === 'none' ? undefined : launches[drum].at(-1);
    const isDrumPending = drum !== 'none' && pendingDrums[drum];
    const canSubmit = remark.trim() && (drum === 'none' || (launch && !isDrumPending));

    const handleSubmit = async () => {
        if (!canSubmit) return;

        if (remark.toLowerCase().startsWith('repair')) {
            setError('Repairs cannot be recorded in the app yet');
            return;
        }

        const launchId = launch?.id ?? null;
        if (unsaved.current?.text !== remark || unsaved.current.launch_id !== launchId) {
            unsaved.current = {id: crypto.randomUUID(), text: remark, launch_id: launchId};
        }

        setError(null);
        setIsSubmitting(true);
        const failure = await onSave(unsaved.current);
        setIsSubmitting(false);
        setError(failure);
        if (failure === null) {
            unsaved.current = null;
            setRemark('');
        }
    };

    return (
        <>
            {error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {error}
                </Alert>
            )}
            <TextField
                fullWidth
                multiline
                rows={3}
                placeholder="Enter remarks..."
                value={remark}
                disabled={isSubmitting}
                onChange={(e) => setRemark(e.target.value)}
                slotProps={{htmlInput: {maxLength: MAX_LENGTH}}}
                sx={darkTextFieldStyles}
            />
            <Stack spacing={2} sx={{mt: 2}}>
                <DrumToggleGroup value={drum} onChange={setDrum} />

                {drum !== 'none' && (
                    <Typography variant="subtitle2">
                        {isDrumPending ? 'Waiting for the last launch or undo...' : describeTarget(launch)}
                    </Typography>
                )}

                <Button
                    onClick={handleSubmit}
                    disabled={isSubmitting || !canSubmit}
                    variant="contained"
                    color="primary"
                    sx={{textTransform: 'none', borderRadius: 2}}
                >
                    {isSubmitting ? 'Submitting...' : 'Submit Remark'}
                </Button>
            </Stack>
        </>
    );
};

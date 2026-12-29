import {type ReactNode, useRef, useState} from 'react';
import {Alert, Button, Stack, TextField, Typography} from '@mui/material';
import {ChoiceToggle} from './ChoiceToggle';
import type {DrumLaunches, DrumPosition, Launch, NewRemark} from '../../../core/types';
import {darkTextFieldStyles} from '../../../themes/styles.ts';

const MAX_LENGTH = 1000; // the server refuses more

type DrumChoice = DrumPosition | 'none';

const DRUM_CHOICES: [DrumChoice, string][] = [['left', 'Left drum'], ['right', 'Right drum'], ['none', 'No launch']];

interface EntryFormProps<Extra extends object> {
    launches: DrumLaunches;
    /** Drums with a launch or an undo being sent, so their last launch is about to change. */
    pendingDrums: Record<DrumPosition, boolean>;
    placeholder: string;
    submitLabel: string;
    /** What else to send. */
    extra: Extra;
    /** Whether everything in `children` has been filled in. */
    isReady?: boolean;
    /** Why this text does not belong here, or null. */
    refuse?: (text: string) => string | null;
    /** Never throws. Resolves to why it was not saved, or null. */
    onSave: (entry: NewRemark & Extra) => Promise<string | null>;
    children?: ReactNode;
}

const describeTarget = (launch: Launch | undefined): string => {
    if (!launch) return 'No launches yet';
    return launch.is_burn ? 'For the last burn' : `For launch ${launch.number}`;
};

/** Writes a remark or a repair about the last launch on a drum, or about none. */
export const EntryForm = <Extra extends object>({
    launches, pendingDrums, placeholder, submitLabel, extra, isReady = true, refuse, onSave, children,
}: EntryFormProps<Extra>) => {
    const [text, setText] = useState('');
    const [drum, setDrum] = useState<DrumChoice>('left');
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    // The last one sent and not known to be saved. It keeps its ID, so sending it again cannot save it twice.
    const unsaved = useRef<{ id: string; content: string } | null>(null);

    const launch = drum === 'none' ? undefined : launches[drum].at(-1);
    const isDrumPending = drum !== 'none' && pendingDrums[drum];
    const canSubmit = text.trim() && isReady && (drum === 'none' || (launch && !isDrumPending));

    const handleSubmit = async () => {
        if (!canSubmit) return;

        const refusal = refuse?.(text) ?? null;
        setError(refusal);
        if (refusal !== null) return;

        const entry = {...extra, text, launch_id: launch?.id ?? null};
        const content = JSON.stringify(entry);
        if (unsaved.current?.content !== content) unsaved.current = {id: crypto.randomUUID(), content};

        setIsSubmitting(true);
        const failure = await onSave({...entry, id: unsaved.current.id});
        setIsSubmitting(false);
        setError(failure);
        if (failure === null) {
            unsaved.current = null;
            setText('');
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
                placeholder={placeholder}
                value={text}
                disabled={isSubmitting}
                onChange={(e) => setText(e.target.value)}
                slotProps={{htmlInput: {maxLength: MAX_LENGTH}}}
                sx={darkTextFieldStyles}
            />
            <Stack spacing={2} sx={{mt: 2}}>
                <ChoiceToggle label="Launch" choices={DRUM_CHOICES} value={drum} onChange={setDrum}/>

                {drum !== 'none' && (
                    <Typography variant="subtitle2">
                        {isDrumPending ? 'Waiting for the last launch or undo...' : describeTarget(launch)}
                    </Typography>
                )}

                {children}

                <Button
                    onClick={handleSubmit}
                    disabled={isSubmitting || !canSubmit}
                    variant="contained"
                    color="primary"
                    sx={{textTransform: 'none', borderRadius: 2}}
                >
                    {isSubmitting ? 'Submitting...' : submitLabel}
                </Button>
            </Stack>
        </>
    );
};

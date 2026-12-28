import {type FormEvent, type ReactNode, useState} from 'react';
import {Alert, Button, Stack, TextField, Typography} from '@mui/material';
import {ApiError} from '../http/fetchClient';
import {getInitials} from '../http/peopleClient';
import {darkTextFieldStyles, mainButtonSx} from '../../themes/styles';

interface TraineeFormProps {
    operatorSn: string;
    /** The trainee signed on now, whose number would change nothing. */
    traineeSn?: string | null;
    /** Whether the form can be sent with no number, which submits null. */
    optional?: boolean;
    submitLabel: ReactNode;
    isSaving: boolean;
    /** Called when a number is sent to be checked. */
    onCheck?: () => void;
    /** Resolves to whether it was saved. */
    onSubmit: (traineeSn: string | null) => Promise<boolean>;
}

/** Asks for a trainee's service number, and whether the initials it belongs to are right. */
export const TraineeForm = ({operatorSn, traineeSn, optional = false, submitLabel, isSaving, onCheck, onSubmit}: TraineeFormProps) => {
    const [typed, setTyped] = useState('');
    const [initials, setInitials] = useState<string | null>(null);
    const [isChecking, setIsChecking] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Service numbers have to match exactly.
    const serviceNo = typed.replace(/\s/g, '').toUpperCase();

    const check = async (event: FormEvent) => {
        event.preventDefault();
        onCheck?.();
        if (!serviceNo) {
            await onSubmit(null);
            return;
        }
        if (serviceNo === operatorSn) {
            setError('You cannot be your own trainee.');
            return;
        }
        if (serviceNo === traineeSn) {
            setError('They are already your trainee.');
            return;
        }
        setError(null);
        setIsChecking(true);
        try {
            setInitials(await getInitials(serviceNo));
        } catch (err) {
            console.error('Failed to look up the trainee', err);
            setError(err instanceof ApiError ? err.message : 'The server could not be reached. Try again.');
        } finally {
            setIsChecking(false);
        }
    };

    const confirm = async () => {
        if (await onSubmit(serviceNo)) {
            setInitials(null);
            setTyped('');
        }
    };

    // Takes the place of the box, so the number cannot change between the check and the answer.
    if (initials) {
        return (
            <Stack spacing={2} sx={{width: '100%', textAlign: 'center'}}>
                <Typography variant="subtitle2">{serviceNo}</Typography>
                <Typography variant="h3" role="alert">Is this {initials}?</Typography>
                <Stack direction="row" spacing={2}>
                    <Button fullWidth autoFocus variant="outlined" disabled={isSaving} onClick={() => setInitials(null)} sx={mainButtonSx}>
                        No
                    </Button>
                    <Button fullWidth variant="contained" disabled={isSaving} onClick={confirm} sx={mainButtonSx}>
                        Yes
                    </Button>
                </Stack>
            </Stack>
        );
    }

    return (
        <Stack component="form" onSubmit={check} spacing={2} sx={{width: '100%'}}>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
                fullWidth
                label="Trainee's service number"
                helperText={optional && 'Leave empty to sign on alone.'}
                value={typed}
                autoFocus={typed !== ''} // back from the question
                onChange={event => {
                    setTyped(event.target.value);
                    setError(null);
                }}
                sx={darkTextFieldStyles}
                slotProps={{htmlInput: {readOnly: isChecking, autoComplete: 'off', autoCapitalize: 'characters', autoCorrect: 'off', spellCheck: false}}}
            />
            <Button
                type="submit"
                fullWidth
                variant="contained"
                disabled={isSaving || isChecking || (!optional && !serviceNo)}
                sx={mainButtonSx}
            >
                {isChecking ? 'Checking...' : submitLabel}
            </Button>
        </Stack>
    );
};

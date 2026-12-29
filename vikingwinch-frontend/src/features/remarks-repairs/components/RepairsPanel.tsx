import {useState} from 'react';
import {Alert, Button, Typography} from '@mui/material';
import type {DrumLaunches, DrumPosition, NewRepair, Repair, RepairRole} from '../../../core/types';
import {ChoiceToggle} from './ChoiceToggle';
import {EntryForm} from './EntryForm.tsx';
import {EntryList} from './EntryList.tsx';
import {PopUp} from '../../../core/components/PopUp';
import {tabButtonSx} from '../../../themes/styles.ts';

interface RepairsPanelProps {
    launches: DrumLaunches;
    pendingDrums: Record<DrumPosition, boolean>;
    repairs: Repair[];
    onSave: (repair: NewRepair) => Promise<string | null>;
    /** Never throws. Resolves to why the repair was not deleted, or null. */
    onDelete: (repairId: string) => Promise<string | null>;
}

type RoleChoice = RepairRole | 'neither';

const ROLE_CHOICES: [RoleChoice, string][] = [['worker', 'Worker'], ['supervisor', 'Supervisor'], ['neither', 'Neither']];

interface SignaturesProps {
    repair: Repair;
    onDelete: () => Promise<string | null>;
}

/** Who has signed a repair, and a way to delete it. */
const Signatures = ({repair: {worker, supervisor, can_delete}, onDelete}: SignaturesProps) => {
    const [isDeleting, setIsDeleting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleDelete = async () => {
        setError(null);
        setIsDeleting(true);
        setError(await onDelete());
        setIsDeleting(false);
    };

    return (
        <>
            <Typography variant="body2">Worker: {worker?.name ?? 'Not signed yet'}</Typography>
            <Typography variant="body2">Supervisor: {supervisor?.name ?? 'Not signed yet'}</Typography>
            {error && <Alert severity="error" onClose={() => setError(null)} sx={{mt: 1}}>{error}</Alert>}
            {can_delete && (
                <Button color="error" disabled={isDeleting} onClick={handleDelete} sx={{textTransform: 'none', px: 0, minWidth: 0}}>
                    {isDeleting ? 'Deleting...' : 'Delete'}
                </Button>
            )}
        </>
    );
};

export const RepairsPanel = ({launches, pendingDrums, repairs, onSave, onDelete}: RepairsPanelProps) => {
    const [isOpen, setIsOpen] = useState(false);
    // Never chosen for the operator, because worker and supervisor each count as a signature.
    const [role, setRole] = useState<RoleChoice | null>(null);

    const save = async (repair: NewRepair) => {
        const failure = await onSave(repair);
        if (failure === null) setRole(null);
        return failure;
    };

    return (
        <>
            <Button fullWidth aria-haspopup="dialog" onClick={() => setIsOpen(true)} sx={tabButtonSx}>
                Repairs
            </Button>

            <PopUp open={isOpen} onClose={() => setIsOpen(false)} title="Repairs">
                <EntryForm
                    launches={launches}
                    pendingDrums={pendingDrums}
                    placeholder="What was repaired?"
                    submitLabel="Add Repair"
                    extra={{signing_as: role === 'neither' ? null : role}}
                    isReady={role !== null}
                    onSave={save}
                >
                    <Typography variant="subtitle2">Your part in the repair</Typography>
                    <ChoiceToggle label="Your part in the repair" choices={ROLE_CHOICES} value={role} onChange={setRole}/>
                    {role !== null && role !== 'neither' && (
                        <Typography variant="subtitle2">Adding it signs it as the {role}.</Typography>
                    )}
                </EntryForm>
                <EntryList title="Today's repairs" launches={launches} entries={repairs}>
                    {repair => <Signatures repair={repair} onDelete={() => onDelete(repair.id)}/>}
                </EntryList>
            </PopUp>
        </>
    );
};

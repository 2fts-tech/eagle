import {useState} from 'react';
import {Button, Typography} from '@mui/material';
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
}

type RoleChoice = RepairRole | 'neither';

const ROLE_CHOICES: [RoleChoice, string][] = [['worker', 'Worker'], ['supervisor', 'Supervisor'], ['neither', 'Neither']];

export const RepairsPanel = ({launches, pendingDrums, repairs, onSave}: RepairsPanelProps) => {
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
                    {({worker, supervisor}) => (
                        <>
                            <Typography variant="body2">Worker: {worker?.name ?? 'Not signed yet'}</Typography>
                            <Typography variant="body2">Supervisor: {supervisor?.name ?? 'Not signed yet'}</Typography>
                        </>
                    )}
                </EntryList>
            </PopUp>
        </>
    );
};

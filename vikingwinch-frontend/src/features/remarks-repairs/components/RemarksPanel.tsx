import {useState} from 'react';
import {Button} from '@mui/material';
import type {DrumLaunches, DrumPosition, NewRemark, Remark} from '../../../core/types';
import {EntryForm} from './EntryForm.tsx';
import {EntryList} from './EntryList.tsx';
import {PopUp} from '../../../core/components/PopUp';
import {tabButtonSx} from '../../../themes/styles.ts';

interface RemarksPanelProps {
    launches: DrumLaunches;
    pendingDrums: Record<DrumPosition, boolean>;
    remarks: Remark[];
    onSave: (remark: NewRemark) => Promise<string | null>;
}

const refuseRepair = (text: string) =>
    text.toLowerCase().startsWith('repair') ? 'Add this with the Repairs button instead.' : null;

export const RemarksPanel = ({launches, pendingDrums, remarks, onSave}: RemarksPanelProps) => {
    const [isOpen, setIsOpen] = useState(false);
    // Undoing a launch deletes its remarks, but the day is not loaded again.
    const launchIds = new Set<string | null>([null, ...[...launches.left, ...launches.right].map(({id}) => id)]);

    return (
        <>
            <Button fullWidth aria-haspopup="dialog" onClick={() => setIsOpen(true)} sx={tabButtonSx}>
                Remarks
            </Button>

            <PopUp open={isOpen} onClose={() => setIsOpen(false)} title="Remarks">
                <EntryForm
                    launches={launches}
                    pendingDrums={pendingDrums}
                    placeholder="Enter remarks..."
                    submitLabel="Submit Remark"
                    extra={{}}
                    refuse={refuseRepair}
                    onSave={onSave}
                />
                <EntryList
                    title="Today's remarks"
                    launches={launches}
                    entries={remarks.filter(({launch_id}) => launchIds.has(launch_id))}
                />
            </PopUp>
        </>
    );
};

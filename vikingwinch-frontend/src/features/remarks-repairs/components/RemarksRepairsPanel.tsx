import React, {useState} from 'react';
import {Button} from '@mui/material';
import type {DrumLaunches, DrumPosition, NewRemark, Remark} from '../../../core/types';
import {RemarksList} from './RemarksList.tsx';
import {RemarksPanel} from './RemarksPanel.tsx';
import {PopUp} from '../../../core/components/PopUp';
import {tabButtonSx} from '../../../themes/styles.ts';

type RemarksRepairsPanelProps = {
    launches: DrumLaunches;
    pendingDrums: Record<DrumPosition, boolean>;
    remarks: Remark[];
    onSave: (remark: NewRemark) => Promise<string | null>;
};

export const RemarksRepairsPanel: React.FC<RemarksRepairsPanelProps> = ({ launches, pendingDrums, remarks, onSave }) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <>
            <Button fullWidth aria-haspopup="dialog" onClick={() => setIsOpen(true)} sx={tabButtonSx}>
                Remarks
            </Button>

            <PopUp open={isOpen} onClose={() => setIsOpen(false)} title="Remarks">
                <RemarksPanel launches={launches} pendingDrums={pendingDrums} onSave={onSave}/>
                <RemarksList launches={launches} remarks={remarks}/>
            </PopUp>
        </>
    );
};

export default RemarksRepairsPanel;

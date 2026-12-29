import React, {useState} from 'react';
import {Button} from '@mui/material';
import type {DrumLaunches, Remark} from '../../../core/types';
import {RemarksList} from './RemarksList.tsx';
import {RemarksPanel} from './RemarksPanel.tsx';
import {PopUp} from '../../../core/components/PopUp';
import {tabButtonSx} from '../../../themes/styles.ts';

type RemarksRepairsPanelProps = {
    winchId: number;
    launches: DrumLaunches;
    remarks: Remark[];
    onAdded: (remark: Remark) => void;
    onRefused: () => Promise<void>;
};

export const RemarksRepairsPanel: React.FC<RemarksRepairsPanelProps> = ({ winchId, launches, remarks, onAdded, onRefused }) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <>
            <Button fullWidth aria-haspopup="dialog" onClick={() => setIsOpen(true)} sx={tabButtonSx}>
                Remarks
            </Button>

            <PopUp open={isOpen} onClose={() => setIsOpen(false)} title="Remarks">
                <RemarksPanel winchId={winchId} launches={launches} onAdded={onAdded} onRefused={onRefused}/>
                <RemarksList launches={launches} remarks={remarks}/>
            </PopUp>
        </>
    );
};

export default RemarksRepairsPanel;

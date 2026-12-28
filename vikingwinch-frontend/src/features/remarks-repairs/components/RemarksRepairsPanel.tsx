import React, {useState} from 'react';
import {Button} from '@mui/material';
import type {DrumLaunchStatus} from '../types';
import {RemarksPanel} from './RemarksPanel.tsx';
import {PopUp} from '../../../core/components/PopUp';
import {tabButtonSx} from '../../../themes/styles.ts';

type RemarksRepairsPanelProps = {
    winchId: number;
    onRefused: () => Promise<void>;
    derived: DrumLaunchStatus;
};

export const RemarksRepairsPanel: React.FC<RemarksRepairsPanelProps> = ({ winchId, onRefused, derived }) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <>
            <Button fullWidth aria-haspopup="dialog" onClick={() => setIsOpen(true)} sx={tabButtonSx}>
                Remarks
            </Button>

            <PopUp open={isOpen} onClose={() => setIsOpen(false)} title="Remarks">
                <RemarksPanel winchId={winchId} onRefused={onRefused} derived={derived}/>
            </PopUp>
        </>
    );
};

export default RemarksRepairsPanel;

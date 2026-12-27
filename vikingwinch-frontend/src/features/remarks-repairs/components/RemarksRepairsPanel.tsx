import React, {useState} from 'react';
import {Box, Button} from '@mui/material';
import type {DrumLaunchStatus} from '../types';
import {RemarksPanel} from './RemarksPanel.tsx';
import {elevatedPanel, getTabButtonStyles} from '../../../themes/styles.ts';
import type {SxProps, Theme} from '@mui/material/styles';

type RemarksRepairsPanelProps = {
    winchId: number;
    onRefused: () => Promise<void>;
    derived: DrumLaunchStatus;
};

export const RemarksRepairsPanel: React.FC<RemarksRepairsPanelProps> = ({ winchId, onRefused, derived }) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <Box sx={{width: '100%', p: 0}}>
            <Button
                fullWidth
                onClick={() => setIsOpen(open => !open)}
                sx={getTabButtonStyles(isOpen)}
            >
                Remarks
            </Button>

            <Box sx={[elevatedPanel, {display: isOpen ? 'block' : 'none'}] as SxProps<Theme>}>
                <RemarksPanel winchId={winchId} onRefused={onRefused} derived={derived}/>
            </Box>
        </Box>
    );
};

export default RemarksRepairsPanel;

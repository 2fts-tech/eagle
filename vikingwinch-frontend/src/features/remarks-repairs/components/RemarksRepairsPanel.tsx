import React, {useState} from 'react';
import {Box, Button, Stack} from '@mui/material';
import type {Person} from '../../../core/types';
import type {DrumLaunchStatus, PanelType} from '../types';
import {RemarksPanel} from './RemarksPanel.tsx';
import {RepairsPanel} from './RepairsPanel.tsx';
import {elevatedPanel, getTabButtonStyles} from '../../../themes/styles.ts';
import type {SxProps, Theme} from '@mui/material/styles';

type RemarksRepairsPanelProps = {
    winchId: number;
    onRefused: () => Promise<void>;
    derived: DrumLaunchStatus;
    crew: Person[];
};

export const RemarksRepairsPanel: React.FC<RemarksRepairsPanelProps> = ({ winchId, onRefused, derived, crew }) => {
    const [activePanel, setActivePanel] = useState<PanelType>(null);

    const handleToggle = (panel: PanelType) => {
        setActivePanel((prev) => (prev === panel ? null : panel));
    };

    return (
        <Box sx={{width: '100%', p: 0}}>
            <Stack direction="row" spacing={1}>
                <Button
                    fullWidth
                    onClick={() => handleToggle('remarks')}
                    sx={getTabButtonStyles(activePanel === 'remarks')}
                >
                    Remarks
                </Button>
                <Button
                    fullWidth
                    onClick={() => handleToggle('repairs')}
                    sx={getTabButtonStyles(activePanel === 'repairs')}
                >
                    Repairs
                </Button>
            </Stack>

            <Box
                sx={[
                    elevatedPanel,
                    {
                        display: activePanel ? 'block' : 'none',
                    },
                ] as SxProps<Theme>}
            >
                <Box sx={{display: activePanel === 'remarks' ? 'block' : 'none'}}>
                    <RemarksPanel winchId={winchId} onRefused={onRefused} derived={derived}/>
                </Box>
                <Box sx={{display: activePanel === 'repairs' ? 'block' : 'none'}}>
                    <RepairsPanel winchId={winchId} onRefused={onRefused} derived={derived} crew={crew}/>
                </Box>
            </Box>
        </Box>
    );
};

export default RemarksRepairsPanel;

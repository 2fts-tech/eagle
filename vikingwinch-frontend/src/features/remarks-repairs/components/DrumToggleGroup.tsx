import React from 'react';
import {Box, ToggleButton, ToggleButtonGroup} from '@mui/material';
import type {DrumPosition} from '../../../core/types';
import {getSlidingPillBackgroundSx, slidingPillSx, toggleContainerSx} from '../../../themes/styles';

export type DrumChoice = DrumPosition | 'none';

const CHOICES: [DrumChoice, string][] = [['left', 'Left drum'], ['right', 'Right drum'], ['none', 'No launch']];

interface DrumToggleGroupProps {
    value: DrumChoice;
    onChange: (value: DrumChoice) => void;
}

export const DrumToggleGroup: React.FC<DrumToggleGroupProps> = ({ value, onChange }) => (
    <Box sx={toggleContainerSx}>
        <Box sx={getSlidingPillBackgroundSx(CHOICES.findIndex(([choice]) => choice === value), CHOICES.length)}/>
        <ToggleButtonGroup
            value={value}
            exclusive
            fullWidth
            onChange={(_, next) => next && onChange(next)}
            sx={slidingPillSx}
        >
            {CHOICES.map(([choice, label]) => (
                // Three only fit across a narrow phone without the usual space at their sides.
                <ToggleButton key={choice} value={choice} sx={{px: 0}}>{label}</ToggleButton>
            ))}
        </ToggleButtonGroup>
    </Box>
);

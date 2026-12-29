import {Box, ToggleButton, ToggleButtonGroup} from '@mui/material';
import {getSlidingPillBackgroundSx, slidingPillSx, toggleContainerSx} from '../../../themes/styles';

interface ChoiceToggleProps<T extends string> {
    label: string;
    choices: [T, string][];
    /** Null until something is chosen. */
    value: T | null;
    onChange: (value: T) => void;
}

export const ChoiceToggle = <T extends string>({label, choices, value, onChange}: ChoiceToggleProps<T>) => (
    <Box sx={toggleContainerSx}>
        {value !== null && (
            <Box sx={getSlidingPillBackgroundSx(choices.findIndex(([choice]) => choice === value), choices.length)}/>
        )}
        <ToggleButtonGroup
            aria-label={label}
            value={value}
            exclusive
            fullWidth
            onChange={(_, next) => next && onChange(next)}
            sx={slidingPillSx}
        >
            {choices.map(([choice, text]) => (
                // Three only fit across a narrow phone without the usual space at their sides.
                <ToggleButton key={choice} value={choice} sx={{px: 0}}>{text}</ToggleButton>
            ))}
        </ToggleButtonGroup>
    </Box>
);

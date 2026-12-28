import {IconButton} from '@mui/material';
import {type SxProps, type Theme, useColorScheme} from '@mui/material/styles';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';

export const ThemeToggle = ({sx}: { sx?: SxProps<Theme> }) => {
    const {mode, setMode} = useColorScheme();
    const next = mode === 'light' ? 'dark' : 'light';

    return (
        <IconButton aria-label={`Switch to ${next} mode`} onClick={() => setMode(next)} sx={[{color: 'text.primary'}, sx ?? {}] as SxProps<Theme>}>
            {next === 'light' ? <LightModeIcon/> : <DarkModeIcon/>}
        </IconButton>
    );
};

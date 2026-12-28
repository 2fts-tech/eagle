import {Box, Button, Typography} from '@mui/material';
import {glassPanelSx, skylogCardStyle, skylogTotalCardStyle} from '../../../themes/styles.ts';
import type {SxProps, Theme} from "@mui/material/styles";

// Both drum totals have to fit on one line on a phone.
const valueSx: SxProps<Theme> = {fontSize: {xs: '22px', sm: '32px'}, whiteSpace: 'nowrap'};

interface SkylogValuesProps {
    winchId: number | null;
    squadron: string;
    /** Every launch the drum has done, not only today's. */
    leftTotal: number;
    rightTotal: number;
    finishHours: number | null;
    onExportLog: () => Promise<void>;
}

export const SkylogValues = ({ winchId, squadron, leftTotal, rightTotal, finishHours, onExportLog }: SkylogValuesProps) => {
    return (
        <Box sx={[glassPanelSx, {maxWidth: 540, gap: 3}] as SxProps<Theme>}>
            <Box sx={{ textAlign: 'center', width: '100%', mt: 1 }}>
                <Typography variant="h3" sx={{mb: 1}}>
                    Skylog Values
                </Typography>

                <Typography variant="subtitle2" sx={{mb: 1}}>
                    {`Winch ${winchId} — ${squadron}`}
                </Typography>
            </Box>

            <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Box sx={skylogCardStyle}>
                    <Typography variant="subtitle1">
                        Total Engine Hours
                    </Typography>
                    <Typography variant="h6" sx={valueSx}>
                        {finishHours ?? ''}
                    </Typography>
                </Box>

                <Box sx={skylogTotalCardStyle}>
                    <Typography variant="subtitle1" sx={{color: 'primary.light'}}>
                        Total Launches
                    </Typography>
                    <Typography variant="h6" sx={valueSx}>
                        {leftTotal + rightTotal}
                    </Typography>
                </Box>

                <Box sx={skylogCardStyle}>
                    <Typography variant="subtitle1">
                        Left / Right
                    </Typography>
                    <Typography variant="h6" sx={valueSx}>
                        {leftTotal} / {rightTotal}
                    </Typography>
                </Box>

                <Button variant="contained" onClick={onExportLog}>
                    Download Logs
                </Button>
            </Box>
        </Box>
    );
};

export default SkylogValues;

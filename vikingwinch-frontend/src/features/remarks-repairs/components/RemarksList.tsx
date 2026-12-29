import {List, ListItem, Typography} from '@mui/material';
import type {DrumLaunches, Launch, Remark} from '../../../core/types';
import {ukTime} from '../../../core/ukTime';

interface RemarksListProps {
    launches: DrumLaunches;
    remarks: Remark[];
}

const describe = (drum: string) => (launch: Launch): [string, string] =>
    [launch.id, `${drum} drum, ${launch.is_burn ? 'burn' : `launch ${launch.number}`}`];

/** The day's remarks, newest first. */
export const RemarksList = ({launches, remarks}: RemarksListProps) => {
    const labels = new Map<string | null, string>([
        [null, 'No launch'],
        ...launches.left.map(describe('Left')),
        ...launches.right.map(describe('Right')),
    ]);
    // Undoing a launch deletes its remarks, but the day is not loaded again.
    const shown = remarks.filter(remark => labels.has(remark.launch_id)).toReversed();
    if (shown.length === 0) return null;

    return (
        <>
            <Typography id="todays-remarks" variant="subtitle1" sx={{mt: 3, textAlign: 'left'}}>Today's remarks</Typography>
            <List disablePadding aria-labelledby="todays-remarks">
                {shown.map(({id, text, launch_id, added_at}) => (
                    <ListItem key={id} disableGutters divider sx={{display: 'block'}}>
                        <Typography variant="body2" sx={{color: 'text.secondary'}}>
                            {labels.get(launch_id)} · {ukTime.format(new Date(added_at))}
                        </Typography>
                        <Typography sx={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{text}</Typography>
                    </ListItem>
                ))}
            </List>
        </>
    );
};

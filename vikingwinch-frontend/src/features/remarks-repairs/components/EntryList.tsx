import {type ReactNode, useId} from 'react';
import {List, ListItem, Typography} from '@mui/material';
import type {DrumLaunches, Launch, Remark} from '../../../core/types';
import {ukTime} from '../../../core/ukTime';

interface EntryListProps<Entry extends Remark> {
    title: string;
    launches: DrumLaunches;
    /** In the order they were added. */
    entries: Entry[];
    /** What goes under each one's text. */
    children?: (entry: Entry) => ReactNode;
}

const describe = (drum: string) => (launch: Launch): [string, string] =>
    [launch.id, `${drum} drum, ${launch.is_burn ? 'burn' : `launch ${launch.number}`}`];

/** The day's remarks or repairs, newest first. */
export const EntryList = <Entry extends Remark>({title, launches, entries, children}: EntryListProps<Entry>) => {
    const titleId = useId();
    const labels = new Map<string | null, string>([
        ...launches.left.map(describe('Left')),
        ...launches.right.map(describe('Right')),
    ]);
    if (entries.length === 0) return null;

    return (
        <>
            <Typography id={titleId} variant="subtitle1" sx={{mt: 3, textAlign: 'left'}}>{title}</Typography>
            <List disablePadding aria-labelledby={titleId}>
                {entries.toReversed().map(entry => (
                    <ListItem key={entry.id} disableGutters divider sx={{display: 'block'}}>
                        <Typography variant="body2" sx={{color: 'text.secondary'}}>
                            {labels.get(entry.launch_id) ?? 'No launch'} · {ukTime.format(new Date(entry.added_at))}
                        </Typography>
                        <Typography sx={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{entry.text}</Typography>
                        {children?.(entry)}
                    </ListItem>
                ))}
            </List>
        </>
    );
};

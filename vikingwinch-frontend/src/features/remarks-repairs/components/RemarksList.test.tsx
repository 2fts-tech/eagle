import {render, screen, within} from '@testing-library/react';
import {expect, it} from 'vitest';
import {RemarksList} from './RemarksList.tsx';
import type {DrumLaunches} from '../../../core/types';
import {makeLaunch, makeRemark} from '../../../test/today';

const LAUNCHES: DrumLaunches = {
    left: [makeLaunch('a', {number: 3157}), makeLaunch('b', {number: null, is_burn: true})],
    right: [makeLaunch('c', {number: 3143})],
};

it('shows the newest remark first, with its launch and the time in the UK', () => {
    render(<RemarksList launches={LAUNCHES} remarks={[
        makeRemark('1', {text: 'Late release', launch_id: 'a', added_at: '2026-09-16T08:05:00Z'}),
        makeRemark('2', {text: 'Smoky', launch_id: 'b', added_at: '2026-09-16T09:10:00Z'}),
        makeRemark('3', {text: 'Windy', launch_id: null, added_at: '2026-09-16T10:15:00Z'}),
        makeRemark('4', {text: 'Slow', launch_id: 'c', added_at: '2026-09-16T11:20:00Z'}),
    ]}/>);

    const list = screen.getByRole('list', {name: "Today's remarks"});
    expect(within(list).getAllByRole('listitem').map(item => item.textContent)).toEqual([
        'Right drum, launch 3143 · 12:20Slow',
        'No launch · 11:15Windy',
        'Left drum, burn · 10:10Smoky',
        'Left drum, launch 3157 · 09:05Late release',
    ]);
});

it('leaves out a remark whose launch has been undone', () => {
    render(<RemarksList launches={LAUNCHES} remarks={[
        makeRemark('1', {text: 'Undone', launch_id: 'gone'}), makeRemark('2', {text: 'Windy'}),
    ]}/>);

    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText('Undone')).not.toBeInTheDocument();
});

it.each([[[]], [[makeRemark('1', {launch_id: 'gone'})]]])('shows nothing when there are none', (remarks) => {
    const {container} = render(<RemarksList launches={LAUNCHES} remarks={remarks}/>);

    expect(container).toBeEmptyDOMElement();
});

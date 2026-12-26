import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {WinchTab} from './WinchTab.tsx';
import {getToday, postDayLogToDb} from '../features/day-ops/api/dayOpsClient.ts';
import {postLaunchCorrections, postLaunchToDb} from '../features/launch-ops/api/launchClient.ts';
import {exportLog} from '../app/utils/exportLog.ts';
import type {DayLogResponse} from '../features/day-ops/types';
import type {Stage, Today} from '../core/types';
import {deferred} from '../test/deferred';
import {BLOGGS, JONES, makeLaunch, makeToday} from '../test/today';

vi.mock('../features/day-ops/api/dayOpsClient.ts', () => ({getToday: vi.fn(), postDayLogToDb: vi.fn()}));
vi.mock('../features/launch-ops/api/launchClient.ts', () => ({
    postLaunchToDb: vi.fn(),
    postLaunchCorrections: vi.fn(),
    removeLaunchFromDb: vi.fn(),
}));
vi.mock('../app/utils/exportLog.ts', () => ({exportLog: vi.fn()}));

const SCREENS: Record<Stage, string> = {
    inspection: 'Enter the current drum totals.',
    sign_on: 'This winch has already been inspected today.',
    launch: 'Launch Panel',
    finished: 'Skylog Values',
};

const openTab = async (today?: Today) => {
    if (today) vi.mocked(getToday).mockResolvedValue(today);
    render(<WinchTab squadronId="123 VGS" operatorSn="OP1" winchId={1}/>);
    await act(async () => {});
};
const press = async (name: string | RegExp) => {
    await act(async () => { fireEvent.click(screen.getByRole('button', {name, hidden: true})); });
};
const expectScreen = (stage: Stage) => {
    for (const [name, text] of Object.entries(SCREENS)) {
        if (name === stage) expect(screen.getByText(text)).toBeInTheDocument();
        else expect(screen.queryByText(text)).not.toBeInTheDocument();
    }
};

describe('WinchTab', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(postDayLogToDb).mockResolvedValue({} as DayLogResponse);
        vi.mocked(postLaunchCorrections).mockResolvedValue([]);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each(Object.keys(SCREENS) as Stage[])('shows the screen for the %s stage', async (stage) => {
        await openTab(makeToday({stage}));

        expectScreen(stage);
        expect(getToday).toHaveBeenCalledExactlyOnceWith(1);
    });

    it('shows no form until the day has loaded', async () => {
        const reply = deferred<Today>();
        vi.mocked(getToday).mockReturnValue(reply.promise);
        await openTab();

        expect(screen.queryByRole('button')).not.toBeInTheDocument();

        await act(async () => reply.resolve(makeToday()));
        expectScreen('launch');
    });

    it('says why a load failed and offers to try again, instead of asking for an inspection', async () => {
        vi.mocked(getToday).mockRejectedValueOnce(new Error('Winch not found'));
        await openTab();
        expect(screen.getByText('Winch not found')).toBeInTheDocument();
        expect(screen.queryByText(SCREENS.inspection)).not.toBeInTheDocument();

        vi.mocked(getToday).mockResolvedValue(makeToday());
        await press('Try again');

        expectScreen('launch');
        expect(screen.queryByText('Winch not found')).not.toBeInTheDocument();
    });

    it('leaves the screen alone when a reload fails', async () => {
        await openTab(makeToday({cable_check_signed: false, launches: {left: [makeLaunch('1')], right: []}}));
        vi.mocked(getToday).mockRejectedValue(new Error('offline'));

        await press('Sign Cable Check');

        expect(getToday).toHaveBeenCalledTimes(2);
        expectScreen('launch');
        expect(screen.queryByRole('button', {name: 'Try again'})).not.toBeInTheDocument();
    });

    it('sends the drum corrections before it loads the next screen', async () => {
        const corrected = deferred<[]>();
        vi.mocked(postLaunchCorrections).mockReturnValue(corrected.promise);
        await openTab(makeToday({stage: 'inspection', brought_forward: {left: 15, right: 8, hours: 49.5}}));
        await press('Retrieve data from cloud');
        fireEvent.change(screen.getByPlaceholderText('e.g. 12'), {target: {value: '20'}});
        vi.mocked(getToday).mockResolvedValue(makeToday({stage: 'sign_on'}));

        await press('Sign DI');

        expect(postDayLogToDb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({type: 'di', hours: 49.5}));
        expect(postLaunchCorrections).toHaveBeenCalledExactlyOnceWith({
            winch_id: 1, squadron_id: '123 VGS', operator_sn: 'OP1', left: 20, right: null,
        });
        expect(getToday).toHaveBeenCalledOnce();

        await act(async () => corrected.resolve([]));
        expectScreen('sign_on');
    });

    it('names whoever is signed on, and moves to the launch screen after signing on', async () => {
        await openTab(makeToday({stage: 'sign_on', signed_on: {operator: BLOGGS, trainee: null}}));
        expect(screen.getByText('Current operator: Charlie Bloggs')).toBeInTheDocument();
        vi.mocked(getToday).mockResolvedValue(makeToday());

        await press(/Walkaround complete/);

        expect(postDayLogToDb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({type: 'sign_on', trainee: null}));
        expectScreen('launch');
    });

    it('asks for the cable check until it is signed', async () => {
        await openTab(makeToday({cable_check_signed: false}));
        expect(screen.queryByRole('button', {name: /Left Drum/})).not.toBeInTheDocument();
        vi.mocked(getToday).mockResolvedValue(makeToday());

        await press('Sign Cable Check');

        expect(postDayLogToDb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({type: 'cable_check'}));
        expect(screen.getByRole('button', {name: /Left Drum/})).toBeInTheDocument();
    });

    it('shows the launches on each drum, and does not count burns', async () => {
        await openTab(makeToday({
            launches: {left: [makeLaunch('1'), makeLaunch('2'), makeLaunch('3', {number: null, is_burn: true})], right: [makeLaunch('4')]},
        }));

        expect(screen.getByRole('button', {name: /Left Drum/})).toHaveTextContent('2 launches');
        expect(screen.getByRole('button', {name: /Right Drum/})).toHaveTextContent('1 launches');
    });

    it('checks the finish hours against the inspection, then shows the finished day', async () => {
        await openTab(makeToday({inspection_hours: 50}));
        const hours = screen.getByPlaceholderText('e.g. 126.2');
        fireEvent.change(hours, {target: {value: '50'}});
        expect(screen.getByText('Must be greater than DI hours 50')).toBeInTheDocument();
        fireEvent.change(hours, {target: {value: '56.5'}});
        vi.mocked(getToday).mockResolvedValue(makeToday({
            stage: 'finished', finish_hours: 56.5, launches: {left: [makeLaunch('1')], right: []},
        }));

        await act(async () => { fireEvent.click(screen.getAllByRole('button', {name: 'Finish Day', hidden: true})[1]); });

        expectScreen('finished');
        expect(screen.getByText('56.5')).toBeInTheDocument();
        expect(screen.getByText('Left Drum Total').nextSibling).toHaveTextContent('1');
    });

    it('exports the day on the screen, even when the phone has reached the next one', async () => {
        vi.useFakeTimers({now: new Date('2026-09-17T09:00:00Z'), toFake: ['Date']});
        await openTab(makeToday({stage: 'finished', day: '2026-09-16'}));

        await press('Download Logs');

        expect(exportLog).toHaveBeenCalledExactlyOnceWith(1, '2026-09-16');
    });

    it('keeps the trainee driving when the day reloads', async () => {
        const day = makeToday({cable_check_signed: false, signed_on: {operator: JONES, trainee: BLOGGS}});
        await openTab(day);
        await press('Charlie Bloggs');
        vi.mocked(getToday).mockResolvedValue({...day, cable_check_signed: true, signed_on: {operator: JONES, trainee: {...BLOGGS}}});
        await press('Sign Cable Check');

        vi.mocked(postLaunchToDb).mockReturnValue(new Promise(() => {}));
        await press(/Left Drum/);

        expect(postLaunchToDb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({operator_sn: 'OP2'}));
    });

    it('changes the trainee, and shows the service number of one who has left', async () => {
        await openTab(makeToday({signed_on: {operator: JONES, trainee: {service_no: 'GONE', name: 'GONE'}}}));
        await press('Change trainee (GONE)');
        fireEvent.mouseDown(screen.getAllByRole('combobox', {hidden: true}).at(-1)!);
        const options = within(screen.getByRole('listbox'));
        expect(options.queryByText('Geronimo Jones')).not.toBeInTheDocument();
        fireEvent.click(options.getByText('Charlie Bloggs'));
        vi.mocked(getToday).mockResolvedValue(makeToday({signed_on: {operator: JONES, trainee: BLOGGS}}));

        await press('Confirm');

        expect(postDayLogToDb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({type: 'sign_on', trainee: 'OP2'}));
        expect(screen.getByRole('button', {name: 'Change trainee (Charlie Bloggs)', hidden: true})).toBeInTheDocument();
    });

    it('lets the operator carry out a repair', async () => {
        await openTab(makeToday());

        fireEvent.mouseDown(screen.getAllByRole('combobox', {hidden: true})[0]);

        expect(within(screen.getByRole('listbox')).getByText('Geronimo Jones')).toBeInTheDocument();
    });
});

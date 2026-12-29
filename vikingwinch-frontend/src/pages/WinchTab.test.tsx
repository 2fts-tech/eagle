import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {WinchTab} from './WinchTab.tsx';
import {getToday, postCableCheck, postFinish, postInspection, postSignOn} from '../features/day-ops/api/dayOpsClient.ts';
import {postLaunchToDb, removeLaunchFromDb} from '../features/launch-ops/api/launchClient.ts';
import {postRemark} from '../features/remarks-repairs/api/remarksClient.ts';
import {deleteRepair, postRepair} from '../features/remarks-repairs/api/repairsClient.ts';
import {exportLog} from '../app/utils/exportLog.ts';
import {getInitials} from '../core/http/peopleClient.ts';
import {ApiError} from '../core/http/fetchClient.ts';
import type {Launch, Stage, Today} from '../core/types';
import {deferred} from '../test/deferred';
import {BLOGGS, JONES, makeLaunch, makeRemark, makeRepair, makeToday} from '../test/today';

vi.mock('../features/day-ops/api/dayOpsClient.ts');
vi.mock('../features/launch-ops/api/launchClient.ts', () => ({
    postLaunchToDb: vi.fn(),
    removeLaunchFromDb: vi.fn(),
}));
vi.mock('../features/remarks-repairs/api/remarksClient.ts');
vi.mock('../features/remarks-repairs/api/repairsClient.ts');
vi.mock('../core/http/peopleClient.ts');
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
/** Only what the user can reach, which is the pop-up alone while one is open. */
const pressReachable = async (name: string) => {
    await act(async () => { fireEvent.click(screen.getByRole('button', {name})); });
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

    it('signs the inspection with one request, and shows the next screen from its reply', async () => {
        await openTab(makeToday({stage: 'inspection', brought_forward: {left: 15, right: 8, hours: 49.5}}));
        await press('Retrieve data from cloud');
        fireEvent.change(screen.getByPlaceholderText('e.g. 12'), {target: {value: '20'}});
        vi.mocked(postInspection).mockResolvedValue(makeToday({stage: 'sign_on'}));

        await press('Sign DI');

        expect(postInspection).toHaveBeenCalledExactlyOnceWith(1, {left: 20, right: 8, hours: 49.5});
        expectScreen('sign_on');
        expect(getToday).toHaveBeenCalledOnce();
    });

    it('shows why a step was refused on the screen the day has really reached', async () => {
        await openTab(makeToday({stage: 'inspection'}));
        await press('Retrieve data from cloud');
        vi.mocked(postInspection).mockRejectedValue(new ApiError(409, 'The inspection has already been signed today.'));
        vi.mocked(getToday).mockResolvedValue(makeToday({stage: 'sign_on'}));

        await press('Sign DI');

        expectScreen('sign_on');
        expect(screen.getByRole('alert')).toHaveTextContent('The inspection has already been signed today.');

        await press('Close');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('keeps what was typed when the server cannot be reached', async () => {
        await openTab(makeToday({stage: 'inspection'}));
        await press('Retrieve data from cloud');
        vi.mocked(postInspection).mockRejectedValue(new TypeError('Failed to fetch'));

        await press('Sign DI');

        expect(screen.getByRole('alert')).toHaveTextContent('The server could not be reached, so this may not have been saved.');
        expect(screen.getByPlaceholderText('e.g. 12')).toHaveValue(15);
        expect(screen.getByRole('button', {name: 'Sign DI'})).toBeEnabled();
        expect(getToday).toHaveBeenCalledOnce();
    });

    it.each([
        ['Sign DI', 'Signing...', makeToday({stage: 'inspection'}), 'Retrieve data from cloud', postInspection],
        ['Sign Cable Check', 'Signing...', makeToday({cable_check_signed: false}), null, postCableCheck],
    ] as const)('disables %s while it is being sent', async (button, sending, today, first, post) => {
        await openTab(today);
        if (first) await press(first);
        vi.mocked(post).mockReturnValue(new Promise(() => {}));

        await press(button);

        expect(screen.getByRole('button', {name: sending, hidden: true})).toBeDisabled();
    });

    it('leaves the screen alone when a reload fails', async () => {
        await openTab(makeToday({cable_check_signed: false}));
        vi.mocked(postCableCheck).mockRejectedValue(new ApiError(503, 'Database temporarily unavailable; retry shortly.'));
        vi.mocked(getToday).mockRejectedValue(new Error('offline'));

        await press('Sign Cable Check');

        expect(getToday).toHaveBeenCalledTimes(2);
        expectScreen('launch');
        expect(screen.queryByRole('button', {name: 'Try again'})).not.toBeInTheDocument();
    });

    it('names whoever is signed on, and moves to the launch screen after signing on', async () => {
        await openTab(makeToday({stage: 'sign_on', signed_on: {operator: BLOGGS, trainee_sn: null}}));
        expect(screen.getByText('Current operator: Charlie Bloggs')).toBeInTheDocument();
        vi.mocked(postSignOn).mockResolvedValue(makeToday());

        await press(/Walkaround complete/);

        expect(postSignOn).toHaveBeenCalledExactlyOnceWith(1, null);
        expectScreen('launch');
    });

    it('says why signing on with a trainee was refused, on the screen the day has really reached', async () => {
        await openTab(makeToday({stage: 'sign_on', signed_on: null}));
        vi.mocked(getInitials).mockResolvedValue('C.B.');
        fireEvent.change(screen.getByLabelText("Trainee's service number"), {target: {value: 'OP2'}});
        await press(/Walkaround complete/);
        vi.mocked(postSignOn).mockRejectedValue(new ApiError(409, 'The day has already been finished.'));
        vi.mocked(getToday).mockResolvedValue(makeToday({stage: 'finished'}));

        await press('Yes');

        expect(postSignOn).toHaveBeenCalledExactlyOnceWith(1, 'OP2');
        expect(screen.getByRole('alert')).toHaveTextContent('The day has already been finished.');
        expectScreen('finished');
    });

    it('asks for the cable check until it is signed', async () => {
        await openTab(makeToday({cable_check_signed: false}));
        expect(screen.queryByRole('button', {name: /Left Drum/})).not.toBeInTheDocument();
        vi.mocked(postCableCheck).mockResolvedValue(makeToday());

        await press('Sign Cable Check');

        expect(postCableCheck).toHaveBeenCalledExactlyOnceWith(1);
        expect(screen.getByRole('button', {name: /Left Drum/})).toBeInTheDocument();
    });

    it('shows the launches on each drum, and does not count burns', async () => {
        await openTab(makeToday({
            launches: {left: [makeLaunch('1'), makeLaunch('2'), makeLaunch('3', {number: null, is_burn: true})], right: [makeLaunch('4')]},
        }));

        expect(screen.getByRole('button', {name: /Left Drum/})).toHaveTextContent('2 launches');
        expect(screen.getByRole('button', {name: /Right Drum/})).toHaveTextContent('1 launches');
    });

    it('shows why a launch was refused, and the launches there really are', async () => {
        await openTab(makeToday());
        vi.mocked(postLaunchToDb).mockRejectedValue(new ApiError(403, 'Another operator has signed on to this winch'));
        vi.mocked(getToday).mockResolvedValue(makeToday({
            stage: 'sign_on', signed_on: {operator: BLOGGS, trainee_sn: null},
        }));

        await press(/Left Drum/);

        expect(screen.getByRole('alert')).toHaveTextContent('Another operator has signed on to this winch');
        expectScreen('sign_on');
    });

    it('asks for an inspection when a launch is refused after midnight', async () => {
        await openTab(makeToday());
        vi.mocked(postLaunchToDb).mockRejectedValue(
            new ApiError(400, 'A cable check must be signed before launches can be recorded.'),
        );
        vi.mocked(getToday).mockResolvedValue(makeToday({stage: 'inspection', day: '2026-09-17', signed_on: null}));

        await press(/Burn Right/);

        expect(screen.getByRole('alert')).toHaveTextContent('A cable check must be signed before launches can be recorded.');
        expectScreen('inspection');
    });

    it('shows what another phone recorded when an undo is refused', async () => {
        await openTab(makeToday({launches: {left: [makeLaunch('1')], right: []}}));
        vi.mocked(removeLaunchFromDb).mockRejectedValue(new ApiError(409, 'Only the latest launch can be undone.'));
        vi.mocked(getToday).mockResolvedValue(makeToday({launches: {left: [makeLaunch('1'), makeLaunch('2')], right: []}}));

        await press('− Undo Left');

        expect(removeLaunchFromDb).toHaveBeenCalledExactlyOnceWith(1, '1');
        expect(screen.getByRole('alert')).toHaveTextContent('Only the latest launch can be undone.');
        expect(screen.getByRole('button', {name: /Left Drum/})).toHaveTextContent('2 launches');
    });

    it('takes the lost connection message away when the launch is sent again', async () => {
        await openTab(makeToday());
        vi.mocked(postLaunchToDb).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(makeLaunch('9'));
        await press(/Left Drum/);
        expect(screen.getByRole('alert')).toBeInTheDocument();

        await press(/Left Drum/);

        expect(screen.getByRole('button', {name: /Left Drum/})).toHaveTextContent('1 launches');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('keeps a launch that was saved while the day was loading', async () => {
        await openTab(makeToday({launches: {left: [], right: [makeLaunch('1')]}}));
        const beforeTheLaunch = deferred<Today>();
        const right = [makeLaunch('1'), makeLaunch('2')];
        vi.mocked(getToday)
            .mockReturnValueOnce(beforeTheLaunch.promise)
            .mockResolvedValueOnce(makeToday({launches: {left: [makeLaunch('9')], right}}));
        vi.mocked(removeLaunchFromDb).mockRejectedValue(new ApiError(409, 'Only the latest launch can be undone.'));
        vi.mocked(postLaunchToDb).mockResolvedValue(makeLaunch('9'));
        await press('− Undo Right');
        await press(/Left Drum/);

        await act(async () => beforeTheLaunch.resolve(makeToday({launches: {left: [], right}})));

        expect(screen.getByRole('button', {name: /Left Drum/})).toHaveTextContent('1 launches');
        expect(screen.getByRole('button', {name: /Right Drum/})).toHaveTextContent('2 launches');
    });

    it('loads the day again when a remark is refused', async () => {
        await openTab(makeToday({launches: {left: [makeLaunch('1')], right: []}}));
        vi.mocked(postRemark).mockRejectedValue(new ApiError(404, 'Launch not found'));
        vi.mocked(getToday).mockResolvedValue(makeToday());
        await pressReachable('Remarks');
        fireEvent.change(screen.getByPlaceholderText('Enter remarks...'), {target: {value: 'PLF'}});

        await pressReachable('Submit Remark');

        expect(screen.getByRole('dialog')).toHaveTextContent('Launch not found');
        expect(screen.getByRole('button', {name: /Left Drum/, hidden: true})).toHaveTextContent('0 launches');
    });

    it.each([
        ['someone else has finished the day', new ApiError(409, 'The day has already been finished.'),
            'The day has already been finished.', 'finished'],
        ['the pop-up was closed before the connection failed', new TypeError('Failed to fetch'),
            'The server could not be reached, so this may not have been saved.', 'launch'],
    ] as const)('still says that a remark was not saved when %s', async (_name, error, message, stage) => {
        await openTab(makeToday({launches: {left: [makeLaunch('1')], right: []}}));
        const reply = deferred<never>();
        vi.mocked(postRemark).mockReturnValue(reply.promise);
        vi.mocked(getToday).mockResolvedValue(makeToday({stage}));
        await pressReachable('Remarks');
        fireEvent.change(screen.getByPlaceholderText('Enter remarks...'), {target: {value: 'PLF'}});
        await pressReachable('Submit Remark');
        await pressReachable('Close');

        await act(async () => reply.reject(error));

        expectScreen(stage);
        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message));
    });

    it('does not put a remark on the launch before one that is still being sent', async () => {
        // The right drum went last, so the left one is ready.
        const right = [makeLaunch('2', {launched_at: '2026-09-16T10:01:00Z'})];
        await openTab(makeToday({launches: {left: [makeLaunch('1')], right}}));
        const reply = deferred<Launch>();
        vi.mocked(postLaunchToDb).mockReturnValue(reply.promise);
        vi.mocked(postRemark).mockResolvedValue(makeRemark('a', {launch_id: '3'}));
        await press(/Left Drum/);
        await pressReachable('Remarks');
        fireEvent.change(screen.getByPlaceholderText('Enter remarks...'), {target: {value: 'PLF'}});
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeDisabled();

        await act(async () => reply.resolve(makeLaunch('3')));
        await pressReachable('Submit Remark');

        expect(postRemark).toHaveBeenCalledExactlyOnceWith(1, expect.objectContaining({launch_id: '3'}));
    });

    it('lists a saved remark without loading the day again, until its launch is undone', async () => {
        await openTab(makeToday({
            launches: {left: [makeLaunch('1')], right: []}, remarks: [makeRemark('a', {text: 'Windy'})],
        }));
        await pressReachable('Remarks');
        vi.mocked(postRemark).mockResolvedValue(makeRemark('b', {text: 'Late release', launch_id: '1'}));
        fireEvent.change(screen.getByPlaceholderText('Enter remarks...'), {target: {value: 'Late release'}});

        await pressReachable('Submit Remark');

        const listed = () => screen.getAllByRole('listitem', {hidden: true}).map(item => item.lastChild?.textContent);
        expect(listed()).toEqual(['Late release', 'Windy']);
        expect(getToday).toHaveBeenCalledOnce();

        await press('− Undo Left');

        expect(listed()).toEqual(['Windy']);
    });

    /** Opens the pop-up and fills in a repair that the operator only writes down. */
    const writeRepair = async (text: string) => {
        await pressReachable('Repairs');
        fireEvent.change(screen.getByPlaceholderText('What was repaired?'), {target: {value: text}});
        await pressReachable('Neither');
    };

    it('lists a saved repair without loading the day again, and keeps it when its launch is undone', async () => {
        await openTab(makeToday({
            launches: {left: [makeLaunch('1')], right: []},
            remarks: [makeRemark('m', {text: 'Late release', launch_id: '1'})],
            repairs: [makeRepair('a', {text: 'New shackle'})],
        }));
        vi.mocked(postRepair).mockResolvedValue(makeRepair('b', {text: 'New rope', launch_id: '1'}));
        await writeRepair('New rope');

        await pressReachable('Add Repair');

        const repairs = () => within(screen.getByRole('list', {name: "Today's repairs", hidden: true}))
            .getAllByRole('listitem', {hidden: true}).map(item => item.textContent);
        expect(postRepair).toHaveBeenCalledExactlyOnceWith(1, expect.objectContaining({text: 'New rope', launch_id: '1', signing_as: null}));
        expect(repairs()).toEqual([
            expect.stringMatching(/^Left drum, launch 1 .*New rope/), expect.stringMatching(/^No launch .*New shackle/),
        ]);

        await press('− Undo Left');

        expect(repairs()).toEqual([
            expect.stringMatching(/^No launch .*New rope/), expect.stringMatching(/^No launch .*New shackle/),
        ]);
        expect(screen.queryByText('Late release')).not.toBeInTheDocument();
        expect(getToday).toHaveBeenCalledOnce();
    });

    it('takes a deleted repair off the list without loading the day again', async () => {
        await openTab(makeToday({repairs: [makeRepair('a', {text: 'New rope'})]}));
        vi.mocked(deleteRepair).mockResolvedValue();
        await pressReachable('Repairs');

        await pressReachable('Delete');

        expect(deleteRepair).toHaveBeenCalledExactlyOnceWith(1, 'a');
        expect(screen.queryByText('New rope')).not.toBeInTheDocument();
        expect(getToday).toHaveBeenCalledOnce();
    });

    it('keeps a repair that someone else signed just before it was deleted, and says why', async () => {
        await openTab(makeToday({repairs: [makeRepair('a', {text: 'New rope'})]}));
        const message = 'Someone else has signed this repair, so it cannot be deleted.';
        vi.mocked(deleteRepair).mockRejectedValue(new ApiError(409, message));
        vi.mocked(getToday).mockResolvedValue(makeToday({repairs: [makeRepair('a', {text: 'New rope', supervisor: BLOGGS, can_delete: false})]}));
        await pressReachable('Repairs');

        await pressReachable('Delete');

        const repair = within(screen.getByRole('listitem'));
        expect(repair.getByRole('alert')).toHaveTextContent(message);
        expect(repair.getByText('Supervisor: Charlie Bloggs')).toBeInTheDocument();
        expect(repair.queryByRole('button', {name: 'Delete'})).not.toBeInTheDocument();
    });

    it('still says that a repair was not saved when the pop-up was closed before the connection failed', async () => {
        await openTab(makeToday({launches: {left: [makeLaunch('1')], right: []}}));
        const reply = deferred<never>();
        vi.mocked(postRepair).mockReturnValue(reply.promise);
        await writeRepair('New rope');
        await pressReachable('Add Repair');
        await pressReachable('Close');

        await act(async () => reply.reject(new TypeError('Failed to fetch')));

        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(
            'The server could not be reached, so this may not have been saved.',
        ));
    });

    it('checks the finish hours against the inspection, then shows the finished day', async () => {
        await openTab(makeToday({inspection_hours: 50}));
        await pressReachable('Finish Day');
        const hours = screen.getByPlaceholderText('e.g. 126.2');
        fireEvent.change(hours, {target: {value: '50'}});
        expect(screen.getByText('Must be greater than DI hours 50')).toBeInTheDocument();
        fireEvent.change(hours, {target: {value: '56.5'}});
        vi.mocked(postFinish).mockResolvedValue(makeToday({
            stage: 'finished',
            finish_hours: 56.5,
            launches: {left: [makeLaunch('16'), makeLaunch('burn', {number: null, is_burn: true})], right: []},
        }));

        await pressReachable('Finish Day');

        expect(postFinish).toHaveBeenCalledExactlyOnceWith(1, 56.5);
        expectScreen('finished');
        // The pop-up went with its panel, and must not leave the page unable to scroll.
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(document.body).not.toHaveStyle({overflow: 'hidden'});
        expect(screen.getByText('Total Engine Hours').nextSibling).toHaveTextContent('56.5');
        // 15 and 8 were brought forward. The burn does not count.
        expect(screen.getByText('Total Launches').nextSibling).toHaveTextContent('24');
        expect(screen.getByText('Left / Right').nextSibling).toHaveTextContent('16 / 8');
    });

    it('keeps the pop-up open and says why when the finish is refused', async () => {
        await openTab(makeToday({inspection_hours: 50}));
        await pressReachable('Finish Day');
        fireEvent.change(screen.getByPlaceholderText('e.g. 126.2'), {target: {value: '56.5'}});
        vi.mocked(postFinish).mockRejectedValue(new ApiError(403, 'Another operator has signed on to this winch'));
        // A refusal loads the day again, which can take a while on a weak signal.
        vi.mocked(getToday).mockReturnValue(new Promise(() => {}));

        await pressReachable('Finish Day');

        // The message has to be in the pop-up: the page behind it is dimmed, and screen readers skip it.
        expect(screen.getByRole('alert')).toHaveTextContent('Another operator has signed on to this winch');
        expect(screen.getByRole('dialog')).toBeVisible();
        expect(screen.getByPlaceholderText('e.g. 126.2')).toHaveValue(56.5);
    });

    it('exports the day on the screen, even when the phone has reached the next one', async () => {
        vi.useFakeTimers({now: new Date('2026-09-17T09:00:00Z'), toFake: ['Date']});
        await openTab(makeToday({stage: 'finished', day: '2026-09-16'}));

        await press('Download Logs');

        expect(exportLog).toHaveBeenCalledExactlyOnceWith(1, '2026-09-16');
    });

    it('keeps the trainee driving when the day reloads', async () => {
        const day = makeToday({cable_check_signed: false, signed_on: {operator: JONES, trainee_sn: 'OP2'}});
        await openTab(day);
        await pressReachable('Trainee');
        await press('OP2');
        vi.mocked(postCableCheck).mockResolvedValue({...day, cable_check_signed: true, signed_on: {operator: JONES, trainee_sn: 'OP2'}});
        await press('Sign Cable Check');

        vi.mocked(postLaunchToDb).mockReturnValue(new Promise(() => {}));
        await press(/Left Drum/);

        expect(postLaunchToDb).toHaveBeenCalledExactlyOnceWith(1, {drum: 'left', is_burn: false, driver_sn: 'OP2'});
    });

    it('puts the operator in charge when they sign on again after someone else, with the same trainee', async () => {
        const mine = makeToday({signed_on: {operator: JONES, trainee_sn: 'OP2'}});
        await openTab(mine);
        await pressReachable('Trainee');
        await press('OP2');
        vi.mocked(postLaunchToDb).mockRejectedValueOnce(new ApiError(403, 'Another operator has signed on to this winch'));
        vi.mocked(getToday).mockResolvedValue(makeToday({
            stage: 'sign_on', signed_on: {operator: {service_no: 'OP3', name: 'Sam Patel'}, trainee_sn: 'OP2'},
        }));
        await press(/Left Drum/);
        vi.mocked(postSignOn).mockResolvedValue({...mine});
        await press(/Walkaround complete/);

        vi.mocked(postLaunchToDb).mockResolvedValue(makeLaunch('9'));
        await press(/Left Drum/);

        expect(postLaunchToDb).toHaveBeenLastCalledWith(1, {drum: 'left', is_burn: false, driver_sn: 'OP1'});
    });

    it('does not take the winch back from someone else when the trainee is changed on an old screen', async () => {
        await openTab(makeToday({signed_on: {operator: JONES, trainee_sn: 'OP2'}}));
        await pressReachable('Trainee');
        vi.mocked(getToday).mockResolvedValue(makeToday({
            stage: 'sign_on', signed_on: {operator: {service_no: 'OP3', name: 'Sam Patel'}, trainee_sn: null},
        }));

        await pressReachable('Remove trainee');

        expect(postSignOn).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('Another operator has signed on to this winch');
        expectScreen('sign_on');
    });

    it('has remarks and repairs side by side, above the trainee and finishing the day', async () => {
        await openTab(makeToday());

        const row = (name: string) => screen.getByRole('button', {name}).parentElement!;
        const buttons = (name: string) => within(row(name)).getAllByRole('button').map(button => button.textContent);

        expect(buttons('Repairs')).toEqual(['Remarks', 'Repairs']);
        expect(buttons('Finish Day')).toEqual(['Trainee', 'Finish Day']);
        expect(row('Repairs')).toHaveStyle({flexDirection: 'row'});
        expect(row('Finish Day')).toHaveStyle({flexDirection: 'row'});
        expect(row('Repairs').nextElementSibling).toBe(row('Finish Day'));
    });

    it('adds and removes a trainee after signing on, and the operator drives again', async () => {
        await openTab(makeToday());
        await pressReachable('Trainee');
        vi.mocked(getInitials).mockResolvedValue('C.B.');
        fireEvent.change(screen.getByLabelText("Trainee's service number"), {target: {value: 'OP2'}});
        vi.mocked(postSignOn).mockResolvedValueOnce(makeToday({signed_on: {operator: JONES, trainee_sn: 'OP2'}}));
        await press('Add trainee');
        await press('Yes');
        await press('OP2');

        vi.mocked(postSignOn).mockResolvedValueOnce(makeToday());
        await press('Remove trainee');

        expect(vi.mocked(postSignOn).mock.calls).toEqual([[1, 'OP2'], [1, null]]);
        expect(screen.queryByRole('button', {name: 'OP2'})).not.toBeInTheDocument();
        vi.mocked(postLaunchToDb).mockReturnValue(new Promise(() => {}));
        await press(/Left Drum/);
        expect(postLaunchToDb).toHaveBeenCalledExactlyOnceWith(1, {drum: 'left', is_burn: false, driver_sn: 'OP1'});
    });
});

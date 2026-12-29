import {act, renderHook} from '@testing-library/react';
import type {ReactNode} from 'react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {useDayOps} from './useDayOps';
import {DayOpsProvider} from '../providers/DayOpsProvider';
import {SessionIdentityProvider} from '../../../app/providers/SessionIdentityProvider';
import {getToday, postCableCheck, postFinish, postInspection, postSignOn} from '../api/dayOpsClient';
import {ApiError} from '../../../core/http/fetchClient';
import type {Remark, Repair, Today} from '../../../core/types';
import {deferred} from '../../../test/deferred';
import {BLOGGS, JONES, makeRemark, makeRepair, makeToday} from '../../../test/today';

vi.mock('../api/dayOpsClient');

type Day = ReturnType<typeof useDayOps>;

const MORNING = makeToday({stage: 'inspection'});
const NOON = makeToday();

const wrapper = ({children}: { children: ReactNode }) => (
    <SessionIdentityProvider squadronId="621 VGS" operatorSn="OP1" winchId={1}>
        <DayOpsProvider>{children}</DayOpsProvider>
    </SessionIdentityProvider>
);

const renderDay = async () => {
    const {result} = renderHook(() => useDayOps(), {wrapper});
    await act(async () => {});
    return result;
};

describe('useDayOps', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(getToday).mockResolvedValue(MORNING);
    });

    it('throws error when used outside DayOpsProvider', () => {
        expect(() => renderHook(() => useDayOps())).toThrow('useDayOps must be used within DayOpsProvider');
    });

    it('has nothing to show until the day has loaded', async () => {
        const reply = deferred<Today>();
        vi.mocked(getToday).mockReturnValue(reply.promise);
        const day = await renderDay();
        expect(day.current).toMatchObject({today: null, loadError: null});

        await act(async () => reply.resolve(MORNING));

        expect(day.current.today).toBe(MORNING);
        expect(getToday).toHaveBeenCalledExactlyOnceWith(1);
    });

    it.each([
        [new Error('Winch not found'), 'Winch not found'],
        ['not an error', 'The winch could not be loaded.'],
    ])('says why a load failed until another one starts', async (error, message) => {
        const retry = deferred<Today>();
        vi.mocked(getToday).mockRejectedValueOnce(error).mockReturnValueOnce(retry.promise);
        const day = await renderDay();
        expect(day.current).toMatchObject({today: null, loadError: message});

        act(() => { void day.current.reload(); });
        expect(day.current.loadError).toBeNull();

        await act(async () => retry.resolve(MORNING));
        expect(day.current.today).toBe(MORNING);
    });

    it('keeps the day it has when a reload fails', async () => {
        const day = await renderDay();
        vi.mocked(getToday).mockRejectedValue(new Error('offline'));

        await act(() => day.current.reload());

        expect(day.current).toMatchObject({today: MORNING, loadError: 'offline'});
    });

    it.each(['succeeds', 'fails'])('ignores an older load that %s after a newer one', async (outcome) => {
        const older = deferred<Today>();
        vi.mocked(getToday).mockReturnValueOnce(older.promise).mockResolvedValueOnce(NOON);
        const day = await renderDay();
        await act(() => day.current.reload());
        expect(day.current.today).toBe(NOON);

        await act(async () => {
            if (outcome === 'succeeds') older.resolve(MORNING);
            else older.reject(new Error('timed out'));
        });

        expect(day.current).toMatchObject({today: NOON, loadError: null});
    });

    const INSPECTION = {left: 20, right: 8, hours: 50};
    const STEPS = [
        ['signInspection', postInspection, (day: Day) => day.signInspection(INSPECTION), [INSPECTION]],
        ['recordSignOn', postSignOn, (day: Day) => day.recordSignOn('OP2'), ['OP2']],
        ['recordCableCheck', postCableCheck, (day: Day) => day.recordCableCheck(), []],
        ['finishDay', postFinish, (day: Day) => day.finishDay(120.5), [120.5]],
    ] as const;

    it.each(STEPS)('%s sends one request and shows the day in its reply', async (_name, post, take, sent) => {
        const reply = deferred<Today>();
        vi.mocked(post).mockReturnValue(reply.promise);
        const day = await renderDay();

        let saved: Promise<boolean>;
        act(() => { saved = take(day.current); });
        expect(day.current).toMatchObject({today: MORNING, isSaving: true});

        await act(async () => reply.resolve(NOON));
        expect(await saved!).toBe(true);
        expect(post).toHaveBeenCalledExactlyOnceWith(1, ...sent);
        expect(day.current).toMatchObject({isSaving: false, actionError: null});
        expect(day.current.today).toBe(NOON);
        expect(getToday).toHaveBeenCalledOnce();
    });

    it.each(STEPS)('%s says why it was refused, and loads the day again', async (_name, post, take) => {
        vi.mocked(post).mockRejectedValue(new ApiError(409, 'The day has already been finished.'));
        const day = await renderDay();
        vi.mocked(getToday).mockResolvedValue(NOON);

        await act(async () => { expect(await take(day.current)).toBe(false); });

        expect(day.current).toMatchObject({isSaving: false, actionError: 'The day has already been finished.'});
        expect(day.current.today).toBe(NOON);
    });

    it('says when the server cannot be reached, without loading again', async () => {
        vi.mocked(postFinish).mockRejectedValue(new TypeError('Failed to fetch'));
        const day = await renderDay();

        await act(async () => { expect(await day.current.finishDay(120)).toBe(false); });

        expect(day.current).toMatchObject({
            today: MORNING, isSaving: false, actionError: 'The server could not be reached, so this may not have been saved.',
        });
        expect(getToday).toHaveBeenCalledOnce();
    });

    it('forgets the last error when it is closed or another step is taken', async () => {
        vi.mocked(postFinish).mockRejectedValue(new TypeError('Failed to fetch'));
        const day = await renderDay();
        await act(async () => { await day.current.finishDay(120); });

        act(() => day.current.clearActionError());
        expect(day.current.actionError).toBeNull();

        await act(async () => { await day.current.finishDay(120); });
        vi.mocked(postFinish).mockReturnValue(new Promise(() => {}));
        act(() => { void day.current.finishDay(120); });
        expect(day.current.actionError).toBeNull();
    });

    it('forgets the last error when a launch is sent', async () => {
        vi.mocked(postFinish).mockRejectedValue(new TypeError('Failed to fetch'));
        const day = await renderDay();
        await act(async () => { await day.current.finishDay(120); });

        act(() => { void day.current.saveLaunch(() => new Promise(() => {})); });

        expect(day.current.actionError).toBeNull();
    });

    it('loads again when a launch is saved during a load, as the load may have missed it', async () => {
        const day = await renderDay();
        const older = deferred<Today>();
        vi.mocked(getToday).mockReturnValueOnce(older.promise).mockResolvedValueOnce(NOON);
        act(() => { void day.current.reload(); });

        await act(() => day.current.saveLaunch(async () => {}));
        await act(async () => older.resolve(makeToday({stage: 'finished'})));

        expect(day.current.today).toBe(NOON);
        expect(getToday).toHaveBeenCalledTimes(3);
    });

    it.each([
        ['a refusal', new ApiError(409, 'Too late'), 'Too late', NOON],
        ['a lost connection', new TypeError('Failed to fetch'), 'The server could not be reached, so this may not have been saved.', MORNING],
    ])('deals with %s of a launch, a remark or a repair in the same way', async (_name, error, message, today) => {
        const day = await renderDay();
        vi.mocked(getToday).mockResolvedValue(NOON);

        await act(() => day.current.saveLaunch(() => Promise.reject(error)));

        expect(day.current).toMatchObject({actionError: message, today});

        act(() => day.current.clearActionError());
        await act(async () => {
            expect(await day.current.saveRemark(() => Promise.reject(error))).toBe(message);
        });

        expect(day.current).toMatchObject({actionError: message, today});

        act(() => day.current.clearActionError());
        await act(async () => {
            expect(await day.current.saveRepair(() => Promise.reject(error))).toBe(message);
        });

        expect(day.current).toMatchObject({actionError: message, today});
    });

    describe.each([
        {
            list: 'remarks' as const, OLD: makeRemark('old'), NEW: makeRemark('new'),
            save: (day: Day, saved: Remark) => day.saveRemark(async () => saved),
        },
        {
            list: 'repairs' as const, OLD: makeRepair('old'), NEW: makeRepair('new'),
            save: (day: Day, saved: Remark) => day.saveRepair(async () => saved as Repair),
        },
    ])('the $list of the day', ({list, OLD, NEW, save}) => {
        it('adds a saved one to the day without loading it again, and leaves the launch lists alone', async () => {
            const before = makeToday({[list]: [OLD]});
            vi.mocked(getToday).mockResolvedValue(before);
            const day = await renderDay();

            await act(async () => { await save(day.current, NEW); });

            expect(day.current.today?.[list]).toEqual([OLD, NEW]);
            expect(day.current.today?.launches).toBe(before.launches);
            expect(getToday).toHaveBeenCalledOnce();
        });

        it('shows one once when a load listed it before its own reply came', async () => {
            vi.mocked(getToday).mockResolvedValue(makeToday({[list]: [OLD, NEW]}));
            const day = await renderDay();

            await act(async () => { await save(day.current, {...NEW}); });

            expect(day.current.today?.[list]).toEqual([OLD, NEW]);
        });

        it('loads again when one is saved during a load, as the load may have missed it', async () => {
            const day = await renderDay();
            const older = deferred<Today>();
            vi.mocked(getToday).mockReturnValueOnce(older.promise).mockResolvedValueOnce(makeToday({[list]: [NEW]}));
            act(() => { void day.current.reload(); });

            await act(async () => { await save(day.current, NEW); });
            await act(async () => older.resolve(NOON));

            expect(day.current.today?.[list]).toEqual([NEW]);
            expect(getToday).toHaveBeenCalledTimes(3);
        });

        it('keeps one that was saved while a step was being sent, as the reply may have missed it', async () => {
            vi.mocked(getToday).mockResolvedValue(NOON);
            const reply = deferred<Today>();
            vi.mocked(postCableCheck).mockReturnValue(reply.promise);
            const day = await renderDay();
            act(() => { void day.current.recordCableCheck(); });

            await act(async () => { await save(day.current, NEW); });
            await act(async () => reply.resolve(makeToday()));

            expect(day.current.today?.[list]).toEqual([NEW]);
        });
    });

    it('takes a deleted repair off the day without loading it again', async () => {
        vi.mocked(getToday).mockResolvedValue(makeToday({repairs: [makeRepair('a'), makeRepair('b')]}));
        const day = await renderDay();

        await act(async () => {
            expect(await day.current.removeRepair('a', async () => {})).toBeNull();
        });

        expect(day.current.today?.repairs).toEqual([makeRepair('b')]);
        expect(getToday).toHaveBeenCalledOnce();
    });

    it('keeps a repair whose delete got no reply, and says that it may not have been deleted', async () => {
        vi.mocked(getToday).mockResolvedValue(makeToday({repairs: [makeRepair('a')]}));
        const day = await renderDay();

        await act(async () => { await day.current.removeRepair('a', () => Promise.reject(new TypeError('Failed to fetch'))); });

        expect(day.current.actionError).toBe('The server could not be reached, so this may not have been deleted.');
        expect(day.current.today?.repairs).toEqual([makeRepair('a')]);
    });

    it('does not bring a deleted repair back with a load or a step that was sent before it', async () => {
        const listed = makeToday({repairs: [makeRepair('a')]});
        vi.mocked(getToday).mockResolvedValue(listed);
        const day = await renderDay();
        const load = deferred<Today>();
        const step = deferred<Today>();
        vi.mocked(postCableCheck).mockReturnValue(step.promise);
        act(() => { void day.current.recordCableCheck(); });
        await act(async () => { await day.current.removeRepair('a', async () => {}); });
        await act(async () => step.resolve({...listed}));
        expect(day.current.today?.repairs).toEqual([]);

        vi.mocked(getToday).mockResolvedValue(listed);
        await act(() => day.current.reload());
        vi.mocked(getToday).mockReturnValueOnce(load.promise).mockResolvedValueOnce(makeToday());
        act(() => { void day.current.reload(); });
        await act(async () => { await day.current.removeRepair('a', async () => {}); });
        await act(async () => load.resolve(listed));
        expect(day.current.today?.repairs).toEqual([]);
    });

    it('ignores a second tap while the first is being sent', async () => {
        const reply = deferred<Today>();
        vi.mocked(postFinish).mockReturnValue(reply.promise);
        const day = await renderDay();

        await act(async () => {
            void day.current.finishDay(120);
            expect(await day.current.finishDay(120)).toBe(false);
        });
        expect(postFinish).toHaveBeenCalledOnce();

        await act(async () => reply.resolve(NOON));
        await act(async () => { await day.current.finishDay(121); });
        expect(postFinish).toHaveBeenCalledTimes(2);
    });

    it('ignores a load that was sent before a step and arrives after it', async () => {
        const day = await renderDay();
        const older = deferred<Today>();
        vi.mocked(getToday).mockReturnValue(older.promise);
        vi.mocked(postCableCheck).mockResolvedValue(NOON);
        act(() => { void day.current.reload(); });

        await act(async () => { await day.current.recordCableCheck(); });
        await act(async () => older.resolve(MORNING));

        expect(day.current.today).toBe(NOON);
    });

    it.each([
        ['keeps the launch lists if a launch was saved meanwhile, as the reply may have missed it', {}, true, true],
        ['shows what other phones recorded if none was', {}, false, false],
        ['replaces the lists when the stage moves on', {stage: 'sign_on'}, true, false],
        ['replaces the lists on a new day', {day: '2026-09-15'}, true, false],
    ] as const)('%s', async (_name, before, launched, kept) => {
        const old = makeToday(before);
        vi.mocked(getToday).mockResolvedValue(old);
        const next = makeToday({signed_on: {operator: JONES, trainee_sn: BLOGGS.service_no}});
        const reply = deferred<Today>();
        vi.mocked(postSignOn).mockReturnValue(reply.promise);
        const day = await renderDay();

        act(() => { void day.current.recordSignOn('OP2'); });
        if (launched) await act(() => day.current.saveLaunch(async () => {}));
        await act(async () => reply.resolve(next));

        expect(day.current.today).toEqual(next);
        expect(day.current.today?.launches).toBe(kept ? old.launches : next.launches);
    });
});

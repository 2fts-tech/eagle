import {act, renderHook} from '@testing-library/react';
import type {ReactNode} from 'react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {useDayOps} from './useDayOps';
import {DayOpsProvider} from '../providers/DayOpsProvider';
import {SessionIdentityProvider} from '../../../app/providers/SessionIdentityProvider';
import {getToday, postDayLogToDb} from '../api/dayOpsClient';
import type {Today} from '../../../core/types';
import type {DayLogResponse} from '../types';
import {deferred} from '../../../test/deferred';
import {makeToday} from '../../../test/today';

vi.mock('../api/dayOpsClient', () => ({getToday: vi.fn(), postDayLogToDb: vi.fn()}));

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
        vi.mocked(postDayLogToDb).mockResolvedValue({} as DayLogResponse);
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

    it.each([
        ['finishDay', (day: ReturnType<typeof useDayOps>) => day.finishDay(120.5), {type: 'finish_day', hours: 120.5}],
        ['recordSignOn', (day: ReturnType<typeof useDayOps>) => day.recordSignOn('OP2'), {type: 'sign_on', trainee: 'OP2'}],
        ['recordCableCheck', (day: ReturnType<typeof useDayOps>) => day.recordCableCheck(), {type: 'cable_check'}],
    ])('%s saves, then loads the day again', async (_name, save, log) => {
        const day = await renderDay();
        vi.mocked(getToday).mockResolvedValue(NOON);

        await act(() => save(day.current));

        expect(postDayLogToDb).toHaveBeenCalledExactlyOnceWith({
            squadron_id: '621 VGS', winch_id: 1, operator_sn: 'OP1', trainee: null, hours: null, ...log,
        });
        expect(day.current.today).toBe(NOON);
    });

    it('recordDI leaves the inspection open, because its drum corrections are sent next', async () => {
        const day = await renderDay();
        vi.mocked(getToday).mockResolvedValue(NOON);

        await act(() => day.current.recordDI(120));

        expect(postDayLogToDb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({type: 'di', hours: 120}));
        expect(day.current.today).toBe(MORNING);
    });

    it('passes on why something was not saved', async () => {
        const day = await renderDay();
        vi.mocked(postDayLogToDb).mockRejectedValue(new Error('refused'));

        await expect(day.current.finishDay(1)).rejects.toThrow('refused');
    });
});

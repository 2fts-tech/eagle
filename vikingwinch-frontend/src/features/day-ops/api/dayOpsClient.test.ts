import {beforeEach, describe, expect, it, vi} from 'vitest';
import {getToday, postCableCheck, postFinish, postInspection, postSignOn} from './dayOpsClient';
import {apiFetch} from '../../../core/http/fetchClient';
import {makeToday} from '../../../test/today';

vi.mock('../../../core/http/fetchClient', () => ({apiFetch: vi.fn()}));

describe('dayOpsClient', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('getToday loads one winch, and leaves the day to the server', async () => {
        await getToday(5);

        expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/5/today');
    });

    it.each([
        ['inspection', () => postInspection(5, {left: 10, right: 0, hours: 316.5}), '{"left":10,"right":0,"hours":316.5}'],
        ['sign-on', () => postSignOn(5, 'OP2'), '{"trainee_sn":"OP2"}'],
        ['sign-on', () => postSignOn(5, null), '{"trainee_sn":null}'],
        ['cable-check', () => postCableCheck(5), undefined],
        ['finish', () => postFinish(5, 320), '{"hours":320}'],
    ])('posts to %s and returns the day', async (step, post, body) => {
        const today = makeToday();
        vi.mocked(apiFetch).mockResolvedValue(today);

        expect(await post()).toBe(today);

        expect(apiFetch).toHaveBeenCalledExactlyOnceWith(`/winches/5/${step}`, {method: 'POST', body});
    });
});

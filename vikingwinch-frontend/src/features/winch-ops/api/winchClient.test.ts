import {beforeEach, describe, expect, it, vi} from 'vitest';
import {getBroughtForward, getExport} from './winchClient';
import {apiFetch} from '../../../core/http/fetchClient';

vi.mock('../../../core/http/fetchClient', () => ({
    apiFetch: vi.fn(),
}));

describe('winchClient', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('getExport loads one winch and day', async () => {
        await getExport(2, '2026-09-16');

        expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/2/export?day=2026-09-16');
    });

    it('getBroughtForward calls /winch/:id/bf_info?day=:day', async () => {
        vi.mocked(apiFetch).mockResolvedValue({ left: 12, right: 14, hours: 145.2 });

        const result = await getBroughtForward(1, '2026-09-16');

        expect(apiFetch).toHaveBeenCalledWith('/winch/1/bf_info?day=2026-09-16');
        expect(result).toEqual({ left: 12, right: 14, hours: 145.2 });
    });
});

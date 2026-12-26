import {beforeEach, describe, expect, it, vi} from 'vitest';
import {getBroughtForward, getWinch} from './winchClient';
import {apiFetch} from '../../../core/http/fetchClient';
import type {WinchRead} from '../types';

vi.mock('../../../core/http/fetchClient', () => ({
    apiFetch: vi.fn(),
}));

describe('winchClient', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('getWinch calls /winches/:winchId', async () => {
        const mockWinch: WinchRead = { id: 2, squadron_id: '621 VGS', registration: 'W2' };
        vi.mocked(apiFetch).mockResolvedValue(mockWinch);

        const result = await getWinch(2);

        expect(apiFetch).toHaveBeenCalledWith('/winches/2');
        expect(result).toEqual(mockWinch);
    });

    it('getBroughtForward calls /winch/:id/bf_info?day=:day', async () => {
        vi.mocked(apiFetch).mockResolvedValue({ left: 12, right: 14, hours: 145.2 });

        const result = await getBroughtForward(1, '2026-09-16');

        expect(apiFetch).toHaveBeenCalledWith('/winch/1/bf_info?day=2026-09-16');
        expect(result).toEqual({ left: 12, right: 14, hours: 145.2 });
    });
});

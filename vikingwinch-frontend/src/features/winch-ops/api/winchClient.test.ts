import {beforeEach, describe, expect, it, vi} from 'vitest';
import {getExport} from './winchClient';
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
});

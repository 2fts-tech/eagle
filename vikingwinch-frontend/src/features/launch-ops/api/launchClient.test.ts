import {beforeEach, describe, expect, it, vi} from 'vitest';
import {postLaunchToDb, removeLaunchFromDb} from './launchClient';
import {apiFetch} from '../../../core/http/fetchClient';
import {makeLaunch} from '../../../test/today';

vi.mock('../../../core/http/fetchClient', () => ({apiFetch: vi.fn()}));

describe('launchClient', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('records a launch under its winch and returns it', async () => {
        const launch = makeLaunch('101');
        vi.mocked(apiFetch).mockResolvedValue(launch);

        expect(await postLaunchToDb(5, {drum: 'left', is_burn: false, driver_sn: 'OP2'})).toBe(launch);

        expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/5/launches', {
            method: 'POST',
            body: '{"drum":"left","is_burn":false,"driver_sn":"OP2"}',
        });
    });

    it('removes a launch from its winch', async () => {
        await removeLaunchFromDb(5, '42');

        expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/5/launches/42', {method: 'DELETE'});
    });
});

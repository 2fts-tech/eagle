import {beforeEach, expect, it, vi} from 'vitest';
import {postRepair} from './repairsClient';
import {apiFetch} from '../../../core/http/fetchClient';
import {makeRepair} from '../../../test/today';

vi.mock('../../../core/http/fetchClient', async (original) => ({...await original<object>(), apiFetch: vi.fn()}));

beforeEach(() => {
    vi.resetAllMocks();
});

it('postRepair sends the repair, and gives back the saved one', async () => {
    const repair = {id: 'a', text: 'New rope', launch_id: null, signing_as: 'worker'} as const;
    const saved = makeRepair('a');
    vi.mocked(apiFetch).mockResolvedValue(saved);

    expect(await postRepair(1, repair)).toBe(saved);

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/1/repairs', {
        method: 'POST',
        body: JSON.stringify(repair),
    });
});

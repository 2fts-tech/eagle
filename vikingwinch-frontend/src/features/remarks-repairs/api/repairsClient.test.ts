import {beforeEach, expect, it, vi} from 'vitest';
import {deleteRepair, postRepair} from './repairsClient';
import {ApiError, apiFetch} from '../../../core/http/fetchClient';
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

it('deleteRepair names the repair', async () => {
    await deleteRepair(1, 'a');

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/1/repairs/a', {method: 'DELETE'});
});

it('takes a repair that is already gone as deleted, as after a lost reply', async () => {
    vi.mocked(apiFetch).mockRejectedValue(new ApiError(404, 'Repair not found'));

    await expect(deleteRepair(1, 'a')).resolves.toBeUndefined();
});

it.each([
    new ApiError(409, 'Someone else has signed this repair, so it cannot be deleted.'), new TypeError('Failed to fetch'),
])('passes on any other reason a repair was not deleted: %s', async (error) => {
    vi.mocked(apiFetch).mockRejectedValue(error);

    await expect(deleteRepair(1, 'a')).rejects.toBe(error);
});

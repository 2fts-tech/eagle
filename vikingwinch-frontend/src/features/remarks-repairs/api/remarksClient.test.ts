import {beforeEach, expect, it, vi} from 'vitest';
import {postRemark} from './remarksClient';
import {apiFetch} from '../../../core/http/fetchClient';
import {makeRemark} from '../../../test/today';

vi.mock('../../../core/http/fetchClient', () => ({apiFetch: vi.fn()}));

beforeEach(() => {
    vi.clearAllMocks();
});

it('postRemark sends the remark, and gives back the saved one', async () => {
    const remark = {id: 'a', text: 'Late release', launch_id: null};
    const saved = makeRemark('a');
    vi.mocked(apiFetch).mockResolvedValue(saved);

    expect(await postRemark(1, remark)).toBe(saved);

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/1/remarks', {
        method: 'POST',
        body: JSON.stringify(remark),
    });
});

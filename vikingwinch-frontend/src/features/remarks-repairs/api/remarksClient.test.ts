import {beforeEach, expect, it, vi} from 'vitest';
import {postRemark} from './remarksClient';
import {apiFetch} from '../../../core/http/fetchClient';
import {makeRemark} from '../../../test/today';

vi.mock('../../../core/http/fetchClient', () => ({apiFetch: vi.fn()}));

beforeEach(() => {
    vi.clearAllMocks();
});

it.each(['10', null])('postRemark sends the text and launch %s, and gives back the saved remark', async (launchId) => {
    const saved = makeRemark('a', {launch_id: launchId});
    vi.mocked(apiFetch).mockResolvedValue(saved);

    expect(await postRemark(1, launchId, 'Late release')).toBe(saved);

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/1/remarks', {
        method: 'POST',
        body: JSON.stringify({text: 'Late release', launch_id: launchId}),
    });
});

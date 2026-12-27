import {beforeEach, expect, it, vi} from 'vitest';
import {postRemark} from './remarksClient';
import {apiFetch} from '../../../core/http/fetchClient';

vi.mock('../../../core/http/fetchClient', () => ({apiFetch: vi.fn()}));

beforeEach(() => {
    vi.clearAllMocks();
});

it('postRemark sends only the new text', async () => {
    await postRemark(1, '10', 'Late release');

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/1/launches/10/remarks', {
        method: 'POST',
        body: '{"text":"Late release"}',
    });
});

import {beforeEach, expect, it, vi} from 'vitest';
import {postRemark, postRepair} from './remarksClient';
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

it('postRepair sends the text, the worker and the supervisor', async () => {
    await postRepair(1, '10', {text: 'rope', worker_sn: 'OP-1', supervisor_sn: 'OP-2'});

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/winches/1/launches/10/repairs', {
        method: 'POST',
        body: '{"text":"rope","worker_sn":"OP-1","supervisor_sn":"OP-2"}',
    });
});

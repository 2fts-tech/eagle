import {expect, it, vi} from 'vitest';
import {getHome} from './homeClient';
import {apiFetch} from './fetchClient';

vi.mock('./fetchClient', () => ({apiFetch: vi.fn()}));

it('getHome loads the operator and their winches from /home', async () => {
    const home = {
        operator: {service_no: 'OP-1', name: 'John Doe', squadron_id: '621 VGS'},
        winches: [{id: 1, registration: 'W1', status: 'in_use'}],
    };
    vi.mocked(apiFetch).mockResolvedValue(home);

    expect(await getHome()).toEqual(home);
    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/home');
});

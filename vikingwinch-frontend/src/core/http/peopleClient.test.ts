import {expect, it, vi} from 'vitest';
import {getInitials} from './peopleClient';
import {apiFetch} from './fetchClient';

vi.mock('./fetchClient', () => ({apiFetch: vi.fn()}));

it('getInitials looks up one service number', async () => {
    vi.mocked(apiFetch).mockResolvedValue({initials: 'E.C.'});

    expect(await getInitials('CDT/30?2')).toBe('E.C.');
    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/people/CDT%2F30%3F2');
});

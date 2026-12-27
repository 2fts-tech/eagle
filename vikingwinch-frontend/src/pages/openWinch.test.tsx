import {fireEvent, render, screen} from '@testing-library/react';
import {expect, it, vi} from 'vitest';
import App from './App';
import type {Home} from '../core/types';
import {JONES, makeToday} from '../test/today';

const USER = {isLoaded: true, isSignedIn: true, user: {id: 'user_123'}};
const AUTH = {getToken: async () => 'token'};

vi.mock('@clerk/react', () => ({
    useUser: () => USER,
    useAuth: () => AUTH,
    Show: ({when, children}: { when: string; children: React.ReactNode }) => when === 'signed-in' ? children : null,
    UserButton: () => null,
}));

const HOME: Home = {
    operator: {...JONES, squadron_id: '123 VGS'},
    winches: [{id: 1, registration: 'W1', status: 'in_use'}],
};

it('takes two requests to open the app and get to a winch that is in use', async () => {
    const fetchMock = vi.fn(async (url: string) => Response.json(url.endsWith('/home') ? HOME : makeToday()));
    vi.stubGlobal('fetch', fetchMock);
    render(<App/>);

    fireEvent.click(await screen.findByRole('button', {name: /Winch 1/}));

    expect(await screen.findByText('Launch Panel')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(['/home', '/winches/1/today']);
});

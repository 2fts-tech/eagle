import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import App from './App';
import {getHome} from '../core/http/homeClient.ts';
import type {Home} from '../core/types';
import {deferred} from '../test/deferred';
import {setApiTokenProvider} from '../core/http/fetchClient';

const mockUseUser = vi.fn();
const mockGetToken = vi.fn().mockResolvedValue(null);
const mockSignOut = vi.fn();

vi.mock('@clerk/react', () => ({
    useUser: () => mockUseUser(),
    useAuth: () => ({getToken: mockGetToken}),
    Show: ({when, children}: { when: 'signed-in' | 'signed-out'; children: React.ReactNode }) => {
        const {isLoaded, isSignedIn} = mockUseUser();
        if (!isLoaded) return null;
        if (when === 'signed-in' && isSignedIn) return <>{children}</>;
        if (when === 'signed-out' && !isSignedIn) return <>{children}</>;
        return null;
    },
    UserButton: () => <button data-testid="user-button">User Button</button>,
    SignInButton: ({children}: { children: React.ReactNode }) => <>{children}</>,
    SignOutButton: ({children}: { children: React.ReactNode }) => <span onClick={mockSignOut}>{children}</span>,
}));

vi.mock('../core/http/fetchClient', () => ({setApiTokenProvider: vi.fn()}));

vi.mock('./WinchOpsPage', () => ({
    WinchOpsPage: ({home, reloadHome}: { home: Home; reloadHome: () => Promise<void> }) => (
        <div data-testid="winch-ops-page">
            {home.operator.squadron_id} - {home.operator.service_no}
            {home.winches.map(winch => <span key={winch.id}>{winch.id} {winch.status}</span>)}
            <button onClick={() => { reloadHome().catch(() => {}); }}>Reload</button>
        </div>
    )
}));

vi.mock('./LoginPage', () => ({
    LoginPage: () => <div data-testid="login-page">Clerk Login Page</div>
}));

vi.mock('../core/http/homeClient.ts', () => ({
    getHome: vi.fn(),
}));

const homeOf = (serviceNo: string, status: Home['winches'][number]['status'] = 'default'): Home => ({
    operator: {service_no: serviceNo, name: 'Joe Bloggs', squadron_id: '123 VGS'},
    winches: [{id: 1, registration: 'W1', status}],
});

describe('App', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('shows loading state while profile is loading', () => {
        mockUseUser.mockReturnValue({isLoaded: false, isSignedIn: false, user: null});

        render(<App/>);
        expect(screen.getByText('Loading profile...')).toBeInTheDocument();
    });

    it('renders login page when signed out', () => {
        mockUseUser.mockReturnValue({isLoaded: true, isSignedIn: false, user: null});

        render(<App/>);
        expect(screen.getByTestId('login-page')).toBeInTheDocument();
    });

    it('registers a Clerk token provider for the eagle_api JWT template', async () => {
        mockUseUser.mockReturnValue({isLoaded: true, isSignedIn: false, user: null});

        render(<App/>);
        const provider = vi.mocked(setApiTokenProvider).mock.calls[0][0]!;
        await provider();

        expect(mockGetToken).toHaveBeenCalledWith({template: 'eagle_api'});
    });

    it('opens the operational app for the authenticated operator returned by the API', async () => {
        vi.mocked(getHome).mockResolvedValue(homeOf('OFF-1001'));
        mockUseUser.mockReturnValue({
            isLoaded: true,
            isSignedIn: true,
            user: {id: 'user_123'},
        });

        render(<App/>);
        expect(await screen.findByTestId('winch-ops-page')).toBeInTheDocument();
        expect(screen.getByText('123 VGS - OFF-1001')).toBeInTheDocument();
        expect(getHome).toHaveBeenCalledOnce();
        expect(screen.queryByText('Select an Operator')).not.toBeInTheDocument();
    });

    it.each([
        ['the reason the API gives', new Error('More than one user is linked to this login.'), 'More than one user is linked to this login.'],
        ['that the server did not answer', new TypeError('Failed to fetch'), 'The server could not be reached.'],
    ])('shows %s, and can log out, when the operator cannot be loaded', async (_, error, shown) => {
        vi.mocked(getHome).mockRejectedValue(error);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockUseUser.mockReturnValue({
            isLoaded: true,
            isSignedIn: true,
            user: {id: 'user_123'},
        });

        render(<App/>);
        expect(await screen.findByText(shown)).toBeInTheDocument();
        expect(screen.queryByTestId('winch-ops-page')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Switch to light mode'})).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: 'Log out'}));
        expect(mockSignOut).toHaveBeenCalledOnce();
        consoleSpy.mockRestore();
    });

    it('clears the previous operator while a new account is resolving', async () => {
        const second = deferred<Home>();
        vi.mocked(getHome).mockResolvedValueOnce(homeOf('OFF-1001')).mockReturnValueOnce(second.promise);

        mockUseUser.mockReturnValue({
            isLoaded: true,
            isSignedIn: true,
            user: {id: 'user_123'},
        });
        const {rerender} = render(<App/>);

        expect(await screen.findByText('123 VGS - OFF-1001')).toBeInTheDocument();

        mockUseUser.mockReturnValue({
            isLoaded: true,
            isSignedIn: true,
            user: {id: 'user_456'},
        });
        rerender(<App/>);

        await waitFor(() => expect(screen.queryByText('123 VGS - OFF-1001')).not.toBeInTheDocument());
        expect(screen.getByText('Loading operator profile...')).toBeInTheDocument();

        second.resolve(homeOf('OFF-1002'));
        expect(await screen.findByText('123 VGS - OFF-1002')).toBeInTheDocument();
    });

    it('keeps the page open while home reloads, and if the reload fails', async () => {
        const reload = deferred<Home>();
        vi.mocked(getHome)
            .mockResolvedValueOnce(homeOf('OFF-1001'))
            .mockReturnValueOnce(reload.promise)
            .mockRejectedValueOnce(new Error('offline'));
        mockUseUser.mockReturnValue({isLoaded: true, isSignedIn: true, user: {id: 'user_123'}});
        render(<App/>);
        const page = await screen.findByTestId('winch-ops-page');

        fireEvent.click(screen.getByText('Reload'));
        expect(screen.getByTestId('winch-ops-page')).toBe(page);
        expect(screen.getByText('1 default')).toBeInTheDocument();

        reload.resolve(homeOf('OFF-1001', 'in_use'));
        expect(await screen.findByText('1 in_use')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Reload'));
        await waitFor(() => expect(getHome).toHaveBeenCalledTimes(3));
        expect(screen.getByTestId('winch-ops-page')).toBe(page);
        expect(screen.getByText('1 in_use')).toBeInTheDocument();
    });
});

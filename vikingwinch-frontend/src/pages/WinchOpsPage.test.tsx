import {act, fireEvent, render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {WinchOpsPage} from './WinchOpsPage.tsx';
import type {Home} from '../core/types';
import {deferred} from '../test/deferred';

vi.mock('@clerk/react', () => ({
    UserButton: () => <button data-testid="user-button">User</button>,
}));

vi.mock('./WinchTab', () => ({
    WinchTab: ({winchId, squadronId, operatorSn}: { winchId: number; squadronId: string; operatorSn: string }) => (
        <div data-testid={`open-winch-${winchId}`}>{squadronId} {operatorSn}</div>
    ),
}));

const HOME: Home = {
    operator: {service_no: 'SGT-2005', name: 'Joe Bloggs', squadron_id: 'sqn1'},
    winches: [
        {id: 1, registration: 'W1', status: 'default'},
        {id: 2, registration: 'W2', status: 'in_use'},
    ],
};

const reloadHome = vi.fn<() => Promise<void>>();

const renderPage = (home: Home = HOME) => render(<WinchOpsPage home={home} reloadHome={reloadHome}/>);
const addButton = () => screen.getByTestId('AddIcon').parentElement!;
const addTab = async () => {
    await act(async () => { fireEvent.click(addButton()); });
};
const pick = (name: RegExp) => fireEvent.click(screen.getByRole('button', {name}));
const closeTab = (tab: HTMLElement) => fireEvent.click(tab.querySelector('[role="button"]')!);

describe('WinchOpsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        reloadHome.mockResolvedValue();
    });

    it('shows the operator and the winches already loaded, without asking for them again', () => {
        renderPage();

        expect(screen.getByText('Winch Log')).toBeInTheDocument();
        expect(screen.getByText('SGT-2005')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Winch 1'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: /Winch 2\s*In use/})).toBeInTheDocument();
        expect(reloadHome).not.toHaveBeenCalled();
    });

    it('renders the Clerk user button instead of a sign-out button', () => {
        renderPage();
        expect(screen.getByTestId('user-button')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'Sign out'})).not.toBeInTheDocument();
    });

    it('can be switched to light mode from the top bar', () => {
        renderPage();
        expect(screen.getByRole('button', {name: 'Switch to light mode'})).toBeInTheDocument();
    });

    it('opens the picked winch in its tab', () => {
        renderPage();

        pick(/Winch 1/);

        expect(screen.getByTestId('open-winch-1')).toHaveTextContent('sqn1 SGT-2005');
        expect(screen.getByRole('tab')).toHaveTextContent('Winch 1');
        expect(screen.queryByText('Select a Winch')).not.toBeInTheDocument();
    });

    it('reloads the winches for each new tab, showing a spinner until they arrive', async () => {
        const reload = deferred();
        reloadHome.mockReturnValue(reload.promise);
        renderPage();
        pick(/Winch 1/);

        await addTab();
        expect(reloadHome).toHaveBeenCalledOnce();
        expect(screen.getByRole('progressbar')).toBeInTheDocument();
        expect(screen.getByTestId('open-winch-1')).toBeInTheDocument();

        await act(async () => reload.resolve());
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: /Winch 2/})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'Winch 1'})).not.toBeInTheDocument();
    });

    it('says when the winches cannot be reloaded, keeps open tabs, and tries again with the next tab', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        reloadHome.mockRejectedValueOnce(new Error('offline'));
        renderPage();
        pick(/Winch 1/);

        await addTab();
        expect(screen.getByText('Failed to load winches')).toBeInTheDocument();
        expect(consoleError).toHaveBeenCalledWith('Failed to load winches:', expect.any(Error));
        expect(screen.getByTestId('open-winch-1')).toBeInTheDocument();

        closeTab(screen.getAllByRole('tab')[1]);
        await addTab();
        expect(screen.queryByText('Failed to load winches')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: /Winch 2/})).toBeInTheDocument();
        consoleError.mockRestore();
    });

    it('allows no more tabs than there are winches', async () => {
        renderPage();

        await addTab();

        expect(screen.getAllByRole('tab')).toHaveLength(2);
        expect(addButton()).toBeDisabled();
    });

    it('lets a squadron with no winches look again', async () => {
        renderPage({...HOME, winches: []});
        expect(screen.getByText('No winches available for this squadron.')).toBeInTheDocument();

        await addTab();

        expect(reloadHome).toHaveBeenCalledOnce();
    });

    it('says so when every tab is closed', () => {
        renderPage();

        closeTab(screen.getByRole('tab'));

        expect(screen.queryByRole('tab')).not.toBeInTheDocument();
        expect(screen.getByText("No active winches. Click '+' to open a new tab.")).toBeInTheDocument();
    });

    it('moves to the last tab when the open one is closed, and stays put when another is', async () => {
        renderPage();
        await addTab();

        fireEvent.click(screen.getAllByRole('tab')[0]);
        expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');
        closeTab(screen.getAllByRole('tab')[1]);
        expect(screen.getByRole('tab')).toHaveAttribute('aria-selected', 'true');

        await addTab();
        closeTab(screen.getAllByRole('tab')[1]);
        expect(screen.getByRole('tab')).toHaveAttribute('aria-selected', 'true');
    });
});

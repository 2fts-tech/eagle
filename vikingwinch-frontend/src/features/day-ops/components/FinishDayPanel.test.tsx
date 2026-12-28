import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type React from 'react';
import {FinishDayPanel} from './FinishDayPanel.tsx';

const mockFinishDay = vi.fn();
let isSaving = false;
let actionError: string | null = null;

vi.mock('../hooks/useDayOps', () => ({
    useDayOps: () => ({finishDay: mockFinishDay, isSaving, actionError}),
}));

describe('FinishDayPanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockFinishDay.mockResolvedValue(true);
        isSaving = false;
        actionError = null;
    });

    const renderPanel = (props: Partial<React.ComponentProps<typeof FinishDayPanel>> = {}) =>
        render(<FinishDayPanel diHours={120} {...props}/>);

    it('opens a pop-up with Finish Day disabled and no download action', () => {
        renderPanel();
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        expect(screen.getByRole('dialog', {name: 'Finish Day'})).toBeVisible();
        expect(screen.getByRole('button', {name: 'Finish Day'})).toBeDisabled();
        expect(screen.queryByRole('button', {name: 'Download Log'})).not.toBeInTheDocument();
    });

    it('keeps the hours when the pop-up is closed and opened again', async () => {
        renderPanel();
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        fireEvent.change(screen.getByPlaceholderText('e.g. 126.2'), {target: {value: '126.2'}});

        fireEvent.click(screen.getByRole('button', {name: 'Close'}));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));

        expect(screen.getByPlaceholderText('e.g. 126.2')).toHaveValue(126.2);
    });

    it('shows validation while hours are not greater than DI hours', () => {
        renderPanel();
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        fireEvent.change(screen.getByPlaceholderText('e.g. 126.2'), {target: {value: '120'}});
        expect(screen.getByText('Must be greater than DI hours 120')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Finish Day'})).toBeDisabled();
    });

    it('submits valid finish-day hours', () => {
        renderPanel();
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        fireEvent.change(screen.getByPlaceholderText('e.g. 126.2'), {target: {value: '126.2'}});
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        expect(mockFinishDay).toHaveBeenCalledExactlyOnceWith(126.2);
    });

    it('leaves a failure that comes after closing to the error bar', async () => {
        let fail = () => {};
        mockFinishDay.mockReturnValue(new Promise<boolean>(resolve => { fail = () => resolve(false); }));
        renderPanel();
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        fireEvent.change(screen.getByPlaceholderText('e.g. 126.2'), {target: {value: '126.2'}});
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        fireEvent.click(screen.getByRole('button', {name: 'Close'}));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

        await act(async () => fail());
        // By now the last thing to fail may be a launch.
        actionError = 'Only the latest launch can be undone.';
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not show an error that came from something else, such as a launch', () => {
        actionError = 'The server could not be reached, so this may not have been saved.';
        renderPanel();
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('enables submission when finish hours are greater than decimal DI hours', () => {
        renderPanel({diHours: 126.2});
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        fireEvent.change(screen.getByPlaceholderText('e.g. 126.2'), {target: {value: '127'}});

        expect(screen.queryByText('Must be greater than DI hours 126.2')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Finish Day'})).toBeEnabled();
    });

    it('shows submitting state', () => {
        isSaving = true;
        renderPanel();
        fireEvent.click(screen.getByRole('button', {name: 'Finish Day'}));
        fireEvent.change(screen.getByPlaceholderText('e.g. 126.2'), {target: {value: '126.2'}});
        expect(screen.getByRole('button', {name: 'Submitting...'})).toBeDisabled();
    });
});

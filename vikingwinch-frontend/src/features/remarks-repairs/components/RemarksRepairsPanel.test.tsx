import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import RemarksRepairsPanel from './RemarksRepairsPanel.tsx';
import { postRemark } from '../api/remarksClient';
import type { DrumLaunchStatus } from '../types';

vi.mock('../api/remarksClient');

describe('RemarksRepairsPanel', () => {
    const mockDerived: DrumLaunchStatus = {
        leftLastRecord: {id: '1'},
        rightLastRecord: {id: '2'},
    };

    const renderPanel = () => render(<RemarksRepairsPanel winchId={7} onRefused={vi.fn()} derived={mockDerived} />);
    const openPopUp = () => fireEvent.click(screen.getByRole('button', {name: 'Remarks'}));

    it('offers remarks and not repairs', () => {
        renderPanel();
        expect(screen.getByRole('button', { name: /Remarks/i })).toBeInTheDocument();
        expect(screen.queryByText(/Repair/)).not.toBeInTheDocument();
    });

    it('opens the remarks form in a pop-up', () => {
        renderPanel();
        expect(screen.getByPlaceholderText('Enter launch remarks...')).not.toBeVisible();

        openPopUp();

        expect(screen.getByRole('dialog', {name: 'Remarks'})).toBeVisible();
        expect(screen.getByPlaceholderText('Enter launch remarks...')).toBeVisible();
    });

    it('keeps the remark and the drum when the pop-up is closed and opened again', async () => {
        renderPanel();
        openPopUp();
        fireEvent.change(screen.getByPlaceholderText('Enter launch remarks...'), {target: {value: 'PLF'}});
        fireEvent.click(screen.getByRole('button', {name: 'Right drum'}));

        fireEvent.click(screen.getByRole('button', {name: 'Close'}));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        openPopUp();

        expect(screen.getByPlaceholderText('Enter launch remarks...')).toHaveValue('PLF');
        expect(screen.getByRole('button', {name: 'Right drum'})).toHaveAttribute('aria-pressed', 'true');
    });

    it('says inside the pop-up why a remark was refused', async () => {
        vi.mocked(postRemark).mockRejectedValue(new Error('Remarks cannot be saved yet'));
        renderPanel();
        openPopUp();
        fireEvent.change(screen.getByPlaceholderText('Enter launch remarks...'), {target: {value: 'PLF'}});

        await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Submit Remark'})); });

        expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('alert'));
        expect(screen.getByRole('alert')).toHaveTextContent('Remarks cannot be saved yet');
    });
});

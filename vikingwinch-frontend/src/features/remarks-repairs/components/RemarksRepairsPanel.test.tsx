import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import RemarksRepairsPanel from './RemarksRepairsPanel.tsx';
import { postRemark } from '../api/remarksClient';
import { makeLaunch, makeRemark } from '../../../test/today';

vi.mock('../api/remarksClient');

describe('RemarksRepairsPanel', () => {
    const renderPanel = () => render(
        <RemarksRepairsPanel
            winchId={7}
            launches={{left: [makeLaunch('1')], right: [makeLaunch('2')]}}
            remarks={[makeRemark('a', {text: 'Windy'})]}
            onAdded={vi.fn()}
            onRefused={vi.fn()}
        />,
    );
    const openPopUp = () => fireEvent.click(screen.getByRole('button', {name: 'Remarks'}));

    it('offers remarks and not repairs', () => {
        renderPanel();
        expect(screen.getByRole('button', { name: /Remarks/i })).toBeInTheDocument();
        expect(screen.queryByText(/Repair/)).not.toBeInTheDocument();
    });

    it('opens the remarks form and the day\'s remarks in a pop-up', () => {
        renderPanel();
        expect(screen.getByPlaceholderText('Enter remarks...')).not.toBeVisible();

        openPopUp();

        expect(screen.getByRole('dialog', {name: 'Remarks'})).toBeVisible();
        expect(screen.getByRole('dialog')).toContainElement(screen.getByText('Windy'));
        expect(screen.getByPlaceholderText('Enter remarks...')).toBeVisible();
    });

    it('keeps the remark and the drum when the pop-up is closed and opened again', async () => {
        renderPanel();
        openPopUp();
        fireEvent.change(screen.getByPlaceholderText('Enter remarks...'), {target: {value: 'PLF'}});
        fireEvent.click(screen.getByRole('button', {name: 'Right drum'}));

        fireEvent.click(screen.getByRole('button', {name: 'Close'}));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        openPopUp();

        expect(screen.getByPlaceholderText('Enter remarks...')).toHaveValue('PLF');
        expect(screen.getByRole('button', {name: 'Right drum'})).toHaveAttribute('aria-pressed', 'true');
    });

    it('says inside the pop-up why a remark was refused', async () => {
        vi.mocked(postRemark).mockRejectedValue(new Error('Launch not found'));
        renderPanel();
        openPopUp();
        fireEvent.change(screen.getByPlaceholderText('Enter remarks...'), {target: {value: 'PLF'}});

        await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Submit Remark'})); });

        expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('alert'));
        expect(screen.getByRole('alert')).toHaveTextContent('Launch not found');
    });
});

import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { RemarksPanel } from './RemarksPanel.tsx';
import { makeLaunch, makeRemark } from '../../../test/today';

const onSave = vi.fn();

describe('RemarksPanel', () => {
    const renderPanel = () => render(
        <RemarksPanel
            launches={{left: [makeLaunch('1')], right: [makeLaunch('2')]}}
            remarks={[makeRemark('a', {text: 'Windy'}), makeRemark('b', {text: 'Undone', launch_id: 'gone'})]}
            pendingDrums={{left: false, right: false}}
            onSave={onSave}
        />,
    );
    const openPopUp = () => fireEvent.click(screen.getByRole('button', {name: 'Remarks'}));

    it('opens the remarks form and the day\'s remarks in a pop-up', () => {
        renderPanel();
        expect(screen.getByPlaceholderText('Enter remarks...')).not.toBeVisible();

        openPopUp();

        expect(screen.getByRole('dialog', {name: 'Remarks'})).toBeVisible();
        expect(screen.getByRole('dialog')).toContainElement(screen.getByText('Windy'));
        expect(screen.getByPlaceholderText('Enter remarks...')).toBeVisible();
    });

    it('leaves out a remark whose launch has been undone', () => {
        renderPanel();

        expect(screen.getAllByRole('listitem', {hidden: true})).toHaveLength(1);
        expect(screen.queryByText('Undone')).not.toBeInTheDocument();
    });

    it('sends a repair to its own button, as it needs signatures', async () => {
        renderPanel();
        openPopUp();
        fireEvent.change(screen.getByPlaceholderText('Enter remarks...'), {target: {value: 'Repair: broken cable'}});

        await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Submit Remark'})); });

        expect(onSave).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('Add this with the Repairs button instead.');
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
        onSave.mockResolvedValue('Launch not found');
        renderPanel();
        openPopUp();
        fireEvent.change(screen.getByPlaceholderText('Enter remarks...'), {target: {value: 'PLF'}});

        await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Submit Remark'})); });

        expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('alert'));
        expect(screen.getByRole('alert')).toHaveTextContent('Launch not found');
    });
});

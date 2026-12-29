import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {RepairsPanel} from './RepairsPanel.tsx';
import type {Repair} from '../../../core/types';
import {deferred} from '../../../test/deferred';
import {BLOGGS, JONES, makeLaunch, makeRepair} from '../../../test/today';

const onSave = vi.fn();
const onDelete = vi.fn();
const ANY_ID = expect.stringMatching(/^[0-9a-f-]{36}$/);
const ROLES = ['Worker', 'Supervisor', 'Neither'];

const renderPanel = (repairs: Repair[] = []) => render(
    <RepairsPanel
        launches={{left: [makeLaunch('1')], right: [makeLaunch('2')]}}
        pendingDrums={{left: false, right: false}}
        repairs={repairs}
        onSave={onSave}
        onDelete={onDelete}
    />,
);
const field = () => screen.getByPlaceholderText('What was repaired?');
const type = (value: string) => fireEvent.change(field(), {target: {value}});
const choose = (name: string) => fireEvent.click(screen.getByRole('button', {name}));
const addButton = () => screen.getByRole('button', {name: 'Add Repair'});
const add = async () => {
    await act(async () => { fireEvent.click(addButton()); });
};
const openPopUp = () => choose('Repairs');
const chosenRole = () => ROLES.filter(role => screen.getByRole('button', {name: role}).getAttribute('aria-pressed') === 'true');

describe('RepairsPanel', () => {
    beforeEach(() => {
        onSave.mockReset().mockResolvedValue(null);
        onDelete.mockReset().mockResolvedValue(null);
    });

    it('opens the form and the day\'s repairs in a pop-up', () => {
        renderPanel([makeRepair('a', {text: 'New rope'})]);
        expect(field()).not.toBeVisible();

        openPopUp();

        expect(screen.getByRole('dialog', {name: 'Repairs'})).toBeVisible();
        expect(field()).toBeVisible();
        expect(screen.getByRole('list', {name: "Today's repairs"})).toHaveTextContent('New rope');
    });

    it.each([
        ['Worker', 'worker', 'Adding it signs it as the worker.'],
        ['Supervisor', 'supervisor', 'Adding it signs it as the supervisor.'],
        ['Neither', null, null],
    ])('adds a repair as %s', async (name, signingAs, note) => {
        renderPanel();
        openPopUp();
        type('New rope');
        choose(name);
        if (note) expect(screen.getByText(note)).toBeInTheDocument();
        else expect(screen.queryByText(/Adding it signs it/)).not.toBeInTheDocument();

        await add();

        expect(onSave).toHaveBeenCalledExactlyOnceWith({id: ANY_ID, text: 'New rope', launch_id: '1', signing_as: signingAs});
    });

    it('adds a repair to no launch', async () => {
        renderPanel();
        openPopUp();
        type('New rope');
        choose('No launch');
        choose('Neither');

        await add();

        expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({launch_id: null}));
    });

    it('never signs by default, not for the first repair and not for the next one', async () => {
        renderPanel();
        openPopUp();
        type('New rope');
        expect(chosenRole()).toEqual([]);
        expect(addButton()).toBeDisabled();
        choose('Worker');
        await add();

        type('New shackle');

        expect(chosenRole()).toEqual([]);
        expect(addButton()).toBeDisabled();
    });

    it('says inside the pop-up why a repair was not saved, and keeps it for another try', async () => {
        onSave.mockResolvedValue('Launch not found');
        renderPanel();
        openPopUp();
        type('New rope');
        choose('Worker');

        await add();

        expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Launch not found');
        expect(field()).toHaveValue('New rope');
        expect(chosenRole()).toEqual(['Worker']);
        expect(addButton()).toBeEnabled();
    });

    it('sends a new repair when the role is changed after a lost reply, as the server would keep the old one', async () => {
        onSave.mockResolvedValue('The server could not be reached');
        renderPanel();
        openPopUp();
        type('New rope');
        choose('Worker');
        await add();
        choose('Supervisor');
        await add();

        const [first, second] = onSave.mock.calls.map(([repair]) => repair);
        expect(second.signing_as).toBe('supervisor');
        expect(second.id).not.toBe(first.id);
    });

    it('shows who has signed each repair, and who is still missing', () => {
        renderPanel([
            makeRepair('a', {worker: null, supervisor: null}),
            makeRepair('b', {worker: JONES, supervisor: null}),
            makeRepair('c', {worker: JONES, supervisor: BLOGGS}),
        ]);
        openPopUp();

        const signatures = screen.getAllByRole('listitem').map(item =>
            ['Worker', 'Supervisor'].map(role => within(item).getByText(new RegExp(`^${role}:`)).textContent));
        expect(signatures).toEqual([
            ['Worker: Geronimo Jones', 'Supervisor: Charlie Bloggs'],
            ['Worker: Geronimo Jones', 'Supervisor: Not signed yet'],
            ['Worker: Not signed yet', 'Supervisor: Not signed yet'],
        ]);
    });

    const item = (text: string) => within(screen.getByText(text).closest('li')!);
    const press = async (text: string, name: string) => {
        await act(async () => { fireEvent.click(item(text).getByRole('button', {name})); });
    };

    it('offers to delete only the repairs that the server says the operator can delete', () => {
        renderPanel([makeRepair('a', {text: 'Mine'}), makeRepair('b', {text: 'Not mine', can_delete: false})]);
        openPopUp();

        expect(item('Mine').getByRole('button', {name: 'Delete'})).toBeEnabled();
        expect(item('Not mine').queryByRole('button')).not.toBeInTheDocument();
    });

    it('deletes a repair with one tap, and takes no second one meanwhile', async () => {
        const reply = deferred<string | null>();
        onDelete.mockReturnValue(reply.promise);
        renderPanel([makeRepair('a', {text: 'New rope'}), makeRepair('b', {text: 'New shackle'})]);
        openPopUp();

        await press('New rope', 'Delete');

        expect(onDelete).toHaveBeenCalledExactlyOnceWith('a');
        expect(item('New rope').getByRole('button', {name: 'Deleting...'})).toBeDisabled();
        expect(item('New shackle').getByRole('button', {name: 'Delete'})).toBeEnabled();
        await act(async () => reply.resolve(null));
    });

    it('says under the repair why it was not deleted, until it is tried again', async () => {
        onDelete.mockResolvedValueOnce('The server could not be reached');
        renderPanel([makeRepair('a', {text: 'New rope'}), makeRepair('b', {text: 'New shackle'})]);
        openPopUp();

        await press('New rope', 'Delete');

        expect(item('New rope').getByRole('alert')).toHaveTextContent('The server could not be reached');
        await press('New rope', 'Delete');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('lets the operator close the reason, as a repair someone else has signed has no Delete to try again', async () => {
        onDelete.mockResolvedValue('Someone else has signed this repair, so it cannot be deleted.');
        renderPanel([makeRepair('a', {text: 'New rope'})]);
        openPopUp();
        await press('New rope', 'Delete');

        await press('New rope', 'Close');

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('keeps what was typed when the pop-up is closed and opened again', async () => {
        renderPanel();
        openPopUp();
        type('New rope');
        choose('Supervisor');

        choose('Close');
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        openPopUp();

        expect(field()).toHaveValue('New rope');
        expect(chosenRole()).toEqual(['Supervisor']);
    });
});

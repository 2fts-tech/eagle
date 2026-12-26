import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {RepairsPanel} from './RepairsPanel.tsx';
import {postRepair} from '../api/remarksClient';
import {ApiError} from '../../../core/http/fetchClient';
import {deferred} from '../../../test/deferred';
import type {DrumLaunchStatus} from '../types';
import type {Person} from '../../../core/types';

vi.mock('../api/remarksClient', () => ({postRepair: vi.fn()}));

const CREW: Person[] = [
    {service_no: '123', name: 'Joe Bloggs'},
    {service_no: '456', name: 'Sarah Jenkins'},
];
const onRefused = vi.fn();
const BOTH_DRUMS: DrumLaunchStatus = {leftLastRecord: {id: '1'}, rightLastRecord: {id: '2'}};
const REPAIR = {text: 'weak link', worker_sn: '123', supervisor_sn: '456'};

const renderPanel = () => render(<RepairsPanel winchId={7} onRefused={onRefused} derived={BOTH_DRUMS} crew={CREW}/>);
const field = () => screen.getByPlaceholderText('Describe the repair carried out...');
const describeRepair = (value: string) => fireEvent.change(field(), {target: {value}});
const choose = (role: 'worker' | 'supervisor', name: string) => {
    fireEvent.mouseDown(screen.getAllByRole('combobox')[role === 'worker' ? 0 : 1]);
    fireEvent.click(within(screen.getByRole('listbox')).getByText(name));
};
const fillIn = () => {
    describeRepair('weak link');
    choose('worker', 'Joe Bloggs');
    choose('supervisor', 'Sarah Jenkins');
};
const button = (name = 'Sign as Supervisor') => screen.getByRole('button', {name, hidden: true});
const submit = async (name?: string) => {
    await act(async () => { fireEvent.click(button(name)); });
};

describe('RepairsPanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(postRepair).mockResolvedValue();
    });

    it('adds the repair to the last launch on the left drum, then clears the form', async () => {
        renderPanel();
        fillIn();

        await submit();

        expect(postRepair).toHaveBeenCalledExactlyOnceWith(7, '1', REPAIR);
        expect(field()).toHaveValue('');
        const [worker, supervisor] = screen.getAllByRole('combobox', {hidden: true});
        expect(worker).toHaveTextContent('Select worker...');
        expect(supervisor).toHaveTextContent('Select supervisor...');
    });

    it('adds the repair to the last launch on the right drum when that is chosen', async () => {
        renderPanel();
        fillIn();
        fireEvent.click(screen.getByRole('button', {name: /Right/, hidden: true}));

        await submit();

        expect(postRepair).toHaveBeenCalledExactlyOnceWith(7, '2', REPAIR);
    });

    it('ignores a second tap while the first repair is being sent', async () => {
        const reply = deferred();
        vi.mocked(postRepair).mockReturnValue(reply.promise);
        renderPanel();
        fillIn();

        await submit();
        expect(button('Submitting...')).toBeDisabled();
        await submit('Submitting...');
        expect(postRepair).toHaveBeenCalledOnce();

        await act(async () => reply.resolve());
        fillIn();
        expect(button()).toBeEnabled();
    });

    it.each([
        [new Error('Launch not found'), 'Launch not found'],
        ['not an error', 'Failed to submit repair'],
    ])('shows why the repair was not saved and keeps the form for another try', async (error, message) => {
        vi.mocked(postRepair).mockRejectedValueOnce(error);
        renderPanel();
        fillIn();

        await submit();
        expect(screen.getByText(message)).toBeInTheDocument();
        expect(field()).toHaveValue('weak link');

        await submit();
        expect(postRepair).toHaveBeenCalledTimes(2);
        expect(screen.queryByText(message)).not.toBeInTheDocument();
    });

    it.each([
        ['loads the day again when the repair is refused', new ApiError(404, 'Launch not found'), 1],
        ['does not when the server cannot be reached', new TypeError('Failed to fetch'), 0],
    ])('%s', async (_name, error, times) => {
        vi.mocked(postRepair).mockRejectedValue(error);
        renderPanel();
        fillIn();

        await submit();

        expect(onRefused).toHaveBeenCalledTimes(times);
        expect(screen.getByText(error.message)).toBeInTheDocument();
        expect(field()).toHaveValue('weak link');
    });

    it('needs a description, a worker, a supervisor and a launch', () => {
        const {rerender} = renderPanel();
        expect(button()).toBeDisabled();
        describeRepair('weak link');
        expect(button()).toBeDisabled();
        choose('worker', 'Joe Bloggs');
        expect(button()).toBeDisabled();
        choose('supervisor', 'Sarah Jenkins');
        expect(button()).toBeEnabled();

        rerender(<RepairsPanel winchId={7} onRefused={onRefused} derived={{leftLastRecord: null}} crew={CREW}/>);
        expect(screen.getByText('No launches yet')).toBeInTheDocument();
        expect(button()).toBeDisabled();
    });

    it('does not offer the worker as the supervisor', () => {
        renderPanel();
        choose('worker', 'Joe Bloggs');

        fireEvent.mouseDown(screen.getAllByRole('combobox')[1]);

        const options = within(screen.getByRole('listbox'));
        expect(options.getByText('Joe Bloggs')).toHaveAttribute('aria-disabled', 'true');
        expect(options.getByText('Sarah Jenkins')).not.toHaveAttribute('aria-disabled');
    });
});

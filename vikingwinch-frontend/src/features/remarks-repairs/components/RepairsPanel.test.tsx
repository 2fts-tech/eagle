import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {RepairsPanel} from './RepairsPanel.tsx';
import {postRepair} from '../api/remarksClient';
import {getOperatorsForSquadron} from '../../../core/http/operatorsClient.ts';
import {deferred} from '../../../test/deferred';
import type {DrumLaunchStatus} from '../types';
import type {OperatorRead} from '../../../core/types';

vi.mock('../api/remarksClient', () => ({postRepair: vi.fn()}));
vi.mock('../../../core/http/operatorsClient.ts', () => ({getOperatorsForSquadron: vi.fn()}));

const OPERATORS: OperatorRead[] = [
    {service_no: '123', name: 'Joe Bloggs', squadron_id: 'sqn1'},
    {service_no: '456', name: 'Sarah Jenkins', squadron_id: 'sqn1'},
];
const BOTH_DRUMS: DrumLaunchStatus = {leftLastRecord: {id: 1}, rightLastRecord: {id: 2}};
const REPAIR = {text: 'weak link', worker_sn: '123', supervisor_sn: '456'};

const renderPanel = async (derived = BOTH_DRUMS, squadronId = 'sqn1') => {
    const panel = render(<RepairsPanel winchId={7} derived={derived} squadronId={squadronId}/>);
    await act(async () => {});
    return panel;
};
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
        vi.mocked(getOperatorsForSquadron).mockResolvedValue(OPERATORS);
        vi.mocked(postRepair).mockResolvedValue();
    });

    it('adds the repair to the last launch on the left drum, then clears the form', async () => {
        await renderPanel();
        fillIn();

        await submit();

        expect(getOperatorsForSquadron).toHaveBeenCalledWith('sqn1', expect.any(AbortSignal));
        expect(postRepair).toHaveBeenCalledExactlyOnceWith(7, 1, REPAIR);
        expect(field()).toHaveValue('');
        expect(screen.getByText('Select worker...')).toBeInTheDocument();
        expect(screen.getByText('Select supervisor...')).toBeInTheDocument();
    });

    it('adds the repair to the last launch on the right drum when that is chosen', async () => {
        await renderPanel();
        fillIn();
        fireEvent.click(screen.getByRole('button', {name: /Right/, hidden: true}));

        await submit();

        expect(postRepair).toHaveBeenCalledExactlyOnceWith(7, 2, REPAIR);
    });

    it('ignores a second tap while the first repair is being sent', async () => {
        const reply = deferred();
        vi.mocked(postRepair).mockReturnValue(reply.promise);
        await renderPanel();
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
        await renderPanel();
        fillIn();

        await submit();
        expect(screen.getByText(message)).toBeInTheDocument();
        expect(field()).toHaveValue('weak link');

        await submit();
        expect(postRepair).toHaveBeenCalledTimes(2);
        expect(screen.queryByText(message)).not.toBeInTheDocument();
    });

    it('needs a description, a worker, a supervisor and a launch', async () => {
        const {rerender} = await renderPanel();
        expect(button()).toBeDisabled();
        describeRepair('weak link');
        expect(button()).toBeDisabled();
        choose('worker', 'Joe Bloggs');
        expect(button()).toBeDisabled();
        choose('supervisor', 'Sarah Jenkins');
        expect(button()).toBeEnabled();

        rerender(<RepairsPanel winchId={7} derived={{leftLastRecord: null}} squadronId="sqn1"/>);
        expect(screen.getByText('No launches yet')).toBeInTheDocument();
        expect(button()).toBeDisabled();
    });

    it('does not offer the worker as the supervisor', async () => {
        await renderPanel();
        choose('worker', 'Joe Bloggs');

        fireEvent.mouseDown(screen.getAllByRole('combobox')[1]);

        const options = within(screen.getByRole('listbox'));
        expect(options.getByText('Joe Bloggs')).toHaveAttribute('aria-disabled', 'true');
        expect(options.getByText('Sarah Jenkins')).not.toHaveAttribute('aria-disabled');
    });

    it('says when the operators cannot be loaded', async () => {
        vi.mocked(getOperatorsForSquadron).mockRejectedValue(new Error('API fail'));

        await renderPanel();

        expect(screen.getByText('Failed to load operators')).toBeInTheDocument();
    });

    it('does not load operators without a squadron', async () => {
        await renderPanel(BOTH_DRUMS, '');

        expect(getOperatorsForSquadron).not.toHaveBeenCalled();
    });

    it('stops loading operators when it closes', async () => {
        vi.mocked(getOperatorsForSquadron).mockReturnValue(new Promise(() => {}));
        const {unmount} = await renderPanel();

        unmount();

        expect(vi.mocked(getOperatorsForSquadron).mock.calls[0][1]?.aborted).toBe(true);
    });
});

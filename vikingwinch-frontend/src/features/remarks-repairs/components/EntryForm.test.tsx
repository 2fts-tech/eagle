import {act, fireEvent, render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {EntryForm} from './EntryForm.tsx';
import {deferred} from '../../../test/deferred';
import {makeLaunch} from '../../../test/today';
import type {DrumLaunches} from '../../../core/types';

const onSave = vi.fn();
const BOTH_DRUMS: DrumLaunches = {left: [makeLaunch('0'), makeLaunch('1')], right: [makeLaunch('2')]};
const ANY_ID = expect.stringMatching(/^[0-9a-f-]{36}$/);

const panel = (launches = BOTH_DRUMS, pendingDrums = {left: false, right: false}, extra = {}, isReady = true) =>
    <EntryForm
        launches={launches}
        pendingDrums={pendingDrums}
        placeholder="Enter remarks..."
        submitLabel="Submit Remark"
        extra={extra}
        isReady={isReady}
        onSave={onSave}
    />;
const field = () => screen.getByPlaceholderText('Enter remarks...');
const type = (value: string) => fireEvent.change(field(), {target: {value}});
const choose = (name: string) => fireEvent.click(screen.getByRole('button', {name}));
const submit = async () => {
    await act(async () => { fireEvent.click(screen.getByRole('button', {name: /Submit/})); });
};
const sentIds = () => onSave.mock.calls.map(([remark]) => remark.id);

describe('EntryForm', () => {
    beforeEach(() => {
        onSave.mockReset().mockResolvedValue(null);
    });

    it('adds the remark to the last launch on the left drum, then clears the text', async () => {
        render(panel());
        type('Late release');
        expect(screen.getByText('For launch 1')).toBeInTheDocument();

        await submit();

        expect(onSave).toHaveBeenCalledExactlyOnceWith({id: ANY_ID, text: 'Late release', launch_id: '1'});
        expect(field()).toHaveValue('');
    });

    it('adds the remark to no launch when that is chosen, even before the first launch', async () => {
        render(panel({left: [], right: []}));
        type('Windy');
        choose('No launch');
        expect(screen.queryByText('No launches yet')).not.toBeInTheDocument();

        await submit();

        expect(onSave).toHaveBeenCalledExactlyOnceWith({id: ANY_ID, text: 'Windy', launch_id: null});
    });

    it('stops at the length the server allows', () => {
        render(panel());

        expect(field()).toHaveAttribute('maxlength', '1000');
    });

    it('adds the remark to the last launch on the right drum when that is chosen', async () => {
        render(panel({...BOTH_DRUMS, right: [makeLaunch('2', {number: null, is_burn: true})]}));
        type('Late release');
        choose('Right drum');
        expect(screen.getByText('For the last burn')).toBeInTheDocument();

        await submit();

        expect(onSave).toHaveBeenCalledExactlyOnceWith({id: ANY_ID, text: 'Late release', launch_id: '2'});
    });

    it('takes no second tap and no typing while a remark is being sent', async () => {
        const reply = deferred<string | null>();
        onSave.mockReturnValue(reply.promise);
        render(panel());
        type('Late release');

        await submit();
        expect(screen.getByRole('button', {name: 'Submitting...'})).toBeDisabled();
        expect(field()).toBeDisabled(); // or the reply would clear what was typed
        await submit();
        expect(onSave).toHaveBeenCalledOnce();

        await act(async () => reply.resolve(null));
        type('Another');
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeEnabled();
    });

    it('shows why the remark was not saved and keeps the text for another try', async () => {
        onSave.mockResolvedValueOnce('Launch not found');
        render(panel());
        type('Late release');

        await submit();
        expect(screen.getByRole('alert')).toHaveTextContent('Launch not found');
        expect(field()).toHaveValue('Late release');

        await submit();
        expect(onSave).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('sends the same remark again after a failure, so the server cannot save it twice', async () => {
        onSave.mockResolvedValueOnce('The server could not be reached');
        render(panel());
        type('Late release');
        await submit();
        await submit();
        type('Late release');
        await submit();

        const [first, again, next] = sentIds();
        expect(again).toBe(first);
        expect(next).not.toBe(first);
    });

    it.each([
        ['text', () => type('Late release, 900 ft')],
        ['launch', () => choose('Right drum')],
    ])('sends a new remark when the %s is changed after a failure', async (_name, change) => {
        onSave.mockResolvedValue('The server could not be reached');
        render(panel());
        type('Late release');
        await submit();
        change();
        await submit();

        const [first, second] = sentIds();
        expect(second).not.toBe(first);
    });

    it('waits while a launch or an undo on the chosen drum is being sent', () => {
        render(panel(BOTH_DRUMS, {left: true, right: false}));
        type('Late release');
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeDisabled();
        expect(screen.getByText('Waiting for the last launch or undo...')).toBeInTheDocument();

        choose('Right drum');
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeEnabled();
        choose('No launch');
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeEnabled();
    });

    it('cannot be sent with no launch on the drum or no text', () => {
        render(panel({left: [], right: [makeLaunch('2')]}));
        type('Late release');
        expect(screen.getByText('No launches yet')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeDisabled();

        choose('Right drum');
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeEnabled();
        type('  ');
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeDisabled();
    });

    it('sends its extra fields too, as a new entry when they are changed after a failure', async () => {
        onSave.mockResolvedValue('The server could not be reached');
        const withColour = (colour: string) => panel(BOTH_DRUMS, undefined, {colour});
        const {rerender} = render(withColour('red'));
        type('Late release');
        await submit();
        await submit();
        rerender(withColour('blue'));
        await submit();

        expect(onSave.mock.calls.map(([entry]) => entry.colour)).toEqual(['red', 'red', 'blue']);
        const [first, again, changed] = sentIds();
        expect(again).toBe(first);
        expect(changed).not.toBe(first);
    });

    it('cannot be sent until the rest of the form is ready', () => {
        render(panel(BOTH_DRUMS, undefined, {}, false));
        type('Late release');

        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeDisabled();
    });
});

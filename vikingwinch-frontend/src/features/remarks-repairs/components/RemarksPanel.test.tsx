import {act, fireEvent, render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {RemarksPanel} from './RemarksPanel.tsx';
import {postRemark} from '../api/remarksClient';
import {ApiError} from '../../../core/http/fetchClient';
import {deferred} from '../../../test/deferred';
import type {DrumLaunchStatus} from '../types';

vi.mock('../api/remarksClient', () => ({postRemark: vi.fn()}));

const onRefused = vi.fn();
const BOTH_DRUMS: DrumLaunchStatus = {leftLastRecord: {id: '1'}, rightLastRecord: {id: '2'}};

const renderPanel = (derived = BOTH_DRUMS) => render(<RemarksPanel winchId={7} onRefused={onRefused} derived={derived}/>);
const field = () => screen.getByPlaceholderText('Enter launch remarks...');
const type = (value: string) => fireEvent.change(field(), {target: {value}});
const submit = async () => {
    await act(async () => { fireEvent.click(screen.getByRole('button', {name: /Submit/})); });
};

describe('RemarksPanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(postRemark).mockResolvedValue();
    });

    it('adds the remark to the last launch on the left drum, then clears the text', async () => {
        renderPanel();
        type('Late release');

        await submit();

        expect(postRemark).toHaveBeenCalledExactlyOnceWith(7, '1', 'Late release');
        expect(field()).toHaveValue('');
    });

    it('adds the remark to the last launch on the right drum when that is chosen', async () => {
        renderPanel();
        type('Late release');
        fireEvent.click(screen.getByRole('button', {name: /Right/}));

        await submit();

        expect(postRemark).toHaveBeenCalledExactlyOnceWith(7, '2', 'Late release');
    });

    it('ignores a second tap while the first remark is being sent', async () => {
        const reply = deferred();
        vi.mocked(postRemark).mockReturnValue(reply.promise);
        renderPanel();
        type('Late release');

        await submit();
        expect(screen.getByRole('button', {name: 'Submitting...'})).toBeDisabled();
        await submit();
        expect(postRemark).toHaveBeenCalledOnce();

        await act(async () => reply.resolve());
        type('Another');
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeEnabled();
    });

    it.each([
        [new Error('Launch not found'), 'Launch not found'],
        ['not an error', 'Failed to submit remark'],
    ])('shows why the remark was not saved and keeps the text for another try', async (error, message) => {
        vi.mocked(postRemark).mockRejectedValueOnce(error);
        renderPanel();
        type('Late release');

        await submit();
        expect(screen.getByText(message)).toBeInTheDocument();
        expect(field()).toHaveValue('Late release');

        await submit();
        expect(postRemark).toHaveBeenCalledTimes(2);
        expect(screen.queryByText(message)).not.toBeInTheDocument();
    });

    it.each([
        ['loads the day again when the remark is refused', new ApiError(404, 'Launch not found'), 1],
        ['does not when the server cannot be reached', new TypeError('Failed to fetch'), 0],
    ])('%s', async (_name, error, times) => {
        vi.mocked(postRemark).mockRejectedValue(error);
        renderPanel();
        type('Late release');

        await submit();

        expect(onRefused).toHaveBeenCalledTimes(times);
        expect(screen.getByText(error.message)).toBeInTheDocument();
        expect(field()).toHaveValue('Late release');
    });

    it('cannot be sent with no launch on the drum or no text', () => {
        renderPanel({leftLastRecord: null, rightLastRecord: {id: '2'}});
        type('Late release');
        expect(screen.getByText('No launches yet')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeDisabled();

        fireEvent.click(screen.getByRole('button', {name: /Right/}));
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeEnabled();
        type('  ');
        expect(screen.getByRole('button', {name: 'Submit Remark'})).toBeDisabled();
    });

    it('refuses a repair, which has to name who supervised it', async () => {
        renderPanel();
        type('Repair: broken cable');

        await submit();

        expect(postRemark).not.toHaveBeenCalled();
        expect(screen.getByText('Repairs cannot be recorded in the app yet')).toBeInTheDocument();
    });
});

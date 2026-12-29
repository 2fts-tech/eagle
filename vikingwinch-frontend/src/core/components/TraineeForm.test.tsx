import {act, fireEvent, render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {TraineeForm} from './TraineeForm';
import {ApiError} from '../http/fetchClient';
import {getInitials} from '../http/peopleClient';
import {deferred} from '../../test/deferred';

vi.mock('../http/peopleClient');

const NOT_FOUND = 'No one in your squadron has that number. Check it.';
const onSubmit = vi.fn();
const form = (props = {}) => (
    <TraineeForm operatorSn="OFF-1001" submitLabel="Add trainee" isSaving={false} onSubmit={onSubmit} {...props}/>
);
const box = () => screen.getByLabelText("Trainee's service number");
const type = (value: string) => fireEvent.change(box(), {target: {value}});
const press = async (name: string) => {
    await act(async () => { fireEvent.click(screen.getByRole('button', {name})); });
};

describe('TraineeForm', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(getInitials).mockResolvedValue('E.C.');
        onSubmit.mockResolvedValue(true);
    });

    it('asks whether the initials are right before it submits the number', async () => {
        render(form());
        type('CDT-3042');

        await press('Add trainee');

        expect(screen.getByRole('alert')).toHaveTextContent('Is this E.C.?');
        expect(screen.getByText('CDT-3042')).toBeInTheDocument();
        expect(onSubmit).not.toHaveBeenCalled();

        await press('Yes');

        expect(onSubmit).toHaveBeenCalledExactlyOnceWith('CDT-3042');
        expect(box()).toHaveValue('');
    });

    it('brings the number back to correct it after a "No"', async () => {
        render(form());
        type('CDT-3042');
        await press('Add trainee');

        await press('No');

        expect(box()).toHaveValue('CDT-3042');
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('ignores spaces and small letters in the number', async () => {
        render(form());
        type(' cdt- 3042 ');

        await press('Add trainee');
        await press('Yes');

        expect(getInitials).toHaveBeenCalledExactlyOnceWith('CDT-3042');
        expect(onSubmit).toHaveBeenCalledExactlyOnceWith('CDT-3042');
    });

    it.each([
        ['the number is refused', new ApiError(404, NOT_FOUND), NOT_FOUND],
        ['there is no signal', new TypeError('Failed to fetch'), 'The server could not be reached. Try again.'],
    ])('keeps the number and says why when %s', async (_, failure, message) => {
        vi.mocked(getInitials).mockRejectedValueOnce(failure);
        render(form());
        type('CDT-3042');

        await press('Add trainee');

        expect(screen.getByRole('alert')).toHaveTextContent(message);
        expect(box()).toHaveValue('CDT-3042');
        expect(onSubmit).not.toHaveBeenCalled();

        type('CDT-3043');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it("refuses the operator's own number without looking it up", async () => {
        render(form());
        type('off-1001');

        await press('Add trainee');

        expect(screen.getByRole('alert')).toHaveTextContent('You cannot be your own trainee.');
        expect(getInitials).not.toHaveBeenCalled();
    });

    it("refuses the current trainee's number without looking it up", async () => {
        render(form({traineeSn: 'CDT-3042'}));
        type('cdt-3042');

        await press('Add trainee');

        expect(screen.getByRole('alert')).toHaveTextContent('They are already your trainee.');
        expect(getInitials).not.toHaveBeenCalled();
    });

    it('keeps the keyboard in the form from the box to the question and back', async () => {
        const reply = deferred<string>();
        vi.mocked(getInitials).mockReturnValue(reply.promise);
        render(form());
        expect(box()).not.toHaveFocus();
        type('CDT-3042');
        box().focus();

        await act(async () => { fireEvent.submit(box()); });
        expect(box()).toHaveFocus();

        await act(async () => reply.resolve('E.C.'));
        expect(screen.getByRole('button', {name: 'No'})).toHaveFocus();

        await press('No');
        expect(box()).toHaveFocus();
    });

    it.each(['', '  '])('cannot be sent with "%s" unless a trainee is optional', async (empty) => {
        const {rerender} = render(form());
        type(empty);
        expect(screen.getByRole('button', {name: 'Add trainee'})).toBeDisabled();

        rerender(form({optional: true}));
        await press('Add trainee');

        expect(onSubmit).toHaveBeenCalledExactlyOnceWith(null);
        expect(getInitials).not.toHaveBeenCalled();
    });

    it('cannot be changed or sent again during the check', async () => {
        const reply = deferred<string>();
        vi.mocked(getInitials).mockReturnValue(reply.promise);
        render(form());
        type('CDT-3042');
        await press('Add trainee');

        expect(box()).toHaveAttribute('readonly');
        expect(screen.getByRole('button', {name: 'Checking...'})).toBeDisabled();

        await act(async () => reply.resolve('E.C.'));
        expect(screen.getByText('Is this E.C.?')).toBeInTheDocument();
    });

    it('cannot be answered twice while it is being saved', async () => {
        const {rerender} = render(form());
        type('CDT-3042');
        await press('Add trainee');

        rerender(form({isSaving: true}));

        expect(screen.getByRole('button', {name: 'Yes'})).toBeDisabled();
        expect(screen.getByRole('button', {name: 'No'})).toBeDisabled();
    });

    it('keeps the question open when the trainee was not saved', async () => {
        onSubmit.mockResolvedValue(false);
        render(form());
        type('CDT-3042');
        await press('Add trainee');

        await press('Yes');

        expect(screen.getByText('Is this E.C.?')).toBeInTheDocument();
    });
});

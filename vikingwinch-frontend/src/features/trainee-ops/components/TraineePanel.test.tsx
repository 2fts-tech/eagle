import {act, fireEvent, render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {TraineePanel} from './TraineePanel';
import {getInitials} from '../../../core/http/peopleClient';

vi.mock('../../../core/http/peopleClient');

const changeTrainee = vi.fn();
const panel = (traineeSn: string | null, props = {}) => (
    <TraineePanel
        operatorSn="OP1"
        operatorName="Geronimo Jones"
        traineeSn={traineeSn}
        activeDriverSn="OP1"
        setActiveDriver={vi.fn()}
        isSaving={false}
        error={null}
        onChangeTrainee={changeTrainee}
        {...props}
    />
);
/** Finds only what the user can reach, so everything but the first button needs the pop-up open. */
const press = async (name: string) => {
    await act(async () => { fireEvent.click(screen.getByRole('button', {name})); });
};

describe('TraineePanel', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(getInitials).mockResolvedValue('E.C.');
        changeTrainee.mockResolvedValue(true);
    });

    it.each([
        [null, 'Add trainee'],
        ['OP2', 'Change trainee'],
    ])('with trainee %s, "%s" asks for a number and its initials', async (current, button) => {
        render(panel(current));
        await press('Trainee');
        fireEvent.change(screen.getByLabelText("Trainee's service number"), {target: {value: 'CDT-3042'}});

        await press(button);
        await press('Yes');

        expect(changeTrainee).toHaveBeenCalledExactlyOnceWith('CDT-3042');
    });

    it('removes the trainee', async () => {
        render(panel('OP2'));
        await press('Trainee');

        await press('Remove trainee');

        expect(changeTrainee).toHaveBeenCalledExactlyOnceWith(null);
    });

    it('says why a change was refused when the pop-up was closed and opened again meanwhile', async () => {
        const {rerender} = render(panel('OP2'));
        await press('Trainee');
        await press('Remove trainee');
        rerender(panel('OP2', {isSaving: true}));
        await press('Close');
        fireEvent.click(screen.getByRole('button', {name: 'Trainee', hidden: true}));

        rerender(panel('OP2', {error: 'The day has already been finished.'}));

        expect(screen.getByRole('alert')).toHaveTextContent('The day has already been finished.');
    });

    it('takes the reason away once another number is checked', async () => {
        changeTrainee.mockResolvedValue(false);
        render(panel('OP2', {error: 'The server could not be reached.'}));
        await press('Trainee');
        await press('Remove trainee');
        expect(screen.getByRole('alert')).toHaveTextContent('The server could not be reached.');
        fireEvent.change(screen.getByLabelText("Trainee's service number"), {target: {value: 'CDT-3042'}});

        await press('Change trainee');

        expect(screen.getByRole('alert')).toHaveTextContent('Is this E.C.?');
    });

    it('forgets what was typed about a trainee who is gone', async () => {
        const {rerender} = render(panel('OP2'));
        await press('Trainee');
        fireEvent.change(screen.getByLabelText("Trainee's service number"), {target: {value: 'OP2'}});
        await press('Change trainee');
        expect(screen.getByRole('alert')).toHaveTextContent('They are already your trainee.');

        rerender(panel(null));

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByLabelText("Trainee's service number")).toHaveValue('');
    });

    it('has nobody to remove and no driver to choose without a trainee', async () => {
        render(panel(null));
        await press('Trainee');

        expect(screen.queryByRole('button', {name: 'Remove trainee'})).not.toBeInTheDocument();
        expect(screen.queryByText('Active driver')).not.toBeInTheDocument();
    });

    it('cannot remove the trainee while something is being saved', async () => {
        render(panel('OP2', {isSaving: true}));
        await press('Trainee');

        expect(screen.getByRole('button', {name: 'Remove trainee'})).toBeDisabled();
    });

    it('says in the pop-up why a change was refused, but not why something else was', async () => {
        changeTrainee.mockResolvedValue(false);
        render(panel('OP2', {error: 'The day has already been finished.'}));
        await press('Trainee');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();

        await press('Remove trainee');

        expect(screen.getByRole('alert')).toHaveTextContent('The day has already been finished.');
    });
});

import {act, render, renderHook, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {useTraineeOps} from './useTraineeOps';
import {TraineeOpsProvider} from '../providers/TraineeOpsProvider';
import {SessionIdentityProvider} from '../../../app/providers/SessionIdentityProvider';

const Consumer = () => {
    const {activeLauncherSn, setActiveLauncher} = useTraineeOps();
    return <button onClick={() => setActiveLauncher('TR-100')}>{activeLauncherSn}</button>;
};

const withTrainee = (traineeSn: string | null, signedOnSn = 'OP-1234') => (
    <SessionIdentityProvider squadronId="621 VGS" operatorSn="OP-1234" winchId={1}>
        <TraineeOpsProvider signedOnSn={signedOnSn} traineeSn={traineeSn}>
            <Consumer/>
        </TraineeOpsProvider>
    </SessionIdentityProvider>
);
const driver = () => screen.getByRole('button').textContent;
const letTraineeDrive = () => act(() => screen.getByRole('button').click());

describe('useTraineeOps', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('throws error when used outside TraineeOpsProvider', () => {
        expect(() => renderHook(() => useTraineeOps())).toThrow('useTraineeOps must be used within TraineeOpsProvider');
    });

    it('starts with the operator driving, even when there is a trainee', () => {
        render(withTrainee('TR-100'));

        expect(driver()).toBe('OP-1234');
    });

    it('keeps the trainee driving when the day reloads with the same trainee', () => {
        const {rerender} = render(withTrainee('TR-100'));
        letTraineeDrive();

        rerender(withTrainee('TR-100'));

        expect(driver()).toBe('TR-100');
    });

    it.each([['TR-200'], [null]])('puts the operator back in charge when the trainee changes to %s', (trainee) => {
        const {rerender} = render(withTrainee('TR-100'));
        letTraineeDrive();

        rerender(withTrainee(trainee));

        expect(driver()).toBe('OP-1234');
    });

    it('puts the operator back in charge when they sign on again after someone else, with the same trainee', () => {
        const {rerender} = render(withTrainee('TR-100'));
        letTraineeDrive();

        rerender(withTrainee('TR-100', 'OP-5678'));
        rerender(withTrainee('TR-100'));

        expect(driver()).toBe('OP-1234');
    });
});

import {act, fireEvent, render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {SignOnPanel} from './SignOnPanel.tsx';
import {getInitials} from '../../../core/http/peopleClient';
import {BLOGGS, JONES} from '../../../test/today';
import type {SignedOn} from '../../../core/types';

const recordSignOn = vi.fn();
let isSaving = false;

vi.mock('../../../app/hooks/useSessionIdentity.ts', () => ({
    useSessionIdentity: () => ({squadronId: 'sqn1', winchId: 42, operatorSn: 'OP1'}),
}));
vi.mock('../../../core/http/peopleClient');
vi.mock('../hooks/useDayOps.ts', () => ({useDayOps: () => ({recordSignOn, isSaving})}));

const renderPanel = (signedOn: SignedOn | null = null) => render(<SignOnPanel signedOn={signedOn}/>);

describe('SignOnPanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        recordSignOn.mockResolvedValue(true);
        isSaving = false;
    });

    it.each([
        ['Current operator: None', null],
        ['Current operator: Charlie Bloggs', {operator: BLOGGS, trainee_sn: null}],
        ['Current operator: Charlie Bloggs & OP1', {operator: BLOGGS, trainee_sn: JONES.service_no}],
    ])('shows the winch and "%s"', (text, signedOn) => {
        renderPanel(signedOn);

        expect(screen.getByText('Winch 42')).toBeInTheDocument();
        expect(screen.getByText('This winch has already been inspected today.')).toBeInTheDocument();
        expect(screen.getByText(text)).toBeInTheDocument();
    });

    it('signs on alone when no trainee is entered', async () => {
        renderPanel();

        await act(async () => { fireEvent.click(screen.getByRole('button', {name: /Walkaround complete/})); });

        expect(recordSignOn).toHaveBeenCalledExactlyOnceWith(null);
    });

    it('signs on with a trainee once their initials are confirmed', async () => {
        vi.mocked(getInitials).mockResolvedValue('E.C.');
        renderPanel();
        fireEvent.change(screen.getByLabelText("Trainee's service number"), {target: {value: 'CDT-3042'}});

        await act(async () => { fireEvent.click(screen.getByRole('button', {name: /Walkaround complete/})); });
        expect(recordSignOn).not.toHaveBeenCalled();
        await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Yes'})); });

        expect(recordSignOn).toHaveBeenCalledExactlyOnceWith('CDT-3042');
    });

    it('disables the button while signing on', () => {
        isSaving = true;
        renderPanel();

        expect(screen.getByRole('button', {name: /Walkaround complete/})).toBeDisabled();
    });
});

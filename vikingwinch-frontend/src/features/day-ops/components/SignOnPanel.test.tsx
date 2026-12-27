import {act, fireEvent, render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {SignOnPanel} from './SignOnPanel.tsx';
import {BLOGGS, JONES} from '../../../test/today';
import type {SignedOn} from '../../../core/types';

const recordSignOn = vi.fn();
let isSaving = false;

vi.mock('../../../app/hooks/useSessionIdentity.ts', () => ({
    useSessionIdentity: () => ({squadronId: 'sqn1', winchId: 42, operatorSn: 'OP1'}),
}));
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
        ['Current operator: Charlie Bloggs', {operator: BLOGGS, trainee: null}],
        ['Current operator: Charlie Bloggs & Geronimo Jones', {operator: BLOGGS, trainee: JONES}],
    ])('shows the winch and "%s"', (text, signedOn) => {
        renderPanel(signedOn);

        expect(screen.getByText('Winch 42')).toBeInTheDocument();
        expect(screen.getByText('This winch has already been inspected today.')).toBeInTheDocument();
        expect(screen.getByText(text)).toBeInTheDocument();
    });

    it('signs on without asking for a trainee', async () => {
        renderPanel();
        expect(screen.queryByText(/trainee/i)).not.toBeInTheDocument();

        await act(async () => { fireEvent.click(screen.getByRole('button', {name: /Walkaround complete/})); });

        expect(recordSignOn).toHaveBeenCalledExactlyOnceWith(null);
    });

    it('disables the button while signing on', () => {
        isSaving = true;
        renderPanel();

        expect(screen.getByRole('button', {name: /Walkaround complete/})).toBeDisabled();
    });
});

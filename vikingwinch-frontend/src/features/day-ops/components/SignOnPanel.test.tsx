import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {SignOnPanel} from './SignOnPanel.tsx';
import {deferred} from '../../../test/deferred';
import {BLOGGS, JONES} from '../../../test/today';
import type {SignedOn} from '../../../core/types';

const recordSignOn = vi.fn();

vi.mock('../../../app/hooks/useSessionIdentity.ts', () => ({
    useSessionIdentity: () => ({squadronId: 'sqn1', winchId: 42, operatorSn: 'OP1'}),
}));
vi.mock('../hooks/useDayOps.ts', () => ({useDayOps: () => ({recordSignOn})}));

const renderPanel = (signedOn: SignedOn | null = null) => render(<SignOnPanel signedOn={signedOn} crew={[JONES, BLOGGS]}/>);
const signOn = async () => {
    await act(async () => { fireEvent.click(screen.getByRole('button', {name: /Walkaround complete/})); });
};
const openTrainees = () => {
    fireEvent.mouseDown(screen.getByRole('combobox'));
    return within(screen.getByRole('listbox'));
};

describe('SignOnPanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        recordSignOn.mockResolvedValue(undefined);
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

    it('offers everyone but the operator as the trainee', () => {
        renderPanel();

        const options = openTrainees().getAllByRole('option').map(option => option.textContent);

        expect(options).toEqual(['— None —', 'Charlie Bloggs']);
    });

    it.each([['no trainee', null], ['the chosen trainee', 'OP2']])('signs on with %s', async (_name, trainee) => {
        renderPanel();
        if (trainee) fireEvent.click(openTrainees().getByText('Charlie Bloggs'));

        await signOn();

        expect(recordSignOn).toHaveBeenCalledExactlyOnceWith(trainee);
    });

    it('disables the button while signing on, and says if it fails', async () => {
        const reply = deferred();
        recordSignOn.mockReturnValue(reply.promise);
        renderPanel();

        await signOn();
        expect(screen.getByRole('button', {name: /Walkaround complete/})).toBeDisabled();

        await act(async () => reply.reject(new Error('Network error')));
        expect(screen.getByText('Failed to record sign-on.')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: /Walkaround complete/})).toBeEnabled();
    });
});

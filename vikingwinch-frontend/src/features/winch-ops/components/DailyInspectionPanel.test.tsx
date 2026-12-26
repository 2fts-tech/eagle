import {render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {DailyInspectionPanel} from './DailyInspectionPanel.tsx';
import type {BroughtForward} from '../../../core/types';

vi.mock('../../../app/hooks/useSessionIdentity.ts', () => ({
    useSessionIdentity: () => ({squadronId: 'sqn1', winchId: 42, operatorSn: 'OP1'}),
}));

const NEW_WINCH: BroughtForward = {left: null, right: null, hours: null};
const USED_WINCH: BroughtForward = {left: 15, right: 8, hours: 50};

describe('DailyInspectionPanel', () => {
    const mockOnSign = vi.fn();
    const renderPanel = (broughtForward: BroughtForward) =>
        render(<DailyInspectionPanel broughtForward={broughtForward} onSign={mockOnSign} isSigning={false}/>);

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders the component with inputs', async () => {
        renderPanel(NEW_WINCH);
        expect(screen.getByText('Winch 42')).toBeInTheDocument();
        expect(screen.getByPlaceholderText('e.g. 12')).toBeInTheDocument(); // left drum
        expect(screen.getByPlaceholderText('e.g. 5')).toBeInTheDocument(); // right drum
        expect(screen.getByPlaceholderText('e.g. 123.5')).toBeInTheDocument(); // hours
        expect(screen.getByRole('button', { name: 'Retrieve data from cloud' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Sign DI' })).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Sign DI'})).toBeDisabled();
    });

    it('retrieves data from cloud and updates fields', async () => {
        const user = userEvent.setup();

        renderPanel(USED_WINCH);

        const retrieveBtn = screen.getByRole('button', { name: 'Retrieve data from cloud' });
        await user.click(retrieveBtn);

        expect(screen.getByDisplayValue('15')).toBeInTheDocument();
        expect(screen.getByDisplayValue('8')).toBeInTheDocument();
        expect(screen.getByDisplayValue('50')).toBeInTheDocument();
        expect(screen.queryByText(/missing/)).not.toBeInTheDocument();
    });

    it.each([
        [NEW_WINCH, 'Brought forward data missing: left drum, right drum, hours.', [null, null, null]],
        [{...USED_WINCH, right: null}, 'Brought forward data missing: right drum.', [15, null, 50]],
    ])('names the values that are missing and fills in the rest', async (broughtForward, message, values) => {
        const user = userEvent.setup();
        renderPanel(broughtForward);
        expect(screen.getByText(message)).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Retrieve data from cloud' }));

        for (const [i, placeholder] of ['e.g. 12', 'e.g. 5', 'e.g. 123.5'].entries()) {
            expect(screen.getByPlaceholderText(placeholder)).toHaveValue(values[i]);
        }
    });

    it('requires both drum totals and hours before signing', async () => {
        const user = userEvent.setup();

        renderPanel(NEW_WINCH);

        const leftInput = screen.getByPlaceholderText('e.g. 12');
        const rightInput = screen.getByPlaceholderText('e.g. 5');
        const hoursInput = screen.getByPlaceholderText('e.g. 123.5');
        const signBtn = screen.getByRole('button', { name: 'Sign DI' });

        await user.type(leftInput, '20');
        expect(signBtn).toBeDisabled();
        await user.type(rightInput, '10');
        expect(signBtn).toBeDisabled();
        await user.type(hoursInput, '200.5');

        expect(signBtn).toBeEnabled();
        await user.click(signBtn);

        expect(mockOnSign).toHaveBeenCalledExactlyOnceWith({left: 20, right: 10, hours: 200.5});
    });

    it('shows inline warning when drum value differs from cloud value and clears when restored', async () => {
        const user = userEvent.setup();

        renderPanel(USED_WINCH);

        const retrieveBtn = screen.getByRole('button', { name: 'Retrieve data from cloud' });
        await user.click(retrieveBtn);

        const leftInput = screen.getByPlaceholderText('e.g. 12');
        await waitFor(() => {
            expect(leftInput).toHaveValue(15);
        });

        // Change left drum to 20
        await user.clear(leftInput);
        await user.type(leftInput, '20');

        expect(screen.getByText('Entered: 20, cloud: 15')).toBeInTheDocument();

        // Restore left drum to 15
        await user.clear(leftInput);
        await user.type(leftInput, '15');

        expect(screen.queryByText('Entered: 20, cloud: 15')).not.toBeInTheDocument();
    });

    it('shows inline warning for hours when changed and clears when restored', async () => {
        const user = userEvent.setup();

        renderPanel(USED_WINCH);

        const retrieveBtn = screen.getByRole('button', { name: 'Retrieve data from cloud' });
        await user.click(retrieveBtn);

        const hoursInput = screen.getByPlaceholderText('e.g. 123.5');
        await waitFor(() => {
            expect(hoursInput).toHaveValue(50.0);
        });

        // Change hours to 55
        await user.clear(hoursInput);
        await user.type(hoursInput, '55');

        expect(screen.getByText('Entered: 55, cloud: 50')).toBeInTheDocument();

        // Restore hours to 50
        await user.clear(hoursInput);
        await user.type(hoursInput, '50');

        expect(screen.queryByText('Entered: 55, cloud: 50')).not.toBeInTheDocument();
    });

    it.each([
        ['only the hours changed', USED_WINCH, ['15', '8', '65.5'], {left: 15, right: 8, hours: 65.5}],
        ['a drum differs, with its warning showing', USED_WINCH, ['25', '8', '50'], {left: 25, right: 8, hours: 50}],
        ['the winch is new', NEW_WINCH, ['0', '20', '5.0'], {left: 0, right: 20, hours: 5}],
    ])('sends all three values once when %s', async (_name, broughtForward, typed, sent) => {
        const user = userEvent.setup();
        renderPanel(broughtForward);
        for (const [i, placeholder] of ['e.g. 12', 'e.g. 5', 'e.g. 123.5'].entries()) {
            await user.type(screen.getByPlaceholderText(placeholder), typed[i]);
        }

        await user.click(screen.getByRole('button', {name: 'Sign DI'}));

        expect(mockOnSign).toHaveBeenCalledExactlyOnceWith(sent);
    });

    it('cannot be sent twice at once', async () => {
        const user = userEvent.setup();
        render(<DailyInspectionPanel broughtForward={USED_WINCH} onSign={mockOnSign} isSigning/>);
        await user.type(screen.getByPlaceholderText('e.g. 12'), '15');
        await user.type(screen.getByPlaceholderText('e.g. 5'), '8');

        expect(screen.getByRole('button', {name: 'Signing...'})).toBeDisabled();
        expect(screen.getByPlaceholderText('e.g. 123.5')).toBeDisabled();
    });

    it('blocks negative and non-integer characters on drum inputs and negative on hours while allowing decimal hours', async () => {
        const user = userEvent.setup();
        renderPanel(NEW_WINCH);

        const leftInput = screen.getByPlaceholderText('e.g. 12');
        const hoursInput = screen.getByPlaceholderText('e.g. 123.5');

        // Type negative into drum input
        await user.type(leftInput, '-5');
        // Negative sign should be rejected, resulting in just 5
        expect(leftInput).toHaveValue(5);

        // Try typing decimal point into drum input
        await user.clear(leftInput);
        await user.type(leftInput, '12.5');
        // Decimal point should be rejected, resulting in 125
        expect(leftInput).toHaveValue(125);

        // Try typing negative into hours input
        await user.type(hoursInput, '-10.5');
        // Negative sign should be rejected, resulting in 10.5
        expect(hoursInput).toHaveValue(10.5);

        // Positive fractional value should be allowed on hours input
        await user.clear(hoursInput);
        await user.type(hoursInput, '123.5');
        expect(hoursInput).toHaveValue(123.5);
    });

    it('shows warnings when values are typed without retrieving anything first', async () => {
        const user = userEvent.setup();
        renderPanel(USED_WINCH);

        await user.type(screen.getByPlaceholderText('e.g. 12'), '25');
        await user.type(screen.getByPlaceholderText('e.g. 5'), '8');
        await user.type(screen.getByPlaceholderText('e.g. 123.5'), '55.0');

        expect(screen.getByText('Entered: 25, cloud: 15')).toBeInTheDocument();
        expect(screen.getByText('Entered: 55, cloud: 50')).toBeInTheDocument();
        expect(screen.queryByText(/cloud: 8/)).not.toBeInTheDocument();
    });
});

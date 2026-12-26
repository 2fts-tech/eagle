import {render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it, vi} from 'vitest';
import {TraineeSelect} from './TraineeSelect.tsx';
import type {Person} from '../../../core/types';

describe('TraineeSelect', () => {
    const mockCrew: Person[] = [
        { service_no: 'OFF-1001', name: 'Joe Bloggs' },
        { service_no: 'OFF-1002', name: 'Sarah Jenkins' },
        { service_no: 'CDT-3042', name: 'Emily Clack' }
    ];

    it('renders the component with default Empty option', () => {
        render(
            <TraineeSelect 
                value=""
                onChange={vi.fn()}
                crew={mockCrew}
                operatorSn="OFF-1001"
            />
        );

        expect(screen.getByRole('combobox')).toBeInTheDocument();
        expect(screen.getByText('— None —')).toBeInTheDocument();
    });

    it('filters out the current operator', async () => {
        const user = userEvent.setup();
        render(
            <TraineeSelect 
                value=""
                onChange={vi.fn()}
                crew={mockCrew}
                operatorSn="OFF-1001"
            />
        );

        const select = screen.getByRole('combobox');
        await user.click(select);

        const listbox = screen.getByRole('listbox');
        
        expect(within(listbox).getByRole('option', { name: 'Sarah Jenkins' })).toBeInTheDocument();
        expect(within(listbox).getByRole('option', { name: 'Emily Clack' })).toBeInTheDocument();
        expect(within(listbox).queryByRole('option', { name: 'Joe Bloggs' })).not.toBeInTheDocument();
    });

    it('calls onChange when an option is selected', async () => {
        const onChangeMock = vi.fn();
        const user = userEvent.setup();
        
        render(
            <TraineeSelect 
                value=""
                onChange={onChangeMock}
                crew={mockCrew}
                operatorSn="OFF-1001"
            />
        );

        const select = screen.getByRole('combobox');
        await user.click(select);

        const listbox = screen.getByRole('listbox');
        await user.click(within(listbox).getByRole('option', { name: 'Sarah Jenkins' }));

        expect(onChangeMock).toHaveBeenCalledWith('OFF-1002');
    });

    it('is disabled when disabled prop is true', () => {
        render(
            <TraineeSelect 
                value=""
                onChange={vi.fn()}
                crew={mockCrew}
                operatorSn="OFF-1001"
                disabled={true}
            />
        );

        const combobox = screen.getByRole('combobox');
        expect(combobox).toHaveAttribute('aria-disabled', 'true');
    });
});

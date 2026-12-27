import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import RemarksRepairsPanel from './RemarksRepairsPanel.tsx';
import type { DrumLaunchStatus } from '../types';

describe('RemarksRepairsPanel', () => {
    const mockDerived: DrumLaunchStatus = {
        leftLastRecord: {id: '1'},
        rightLastRecord: {id: '2'},
    };

    it('offers remarks and not repairs', () => {
        render(<RemarksRepairsPanel winchId={7} onRefused={vi.fn()} derived={mockDerived} />);
        expect(screen.getByRole('button', { name: /Remarks/i })).toBeInTheDocument();
        expect(screen.queryByText(/Repair/)).not.toBeInTheDocument();
    });

    it('toggles Remarks panel', () => {
        render(<RemarksRepairsPanel winchId={7} onRefused={vi.fn()} derived={mockDerived} />);
        
        // Starts with no panel showing
        expect(screen.getByPlaceholderText('Enter launch remarks...')).not.toBeVisible();
        
        // Open Remarks
        fireEvent.click(screen.getByRole('button', { name: /Remarks/i }));
        
        expect(screen.getByText('Launch remarks')).toBeVisible();
        
        // Click Remarks again to close
        fireEvent.click(screen.getByRole('button', { name: /Remarks/i }));
        
        // Panel should be hidden
        expect(screen.getByText('Launch remarks')).not.toBeVisible();
    });
});

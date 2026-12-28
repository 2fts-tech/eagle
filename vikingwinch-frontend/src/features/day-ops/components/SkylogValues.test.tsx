import {fireEvent, render, screen} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';
import SkylogValues from './SkylogValues.tsx';

describe('SkylogValues', () => {
    it('lists engine hours, then launches, then each drum, and downloads without back navigation', () => {
        const onExportLog = vi.fn().mockResolvedValue(undefined);
        render(
            <SkylogValues
                winchId={1}
                squadron="sqn1"
                leftTotal={1510}
                rightTotal={1498}
                finishHours={126.2}
                onExportLog={onExportLog}
            />,
        );

        expect(screen.getByText('Winch 1 — sqn1')).toBeInTheDocument();
        const rows = screen.getAllByText(/^(Total Engine Hours|Total Launches|Left \/ Right)$/);
        expect(rows.map(label => [label.textContent, label.nextSibling?.textContent])).toEqual([
            ['Total Engine Hours', '126.2'],
            ['Total Launches', '3008'],
            ['Left / Right', '1510 / 1498'],
        ]);
        expect(screen.queryByRole('button', {name: 'Back'})).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: 'Download Logs'}));
        expect(onExportLog).toHaveBeenCalledTimes(1);
    });
});

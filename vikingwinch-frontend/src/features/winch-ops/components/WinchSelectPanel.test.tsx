import {fireEvent, render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {WinchSelectPanel, type WinchSelectPanelProps} from './WinchSelectPanel';

describe('WinchSelectPanel', () => {
    const onSelectWinch = vi.fn();
    const renderPanel = (props: Partial<WinchSelectPanelProps>) => render(
        <WinchSelectPanel winches={[]} loadState="ready" openWinchIds={[]} onSelectWinch={onSelectWinch} {...props}/>
    );

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('shows a spinner while the winches load', () => {
        renderPanel({loadState: 'loading', winches: [{id: 1, registration: 'W1', status: 'default'}]});

        expect(screen.getByRole('progressbar')).toBeInTheDocument();
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('shows an error when the winches cannot be loaded', () => {
        renderPanel({loadState: 'failed'});

        expect(screen.getByText('Failed to load winches')).toBeInTheDocument();
    });

    it('says when the squadron has no winches', () => {
        renderPanel({});

        expect(screen.getByText('No winches available for this squadron.')).toBeInTheDocument();
    });

    it('leaves out winches that are already open', () => {
        renderPanel({
            winches: [{id: 1, registration: 'W1', status: 'default'}, {id: 2, registration: 'W2', status: 'default'}],
            openWinchIds: [1],
        });

        expect(screen.getByRole('button', {name: 'Winch 2'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'Winch 1'})).not.toBeInTheDocument();
    });

    it('renders all current-day states and keeps finished winches selectable', () => {
        renderPanel({winches: [
            {id: 1, registration: 'W1', status: 'default'},
            {id: 2, registration: 'W2', status: 'di_complete'},
            {id: 3, registration: 'W3', status: 'in_use'},
            {id: 4, registration: 'W4', status: 'day_finished'},
        ]});

        expect(screen.getByRole('button', {name: 'Winch 1'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: /Winch 2\s*DI Complete/})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: /Winch 3\s*In use/})).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: /Winch 4\s*Day finished/}));
        expect(onSelectWinch).toHaveBeenCalledWith(4);
    });
});

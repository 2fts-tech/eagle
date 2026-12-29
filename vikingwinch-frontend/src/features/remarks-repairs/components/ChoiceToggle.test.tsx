import {fireEvent, render, screen} from '@testing-library/react';
import {expect, it, vi} from 'vitest';
import {ChoiceToggle} from './ChoiceToggle.tsx';

const onChange = vi.fn();
const toggle = (value: 'tea' | 'coffee' | null) =>
    <ChoiceToggle label="Drink" choices={[['tea', 'Tea'], ['coffee', 'Coffee']]} value={value} onChange={onChange}/>;
const pressed = () => screen.queryAllByRole('button', {pressed: true}).map(button => button.textContent);

it('shows which choice is made', () => {
    render(toggle('coffee'));

    expect(screen.getByRole('group', {name: 'Drink'})).toBeInTheDocument();
    expect(pressed()).toEqual(['Coffee']);
});

it('can have nothing chosen yet', () => {
    render(toggle(null));

    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(pressed()).toEqual([]);
});

it('gives the new choice, and ignores a tap on the one already made', () => {
    render(toggle('tea'));

    fireEvent.click(screen.getByRole('button', {name: 'Tea'}));
    fireEvent.click(screen.getByRole('button', {name: 'Coffee'}));

    expect(onChange).toHaveBeenCalledExactlyOnceWith('coffee');
});

import {describe, expect, it} from 'vitest';
import {launchReducer, type LaunchState} from './launchReducer';
import {makeLaunch} from '../../../test/today';

const [one, two, three] = ['1', '2', '3'].map((id) => makeLaunch(id));
const STATE: LaunchState = {left: [one, two], right: [three]};

describe('launchReducer', () => {
    it('adds a launch to the end of its own drum', () => {
        const burn = makeLaunch('4', {number: null, is_burn: true});

        expect(launchReducer(STATE, {type: 'RECORD_LAUNCH', payload: {drum: 'left', launch: burn}}))
            .toEqual({left: [one, two, burn], right: [three]});
        expect(launchReducer(STATE, {type: 'RECORD_LAUNCH', payload: {drum: 'right', launch: burn}}))
            .toEqual({left: [one, two], right: [three, burn]});
    });

    it('adds nothing when the launch is already listed', () => {
        expect(launchReducer(STATE, {type: 'RECORD_LAUNCH', payload: {drum: 'left', launch: makeLaunch('1')}})).toBe(STATE);
    });

    it('takes the undone launch off its own drum, unless it has already gone', () => {
        expect(launchReducer(STATE, {type: 'UNDO_LAUNCH', payload: {drum: 'left', launchId: '2'}})).toEqual({left: [one], right: [three]});
        expect(launchReducer(STATE, {type: 'UNDO_LAUNCH', payload: {drum: 'right', launchId: '3'}})).toEqual({left: [one, two], right: []});
        expect(launchReducer(STATE, {type: 'UNDO_LAUNCH', payload: {drum: 'left', launchId: '9'}})).toEqual(STATE);
    });

    it('replaces both drums with the lists from the server', () => {
        const listed = {left: [three], right: []};

        expect(launchReducer(STATE, {type: 'REPLACE_LAUNCHES', payload: listed})).toEqual(listed);
    });
});

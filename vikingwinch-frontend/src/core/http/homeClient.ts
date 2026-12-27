import {apiFetch} from './fetchClient';
import type {Home} from '../types';

export const getHome = (): Promise<Home> => apiFetch<Home>('/home');

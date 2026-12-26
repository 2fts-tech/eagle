export type TabView = 'loading' | 'inspection' | 'sign_on' | 'launch' | 'skylog';

export interface WinchRead {
    id: number;
    registration: string;
    squadron_id: string;
}

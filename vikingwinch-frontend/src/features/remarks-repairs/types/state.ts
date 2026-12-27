export interface DrumLaunchTarget {
    id: string;
}

export interface DrumLaunchStatus {
    leftLastRecord?: DrumLaunchTarget | null;
    rightLastRecord?: DrumLaunchTarget | null;
}

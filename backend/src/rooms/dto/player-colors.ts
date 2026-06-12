export const PLAYER_COLOR_VALUES = ['blue', 'green', 'red', 'yellow', 'purple', 'orange', 'pink', 'teal'] as const;

export type PlayerColor = (typeof PLAYER_COLOR_VALUES)[number];

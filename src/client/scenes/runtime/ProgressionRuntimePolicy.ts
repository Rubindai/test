export function getWinPrompt(hasNextLevel: boolean): string {
  return hasNextLevel ? 'LEVEL RESTORED!\nClick for Next Level' : 'LEVEL RESTORED!\nClick to Restart';
}

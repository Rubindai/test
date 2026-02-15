declare global {
  interface Window {
    toggleHelp?: () => void;
    switchTab?: (tabId: string, button: HTMLElement) => void;
  }
}

export {};

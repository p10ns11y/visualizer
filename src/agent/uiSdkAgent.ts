import { createAgent } from '@ui-sdk/react/agent';

export const uiSdkAgent = createAgent({
  allow: (step) => {
    if (step.confirm) {
      return false;
    }
    return true;
  },
});

if (typeof window !== 'undefined') {
  (window as unknown as { agent?: typeof uiSdkAgent }).agent = uiSdkAgent;
}

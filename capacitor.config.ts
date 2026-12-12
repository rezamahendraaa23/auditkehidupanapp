import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.auditkehidupan.app',
  appName: 'Audit Kehidupan',
  webDir: 'dist',
  android: {
    backgroundColor: '#09090B',
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#09090B',
    },
  },
};

export default config;

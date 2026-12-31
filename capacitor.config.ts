import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.flowdesk.teamflow',
  appName: 'FlowDesk',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
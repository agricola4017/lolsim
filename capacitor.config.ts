import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.agricola4017.lolsim',
  appName: 'LoLSim',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#0f172a',
  },
  plugins: {
    // Light status/navigation bar icons, because the bars behind them are always dark
    SystemBars: {
      style: 'DARK',
    },
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;

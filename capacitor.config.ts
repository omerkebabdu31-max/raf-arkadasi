// Capacitor iOS packaging configuration for Raf Arkadaşı.
// See IOS_APP_STORE_REHBERI.md for Mac + Xcode + App Store Connect steps.
const config = {
  appId: 'com.rafarkadasi.app',
  appName: 'Raf Arkadaşı',
  webDir: 'dist',
  backgroundColor: '#f7f3e8',
  ios: {
    contentInset: 'always',
    scheme: 'RafArkadasi',
    preferredContentMode: 'mobile',
  },
  // To connect the native iOS app directly to your live deployed backend URL
  // (required so /api/* PostgreSQL calls and Google Sign-In work seamlessly),
  // uncomment and replace with your published HTTPS URL before running `npx cap sync ios`:
  // server: {
  //   url: 'https://YOUR-PUBLISHED-APP-URL',
  //   cleartext: false,
  // },
};

export default config;

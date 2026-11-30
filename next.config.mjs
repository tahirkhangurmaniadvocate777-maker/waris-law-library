import withPWAInit from "@ducanh2912/next-pwa";

const withPWA = withPWAInit({
  dest: "public",
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  reloadOnOnline: true,
  disable: process.env.NODE_ENV === "development",
  workboxOptions: {
    disableDevLogs: true,
    runtimeCaching: [
      {
        urlPattern: /\/data\/judgments\.json$/,
        handler: "NetworkFirst",
        options: {
          cacheName: "case-law-data",
          expiration: { maxEntries: 5, maxAgeSeconds: 2592000 }
        }
      }
    ]
  }
});

export default withPWA({ reactStrictMode: true });

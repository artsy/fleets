// Preloaded (node --require) when knip runs on a target repo. Some configs
// (metro.config.js) use globals that React Native defines at run time; without
// them knip exits 2 with "Error loading metro.config.js (__DEV__ is not defined)".
globalThis.__DEV__ = false

/*
 * Configure postcss.config for the project.
 * Keep build or development tool behavior in one place.
 * Read by the matching framework or package script.
 */

/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
    autoprefixer: {},
  },
};

export default config;

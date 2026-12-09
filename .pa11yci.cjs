// pa11y-ci configuration: WCAG 2.2 AA with axe-core and HTML_CodeSniffer,
// against the locally served production build. CHROME_PATH lets CI reuse the
// browser preinstalled on the runner.
const base = process.env.PA11Y_BASE_URL ?? 'http://localhost:8080';

module.exports = {
  defaults: {
    standard: 'WCAG2AA',
    runners: ['axe', 'htmlcs'],
    timeout: 30000,
    // Wait for the data and the color filter to render.
    wait: 3000,
    // Leaflet's own zoom buttons: axe inside pa11y reports the "−" glyph (black
    // on white, 21:1) as low contrast; axe-core run directly in Chromium does not.
    // Everything else on the page, Leaflet attribution included, is checked.
    hideElements: '.leaflet-control-zoom',
    chromeLaunchConfig: {
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
      args: ['--no-sandbox'],
    },
  },
  urls: [`${base}/`],
};

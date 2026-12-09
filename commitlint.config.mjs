// Conventional Commits, English only (CONTRIBUTING.md, AGENTS.md).
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Allow long URLs and attribution trailers in commit bodies.
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};

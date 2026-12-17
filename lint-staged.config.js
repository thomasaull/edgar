export default {
  '*.{ts,js,mjs,cjs}': 'oxlint --fix',
  '*': 'oxfmt --no-error-on-unmatched-pattern',
}

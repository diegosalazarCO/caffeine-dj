// Which browser the tests use. Playwright wants the build that it was released with. With CHROMIUM_PATH it takes one that
// is on the machine already.
const path = process.env['CHROMIUM_PATH'];

export const browserOptions = path ? { executablePath: path } : {};

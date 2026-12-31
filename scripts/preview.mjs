// `just preview [checkout] [port]`: serves a checkout's renderer to a plain browser, with the sample data of
// apps/maestro/src/renderer/src/dev-stub. No Electron, so it runs in Claude's sandbox and for a task worktree.
//
// - Open http://127.0.0.1:<port>/?project=maestro#/maestro (without `?project=maestro` no project is open).
//   `&runtime=stale` or `&runtime=none`, before the `#`, shows an update available or nothing installed.
//   To open one section, end the hash with `&x=`: `#/maestro?section=skills&x=`.
// - The data is invented and nothing is saved. Only pages with sample data work: a call without any gets `null`,
//   so another page can look empty or crash. Add its data to dev-stub/ to preview it.
// - For looks only: it does not replace the packaged-window check of the `test-maestro` skill.
// - It runs until stopped. Stop it before the worktree is removed. A port in use is an error: pass another one.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const fail = (message) => {
  console.error(`preview: ${message}`);
  process.exit(2);
};

const [checkoutArg, portArg = "5199", ...extra] = process.argv.slice(2);
if (extra.length > 0) fail("usage: just preview [checkout] [port]");
const port = Number(portArg);
if (!Number.isInteger(port) || port < 1024 || port > 65535) fail(`not a port from 1024 to 65535: ${portArg}`);

const checkout = checkoutArg ? resolve(checkoutArg) : dirname(dirname(fileURLToPath(import.meta.url)));
const app = join(checkout, "apps", "maestro");
if (!existsSync(join(app, "electron.vite.config.ts"))) fail(`no apps/maestro in ${checkout}`);
if (!existsSync(join(app, "node_modules"))) fail(`dependencies are not installed in ${checkout}`);

const require = createRequire(join(app, "package.json"));
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
const { resolveConfig } = await load("electron-vite");
const { createServer } = await load("vite");

const { config } = await resolveConfig(
  { root: app, configFile: join(app, "electron.vite.config.ts") },
  "serve",
  "development"
);
const server = await createServer({
  ...config.renderer,
  configFile: false,
  server: { ...config.renderer.server, host: "127.0.0.1", port, strictPort: true, open: false },
});
try {
  await server.listen();
} catch (error) {
  await server.close();
  fail(error.message);
}
console.log(`READY http://127.0.0.1:${port}/?project=maestro#/maestro`);

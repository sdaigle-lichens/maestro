// `406`: a fake Linux process tree for the hook-proof checks, so container cases run on any host.
//
// Every process seems to run below one claude process (pid 1000001) of a container whose pid 1 started at 7.
// Only reads of /proc/<pid>/stat and the kernel's boot id are answered here; every other read is the real one.
// Loaded into the test worker by hook-proof.ts (runScript runs most scripts in this process) and into a spawned
// script through NODE_OPTIONS.

const fs = require("node:fs");

const CLAUDE = 1000001;
const real = fs.readFileSync;

const stat = (pid, name, ppid, start) => `${pid} (${name}) S ${ppid} ${"0 ".repeat(17)}${start} 0 0`;

fs.readFileSync = function (file, ...rest) {
  if (file === "/proc/sys/kernel/random/boot_id") return "test-boot-id\n";
  const pid = typeof file === "string" ? Number(/^\/proc\/(\d+)\/stat$/.exec(file)?.[1]) : NaN;
  if (pid === 1) return stat(1, "tini", 0, 7);
  if (pid === CLAUDE) return stat(CLAUDE, "claude", 1, 4242);
  if (pid) return stat(pid, "node", CLAUDE, 5000);
  return real.call(this, file, ...rest);
};

module.exports = { CLAUDE };

// Runs a command, and stops it with everything it started when it takes too long or uses too much memory.
// Usage: node tests/limit.mjs SECONDS GB COMMAND [ARGUMENTS...]
// Why: a failing test on the site project once used up all the memory of the computer.
import { execFileSync, spawn } from "node:child_process";

const [seconds, gb] = process.argv.slice(2, 4).map(Number);
const [command, ...args] = process.argv.slice(4);
if (!(seconds > 0 && gb > 0 && command)) {
  console.error("Usage: node tests/limit.mjs SECONDS GB COMMAND [ARGUMENTS...]");
  process.exit(2);
}

// "detached" gives the command a process group of its own, so one signal reaches everything it starts.
const child = spawn(command, args, { detached: true, stdio: "inherit" });
const end = Date.now() + seconds * 1000;

function memoryInGb() {
  let kb = 0;
  for (const line of execFileSync("ps", ["-axo", "pgid=,rss="], { encoding: "utf8" }).split("\n")) {
    const [group, rss] = line.trim().split(/\s+/).map(Number);
    if (group === child.pid) kb += rss;
  }
  return kb / 1024 ** 2;
}

setInterval(() => {
  let reason = "";
  if (memoryInGb() > gb) reason = `used more than ${gb} GB of memory`;
  else if (Date.now() > end) reason = `took more than ${seconds} seconds`;
  if (!reason) return;
  console.error(`\nSTOPPED, with everything it started: the command ${reason}.`);
  process.exit(124);
}, 200);

child.on("error", (error) => {
  console.error(`Could not start ${command}: ${error.message}`);
  process.exit(127);
});
child.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(130));

// However this script ends, nothing from the command's group stays behind.
process.on("exit", () => {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    // The whole group has already ended.
  }
});

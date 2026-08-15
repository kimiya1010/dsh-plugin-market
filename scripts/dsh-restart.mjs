// dsh 重启脚本 v5：杀旧 → 只 spawn 一次新进程 → 耐心等待端口起来（不重复 spawn）
import { execSync, spawn } from "node:child_process";
import { appendFileSync } from "node:fs";

const LOG = "C:/Users/Tang/AppData/Local/Temp/dsh-restart.log";
const DSHD_CMD = "C:/Users/Tang/AppData/Roaming/npm/dsh.cmd";
const PORT = 3210;

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  try { appendFileSync(LOG, line + "\n"); } catch {}
  console.log(line);
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function portPids() {
  try {
    const out = execSync(`netstat -ano -p tcp`, { encoding: "utf8", windowsHide: true });
    const pids = new Set();
    for (const line of out.split(/\r?\n/)) {
      if (line.includes(`:${PORT}`) && line.toUpperCase().includes("LISTENING")) {
        const m = line.trim().split(/\s+/);
        const pid = parseInt(m[m.length - 1], 10);
        if (!isNaN(pid) && pid > 0) pids.add(pid);
      }
    }
    return [...pids];
  } catch (e) { log(`portPids error: ${e.message}`); return []; }
}

function kill(pid) {
  try { execSync(`taskkill /F /PID ${pid}`, { encoding: "utf8", windowsHide: true }); log(`killed PID ${pid}`); return true; }
  catch (e) { log(`kill ${pid} failed`); return false; }
}

function launch() {
  const child = spawn("cmd.exe", ["/c", DSHD_CMD, "web", "--port", String(PORT)], {
    cwd: "C:/Users/Tang", detached: true, stdio: "ignore", windowsHide: true
  });
  child.unref();
  log(`launched dsh web (pid ${child.pid})`);
  return child.pid;
}

async function main() {
  log("restarter started (v5)");
  const oldPids = portPids();
  log(`old PIDs: [${oldPids.join(", ")}]`);

  // 1. 杀掉旧进程
  for (const pid of oldPids) kill(pid);
  // 等端口真正释放
  for (let i = 0; i < 10; i++) {
    await sleep(500);
    if (portPids().length === 0) break;
  }

  // 2. 只 spawn 一次，然后耐心等它起来（最多 45 秒）
  let launched = false;
  for (let round = 1; round <= 2 && !launched; round++) {
    launch();
    for (let i = 0; i < 45; i++) {
      await sleep(1000);
      const now = portPids();
      if (now.length > 0 && !oldPids.some((p) => now.includes(p))) {
        log(`web is up on ${PORT}, new PID [${now.join(", ")}]`);
        launched = true;
        break;
      }
    }
    if (!launched) log(`round ${round}: still not up, will retry once`);
  }

  log(launched ? "restarter done" : `FAILED to bring web back up on ${PORT}`);
}

main();

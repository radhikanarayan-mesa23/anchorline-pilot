// Prints would-be orders without sending any. Needs the env vars in .env.local (loaded by `node --env-file`).
import { runCycle } from "../src/lib/engine";
runCycle({ dry: true, force: true }).then((r) => { console.log(JSON.stringify(r, null, 2)); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });

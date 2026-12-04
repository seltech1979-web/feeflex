import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const endpoint =
  process.env.SOLOHOST_API ||
  "https://solohost-nohcqud24xwnsmna.staging.piappengine.com";

const composeYaml = readFileSync(join(dir, "docker-compose.yml"), "utf8");
const configOptionsYaml = readFileSync(join(dir, "config_options.yml"), "utf8");

const response = await fetch(`${endpoint}/api/apps/validate`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ composeYaml, configOptionsYaml })
});

const text = await response.text();
console.log(`HTTP ${response.status}`);
console.log(text);

process.exit(response.ok && JSON.parse(text).ok ? 0 : 1);

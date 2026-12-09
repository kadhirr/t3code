#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - A one-shot build check; synchronous Node APIs keep it small.
// Fails the build when shipped source names a telemetry endpoint, key or SDK, or an outside host
// that is not in scripts/outside-endpoints.json. Upstream merges add hosts; each needs a reason.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

interface Allowlist {
  readonly groups: ReadonlyArray<{
    readonly reason: string;
    readonly hosts: ReadonlyArray<string>;
  }>;
}

const SCAN_ROOTS = [
  "apps/server",
  "apps/web",
  "apps/desktop",
  "apps/mobile",
  "apps/mobile-nitro",
  "packages",
  "native",
  "scripts/lib",
];
const SOURCE_FILE =
  /(?:\.(?:[cm]?[jt]sx?|html|swift|kt|kts|java|rs|gradle|plist|xml|podspec|m|mm|c|cc|cpp|h)|(?:^|\/)Podfile)$/;
// Tests, fixtures, generated schemas, translations and vendored third-party code do not ship
// requests of their own.
const NOT_SHIPPED =
  /(?:\.test\.|\.spec\.|\.d\.ts$|\/tests?\/|__tests__|__fixtures__|\/testkit\/|\.testkit\.|\/testUtils\/|\/fixtures?\/|\/e2e\/|\/benchmarks?\/|\.stories\.|_generated|\.gen\.|\/i18n\/translations\/|\/node_modules\/|\/dist\/|\/Vendor\/|^native\/libghostty-vt\/|^apps\/[^/]+\/scripts\/)/;

// Telemetry that this fork removed. These fail even when a host is allowlisted.
const DENIED_TEXT: ReadonlyArray<{ readonly pattern: RegExp; readonly what: string }> = [
  { pattern: /ingest\.t3\./i, what: "T3 product analytics ingest" },
  { pattern: /\/v1\/mobile\/observe/, what: "T3 relay mobile crash-report path" },
  { pattern: /(?:^|[^a-z0-9-])(?:[a-z0-9-]+\.)*posthog\.com/i, what: "PostHog" },
  { pattern: /(?:^|[^a-z0-9-])(?:[a-z0-9-]+\.)*axiom\.co(?![a-z])/i, what: "Axiom" },
  { pattern: /(?:^|[^a-z0-9-])(?:[a-z0-9-]+\.)*sentry\.io/i, what: "Sentry" },
  { pattern: /\bphc_[A-Za-z0-9]{20,}/, what: "PostHog project key" },
  { pattern: /\bxaat-[0-9a-f-]{20,}/, what: "Axiom ingest token" },
  { pattern: /\bX-Axiom-Dataset\b/, what: "Axiom dataset header" },
  // Upstream passed trace and analytics credentials in through the build, not as hosts.
  {
    pattern:
      /RELAY_OTLP|RELAY_CLIENT_OTLP|MOBILE_OTLP|OTLP_TRACES_(?:TOKEN|DATASET)|T3CODE_TELEMETRY_(?:KEY|HOST)/,
    what: "telemetry build variable",
  },
  { pattern: /expo-observe/, what: "expo-observe" },
  {
    pattern:
      /io\.sentry|firebase-(?:analytics|crashlytics)|FirebaseAnalytics|Crashlytics|com\.datadoghq|bugsnag/i,
    what: "native telemetry SDK",
  },
];
const DENIED_PACKAGE =
  /^(?:expo-observe|posthog-[\w-]+|@posthog\/.+|@sentry\/.+|@axiomhq\/.+|@vercel\/analytics|@vercel\/speed-insights|@segment\/.+|mixpanel[\w-]*|@amplitude\/.+|@datadog\/.+)$/;

const DENIED_TEXT_EXCEPTIONS = [
  // The hosted relay's receiving route; no client in this fork sends to it.
  {
    file: "packages/contracts/src/relay.ts",
    pattern: /HttpApiEndpoint\.post\("ingest", "\/v1\/mobile\/observe\//,
  },
  { file: "packages/contracts/src/relay.ts", pattern: /expo-observe/ },
  // A doc comment's example of an MCP server domain, not a request.
  { file: "apps/server/src/mcp/McpServerIcons.ts", pattern: /`mcp\.axiom\.co` serves no favicon/ },
];

const URL_HOST = /(?:https?|wss?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;
// `https://api.${host}` names no fixed host.
const TEMPLATED_HOST_TAIL = /^\.?[$`{]/;
const RESERVED_HOST =
  /(?:^|\.)(?:localhost|invalid|test|example|local|internal)$|(?:^|\.)example\.(?:com|org|net)$/;
const LOCAL_IPV4 =
  /^(?:127\.|10\.|0\.0\.0\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)\d+\.\d+(?:\.\d+)?$/;

const root = NodePath.resolve(import.meta.dirname, "..");
const allowlistPath = NodePath.join(root, "scripts/outside-endpoints.json");
const allowlist = JSON.parse(NodeFS.readFileSync(allowlistPath, "utf8")) as Allowlist;
const allowedHosts = new Set<string>();
const allowedSuffixes: Array<string> = [];
for (const group of allowlist.groups) {
  for (const host of group.hosts) {
    if (host.startsWith("*.")) allowedSuffixes.push(host.slice(1));
    else allowedHosts.add(host);
  }
}

const isAllowed = (host: string) =>
  RESERVED_HOST.test(host) ||
  LOCAL_IPV4.test(host) ||
  allowedHosts.has(host) ||
  allowedSuffixes.some((suffix) => host.endsWith(suffix));

const git = NodeChildProcess.spawnSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", ...SCAN_ROOTS, "."],
  { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
if (git.status !== 0) {
  console.error(`git ls-files failed:\n${git.stderr}`);
  process.exit(1);
}
const tracked = git.stdout.split("\0").filter((file) => file !== "");
const inScanRoot = (file: string) =>
  SCAN_ROOTS.some((scanRoot) => file === scanRoot || file.startsWith(`${scanRoot}/`));

const failures: Array<string> = [];
let scanned = 0;

for (const file of tracked) {
  if (!inScanRoot(file) || !SOURCE_FILE.test(file) || NOT_SHIPPED.test(file)) continue;
  let text: string;
  try {
    text = NodeFS.readFileSync(NodePath.join(root, file), "utf8");
  } catch {
    continue;
  }
  scanned += 1;
  const lines = text.split("\n");
  lines.forEach((line, index) => {
    const at = `${file}:${index + 1}`;
    for (const { pattern, what } of DENIED_TEXT) {
      if (!pattern.test(line)) continue;
      const excepted = DENIED_TEXT_EXCEPTIONS.some(
        (exception) => exception.file === file && exception.pattern.test(line),
      );
      if (!excepted) failures.push(`${at}  telemetry: ${what}`);
    }
    for (const match of line.matchAll(URL_HOST)) {
      const host = match[1]!.toLowerCase();
      const tail = line.slice(match.index + match[0].length);
      if (TEMPLATED_HOST_TAIL.test(tail)) continue;
      if (!isAllowed(host)) failures.push(`${at}  outside host not in allowlist: ${host}`);
    }
  });
}

// Telemetry SDKs are caught at the manifest, before any of their code is imported.
for (const file of tracked) {
  if (!/(?:^|\/)package\.json$/.test(file) || file.includes("node_modules/")) continue;
  if (file.startsWith(".repos/")) continue;
  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(NodeFS.readFileSync(NodePath.join(root, file), "utf8"));
  } catch {
    continue;
  }
  for (const field of [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ]) {
    const deps = manifest[field];
    if (typeof deps !== "object" || deps === null) continue;
    for (const name of Object.keys(deps)) {
      if (DENIED_PACKAGE.test(name)) failures.push(`${file}  telemetry SDK in ${field}: ${name}`);
    }
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(
    `\n${failures.length} problem(s). Remove telemetry, or add a reviewed outside host with its reason to scripts/outside-endpoints.json.`,
  );
  process.exitCode = 1;
} else {
  console.log(`No telemetry or unreviewed outside hosts in ${scanned} source files.`);
}

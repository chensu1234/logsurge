#!/usr/bin/env node
/**
 * logsurge — Real-time log monitoring, pattern detection, and alerting
 * Entry point (CLI handler)
 */
'use strict';

const { parseArgs } = require('util');
const path = require('path');
const fs = require('fs');
const { LogSurge } = require('../src/lib/logsurge.js');
const { loadConfig } = require('../src/utils/config.js');
const { buildPatterns } = require('../src/utils/patterns.js');

// ─── Version ─────────────────────────────────────────────────────────────────
const VERSION = '1.0.0';

// ─── ASCII art banner ───────────────────────────────────────────────────────
const BANNER = `
  ██╗  ██╗ █████╗ ██╗    ██╗    ██████╗ ███████╗███████╗
  ██║  ██║██╔══██╗██║    ██║    ██╔══██╗██╔════╝██╔════╝
  ███████║███████║██║ █╗ ██║    ██║  ██║█████╗  ███████╗
  ██╔══██║██╔══██║██║███╗██║    ██║  ██║██╔══╝  ╚════██║
  ██║  ██║██║  ██║╚███╔███╔╝    ██████╔╝███████╗███████║
  ╚═╝  ╚═╝╚═╝  ╚═╝ ╚══╝╚══╝     ╚═════╝ ╚══════╝╚══════╝
`.trim();

const HELP_TEXT = `
${BANNER}
High-performance real-time log monitoring, pattern detection & alerting.

USAGE
  logsurge [options]
  logsurge watch <file> [options]
  logsurge tail  <file> [options]

OPTIONS
  -f, --file <path>           Log file to monitor (required for watch/tail)
  -c, --config <path>         Path to config file (default: ./logsurge.yaml)
  -p, --patterns <path>       Path to patterns file (default: ./patterns.yaml)
  -o, --output <path>         Output file for JSON/CSV export (default: stdout)
  -m, --mode <mode>           Display mode: terminal | json | csv (default: terminal)
  -n, --lines <num>           Number of tail lines to show on start (default: 50)
  -i, --interval <ms>         Scan interval in milliseconds (default: 500)
  -C, --color                 Force color output even in non-TTY (default: auto)
  -q, --quiet                 Suppress startup banner and stats
  -v, --verbose               Show verbose debug output
  -V, --version               Show version
  -h, --help                  Show this help

EXAMPLES
  logsurge watch /var/log/syslog --patterns ./error-patterns.yaml
  logsurge tail  /var/log/nginx/access.log --mode json --output ./metrics.json
  logsurge -f /var/log/app.log --interval 200 -n 100

CONFIG FILE (logsurge.yaml)
  LogSurge can also be configured via YAML. Run with -c/--config to specify.

  File format:
    watch:
      - file: /var/log/syslog
        patterns: ./patterns.yaml
    output: terminal
    interval: 500
    colors: true

PATTERN MATCHING
  Patterns are defined in a YAML file with matchers:
    - name: Error
      regex: '\\berror\\b'
      severity: critical
      action: alert
    - name: Warning
      regex: '\\bwarn(ing)?\\b'
      severity: warning

SEE ALSO
  Repository: https://github.com/yourusername/logsurge
`;

// ─── Argument parsing (manual, no external dep for bootstrap) ──────────────
const rawArgs = process.argv.slice(2);
const options = {
  file: null,
  config: null,
  patterns: null,
  output: null,
  mode: 'terminal',
  lines: 50,
  interval: 500,
  color: false,
  quiet: false,
  verbose: false,
  version: false,
  help: false,
  subcommand: 'watch',
};

let i = 0;
while (i < rawArgs.length) {
  const arg = rawArgs[i];
  if (arg === 'watch' || arg === 'tail') {
    options.subcommand = arg;
  } else if (arg === '-f' || arg === '--file') {
    options.file = rawArgs[++i];
  } else if (arg === '-c' || arg === '--config') {
    options.config = rawArgs[++i];
  } else if (arg === '-p' || arg === '--patterns') {
    options.patterns = rawArgs[++i];
  } else if (arg === '-o' || arg === '--output') {
    options.output = rawArgs[++i];
  } else if (arg === '-m' || arg === '--mode') {
    options.mode = rawArgs[++i];
  } else if (arg === '-n' || arg === '--lines') {
    options.lines = parseInt(rawArgs[++i], 10);
  } else if (arg === '-i' || arg === '--interval') {
    options.interval = parseInt(rawArgs[++i], 10);
  } else if (arg === '-C' || arg === '--color') {
    options.color = true;
  } else if (arg === '-q' || arg === '--quiet') {
    options.quiet = true;
  } else if (arg === '-v' || arg === '--verbose') {
    options.verbose = true;
  } else if (arg === '-V' || arg === '--version') {
    options.version = true;
  } else if (arg === '-h' || arg === '--help') {
    options.help = true;
  } else if (!arg.startsWith('-')) {
    // Positional file argument
    options.file = arg;
  }
  i++;
}

// ─── Bootstrap: resolve config/patterns before importing LogSurge ────────────
// Resolve config file path
function resolveConfig(configPath) {
  if (configPath) {
    const resolved = path.resolve(configPath);
    if (!fs.existsSync(resolved)) {
      console.error(`[logsurge] Config file not found: ${resolved}`);
      process.exit(1);
    }
    return resolved;
  }
  // Auto-discover
  const candidates = [
    './logsurge.yaml',
    './logsurge.yml',
    path.join(process.env.HOME || '', '.config', 'logsurge', 'logsurge.yaml'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return path.resolve(c);
  }
  return null;
}

function resolvePatterns(patternsPath, configDir) {
  if (patternsPath) {
    const resolved = path.resolve(patternsPath);
    if (!fs.existsSync(resolved)) {
      console.error(`[logsurge] Patterns file not found: ${resolved}`);
      process.exit(1);
    }
    return resolved;
  }
  const candidates = [
    './patterns.yaml',
    './patterns.yml',
    path.join(process.env.HOME || '', '.config', 'logsurge', 'patterns.yaml'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return path.resolve(c);
  }
  return null;
}

// ─── Entry point ─────────────────────────────────────────────────────────────
async function main() {
  // Handle --version
  if (options.version) {
    console.log(`logsurge v${VERSION}`);
    process.exit(0);
  }

  // Handle --help
  if (options.help) {
    console.log(HELP_TEXT);
    process.exit(0);
  }

  // Resolve config & patterns
  const configPath = resolveConfig(options.config);
  const patternsPath = options.file
    ? resolvePatterns(options.patterns, options.file ? path.dirname(path.resolve(options.file)) : '.')
    : null;

  // Load config
  let config = {};
  if (configPath) {
    try {
      config = loadConfig(configPath);
    } catch (err) {
      console.error(`[logsurge] Failed to load config: ${err.message}`);
      process.exit(1);
    }
  }

  // Override config with CLI options
  if (options.file) config.file = options.file;
  if (options.output) config.output = options.output;
  if (options.mode) config.mode = options.mode;
  if (options.lines) config.lines = options.lines;
  if (options.interval) config.interval = options.interval;
  if (options.color) config.colors = true;
  if (options.verbose) config.verbose = options.verbose;
  if (options.quiet) config.quiet = true;

  // Load patterns
  let patterns = [];
  if (patternsPath) {
    try {
      patterns = buildPatterns(patternsPath);
    } catch (err) {
      console.error(`[logsurge] Failed to load patterns: ${err.message}`);
      process.exit(1);
    }
  }

  // Validate required file argument
  if (!config.file) {
    console.error('[logsurge] No log file specified. Use -f <path> or run "logsurge watch <file>"');
    console.error('[logsurge] Run "logsurge --help" for usage information.');
    process.exit(1);
  }

  // Validate mode
  if (!['terminal', 'json', 'csv'].includes(config.mode)) {
    console.error(`[logsurge] Invalid mode: ${config.mode}. Must be one of: terminal, json, csv`);
    process.exit(1);
  }

  // Start
  const surge = new LogSurge(config, patterns);
  await surge.start();
}

main().catch((err) => {
  console.error(`[logsurge] Fatal error: ${err.message}`);
  if (options.verbose) console.error(err.stack);
  process.exit(1);
});

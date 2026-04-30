# LogSurge — Real-time Log Monitoring & Pattern Detection

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node Version](https://img.shields.io/badge/Node.js-18+-339933.svg)](https://nodejs.org/)
[![npm Version](https://img.shields.io/badge/npm-9+-CB3837.svg)](https://npmjs.com/)
[![Build Status](https://img.shields.io/badge/build-passing-brightgreen.svg)](#)
[![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20macOS%20%7C%20Windows-brightgreen.svg)](#)

> A high-performance, real-time log file monitoring CLI tool with pattern matching, severity classification, structured output, and flexible alerting — built for DevOps, SREs, and developers who live in the terminal.

---

## ✨ Features

- **⚡ Real-time monitoring** — Watches log files with sub-second polling and automatic log-rotation detection
- **🔍 Pattern matching** — Define regex rules with severity levels in a YAML file; fire alerts on match
- **📊 Severity classification** — Label events as `critical`, `error`, `warning`, `info`, or `debug`
- **🎨 Rich terminal output** — Colorized, truncated output with pattern highlighting and severity tags
- **📁 Structured export** — JSON and CSV output modes for piping into downstream systems
- **🔔 Flexible alerting** — Console alerts, file logging, shell command execution, and HTTP webhooks
- **🔄 Log rotation handling** — Automatically detects inode changes and re-tails from the beginning
- **📈 Stats tracking** — Lines/sec rate, error/warning counts, pattern fire counts
- **⚙️ YAML configuration** — Full config file support with sensible auto-discovery
- **📦 Zero external runtime dependencies** — Pure Node.js, ships with no npm runtime deps

---

## 🏃 Quick Start

### Prerequisites

- Node.js **18.0.0** or later

### Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/logsurge.git
cd logsurge

# Install dependencies
npm install

# Run immediately
node ./bin/logsurge.js --help

# Install globally
sudo npm link
# Now 'logsurge' is available system-wide
```

### Generate a Sample Log (for testing)

```bash
make sample     # Creates test/sample.log with 500 mock entries
make watch      # Watch the sample log with verbose output
```

### Basic Usage

```bash
# Watch a syslog file with default patterns
logsurge watch /var/log/syslog

# Tail a log file, export matched events as JSON
logsurge tail /var/log/nginx/access.log --mode json --output ./metrics.json

# Specify a custom patterns file
logsurge watch /var/log/app.log --patterns ./alert-patterns.yaml

# Verbose mode — shows stats summary on exit
logsurge watch /var/log/app.log --verbose

# Start with last 200 lines pre-loaded
logsurge tail /var/log/app.log --lines 200

# Suppress banner, run quietly
logsurge watch /var/log/syslog --quiet

# Non-interactive / CI mode (no TTY colors, JSON output)
logsurge watch /var/log/app.log --mode json --no-color
```

---

## ⚙️ Configuration

LogSurge can be configured via a YAML file (`logsurge.yaml`). By default it searches for one in:

```
./logsurge.yaml          # Current directory
~/.config/logsurge/logsurge.yaml   # Per-user config
```

Or specify a custom path:

```bash
logsurge watch /var/log/app.log --config /etc/logsurge.yaml
```

### Config File Format

```yaml
# ─── Watch target ─────────────────────────────────────────────────────────────
watch:
  file: /var/log/syslog          # Path to the log file to monitor
  patterns: ./patterns.yaml       # Optional: path to patterns definition

# ─── Output ───────────────────────────────────────────────────────────────────
mode: terminal                    # terminal | json | csv
output: /var/log/logsurge.json    # Output file (stdout if omitted)

# ─── Display ───────────────────────────────────────────────────────────────────
lines: 50                        # Number of existing lines to tail on start
colors: true                     # Force color output (auto-detect if omitted)
quiet: false                     # Suppress startup banner

# ─── Behavior ──────────────────────────────────────────────────────────────────
interval: 500                    # Polling interval in milliseconds
verbose: false                   # Show debug output and exit stats
```

---

## 📋 Command Line Options

| Short  | Long          | Type      | Default       | Description                                     |
|--------|---------------|-----------|---------------|-------------------------------------------------|
| `-f`   | `--file`      | `string`  | —             | **Required.** Path to the log file to monitor   |
| `-c`   | `--config`    | `string`  | auto-discover | Path to YAML config file                        |
| `-p`   | `--patterns`  | `string`  | auto-discover | Path to patterns YAML file                      |
| `-o`   | `--output`    | `string`  | stdout        | Output file for json/csv modes                  |
| `-m`   | `--mode`      | `string`  | `terminal`    | Display mode: `terminal`, `json`, `csv`         |
| `-n`   | `--lines`     | `number`  | `50`          | Number of existing lines to tail on start       |
| `-i`   | `--interval`  | `number`  | `500`         | Polling interval in milliseconds                 |
| `-C`   | `--color`     | `bool`    | auto          | Force color output in non-TTY environments       |
| `-q`   | `--quiet`     | `bool`    | `false`       | Suppress startup banner and stats on exit        |
| `-v`   | `--verbose`   | `bool`    | `false`       | Enable verbose debug output                      |
| `-V`   | `--version`   | `bool`    | `false`       | Show version number                              |
| `-h`   | `--help`      | `bool`    | `false`       | Show help                                        |

---

## 📝 Pattern Configuration

Patterns are defined in a YAML file. Run `make sample` to generate a test log, then customize your patterns.

### Pattern File Format

```yaml
patterns:
  - name: Critical Error           # Required: unique label
    regex: '\b(FATAL|CRITICAL)\b'  # Required: JS-compatible regex
    severity: critical             # critical | error | warning | info | debug
    action: console                # log | console | alert | file | command | webhook
    description: "Process crash"    # Optional documentation

  - name: Error
    regex: '\berror\b'
    severity: error
    action: alert                  # Prints to stderr with [!] tag

  - name: Warning
    regex: '\bwarn(ing)?\b'
    severity: warning
    action: log                   # Shown in terminal output

  - name: Execute on Error
    regex: '\berror\b'
    severity: error
    action: command
    command: 'echo "Error detected!" | tee /tmp/alerts.log'
    # Environment variables available:
    #   LOGSURGE_TIMESTAMP  — ISO-8601 timestamp
    #   LOGSURGE_PATTERN    — Pattern name
    #   LOGSURGE_SEVERITY   — Severity level
    #   LOGSURGE_LINE       — The matched log line

  - name: Webhook Alert
    regex: '\bFATAL\b'
    severity: critical
    action: webhook
    command: 'https://your-webhook-endpoint.com/alert'
    # POSTs JSON: { timestamp, pattern, severity, line, source: "logsurge" }

  - name: Rate Limited
    regex: '\b(rate.limit|429|too.many.requests)\b'
    severity: warning
    action: log
```

### Severity Levels & Default Actions

| Severity  | Default Action | Terminal Tag | Color              |
|-----------|---------------|--------------|--------------------|
| `critical` | `console`    | `[CRIT]`     | Red bg + bold white |
| `error`    | `alert`      | `[ERR]`      | Bold red           |
| `warning`  | `log`        | `[WARN]`     | Bold yellow        |
| `info`     | `log`        | `[INFO]`     | Cyan               |
| `debug`    | `log`        | `[DBG]`      | Dim gray           |

---

## 📁 Project Structure

```
logsurge/
├── README.md
├── LICENSE
├── Makefile
├── .gitignore
├── package.json
├── bin/
│   └── logsurge.js              # CLI entry point (executable)
├── src/
│   ├── lib/
│   │   ├── logsurge.js          # Core LogSurge orchestrator class
│   │   ├── stats.js             # Statistics tracker (counts, rates)
│   │   ├── alerts.js            # Alert dispatch (console, file, cmd, webhook)
│   │   └── output.js            # Output rendering (terminal, JSON, CSV)
│   └── utils/
│       ├── config.js            # YAML config file loader
│       └── patterns.js          # Pattern file loader & regex compiler
├── config/
│   ├── default.yaml             # Default configuration template
│   └── patterns.yaml           # Default pattern set
├── test/
│   ├── logsurge.test.js         # Unit tests
│   └── fixtures/
│       └── patterns.yaml        # Test fixture patterns
└── docs/
    └── ARCHITECTURE.md          # Internal design notes
```

---

## 📝 CHANGELOG

All notable changes will be documented in this file.

### [v1.0.0] — 2026-04-30

#### Added
- ✨ Initial release
- ✅ Real-time log file monitoring with automatic log-rotation detection
- ✅ Polling-based tail with configurable interval (default: 500ms)
- ✅ Pattern matching via YAML with regex, severity, and action fields
- ✅ Three output modes: `terminal` (colorized), `json`, `csv`
- ✅ Alert actions: `log`, `console`, `file`, `command`, `webhook`
- ✅ Severity classification: `critical`, `error`, `warning`, `info`, `debug`
- ✅ Shell command execution on pattern match (with environment variables)
- ✅ HTTP webhook delivery on critical alerts
- ✅ Live stats: lines/sec rate, error/warning counts, pattern fire counts
- ✅ Auto-discovery of `logsurge.yaml` and `patterns.yaml`
- ✅ Comprehensive unit tests with Node.js built-in test runner
- ✅ Sample log generator via `make sample`

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for full details.

---

## 🙏 Acknowledgments

- [chalk](https://github.com/chalk/chalk) — Terminal string styling
- [commander](https://github.com/tj/commander.js) — CLI argument parsing
- [yaml](https://github.com/eemeli/yaml) — YAML parser (no native deps)

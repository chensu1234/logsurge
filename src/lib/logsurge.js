/**
 * logsurge core — LogSurge class
 * Handles file watching, line streaming, pattern matching, and output rendering.
 */
'use strict';

const fs = require('fs');
const readline = require('readline');
const path = require('path');
const EventEmitter = require('events');
const chalk = require('chalk');
const { StatsTracker } = require('./stats.js');
const { AlertManager } = require('./alerts.js');
const { OutputManager } = require('./output.js');

const DEFAULT_INTERVAL = 500;

/**
 * LogSurge — main orchestrator
 */
class LogSurge extends EventEmitter {
  /**
   * @param {Object} config
   * @param {Array}  patterns
   */
  constructor(config, patterns = []) {
    super();
    this.config = {
      file: null,
      mode: 'terminal',
      lines: 50,
      interval: DEFAULT_INTERVAL,
      colors: null,   // null = auto-detect
      quiet: false,
      verbose: false,
      output: null,
      ...config,
    };
    this.patterns = patterns;

    // Internal state
    this._running = false;
    this._watcher = null;
    this._reader = null;
    this._stats = new StatsTracker();
    this._alerts = new AlertManager(this.config);
    this._output = new OutputManager(this.config, patterns);

    // File state
    this._filePath = path.resolve(this.config.file);
    this._fileSize = 0;
    this._lastInode = null;
    this._lineBuffer = [];
    this._lastPositions = new Map(); // inode -> position

    // Auto-detect color
    if (this.config.colors === null) {
      this.config.colors = process.stdout.isTTY === true;
    }

    // Banner printed flag
    this._bannerPrinted = false;
  }

  // ─── Public API ──────────────────────────────────────────────────────────

  /** Start the log monitor */
  async start() {
    if (this._running) return;
    this._running = true;

    this._validateFile();
    await this._initFileState();

    if (!this.config.quiet) {
      this._printBanner();
    }

    // Initial tail of existing content
    await this._tailInitial();

    // Start watching for changes
    this._startWatcher();

    // Start polling as fallback / for interval-based stats
    this._startPoller();
  }

  /** Stop the log monitor gracefully */
  async stop() {
    if (!this._running) return;
    this._running = false;

    if (this._watcher) {
      this._watcher.close();
      this._watcher = null;
    }
    if (this._reader) {
      this._reader.close();
      this._reader = null;
    }

    // Flush stats summary
    this._printSummary();
    this.emit('stopped');
  }

  // ─── Validation & Initialization ─────────────────────────────────────────

  _validateFile() {
    if (!fs.existsSync(this._filePath)) {
      throw new Error(`Log file not found: ${this._filePath}`);
    }
    const stat = fs.statSync(this._filePath);
    if (!stat.isFile()) {
      throw new Error(`Not a regular file: ${this._filePath}`);
    }
  }

  /**
   * Read the current file state (size, inode) to handle log rotation.
   */
  async _initFileState() {
    const stat = await fs.promises.stat(this._filePath);
    this._fileSize = stat.size;
    this._lastInode = this._getInode(stat);
    this._lastPositions.set(this._lastInode, this._fileSize);
  }

  _getInode(stat) {
    // Node.js v20+ exposes ino; fallback to size+mtime as a proxy
    return stat.ino || `${stat.size}-${stat.mtimeMs}`;
  }

  // ─── Banner & Summary ────────────────────────────────────────────────────

  _printBanner() {
    const fileName = path.basename(this._filePath);
    const modeTag = this.config.mode.toUpperCase();
    const date = new Date().toISOString().replace('T', ' ').slice(0, 19);

    if (this.config.colors) {
      console.log(chalk.bold.cyan('╔══════════════════════════════════════════════════╗'));
      console.log(chalk.bold.cyan('║') + chalk.bold.white('  LogSurge — Real-time Log Monitor') + ' '.repeat(11) + chalk.bold.cyan('║'));
      console.log(chalk.bold.cyan('╚══════════════════════════════════════════════════╝'));
      console.log(chalk.dim(`  Watching : ${this._filePath}`));
      console.log(chalk.dim(`  Mode     : ${modeTag}`));
      console.log(chalk.dim(`  Patterns : ${this.patterns.length} rule(s) loaded`));
      console.log(chalk.dim(`  Started  : ${date}`));
      console.log(chalk.dim('  ───────────────────────────────────────────────────'));
    } else {
      console.log(`[LogSurge] Watching: ${this._filePath} | Mode: ${modeTag} | Patterns: ${this.patterns.length} | Started: ${date}`);
      console.log('─'.repeat(60));
    }
    this._bannerPrinted = true;
  }

  _printSummary() {
    const stats = this._stats.summary();
    const label = this.config.colors ? chalk.dim : (s) => s;

    if (this.config.verbose) {
      console.log('\n' + label('── Summary ─────────────────────────────────────────'));
      console.log(label(`  Lines processed : ${stats.total}`));
      console.log(label(`  Errors matched  : ${stats.errors}`));
      console.log(label(`  Warnings matched: ${stats.warnings}`));
      console.log(label(`  Patterns fired  : ${stats.patternFires}`));
      console.log(label(`  Time elapsed    : ${stats.elapsed}`));
    }
  }

  // ─── File Watching ───────────────────────────────────────────────────────

  /**
   * fs.watch wrapper that handles log rotation.
   * On rotation (inode change), re-tail from the beginning.
   */
  _startWatcher() {
    const dir = path.dirname(this._filePath);
    const base = path.basename(this._filePath);

    this._watcher = fs.watch(dir, { persistent: false }, (eventType, filename) => {
      if (filename !== base) return;
      if (eventType === 'rename') {
        // File may have been rotated — check
        this._handleRotate();
      } else if (eventType === 'change') {
        this._handleChange();
      }
    });

    this._watcher.on('error', (err) => {
      this.emit('error', err);
    });
  }

  /**
   * Detect log rotation by comparing inode.
   */
  async _handleRotate() {
    try {
      const stat = await fs.promises.stat(this._filePath);
      const inode = this._getInode(stat);

      if (inode !== this._lastInode) {
        if (this.config.verbose) {
          const msg = this.config.colors
            ? chalk.yellow(`[logsurge] Log rotation detected (inode changed). Re-tailing from start.`)
            : `[logsurge] Log rotation detected. Re-tailing from start.`;
          console.log(msg);
        }
        this._lastInode = inode;
        this._fileSize = 0;
        this._lastPositions.set(inode, 0);
        await this._tailInitial();
      }
    } catch (err) {
      // File may be temporarily missing
    }
  }

  /** Handle inotify/change events */
  _handleChange() {
    // The polling loop below will pick up new content.
    // This is a no-op — we rely on polling for robustness.
  }

  // ─── Polling Loop ────────────────────────────────────────────────────────

  _startPoller() {
    this._pollInterval = setInterval(async () => {
      if (!this._running) {
        clearInterval(this._pollInterval);
        return;
      }
      await this._pollNewContent();
    }, this.config.interval);
  }

  async _pollNewContent() {
    try {
      const stat = await fs.promises.stat(this._filePath);
      const inode = this._getInode(stat);
      const currentSize = stat.size;

      // Log rotation: inode changed or file shrunk
      if (inode !== this._lastInode || currentSize < this._fileSize) {
        this._lastInode = inode;
        this._fileSize = currentSize;
        this._lastPositions.set(inode, 0);
      }

      const lastPos = this._lastPositions.get(this._lastInode) || 0;
      if (currentSize > lastPos) {
        await this._readNewContent(lastPos, currentSize);
        this._lastPositions.set(this._lastInode, currentSize);
        this._fileSize = currentSize;
      }
    } catch (err) {
      // File may be temporarily unavailable
    }
  }

  // ─── Reading New Content ─────────────────────────────────────────────────

  /**
   * Read a byte range from the file and process line-by-line.
   * @param {number} start  - byte offset to start reading from
   * @param {number} end    - byte offset to stop reading at
   */
  async _readNewContent(start, end) {
    return new Promise((resolve, reject) => {
      const stream = fs.createReadStream(this._filePath, {
        start,
        end: end - 1,   // inclusive
        encoding: 'utf8',
        highWaterMark: 64 * 1024,
      });

      const rl = readline.createInterface({
        input: stream,
        crlfDelay: Infinity,
      });

      rl.on('line', (line) => {
        this._processLine(line);
      });

      rl.on('close', resolve);
      rl.on('error', reject);
    });
  }

  /**
   * Initial tail: read the last N lines from the file.
   */
  async _tailInitial() {
    try {
      const content = await fs.promises.readFile(this._filePath, 'utf8');
      const lines = content.split('\n');
      const tail = lines.slice(-Math.max(1, this.config.lines));

      for (const line of tail) {
        if (line.trim()) {
          this._processLine(line, { initial: true });
        }
      }
    } catch (err) {
      // Ignore
    }
  }

  // ─── Line Processing ─────────────────────────────────────────────────────

  /**
   * Process a single log line: match patterns, update stats, output.
   * @param {string}  line
   * @param {Object}  opts
   */
  _processLine(line, opts = {}) {
    const timestamp = new Date().toISOString();
    const result = this._matchPatterns(line);
    this._stats.record(line, result);

    // Trigger alerts
    if (result.fired.length > 0) {
      for (const fired of result.fired) {
        this._alerts.trigger(fired, line, timestamp);
      }
    }

    // Output
    this._output.render(line, result, { ...opts, timestamp });

    this.emit('line', { line, result, timestamp });
  }

  /**
   * Match all patterns against a line.
   * @param {string} line
   * @returns {{ matched: boolean, fired: Array, severity: string|null }}
   */
  _matchPatterns(line) {
    const fired = [];

    for (const pattern of this.patterns) {
      try {
        if (pattern.regex.test(line)) {
          fired.push(pattern);
          // Reset lastIndex for global regex
          if (pattern.regex.global) {
            pattern.regex.lastIndex = 0;
          }
        }
      } catch (_) {
        // Skip bad regex
      }
    }

    let severity = null;
    if (fired.length > 0) {
      // Highest severity wins
      const order = ['critical', 'error', 'warning', 'info', 'debug'];
      for (const s of order) {
        if (fired.some((p) => p.severity === s)) {
          severity = s;
          break;
        }
      }
    }

    return { matched: fired.length > 0, fired, severity };
  }
}

module.exports = { LogSurge };

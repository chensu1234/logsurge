/**
 * output.js — Output manager for LogSurge
 * Renders log lines in various formats: terminal (color), JSON, CSV.
 */
'use strict';

// chalk v5: default export is the chalk instance
let chalk;
try {
  chalk = require('chalk').default;
} catch (_) {
  chalk = require('chalk');
}

const readline = require('readline');

/**
 * Severity tag definitions — modifier chain for chalk.
 * Order: foreground color → background → modifiers.
 */
const SEVERITY_TAGS = {
  critical: ['bgRed', 'whiteBright', 'bold'],
  error:    ['red', 'bold'],
  warning:  ['yellow', 'bold'],
  info:     ['cyan'],
  debug:    ['gray'],
};

const SEVERITY_LABELS = {
  critical: 'CRIT',
  error:    'ERR',
  warning:  'WARN',
  info:     'INFO',
  debug:    'DBG',
};

/**
 * Apply chalk modifiers in sequence to a string.
 * @param {string|string[]} mods  - array of chalk modifier names
 * @param {string} text
 * @returns {string}
 */
function applyMods(mods, text) {
  let result = chalk;
  for (const mod of mods) {
    if (result[mod]) {
      result = result[mod](text);
    }
  }
  return result;
}

/**
 * OutputManager — handles all output rendering based on configured mode.
 */
class OutputManager {
  /**
   * @param {Object} config
   * @param {Array}  patterns
   */
  constructor(config, patterns = []) {
    this.config = config;
    this.patterns = patterns;
    this._csvHeaderPrinted = false;
  }

  // ─── Public API ──────────────────────────────────────────────────────────

  /**
   * Render a log line according to the current mode.
   * @param {string} line
   * @param {{ matched: boolean, fired: Array, severity: string|null }} result
   * @param {{ initial?: boolean, timestamp?: string }} opts
   */
  render(line, result, opts = {}) {
    switch (this.config.mode) {
      case 'json': this._renderJson(line, result, opts);  break;
      case 'csv':  this._renderCsv(line, result, opts);   break;
      default:     this._renderTerminal(line, result, opts); break;
    }
  }

  // ─── Terminal rendering ─────────────────────────────────────────────────

  _renderTerminal(line, result, opts = {}) {
    if (!line || line.trim() === '') return;

    // Non-matched: dim gray, truncated
    if (!result.matched) {
      const truncated = line.length > 200 ? line.slice(0, 200) + '…' : line;
      if (this.config.colors) {
        console.log(chalk.dim(truncated));
      } else {
        console.log(truncated);
      }
      return;
    }

    const sev = result.severity || 'info';
    const patternTagStr = result.fired.map((p) => `[${p.name}]`).join(' ');

    // Colorize matched parts in the line
    const highlighted = this.config.colors
      ? this._highlightLine(line, result.fired)
      : line;

    // Truncate long lines
    const display = highlighted.length > 300
      ? highlighted.slice(0, 300) + '…'
      : highlighted;

    // Timestamp
    const ts = opts.timestamp
      ? (this.config.colors ? chalk.dim(opts.timestamp + ' ') : opts.timestamp + ' ')
      : '';

    // Severity tag
    const tagLabel = SEVERITY_LABELS[sev] || 'INFO';
    const tagStr = this.config.colors
      ? applyMods(SEVERITY_TAGS[sev] || [], tagLabel)
      : ` [${tagLabel}] `;

    console.log(`${ts}${tagStr} ${display} ${chalk.dim(patternTagStr)}`);
  }

  /**
   * Highlight regex matches in a log line using red background + white bold.
   * @param {string} line
   * @param {Array}  fired
   * @returns {string}
   */
  _highlightLine(line, fired) {
    let result = line;
    for (const pattern of fired) {
      try {
        const regex = new RegExp(pattern.regex.source, pattern.regex.flags);
        result = result.replace(regex, (match) => {
          return chalk.bgRed.whiteBright.bold.underline(match);
        });
      } catch (_) {
        // Skip bad regex
      }
    }
    return result;
  }

  // ─── JSON rendering ─────────────────────────────────────────────────────

  _renderJson(line, result, opts = {}) {
    const obj = {
      timestamp: opts.timestamp || new Date().toISOString(),
      line,
      matched: result.matched,
      severity: result.severity || null,
      patterns: result.fired.map((p) => p.name),
    };
    const json = JSON.stringify(obj);
    if (this._outputStream) {
      this._outputStream.write(json + '\n');
    } else {
      console.log(json);
    }
  }

  // ─── CSV rendering ──────────────────────────────────────────────────────

  _renderCsv(line, result, opts = {}) {
    const escape = (s) => {
      const str = String(s ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    if (!this._csvHeaderPrinted) {
      const header = 'timestamp,severity,pattern,line';
      if (this._outputStream) {
        this._outputStream.write(header + '\n');
      } else {
        console.log(header);
      }
      this._csvHeaderPrinted = true;
    }

    const timestamp = opts.timestamp || new Date().toISOString();

    if (result.fired.length > 0) {
      for (const pattern of result.fired) {
        const row = [
          escape(timestamp),
          escape(pattern.severity || 'info'),
          escape(pattern.name),
          escape(line),
        ].join(',');
        if (this._outputStream) {
          this._outputStream.write(row + '\n');
        } else {
          console.log(row);
        }
      }
    } else {
      const row = [escape(timestamp), '', '', escape(line)].join(',');
      if (this._outputStream) {
        this._outputStream.write(row + '\n');
      } else {
        console.log(row);
      }
    }
  }

  // ─── Cleanup ───────────────────────────────────────────────────────────

  close() {
    if (this._outputStream) {
      this._outputStream.end();
      this._outputStream = null;
    }
  }
}

module.exports = { OutputManager };

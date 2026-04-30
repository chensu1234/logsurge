/**
 * alerts.js — Alert manager for LogSurge
 * Fires actions when pattern matches occur: console, file, command, or webhook.
 */
'use strict';

const fs = require('fs');
const { spawn } = require('child_process');
const path = require('path');

/**
 * AlertManager — handles alert dispatching based on pattern match results.
 */
class AlertManager {
  /**
   * @param {Object} config
   */
  constructor(config) {
    this.config = config;
    // Deduplicate: same pattern + same line within this many ms
    this._lastFired = new Map(); // patternName -> timestamp
    this._dedupWindow = 5000; // ms
  }

  /**
   * Trigger alerts for a fired pattern.
   * @param {Object} pattern  - the matched pattern object
   * @param {string} line     - the log line
   * @param {string} timestamp
   */
  trigger(pattern, line, timestamp) {
    // Deduplicate rapid repeats
    const key = pattern.name;
    const now = Date.now();
    const last = this._lastFired.get(key) || 0;
    if (now - last < this._dedupWindow) return;
    this._lastFired.set(key, now);

    const { action, command } = pattern;

    switch (action) {
      case 'alert':
      case 'console':
        this._alertConsole(pattern, line, timestamp);
        break;
      case 'file':
        this._alertFile(pattern, line, timestamp);
        break;
      case 'command':
      case 'exec':
        this._alertCommand(pattern, line, timestamp, command);
        break;
      case 'webhook':
        this._alertWebhook(pattern, line, timestamp, command);
        break;
      default:
        // 'log' — already shown via output
        break;
    }
  }

  // ─── Console alert ──────────────────────────────────────────────────────

  _alertConsole(pattern, line, timestamp) {
    const sev = pattern.severity || 'info';
    const prefix = this._severityIcon(sev);
    const msg = `[${timestamp}] ${prefix} [${pattern.name}] ${line}`;
    console.error(msg);
  }

  // ─── File alert ─────────────────────────────────────────────────────────

  _alertFile(pattern, line, timestamp) {
    const logPath = pattern.alertFile || path.join(process.env.HOME || '/tmp', '.logsurge', 'alerts.log');
    const entry = `[${timestamp}] [${pattern.severity || 'info'}] [${pattern.name}] ${line}\n`;
    try {
      const dir = path.dirname(logPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(logPath, entry);
    } catch (err) {
      console.error(`[logsurge] Failed to write alert file: ${err.message}`);
    }
  }

  // ─── Command alert ──────────────────────────────────────────────────────

  _alertCommand(pattern, line, timestamp, cmd) {
    if (!cmd) return;
    const env = {
      LOGSURGE_TIMESTAMP: timestamp,
      LOGSURGE_PATTERN: pattern.name,
      LOGSURGE_SEVERITY: pattern.severity || 'info',
      LOGSURGE_LINE: line,
    };
    try {
      const child = spawn('/bin/sh', ['-c', cmd], {
        env: { ...process.env, ...env },
        stdio: 'ignore',
      });
      child.on('error', (err) => {
        if (this.config.verbose) {
          console.error(`[logsurge] Alert command error: ${err.message}`);
        }
      });
      // Auto-kill after 10s
      setTimeout(() => child.kill(), 10000);
    } catch (err) {
      if (this.config.verbose) {
        console.error(`[logsurge] Failed to spawn alert command: ${err.message}`);
      }
    }
  }

  // ─── Webhook alert ──────────────────────────────────────────────────────

  async _alertWebhook(pattern, line, timestamp, url) {
    if (!url) return;
    const body = JSON.stringify({
      timestamp,
      pattern: pattern.name,
      severity: pattern.severity || 'info',
      line,
      source: 'logsurge',
    });

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok && this.config.verbose) {
        console.error(`[logsurge] Webhook returned ${res.status}`);
      }
    } catch (err) {
      if (this.config.verbose) {
        console.error(`[logsurge] Webhook failed: ${err.message}`);
      }
    }
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  _severityIcon(sev) {
    const icons = {
      critical: '[!!]',
      error: '[!]',
      warning: '[W]',
      info: '[i]',
      debug: '[D]',
    };
    return icons[sev] || '[?]';
  }
}

module.exports = { AlertManager };

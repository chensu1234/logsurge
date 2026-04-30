/**
 * stats.js — Stats tracking for LogSurge
 * Tracks line counts, pattern matches, severity breakdown, and timing.
 */
'use strict';

/**
 * StatsTracker — accumulates statistics over the lifetime of a LogSurge session.
 */
class StatsTracker {
  constructor() {
    this._total = 0;
    this._errors = 0;
    this._warnings = 0;
    this._patternFires = {};   // pattern name -> count
    this._severityCounts = {}; // severity -> count
    this._startTime = Date.now();
    this._lastUpdate = Date.now();
    this._rateWindow = [];     // timestamps for rate calculation
  }

  /**
   * Record a processed line and its pattern match result.
   * @param {string} line
   * @param {{ matched: boolean, fired: Array, severity: string|null }} result
   */
  record(line, result) {
    this._total++;
    this._rateWindow.push(Date.now());

    if (result.severity === 'critical' || result.severity === 'error') {
      this._errors++;
    } else if (result.severity === 'warning') {
      this._warnings++;
    }

    if (result.severity) {
      this._severityCounts[result.severity] =
        (this._severityCounts[result.severity] || 0) + 1;
    }

    for (const p of result.fired) {
      this._patternFires[p.name] = (this._patternFires[p.name] || 0) + 1;
    }

    this._lastUpdate = Date.now();
  }

  /**
   * Get a summary object for reporting.
   * @returns {{ total: number, errors: number, warnings: number, patternFires: Object, severityCounts: Object, rate: number, elapsed: string }}
   */
  summary() {
    const now = Date.now();
    const elapsedMs = now - this._startTime;
    const elapsed = this._formatDuration(elapsedMs);

    // Calculate lines-per-second over the last 60 seconds
    const windowStart = now - 60000;
    const recentLines = this._rateWindow.filter((t) => t > windowStart).length;
    const rate = (recentLines / 60).toFixed(2);

    return {
      total: this._total,
      errors: this._errors,
      warnings: this._warnings,
      patternFires: { ...this._patternFires },
      severityCounts: { ...this._severityCounts },
      rate,
      elapsed,
      elapsedMs,
    };
  }

  /**
   * Reset all counters.
   */
  reset() {
    this._total = 0;
    this._errors = 0;
    this._warnings = 0;
    this._patternFires = {};
    this._severityCounts = {};
    this._startTime = Date.now();
    this._rateWindow = [];
  }

  _formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (minutes < 60) return `${minutes}m ${secs}s`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours}h ${mins}m`;
  }
}

module.exports = { StatsTracker };

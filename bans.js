/**
 * BAN SYSTEM
 * Manage temporary bans with TTL
 */

const config = require('./config');

class BanSystem {
    constructor() {
        this.bans = new Map();              // { fingerprint: { reason, expiresAt, escalation } }
        this.banHistory = new Map();        // { fingerprint: [{ reason, duration, timestamp }] }
    }

    /**
     * Ban a fingerprint
     * @param {string} fingerprint
     * @param {string} reason - Ban reason
     * @param {number} duration - Ban duration in ms (uses escalation if not provided)
     * @returns {object} Ban details
     */
    ban(fingerprint, reason, duration = null) {
        const now = Date.now();

        // Get escalation level
        const history = this.banHistory.get(fingerprint) || [];
        const escalation = Math.min(history.length, config.BAN_SYSTEM.ESCALATING_DURATIONS.length - 1);

        // Use escalated duration or provided duration
        const banDuration = duration || config.BAN_SYSTEM.ESCALATING_DURATIONS[escalation];

        const ban = {
            reason,
            startedAt: now,
            expiresAt: now + banDuration,
            duration: banDuration,
            escalation,
        };

        this.bans.set(fingerprint, ban);

        // Add to history
        if (!this.banHistory.has(fingerprint)) {
            this.banHistory.set(fingerprint, []);
        }
        this.banHistory.get(fingerprint).push({
            reason,
            duration: banDuration,
            timestamp: now,
        });

        console.log(`🔒 BAN: ${fingerprint} for "${reason}" (${banDuration}ms, escalation: ${escalation})`);

        return ban;
    }

    /**
     * Check if fingerprint is banned
     * @param {string} fingerprint
     * @returns {object|null} Ban details or null if not banned
     */
    isBanned(fingerprint) {
        const ban = this.bans.get(fingerprint);
        if (!ban) return null;

        const now = Date.now();

        // Check if ban has expired
        if (now > ban.expiresAt) {
            this.bans.delete(fingerprint);
            console.log(`✅ BAN EXPIRED: ${fingerprint}`);
            return null;
        }

        return {
            banned: true,
            reason: ban.reason,
            expiresAt: ban.expiresAt,
            remainingTime: ban.expiresAt - now,
            escalation: ban.escalation,
        };
    }

    /**
     * Remove ban immediately
     */
    unban(fingerprint) {
        this.bans.delete(fingerprint);
        console.log(`✅ UNBANNED: ${fingerprint}`);
    }

    /**
     * Get ban history for fingerprint
     */
    getHistory(fingerprint) {
        return this.banHistory.get(fingerprint) || [];
    }

    /**
     * Get active bans count
     */
    getActiveBanCount() {
        const now = Date.now();
        let count = 0;

        for (const [_, ban] of this.bans.entries()) {
            if (now <= ban.expiresAt) {
                count++;
            }
        }

        return count;
    }

    /**
     * Clean up expired bans
     */
    cleanup() {
        const now = Date.now();
        let removed = 0;

        for (const [fingerprint, ban] of this.bans.entries()) {
            if (now > ban.expiresAt) {
                this.bans.delete(fingerprint);
                removed++;
            }
        }

        return removed;
    }

    /**
     * Get all active bans (for admin dashboard)
     */
    getActiveBans() {
        const now = Date.now();
        const active = [];

        for (const [fingerprint, ban] of this.bans.entries()) {
            if (now <= ban.expiresAt) {
                active.push({
                    fingerprint: fingerprint.substring(0, 16) + '***',
                    reason: ban.reason,
                    remainingTime: ban.expiresAt - now,
                    escalation: ban.escalation,
                });
            }
        }

        return active;
    }
}

module.exports = new BanSystem();

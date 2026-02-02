/**
 * RATE LIMITING ENGINE
 * Prevent message flooding and connection abuse
 */

const config = require('./config');

class RateLimiter {
    constructor() {
        this.messageRates = new Map();      // { fingerprint: { count, resetTime } }
        this.connectionRates = new Map();   // { fingerprint: { count, resetTime } }
    }

    /**
     * Check message rate limit
     * @param {string} fingerprint - User fingerprint (IP + User-Agent hash)
     * @returns {object} { allowed: boolean, remaining: number, resetIn: number }
     */
    checkMessageRate(fingerprint) {
        const now = Date.now();
        let rate = this.messageRates.get(fingerprint);

        // Initialize or reset if window expired
        if (!rate || now > rate.resetTime) {
            rate = {
                count: 0,
                resetTime: now + config.RATE_LIMITS.MESSAGES_WINDOW,
            };
            this.messageRates.set(fingerprint, rate);
        }

        rate.count++;

        const allowed = rate.count <= config.RATE_LIMITS.MESSAGE_PER_SECOND;
        const remaining = Math.max(0, config.RATE_LIMITS.MESSAGE_PER_SECOND - rate.count);
        const resetIn = Math.max(0, rate.resetTime - now);

        return {
            allowed,
            count: rate.count,
            limit: config.RATE_LIMITS.MESSAGE_PER_SECOND,
            remaining,
            resetIn,
        };
    }

    /**
     * Check connection rate limit
     * Prevent rapid connection spam
     * @param {string} fingerprint
     * @returns {object} { allowed: boolean, remaining: number, resetIn: number }
     */
    checkConnectionRate(fingerprint) {
        const now = Date.now();
        let rate = this.connectionRates.get(fingerprint);

        // Initialize or reset if window expired
        if (!rate || now > rate.resetTime) {
            rate = {
                count: 0,
                resetTime: now + config.RATE_LIMITS.CONNECTIONS_WINDOW,
            };
            this.connectionRates.set(fingerprint, rate);
        }

        rate.count++;

        const allowed = rate.count <= config.RATE_LIMITS.CONNECTIONS_PER_IP;
        const remaining = Math.max(0, config.RATE_LIMITS.CONNECTIONS_PER_IP - rate.count);
        const resetIn = Math.max(0, rate.resetTime - now);

        return {
            allowed,
            count: rate.count,
            limit: config.RATE_LIMITS.CONNECTIONS_PER_IP,
            remaining,
            resetIn,
        };
    }

    /**
     * Get rate limit status for display
     */
    getStatus(fingerprint) {
        return {
            message: this.checkMessageRate(fingerprint),
            connection: this.checkConnectionRate(fingerprint),
        };
    }

    /**
     * Reset rate limit for fingerprint (after ban expires)
     */
    reset(fingerprint) {
        this.messageRates.delete(fingerprint);
        this.connectionRates.delete(fingerprint);
    }

    /**
     * Clean up old rate limit data (called periodically)
     */
    cleanup() {
        const now = Date.now();
        const toDelete = [];

        // Clean message rates
        for (const [fingerprint, rate] of this.messageRates.entries()) {
            if (now > rate.resetTime + 60000) { // Keep for 1 min after reset
                toDelete.push(['message', fingerprint]);
            }
        }

        // Clean connection rates
        for (const [fingerprint, rate] of this.connectionRates.entries()) {
            if (now > rate.resetTime + 60000) {
                toDelete.push(['connection', fingerprint]);
            }
        }

        for (const [type, fingerprint] of toDelete) {
            if (type === 'message') {
                this.messageRates.delete(fingerprint);
            } else {
                this.connectionRates.delete(fingerprint);
            }
        }

        return toDelete.length;
    }
}

module.exports = new RateLimiter();

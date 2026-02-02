/**
 * MATCHMAKING LOGIC
 * Pair users and manage matching queue
 */

const config = require('./config');

class Matcher {
    constructor() {
        this.waitingQueue = [];         // { sessionId, socketId, fingerprint, addedAt }
        this.matches = new Map();       // { matchId: { user1SessionId, user2SessionId, user1SocketId, user2SocketId } }
    }

    /**
     * Add user to waiting queue
     */
    addToQueue(sessionId, fingerprint, socketId) {
        // Prevent duplicate queue entries
        if (this.waitingQueue.some(u => u.sessionId === sessionId)) {
            return null;
        }

        this.waitingQueue.push({
            sessionId,
            socketId,
            fingerprint,
            addedAt: Date.now(),
        });

        console.log(`📊 Queue: +1 user (total: ${this.waitingQueue.length})`);

        // Try to match immediately
        return this.attemptMatch();
    }

    /**
     * Attempt to match first two users in queue
     * Prevents matching users with same fingerprint
     */
    attemptMatch() {
        while (this.waitingQueue.length >= 2) {
            const user1 = this.waitingQueue[0];

            // Find a compatible match (different fingerprint)
            let matchIndex = -1;
            for (let i = 1; i < this.waitingQueue.length; i++) {
                const user2 = this.waitingQueue[i];

                if (config.MATCHMAKING.PREVENT_SAME_FINGERPRINT) {
                    // Prevent matching same fingerprint/IP
                    if (user1.fingerprint !== user2.fingerprint) {
                        matchIndex = i;
                        break;
                    }
                } else {
                    // Allow same fingerprint
                    matchIndex = i;
                    break;
                }
            }

            // No compatible match found
            if (matchIndex === -1) {
                return null;
            }

            // Remove users from queue
            const user2 = this.waitingQueue.splice(matchIndex, 1)[0];
            this.waitingQueue.shift(); // Remove user1

            // Create match
            const matchId = `${user1.sessionId}-${user2.sessionId}`;
            this.matches.set(matchId, {
                matchId,
                user1SessionId: user1.sessionId,
                user2SessionId: user2.sessionId,
                user1SocketId: user1.socketId,
                user2SocketId: user2.socketId,
                matchedAt: Date.now(),
            });

            console.log(`💬 MATCH: ${user1.sessionId.substring(0, 8)}... ↔ ${user2.sessionId.substring(0, 8)}...`);

            return {
                matchId,
                user1SessionId: user1.sessionId,
                user2SessionId: user2.sessionId,
                user1SocketId: user1.socketId,
                user2SocketId: user2.socketId,
            };
        }

        return null;
    }

    /**
     * Remove user from queue (if waiting)
     */
    removeFromQueue(sessionId) {
        const index = this.waitingQueue.findIndex(u => u.sessionId === sessionId);
        if (index > -1) {
            this.waitingQueue.splice(index, 1);
            return true;
        }
        return false;
    }

    /**
     * Get queue position
     */
    getQueuePosition(sessionId) {
        return this.waitingQueue.findIndex(u => u.sessionId === sessionId);
    }

    /**
     * Get queue length
     */
    getQueueLength() {
        return this.waitingQueue.length;
    }

    /**
     * Get match info
     */
    getMatch(matchId) {
        return this.matches.get(matchId) || null;
    }

    /**
     * Get match by session ID
     */
    getMatchBySession(sessionId) {
        for (const [_, match] of this.matches.entries()) {
            if (match.user1SessionId === sessionId || match.user2SessionId === sessionId) {
                return match;
            }
        }
        return null;
    }

    /**
     * End match
     */
    endMatch(matchId) {
        this.matches.delete(matchId);
    }

    /**
     * Get stats
     */
    getStats() {
        return {
            waitingUsers: this.waitingQueue.length,
            activeMatches: this.matches.size,
        };
    }

    /**
     * Clean up old matches (older than 1 hour)
     */
    cleanup() {
        const now = Date.now();
        const ttl = 60 * 60 * 1000;
        let removed = 0;

        for (const [matchId, match] of this.matches.entries()) {
            if (now - match.matchedAt > ttl) {
                this.matches.delete(matchId);
                removed++;
            }
        }

        return removed;
    }
}

module.exports = new Matcher();

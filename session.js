/**
 * SESSION & IDENTITY HANDLING
 * Generate fingerprints and manage sessions
 * Sessions are ephemeral and stored ONLY in memory
 */

const crypto = require('crypto');
const config = require('./config');

class SessionManager {
    constructor() {
        this.sessions = new Map();              // { sessionId: sessionData }
        this.fingerprintSalt = this.generateSalt();
        this.saltRotationTimer = null;

        // Rotate fingerprint salt periodically
        this.startSaltRotation();
    }

    /**
     * Generate random salt for fingerprinting
     */
    generateSalt() {
        return crypto.randomBytes(16).toString('hex');
    }

    /**
     * Start periodic salt rotation
     * This prevents fingerprint consistency over long periods
     */
    startSaltRotation() {
        this.saltRotationTimer = setInterval(() => {
            this.fingerprintSalt = this.generateSalt();
            console.log('🔄 Fingerprint salt rotated');
        }, config.FINGERPRINT_SALT_ROTATION);
    }

    /**
     * Generate session ID
     * @returns {string} Random session ID
     */
    generateSessionId() {
        return crypto.randomBytes(16).toString('hex');
    }

    /**
     * Generate fingerprint from socket data
     * Fingerprint = hash(IP + User-Agent + salt + timestamp)
     * This is unique per device but changes periodically
     *
     * @param {object} socket - Socket.io socket
     * @returns {string} Fingerprint hash
     */
    generateFingerprint(socket) {
        const ip = socket.handshake.address || 'unknown';
        const userAgent = socket.handshake.headers['user-agent'] || 'unknown';

        // Create fingerprint from IP + User-Agent + salt
        const fingerprintData = `${ip}:${userAgent}:${this.fingerprintSalt}`;
        const fingerprint = crypto
            .createHash('sha256')
            .update(fingerprintData)
            .digest('hex');

        return fingerprint;
    }

    /**
     * Create a new session
     * @param {string} fingerprint
     * @param {object} socket
     * @returns {object} Session data
     */
    createSession(fingerprint, socket) {
        const sessionId = this.generateSessionId();
        const now = Date.now();

        const session = {
            sessionId,
            fingerprint,
            socketId: socket.id,
            createdAt: now,
            expiresAt: now + config.SESSION_TIMEOUT,
            termsAccepted: false,
            partnerId: null,
            partnerSocketId: null,
            status: 'waiting', // waiting, matched, chatting, disconnected
        };

        this.sessions.set(sessionId, session);

        console.log(`✅ Session created: ${sessionId.substring(0, 8)}... [${fingerprint.substring(0, 8)}...]`);

        return session;
    }

    /**
     * Get session data
     */
    getSession(sessionId) {
        const session = this.sessions.get(sessionId);

        // Check if session expired
        if (session && Date.now() > session.expiresAt) {
            this.sessions.delete(sessionId);
            console.log(`⏰ Session expired: ${sessionId.substring(0, 8)}...`);
            return null;
        }

        return session;
    }

    /**
     * Update session data
     */
    updateSession(sessionId, updates) {
        const session = this.getSession(sessionId);
        if (!session) return false;

        Object.assign(session, updates);
        session.expiresAt = Date.now() + config.SESSION_TIMEOUT; // Reset timeout
        return true;
    }

    /**
     * Destroy session
     * Called on disconnect to immediately clean up
     */
    destroySession(sessionId) {
        this.sessions.delete(sessionId);
        console.log(`❌ Session destroyed: ${sessionId.substring(0, 8)}...`);
    }

    /**
     * Get session by fingerprint
     * (for matching, ban checking, etc)
     */
    getSessionByFingerprint(fingerprint) {
        for (const [_, session] of this.sessions.entries()) {
            if (session.fingerprint === fingerprint) {
                return session;
            }
        }
        return null;
    }

    /**
     * Clean up expired sessions
     * Called periodically to free memory
     */
    cleanup() {
        const now = Date.now();
        let removed = 0;

        for (const [sessionId, session] of this.sessions.entries()) {
            if (now > session.expiresAt) {
                this.sessions.delete(sessionId);
                removed++;
            }
        }

        if (removed > 0) {
            console.log(`🧹 Cleaned up ${removed} expired sessions`);
        }

        return removed;
    }

    /**
     * Get active session count
     */
    getActiveSessions() {
        return this.sessions.size;
    }

    /**
     * Shutdown and cleanup
     */
    shutdown() {
        if (this.saltRotationTimer) {
            clearInterval(this.saltRotationTimer);
        }
    }
}

module.exports = new SessionManager();

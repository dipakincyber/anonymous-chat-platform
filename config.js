/**
 * CONFIGURATION FILE
 * All environment-specific settings in one place
 */

module.exports = {
    // Server
    PORT: process.env.PORT || 3000,
    NODE_ENV: process.env.NODE_ENV || 'development',

    // Session & Fingerprinting
    SESSION_TIMEOUT: 30 * 60 * 1000,        // 30 minutes
    FINGERPRINT_SALT_ROTATION: 5 * 60 * 1000, // 5 minutes

    // Rate Limiting
    RATE_LIMITS: {
        MESSAGE_PER_SECOND: 5,              // Max 5 messages per second
        MESSAGES_WINDOW: 1000,              // Per 1 second
        CONNECTIONS_PER_IP: 10,            // Max 10 connections per IP
        CONNECTIONS_WINDOW: 60 * 1000,     // Per 1 minute
    },

    // Ban System
    BAN_SYSTEM: {
        AUTO_BAN_DURATION: 60 * 60 * 1000,  // 1 hour
        REPORT_THRESHOLD: 3,                // Ban after 3 reports
        INSTANT_BAN_THRESHOLD: 5,          // Instant ban after 5
        ESCALATING_DURATIONS: [
            10 * 60 * 1000,                 // 10 min (first ban)
            60 * 60 * 1000,                 // 1 hour (second ban)
            24 * 60 * 60 * 1000,            // 24 hours (third+ bans)
        ],
    },

    // Moderation
    MODERATION: {
        ENABLE_AI_FILTER: true,
        ENABLE_REGEX_FILTER: true,
        ENABLE_FUZZY_MATCHING: true,
        FUZZY_THRESHOLD: 0.85,              // 85% similarity match
        MAX_MESSAGE_LENGTH: 500,
        MIN_MESSAGE_LENGTH: 1,
    },

    // Logging (errors/system only, NO message content)
    LOGGING: {
        ENABLE_SYSTEM_LOGS: true,
        LOG_LEVEL: 'info',                  // 'debug', 'info', 'warn', 'error'
        DO_NOT_LOG_MESSAGES: true,          // CRITICAL: Never log chat content
    },

    // CORS & Security
    CORS_ORIGIN: process.env.CORS_ORIGIN || "*",
    REQUIRE_TERMS_ACCEPTANCE: true,
    AUTO_DISCONNECT_ON_VIOLATION: true,

    // Matchmaking
    MATCHMAKING: {
        PREVENT_SAME_FINGERPRINT: false,  // Allow same IP for local testing
        MATCH_TIMEOUT: 30 * 1000,           // 30 second wait before giving up
        SUPPORT_QUEUE_PRIORITY: false,
    },

    // Behavioral Monitoring
    BEHAVIORAL: {
        SPAM_DETECTION: true,
        REPEATED_PHRASE_THRESHOLD: 3,      // Warn on 3+ identical messages
        RECONNECT_ABUSE_THRESHOLD: 5,      // Warn on 5+ reconnects in 1 min
        DISCONNECT_RECONNECT_WINDOW: 60 * 1000, // 1 minute window
    },
};

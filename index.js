/**
 * ╔═══════════════════════════════════════════════════════════════╗
 * ║   ANONYMOUS STRANGER CHAT SERVER - FULLY COMPLIANT BACKEND    ║
 * ║   • Zero database storage                                      ║
 * ║   • AI-powered moderation                                      ║
 * ║   • Ephemeral sessions (RAM only)                              ║
 * ║   • Multi-layer abuse prevention                               ║
 * ║   • GDPR/CCPA compliant (no data retention)                    ║
 * ╚═══════════════════════════════════════════════════════════════╝
 */

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const config = require('./config');
const session = require('./session');
const matcher = require('./matcher');
const banSystem = require('./bans');
const rateLimit = require('./rateLimit');
const reportSystem = require('./reports');
const behaviorMonitor = require('./moderation/behaviorMonitor');
const SocketHandler = require('./socket');

// ============================================
// EXPRESS & HTTP SERVER
// ============================================

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: config.CORS_ORIGIN,
        methods: ['GET', 'POST'],
    },
});

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// ============================================
// SYSTEM LOGGING (Errors & System Events Only)
// ============================================

class SystemLogger {
    log(level, message) {
        if (!config.LOGGING.ENABLE_SYSTEM_LOGS) return;

        const timestamp = new Date().toISOString();
        const levels = ['debug', 'info', 'warn', 'error'];
        const configLevel = levels.indexOf(config.LOGGING.LOG_LEVEL);
        const msgLevel = levels.indexOf(level);

        if (msgLevel >= configLevel) {
            console.log(`[${timestamp}] [${level.toUpperCase()}] ${message}`);
        }
    }

    info(msg) { this.log('info', msg); }
    warn(msg) { this.log('warn', msg); }
    error(msg) { this.log('error', msg); }
    debug(msg) { this.log('debug', msg); }
}

const logger = new SystemLogger();

// ============================================
// REST API ENDPOINTS
// ============================================

/**
 * Health check endpoint
 */
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
    });
});

/**
 * Stats endpoint (admin/monitoring)
 * Returns system statistics WITHOUT user data
 */
app.get('/stats', (req, res) => {
    const stats = {
        server: {
            uptime: process.uptime(),
            memoryUsage: process.memoryUsage(),
            timestamp: new Date().toISOString(),
        },
        sessions: {
            active: session.getActiveSessions(),
        },
        matching: {
            waitingUsers: matcher.getQueueLength(),
            activeMatches: matcher.getStats().activeMatches,
        },
        moderation: {
            activeBans: banSystem.getActiveBanCount(),
            modStats: {
                // Do NOT include message content, only counts
                blocked: 'REDACTED',
                allowed: 'REDACTED',
            },
        },
        reports: reportSystem.getStats(),
    };

    res.json(stats);
});

/**
 * Admin: Get active bans (limited info for privacy)
 */
app.get('/admin/bans', (req, res) => {
    // TODO: Add authentication
    const bans = banSystem.getActiveBans();
    res.json({
        count: bans.length,
        bans: bans,
    });
});

/**
 * Admin: Get report statistics
 */
app.get('/admin/reports', (req, res) => {
    // TODO: Add authentication
    const stats = reportSystem.getStats();
    res.json(stats);
});

// ============================================
// SOCKET.IO SETUP
// ============================================

const socketHandler = new SocketHandler(io);
socketHandler.register();

// ============================================
// PERIODIC MAINTENANCE TASKS
// ============================================

class MaintenanceScheduler {
    constructor() {
        this.tasks = [];
    }

    scheduleTask(name, interval, fn) {
        logger.info(`📅 Scheduled task: ${name} every ${interval}ms`);

        const taskInterval = setInterval(() => {
            try {
                fn();
            } catch (error) {
                logger.error(`Task error (${name}): ${error.message}`);
            }
        }, interval);

        this.tasks.push(taskInterval);
    }

    stopAll() {
        for (const task of this.tasks) {
            clearInterval(task);
        }
        logger.info('🛑 All maintenance tasks stopped');
    }
}

const scheduler = new MaintenanceScheduler();

// Session cleanup (every 1 minute)
scheduler.scheduleTask('Session Cleanup', 60 * 1000, () => {
    const removed = session.cleanup();
    if (removed > 0) {
        logger.debug(`🧹 Cleaned ${removed} expired sessions`);
    }
});

// Ban cleanup (every 5 minutes)
scheduler.scheduleTask('Ban Cleanup', 5 * 60 * 1000, () => {
    const removed = banSystem.cleanup();
    if (removed > 0) {
        logger.debug(`🧹 Cleaned ${removed} expired bans`);
    }
});

// Rate limit cleanup (every 5 minutes)
scheduler.scheduleTask('Rate Limit Cleanup', 5 * 60 * 1000, () => {
    const removed = rateLimit.cleanup();
    if (removed > 0) {
        logger.debug(`🧹 Cleaned ${removed} expired rate limit entries`);
    }
});

// Report cleanup (every 30 minutes)
scheduler.scheduleTask('Report Cleanup', 30 * 60 * 1000, () => {
    const removed = reportSystem.cleanup();
    if (removed > 0) {
        logger.debug(`🧹 Cleaned ${removed} expired reports`);
    }
});

// Matcher cleanup (every 1 hour)
scheduler.scheduleTask('Matcher Cleanup', 60 * 60 * 1000, () => {
    const removed = matcher.cleanup();
    if (removed > 0) {
        logger.debug(`🧹 Cleaned ${removed} expired matches`);
    }
});

// Stats broadcast (every 30 seconds)
scheduler.scheduleTask('Stats Broadcast', 30 * 1000, () => {
    socketHandler.broadcastStats();
});

// ============================================
// GRACEFUL SHUTDOWN
// ============================================

process.on('SIGTERM', () => {
    logger.info('🛑 SIGTERM signal received: closing HTTP server');
    scheduler.stopAll();
    session.shutdown();
    server.close(() => {
        logger.info('✅ HTTP server closed');
        process.exit(0);
    });
});

process.on('SIGINT', () => {
    logger.info('🛑 SIGINT signal received: closing HTTP server');
    scheduler.stopAll();
    session.shutdown();
    server.close(() => {
        logger.info('✅ HTTP server closed');
        process.exit(0);
    });
});

// ============================================
// START SERVER
// ============================================

const PORT = config.PORT;

server.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════════════════════════╗
║      🚀 ANONYMOUS CHAT SERVER RUNNING                      ║
╠════════════════════════════════════════════════════════════╣
║                                                            ║
║  ✅ Real-time WebSocket Chat (Socket.io)                  ║
║  ✅ AI-Powered Content Moderation                          ║
║  ✅ Multi-Layer Abuse Prevention                           ║
║  ✅ Ephemeral Sessions (RAM Only)                          ║
║  ✅ Zero Database Storage                                  ║
║  ✅ GDPR/CCPA Compliant                                    ║
║                                                            ║
║  Server: http://localhost:${PORT}                              ║
║  Health: http://localhost:${PORT}/health                      ║
║  Stats:  http://localhost:${PORT}/stats                       ║
║                                                            ║
╚════════════════════════════════════════════════════════════╝

Configuration:
• Message Rate Limit: ${config.RATE_LIMITS.MESSAGE_PER_SECOND}/sec
• Connection Rate Limit: ${config.RATE_LIMITS.CONNECTIONS_PER_IP}/min
• Session Timeout: ${config.SESSION_TIMEOUT / 1000}s
• Report Threshold: ${config.BAN_SYSTEM.REPORT_THRESHOLD}
• Ban Escalation: Enabled

Safety Systems:
✓ Regex + Fuzzy word filtering
✓ AI intent classification
✓ Behavioral spam detection
✓ Automatic reconnect abuse detection
✓ Report-based escalation
✓ Fingerprint-based bans

Maintenance Tasks:
✓ Session cleanup (1 min)
✓ Ban cleanup (5 min)
✓ Rate limit cleanup (5 min)
✓ Report cleanup (30 min)
✓ Stats broadcast (30 sec)

    `);

    logger.info(`🎯 Server ready on port ${PORT}`);
    logger.info(`🔐 Config: ${config.NODE_ENV} mode`);
    logger.info(`📊 AI Moderation: ${config.MODERATION.ENABLE_AI_FILTER ? 'Enabled' : 'Disabled'}`);
});

module.exports = { app, server, io };

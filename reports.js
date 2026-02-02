/**
 * REPORT SYSTEM
 * Handle user reports and escalate to bans
 */

const config = require('./config');
const banSystem = require('./bans');
const behaviorMonitor = require('./moderation/behaviorMonitor');

class ReportSystem {
    constructor() {
        this.reports = new Map();           // { reportedId: { count, reports: [...], firstTime } }
    }

    /**
     * Submit a report against a user
     * @param {object} params - Report details
     * @returns {object} Report result
     */
    submitReport(params) {
        const { reporterId, reportedId, reportedFingerprint, reason } = params;
        const now = Date.now();

        // Initialize report tracking
        if (!this.reports.has(reportedFingerprint)) {
            this.reports.set(reportedFingerprint, {
                count: 0,
                reports: [],
                firstReportTime: now,
            });
        }

        const reportData = this.reports.get(reportedFingerprint);
        reportData.count++;
        reportData.reports.push({
            reporterId,
            reportedId,
            reason,
            timestamp: now,
        });

        // Track in behavior monitor
        const reportCount = behaviorMonitor.reportUser(reportedId);

        console.log(`📋 REPORT #${reportData.count}: ${reportedId} - Reason: ${reason}`);

        // Check if should escalate to ban
        const action = this.checkEscalation(reportedFingerprint, reportData.count);

        return {
            success: true,
            reportCount: reportData.count,
            action: action,
        };
    }

    /**
     * Check if report count warrants escalation
     */
    checkEscalation(fingerprint, reportCount) {
        if (reportCount >= config.BAN_SYSTEM.INSTANT_BAN_THRESHOLD) {
            // Instant ban for 24 hours
            const duration = 24 * 60 * 60 * 1000;
            banSystem.ban(fingerprint, `Instant ban: ${config.BAN_SYSTEM.INSTANT_BAN_THRESHOLD}+ reports`, duration);
            return {
                action: 'instant_ban',
                duration,
                message: 'User banned for 24 hours due to multiple reports',
            };
        } else if (reportCount >= config.BAN_SYSTEM.REPORT_THRESHOLD) {
            // Escalated ban
            const duration = 60 * 60 * 1000; // 1 hour
            banSystem.ban(fingerprint, `Escalated ban: ${config.BAN_SYSTEM.REPORT_THRESHOLD}+ reports`, duration);
            return {
                action: 'ban',
                duration,
                message: `User banned for 1 hour (${reportCount} reports)`,
            };
        }

        return {
            action: 'warned',
            reportCount,
            remaining: config.BAN_SYSTEM.REPORT_THRESHOLD - reportCount,
        };
    }

    /**
     * Get report count for a fingerprint
     */
    getReportCount(fingerprint) {
        const report = this.reports.get(fingerprint);
        return report ? report.count : 0;
    }

    /**
     * Get all reports for a fingerprint (admin only)
     */
    getReports(fingerprint) {
        const report = this.reports.get(fingerprint);
        if (!report) return [];

        return report.reports.map(r => ({
            reporterId: r.reporterId.substring(0, 8) + '***',
            reason: r.reason,
            timestamp: r.timestamp,
        }));
    }

    /**
     * Clear old reports (called periodically)
     * Reports older than 1 hour are cleared
     */
    cleanup() {
        const now = Date.now();
        const ttl = 60 * 60 * 1000; // 1 hour
        let removed = 0;

        for (const [fingerprint, reportData] of this.reports.entries()) {
            if (now - reportData.firstReportTime > ttl) {
                this.reports.delete(fingerprint);
                console.log(`🧹 Cleared old reports for ${fingerprint}`);
                removed++;
            }
        }

        return removed;
    }

    /**
     * Get statistics (for admin dashboard)
     */
    getStats() {
        let totalReports = 0;
        let usersReported = 0;

        for (const [_, reportData] of this.reports.entries()) {
            usersReported++;
            totalReports += reportData.count;
        }

        return {
            totalReports,
            usersReported,
            averageReportsPerUser: usersReported > 0 ? (totalReports / usersReported).toFixed(2) : 0,
        };
    }
}

module.exports = new ReportSystem();

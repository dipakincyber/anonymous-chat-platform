/**
 * SOCKET.IO EVENT HANDLER
 * Manages WebSocket connections and real-time chat
 */

const config = require('./config');
const session = require('./session');
const matcher = require('./matcher');
const banSystem = require('./bans');
const rateLimit = require('./rateLimit');
const reportSystem = require('./reports');
const behaviorMonitor = require('./moderation/behaviorMonitor');

class SocketHandler {
    constructor(io) {
        this.io = io;
        this.stats = {
            totalConnections: 0,
            activeMatches: 0,
            messagesProcessed: 0,
            reportsSubmitted: 0,
        };
    }

    register() {
        this.io.on('connection', (socket) => {
            try {
                this.handleConnection(socket);
            } catch (error) {
                console.error(`[SOCKET] Error in handleConnection: ${error.message}`);
                console.error(error);
                socket.disconnect();
            }
        });
    }

    handleConnection(socket) {
        console.log(`[SOCKET] New connection: ${socket.id}`);
        
        // Generate fingerprint from socket
        const fingerprint = session.generateFingerprint(socket);

        // Check connection rate limit
        const connRateCheck = rateLimit.checkConnectionRate(fingerprint);
        if (!connRateCheck.allowed) {
            console.log(`[SOCKET] Connection rate limited for ${fingerprint.substring(0, 8)}...`);
            socket.emit('error', { message: 'Too many connections. Please wait before connecting again.' });
            socket.disconnect();
            return;
        }

        // Check if fingerprint is banned
        if (banSystem.isBanned(fingerprint)) {
            console.log(`[SOCKET] Banned fingerprint: ${fingerprint.substring(0, 8)}...`);
            socket.emit('banned', { reason: 'Your access has been restricted' });
            socket.disconnect();
            return;
        }

        // Create session
        const sessionData = session.createSession(fingerprint, socket);
        socket.sessionId = sessionData.sessionId;
        socket.fingerprint = fingerprint;

        // Initialize behavior tracking for this user
        behaviorMonitor.initUser(socket.sessionId);

        console.log(`[SOCKET] Session created for ${socket.id}: ${socket.sessionId.substring(0, 8)}...`);

        this.stats.totalConnections++;

        // Socket event listeners
        socket.on('user_join', (data) => {
            try {
                this.handleUserJoin(socket, data);
            } catch (error) {
                console.error(`[SOCKET] Error in user_join: ${error.message}`);
            }
        });
        socket.on('send_message', (data) => {
            try {
                this.handleMessage(socket, data);
            } catch (error) {
                console.error(`[SOCKET] Error in send_message: ${error.message}`);
            }
        });
        socket.on('find_partner', () => {
            try {
                this.handleMatchRequest(socket);
            } catch (error) {
                console.error(`[SOCKET] Error in find_partner: ${error.message}`);
            }
        });
        socket.on('skip_partner', () => {
            try {
                this.handleSkipPartner(socket);
            } catch (error) {
                console.error(`[SOCKET] Error in skip_partner: ${error.message}`);
            }
        });
        socket.on('report_user', (data) => {
            try {
                this.handleReport(socket, data);
            } catch (error) {
                console.error(`[SOCKET] Error in report_user: ${error.message}`);
            }
        });
        socket.on('disconnect', () => {
            console.log(`[SOCKET] Disconnect event for ${socket.id}`);
            this.handleDisconnect(socket);
        });
    }

    handleUserJoin(socket, data) {
        console.log(`[SOCKET] user_join event from ${socket.id}`);
        // User has accepted terms and joined
        socket.emit('connected', {
            userId: socket.sessionId,
            stats: {
                usersOnline: this.stats.totalConnections,
                usersWaiting: matcher.getQueueLength(),
                activeChatPairs: this.stats.activeMatches
            }
        });
    }

    handleMessage(socket, data) {
        const { message } = data;
        console.log(`[SOCKET] Message from ${socket.id}: "${message}"`);

        // Validate message
        if (!message || message.trim().length === 0) {
            return; // Silently ignore empty messages
        }

        if (message.length > config.MODERATION.MAX_MESSAGE_LENGTH) {
            socket.emit('error', { message: `Message too long. Maximum ${config.MODERATION.MAX_MESSAGE_LENGTH} characters.` });
            return;
        }

        if (message.length < config.MODERATION.MIN_MESSAGE_LENGTH) {
            socket.emit('error', { message: `Message too short. Minimum ${config.MODERATION.MIN_MESSAGE_LENGTH} character.` });
            return;
        }

        // Rate limit check
        const rateCheck = rateLimit.checkMessageRate(socket.fingerprint);
        if (!rateCheck.allowed) {
            console.log(`[SOCKET] Rate limited for ${socket.id}`);
            socket.emit('error', { message: 'Too many messages. Please slow down.' });
            return;
        }

        // Behavior monitoring - check for spam
        const spamCheck = behaviorMonitor.checkMessageSpam(socket.sessionId, message);
        if (spamCheck.isSpam) {
            console.log(`[SOCKET] Spam detected for ${socket.id}: ${spamCheck.reason}`);
            socket.emit('error', { message: 'Spam detected: ' + spamCheck.reason });
            return;
        }

        // Track the message for future spam detection
        behaviorMonitor.trackMessage(socket.sessionId, message);

        this.stats.messagesProcessed++;

        // Get current session
        const sessionData = session.getSession(socket.sessionId);
        console.log(`[SOCKET] Session for ${socket.id}: ${sessionData ? 'found' : 'not found'}`);
        
        if (!sessionData) {
            console.log(`[SOCKET] Invalid session, cannot send message`);
            socket.emit('error', { message: 'Invalid session. Please reconnect.' });
            return;
        }

        // Check if matched with a partner
        if (!sessionData.partnerId || !sessionData.partnerSocketId) {
            console.log(`[SOCKET] Not matched with partner, message not sent`);
            return; // Silently ignore if not matched
        }
        
        console.log(`[SOCKET] Partner socket ID: ${sessionData.partnerSocketId}`);
        
        // Use partnerSocketId for direct socket communication
        const partnerSocket = this.io.sockets.sockets.get(sessionData.partnerSocketId);
        console.log(`[SOCKET] Partner socket found: ${!!partnerSocket}`);
        
        if (partnerSocket) {
            console.log(`[SOCKET] Sending message to partner ${sessionData.partnerSocketId}`);
            partnerSocket.emit('message', { 
                text: message, 
                sender: 'Stranger',
                timestamp: new Date().toISOString()
            });
        }
    }

    handleMatchRequest(socket) {
        console.log(`[SOCKET] find_partner event from ${socket.id}`);
        const sessionData = session.getSession(socket.sessionId);
        if (!sessionData) {
            console.log(`[SOCKET] No session found for ${socket.sessionId}`);
            socket.emit('error', { message: 'Invalid session' });
            return;
        }

        // Check if already matched
        if (sessionData.partnerId) {
            console.log(`[SOCKET] Already matched: ${socket.sessionId}`);
            socket.emit('already_matched');
            return;
        }

        // Add to waiting queue with both sessionId and socketId
        console.log(`[SOCKET] Adding to queue: ${socket.sessionId}`);
        const match = matcher.addToQueue(socket.sessionId, socket.fingerprint, socket.id);
        if (match) {
            console.log(`[SOCKET] Match found! Updating sessions...`);
            console.log(`[SOCKET] Match: ${match.user1SessionId} (socket ${match.user1SocketId}) <-> ${match.user2SessionId} (socket ${match.user2SocketId})`);
            
            // Update both sessions - store partner's SESSION ID in partnerId, and socket ID in partnerSocketId
            const update1 = session.updateSession(match.user1SessionId, { 
                partnerId: match.user2SessionId, 
                partnerSocketId: match.user2SocketId,
                status: 'matched' 
            });
            const update2 = session.updateSession(match.user2SessionId, { 
                partnerId: match.user1SessionId, 
                partnerSocketId: match.user1SocketId,
                status: 'matched' 
            });
            
            console.log(`[SOCKET] Session updates: ${update1} / ${update2}`);

            // Notify both users via their sockets with expected format
            const user1Socket = this.io.sockets.sockets.get(match.user1SocketId);
            const user2Socket = this.io.sockets.sockets.get(match.user2SocketId);

            console.log(`[SOCKET] Sockets found: ${!!user1Socket} / ${!!user2Socket}`);

            if (user1Socket) {
                console.log(`[SOCKET] Emitting matched to user1`);
                user1Socket.emit('matched', { partnerId: match.user2SessionId, partnerName: 'Stranger' });
            }
            if (user2Socket) {
                console.log(`[SOCKET] Emitting matched to user2`);
                user2Socket.emit('matched', { partnerId: match.user1SessionId, partnerName: 'Stranger' });
            }

            this.stats.activeMatches++;
        } else {
            // Still searching
            console.log(`[SOCKET] No match found, still searching`);
            socket.emit('searching', { message: 'Looking for a partner...', stats: {
                usersOnline: this.stats.totalConnections,
                usersWaiting: matcher.getQueueLength(),
                activeChatPairs: this.stats.activeMatches
            } });
        }
    }

    handleSkipPartner(socket) {
        const sessionData = session.getSession(socket.sessionId);
        if (!sessionData) return;

        console.log(`[SOCKET] Skip partner for ${socket.sessionId}`);

        if (sessionData.partnerId) {
            // Decrement active matches count since pair is breaking up
            if (this.stats.activeMatches > 0) {
                this.stats.activeMatches--;
            }
            
            // Notify partner that they were skipped using partnerSocketId
            const partnerSocket = this.io.sockets.sockets.get(sessionData.partnerSocketId);
            if (partnerSocket) {
                console.log(`[SOCKET] Notifying partner of skip`);
                partnerSocket.emit('partner_skipped', { message: 'Your partner left the chat.' });
            }

            // Reset both sessions using partner's SESSION ID
            session.updateSession(socket.sessionId, { partnerId: null, partnerSocketId: null, status: 'waiting' });
            session.updateSession(sessionData.partnerId, { partnerId: null, partnerSocketId: null, status: 'waiting' });
        }

        // Remove from queue if waiting
        matcher.removeFromQueue(socket.sessionId);

        // Automatically add back to queue to find new partner
        console.log(`[SOCKET] Re-adding to queue after skip`);
        const newMatch = matcher.addToQueue(socket.sessionId, socket.fingerprint, socket.id);
        
        if (newMatch) {
            console.log(`[SOCKET] Immediate match found after skip`);
            // Update both sessions
            session.updateSession(newMatch.user1SessionId, { 
                partnerId: newMatch.user2SessionId, 
                partnerSocketId: newMatch.user2SocketId,
                status: 'matched' 
            });
            session.updateSession(newMatch.user2SessionId, { 
                partnerId: newMatch.user1SessionId, 
                partnerSocketId: newMatch.user1SocketId,
                status: 'matched' 
            });

            // Notify both users
            const user1Socket = this.io.sockets.sockets.get(newMatch.user1SocketId);
            const user2Socket = this.io.sockets.sockets.get(newMatch.user2SocketId);

            if (user1Socket) {
                user1Socket.emit('matched', { partnerId: newMatch.user2SessionId, partnerName: 'Stranger' });
            }
            if (user2Socket) {
                user2Socket.emit('matched', { partnerId: newMatch.user1SessionId, partnerName: 'Stranger' });
            }

            this.stats.activeMatches++;
        } else {
            console.log(`[SOCKET] No immediate match, still searching`);
            socket.emit('searching', { message: 'Looking for a partner...', stats: {
                usersOnline: this.stats.totalConnections,
                usersWaiting: matcher.getQueueLength(),
                activeChatPairs: this.stats.activeMatches
            } });
        }
    }

    handleReport(socket, data) {
        const { reason, description } = data;
        const sessionData = session.getSession(socket.sessionId);

        if (sessionData && sessionData.partnerId) {
            const partnerSession = session.getSession(sessionData.partnerId);
            if (partnerSession) {
                reportSystem.submitReport({
                    reporterId: socket.sessionId,
                    reportedId: sessionData.partnerId,
                    reportedFingerprint: partnerSession.fingerprint,
                    reason: reason
                });
                this.stats.reportsSubmitted++;
                socket.emit('report_received');
            }
        }
    }

    handleDisconnect(socket) {
        console.log(`[SOCKET] Handling disconnect for ${socket.id}`);
        const sessionData = session.getSession(socket.sessionId);
        if (sessionData) {
            console.log(`[SOCKET] Session found, destroying: ${socket.sessionId.substring(0, 8)}...`);
            
            // Decrement stats
            if (this.stats.totalConnections > 0) {
                this.stats.totalConnections--;
            }
            
            if (sessionData.partnerId) {
                // Notify partner using partnerSocketId
                const partnerSocket = this.io.sockets.sockets.get(sessionData.partnerSocketId);
                if (partnerSocket) {
                    partnerSocket.emit('partner_disconnected', { message: 'Your partner disconnected.' });
                }
                // Decrement active matches since this was a matched pair
                if (this.stats.activeMatches > 0) {
                    this.stats.activeMatches--;
                }
            } else {
                // Remove from queue if waiting
                matcher.removeFromQueue(socket.sessionId);
            }

            // Destroy session
            session.destroySession(socket.sessionId);
            
            // Clean up behavior monitor data
            behaviorMonitor.removeUser(socket.sessionId);
        } else {
            console.log(`[SOCKET] No session found for ${socket.sessionId}`);
        }
    }

    broadcastStats() {
        this.io.emit('stats_update', {
            usersOnline: this.stats.totalConnections,
            usersWaiting: matcher.getQueueLength(),
            activeChatPairs: this.stats.activeMatches
        });
    }
}

module.exports = SocketHandler;

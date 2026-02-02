const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Serve static files
app.use(express.static(path.join(__dirname)));

// ============================================
// 1️⃣ REAL-TIME CHAT ENGINE
// ============================================

class ChatEngine {
    constructor() {
        this.userPool = new Map();           // { userId: { id, socket, partnerId, username } }
        this.waitingQueue = [];              // Users waiting for a match
        this.activePairs = new Map();        // { pairId: { user1Id, user2Id } }
    }

    // Connect user to the system
    connectUser(userId, socket, username) {
        this.userPool.set(userId, {
            id: userId,
            socket: socket,
            partnerId: null,
            username: username,
            connectedAt: Date.now()
        });
        console.log(`✅ User connected: ${username} (${userId})`);
        return true;
    }

    // Put user in waiting queue and attempt matchmaking
    addToQueue(userId) {
        const user = this.userPool.get(userId);
        if (!user) return false;

        // Don't add if already matched
        if (user.partnerId) return false;

        this.waitingQueue.push(userId);
        console.log(`📊 Queue length: ${this.waitingQueue.length}`);

        // Try to match immediately
        this.attemptMatch();
        return true;
    }

    // Matchmaking logic - pair two strangers
    attemptMatch() {
        if (this.waitingQueue.length < 2) return;

        // Get first two users from queue
        const user1Id = this.waitingQueue.shift();
        const user2Id = this.waitingQueue.shift();

        const user1 = this.userPool.get(user1Id);
        const user2 = this.userPool.get(user2Id);

        if (!user1 || !user2) return;

        // Create pair
        const pairId = `${user1Id}-${user2Id}`;
        this.activePairs.set(pairId, { user1Id, user2Id });

        // Update user records
        user1.partnerId = user2Id;
        user2.partnerId = user1Id;
        user1.pairId = pairId;
        user2.pairId = pairId;

        console.log(`💬 Match created: ${user1.username} ↔ ${user2.username}`);

        // Notify both users they've been matched
        user1.socket.emit('matched', {
            partnerId: user2Id,
            partnerName: user2.username
        });

        user2.socket.emit('matched', {
            partnerId: user1Id,
            partnerName: user1.username
        });
    }

    // Relay message from one user to another
    relayMessage(fromUserId, message) {
        const user = this.userPool.get(fromUserId);
        if (!user || !user.partnerId) return false;

        const partner = this.userPool.get(user.partnerId);
        if (!partner) return false;

        // Send message to partner
        partner.socket.emit('message', {
            sender: user.username,
            text: message,
            timestamp: new Date().toISOString()
        });

        console.log(`📨 Message: ${user.username} → ${partner.username}`);
        return true;
    }

    // Handle user disconnect
    handleDisconnect(userId) {
        const user = this.userPool.get(userId);
        if (!user) return;

        console.log(`❌ User disconnected: ${user.username} (${userId})`);

        // If user was matched, notify partner
        if (user.partnerId) {
            const partner = this.userPool.get(user.partnerId);
            if (partner) {
                partner.socket.emit('partner_disconnected', {
                    message: 'Your chat partner has left.'
                });
                partner.partnerId = null;
            }

            // Remove pair
            if (user.pairId) {
                this.activePairs.delete(user.pairId);
            }
        } else {
            // Remove from queue if waiting
            const queueIndex = this.waitingQueue.indexOf(userId);
            if (queueIndex > -1) {
                this.waitingQueue.splice(queueIndex, 1);
            }
        }

        // Remove user from pool
        this.userPool.delete(userId);
    }

    // Skip current partner and find new match
    skipPartner(userId) {
        const user = this.userPool.get(userId);
        if (!user || !user.partnerId) return false;

        const partner = this.userPool.get(user.partnerId);
        const pairId = user.pairId;

        // Notify partner they were skipped
        if (partner) {
            partner.socket.emit('partner_skipped', {
                message: 'Your chat partner ended the conversation.'
            });
            partner.partnerId = null;
        }

        // Clear partner reference
        user.partnerId = null;

        // Remove pair
        if (pairId) {
            this.activePairs.delete(pairId);
        }

        // Put user back in queue for new match
        this.addToQueue(userId);
        console.log(`🔄 User ${user.username} skipped partner, looking for new match`);

        return true;
    }

    // Get stats
    getStats() {
        return {
            usersOnline: this.userPool.size,
            usersWaiting: this.waitingQueue.length,
            activeChatPairs: this.activePairs.size
        };
    }
}

// Initialize chat engine
const chatEngine = new ChatEngine();

// ============================================
// SOCKET.IO EVENT HANDLERS
// ============================================

io.on('connection', (socket) => {
    let userId = null;
    let username = null;

    // User joins the app
    socket.on('user_join', (data) => {
        userId = data.userId;
        username = data.username;

        // Connect user to chat engine
        chatEngine.connectUser(userId, socket, username);

        // Send connection confirmation
        socket.emit('connected', {
            userId: userId,
            stats: chatEngine.getStats()
        });

        // Broadcast stats to all connected users
        io.emit('stats_update', chatEngine.getStats());
    });

    // User searches for a chat partner
    socket.on('find_partner', () => {
        if (!userId) return;
        chatEngine.addToQueue(userId);
        socket.emit('searching', {
            message: 'Searching for a chat partner...',
            stats: chatEngine.getStats()
        });
        io.emit('stats_update', chatEngine.getStats());
    });

    // User sends a message to partner
    socket.on('send_message', (data) => {
        if (!userId) return;
        chatEngine.relayMessage(userId, data.message);
    });

    // User skips current partner
    socket.on('skip_partner', () => {
        if (!userId) return;
        chatEngine.skipPartner(userId);
        socket.emit('searching', {
            message: 'Searching for a new chat partner...',
            stats: chatEngine.getStats()
        });
        io.emit('stats_update', chatEngine.getStats());
    });

    // User disconnects
    socket.on('disconnect', () => {
        if (userId) {
            chatEngine.handleDisconnect(userId);
            io.emit('stats_update', chatEngine.getStats());
        }
        console.log(`🔌 Socket disconnected: ${socket.id}`);
    });

    // Get current stats
    socket.on('get_stats', () => {
        socket.emit('stats_update', chatEngine.getStats());
    });
});

// ============================================
// START SERVER
// ============================================

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════╗
║   🚀 Anonymous Chat Server Running     ║
║   Server: http://localhost:${PORT}          ║
║   Engine: Real-time WebSocket Chat     ║
╚════════════════════════════════════════╝
    `);
});

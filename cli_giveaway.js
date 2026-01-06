const WebSocket = require('ws');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

// Configuration
const GATEWAY_URL = 'wss://gateway.discord.gg/?v=9&encoding=json';
const API_BASE = 'https://discord.com/api/v9';

// Global tracking untuk notifikasi giveaway yang sudah dikirim
const notifiedGiveaways = new Set();

// Colors for console
const colors = {
    reset: '\x1b[0m',
    bright: '\x1b[1m',
    green: '\x1b[32m',
    red: '\x1b[31m',
    yellow: '\x1b[33m',
    cyan: '\x1b[36m',
    blue: '\x1b[34m',
    magenta: '\x1b[35m'
};

class GiveawayBot {
    constructor(token, index) {
        this.token = token;
        this.index = index;
        this.ws = null;
        this.sessionId = null;
        this.heartbeatInterval = null;
        this.user = null;
        this.reconnectAttempts = 0;
        this.botName = `Bot ${index}`;
        this.processedMessages = new Set(); // Track processed messages
        this.channelCache = new Map(); // Cache channel ID to name mapping
        this.guildCache = new Map(); // Cache guild ID to name mapping
        this.processingMessages = new Set(); // Track messages currently being processed
    }

    log(type, message) {
        const timestamp = new Date().toLocaleTimeString();
        let color = colors.reset;

        switch (type) {
            case 'INFO': color = colors.cyan; break;
            case 'SUCCESS': color = colors.green; break;
            case 'WARN': color = colors.yellow; break;
            case 'ERROR': color = colors.red; break;
            case 'JOIN': color = colors.blue; break;
            case 'WIN': color = colors.magenta; break;
        }

        console.log(`${colors.bright}[${timestamp}] [${this.botName}] [${type}]${colors.reset} ${color}${message}${colors.reset}`);
    }

    start() {
        this.connect();
    }

    connect() {
        this.log('INFO', 'Connecting to Gateway...');
        this.ws = new WebSocket(GATEWAY_URL);

        this.ws.on('open', () => {
            this.log('SUCCESS', 'Gateway Connection Opened');
            this.reconnectAttempts = 0;
        });

        this.ws.on('message', (data) => {
            try {
                const payload = JSON.parse(data);
                this.handlePayload(payload);
            } catch (e) {
                this.log('ERROR', 'Failed to parse payload: ' + e.message);
            }
        });

        this.ws.on('close', (code, reason) => {
            this.log('WARN', `Connection Closed: ${code} - ${reason}`);
            this.cleanup();

            // Jangan reconnect jika error 4004 (Authentication failed - token invalid/expired)
            if (code === 4004) {
                this.log('ERROR', '❌ Token invalid atau expired! Bot dihentikan.');
                this.log('ERROR', 'Silakan ganti token di token.txt dengan yang valid.');
                return; // Stop reconnecting
            }

            this.reconnect();
        });

        this.ws.on('error', (err) => {
            this.log('ERROR', 'WebSocket Error: ' + err.message);
        });
    }

    reconnect() {
        const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
        this.log('INFO', `Reconnecting in ${delay / 1000}s...`);
        this.reconnectAttempts++;
        setTimeout(() => this.connect(), delay);
    }

    cleanup() {
        if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
        this.ws = null;
    }

    handlePayload(payload) {
        const { op, d, t } = payload;

        switch (op) {
            case 10: // Hello
                const { heartbeat_interval } = d;
                this.startHeartbeat(heartbeat_interval);
                this.identify();
                break;

            case 11: // Heartbeat ACK
                break;

            case 0: // Dispatch
                this.handleDispatch(t, d);
                break;
        }
    }

    startHeartbeat(interval) {
        if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
        this.heartbeatInterval = setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({ op: 1, d: null }));
            }
        }, interval);
    }

    identify() {
        const identifyPayload = {
            op: 2,
            d: {
                token: this.token,
                properties: {
                    $os: 'windows',
                    $browser: 'chrome',
                    $device: 'pc'
                },
                intents: 33280
            }
        };
        this.ws.send(JSON.stringify(identifyPayload));
    }

    handleDispatch(type, data) {
        switch (type) {
            case 'READY':
                this.user = data.user;
                this.sessionId = data.session_id;
                this.botName = `${this.user.username}`;
                this.log('SUCCESS', `Logged in!`);
                break;

            case 'MESSAGE_CREATE':
                this.checkMessage(data);
                break;

            case 'MESSAGE_UPDATE':
                // Deteksi giveaway yang di-update
                this.checkMessage(data);
                break;
        }
    }

    async fetchChannelName(channelId) {
        // Check cache first
        if (this.channelCache.has(channelId)) {
            return this.channelCache.get(channelId);
        }

        try {
            const headers = {
                'Authorization': this.token,
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            };

            const response = await axios.get(`${API_BASE}/channels/${channelId}`, { headers });
            const channelName = response.data.name || 'Unknown';

            // Cache the result
            this.channelCache.set(channelId, channelName);
            return channelName;
        } catch (error) {
            // If failed, cache as Unknown to avoid repeated requests
            this.channelCache.set(channelId, 'Unknown');
            return 'Unknown';
        }
    }

    async fetchGuildName(guildId) {
        // Check cache first
        if (this.guildCache.has(guildId)) {
            return this.guildCache.get(guildId);
        }

        try {
            const headers = {
                'Authorization': this.token,
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            };

            const response = await axios.get(`${API_BASE}/guilds/${guildId}`, { headers });
            const guildName = response.data.name || 'Unknown';

            // Cache the result
            this.guildCache.set(guildId, guildName);
            return guildName;
        } catch (error) {
            // If failed, cache as Unknown to avoid repeated requests
            this.guildCache.set(guildId, 'Unknown');
            return 'Unknown';
        }
    }

    async sendTelegramNotification(text) {
        const botToken = process.env.TELEGRAM_BOT_TOKEN || '8407947269:AAHvsQvCqfvWBQlgpty6KhZC7xz0FYS1Hc0';
        const chatId = process.env.TELEGRAM_CHAT_ID || '5764138833';

        if (botToken === 'YOUR_BOT_TOKEN_HERE' || chatId === 'YOUR_CHAT_ID_HERE') {
            return;
        }

        try {
            const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
            await axios.post(url, {
                chat_id: chatId,
                text: text
            });
            this.log('INFO', 'Telegram notification sent!');
        } catch (error) {
            if (error.response) {
                this.log('ERROR', `Telegram Failed: ${error.response.status} - ${JSON.stringify(error.response.data)}`);
            } else {
                this.log('ERROR', `Telegram Failed: ${error.message}`);
            }
        }
    }

    async checkWinnerAnnouncement(message) {
        // Deteksi pengumuman pemenang
        const content = (message.content || '').toLowerCase();
        const embedsStr = JSON.stringify(message.embeds || []).toLowerCase();

        // Cek apakah ini pengumuman pemenang
        const isWinnerAnnouncement =
            content.includes('congratulations') ||
            content.includes('you won') ||
            content.includes('won the') ||
            embedsStr.includes('congratulations') ||
            embedsStr.includes('you won') ||
            embedsStr.includes('won the');

        if (!isWinnerAnnouncement) return;

        // Skip jika sudah diproses
        if (this.processedMessages.has(message.id)) return;
        this.processedMessages.add(message.id);

        // Global tracking untuk winner announcement (hanya kirim 1 notif)
        if (notifiedGiveaways.has(message.id)) return;
        notifiedGiveaways.add(message.id);

        const channelName = await this.fetchChannelName(message.channel_id);
        const guildName = message.guild_id ? await this.fetchGuildName(message.guild_id) : 'DM';

        this.log('WIN', `Winner announcement detected in [${guildName}] #${channelName}`);

        // Extract winner information dari mentions
        let winners = [];
        let prize = '';

        // Cek dari message mentions (Discord user objects)
        if (message.mentions && message.mentions.length > 0) {
            for (const user of message.mentions) {
                if (user.username) {
                    winners.push(user.username);
                }
            }
        }

        // Extract prize dari content
        if (message.content) {
            const prizeMatch = message.content.match(/won the (.+?) giveaway/i);
            if (prizeMatch) {
                prize = prizeMatch[1];
            }
        }

        // Cek dari embeds untuk prize jika belum dapat
        if (message.embeds && message.embeds.length > 0) {
            for (const embed of message.embeds) {
                if (embed.title && !prize) {
                    prize = embed.title;
                }

                // Cek description untuk prize info
                if (embed.description && !prize) {
                    const descPrizeMatch = embed.description.match(/won the (.+?) giveaway/i);
                    if (descPrizeMatch) {
                        prize = descPrizeMatch[1];
                    }
                }
            }
        }

        // Cek apakah salah satu bot kita yang menang
        const ourBots = [this.user.username]; // Username bot ini
        const weWon = winners.some(winner => ourBots.includes(winner));

        // Format notifikasi Telegram
        let telegramMessage = weWon ? '🎊 *WE WON A GIVEAWAY!* 🎊\n\n' : '🏆 *GIVEAWAY WINNER ANNOUNCED* 🏆\n\n';
        telegramMessage += `📍 Server: ${guildName}\n`;
        telegramMessage += `📢 Channel: #${channelName}\n`;

        if (prize) {
            telegramMessage += `🎁 Prize: ${prize}\n`;
        }

        if (winners.length > 0) {
            telegramMessage += `\n👑 Winners:\n`;
            winners.forEach(winner => {
                const isOurBot = ourBots.includes(winner);
                telegramMessage += isOurBot ? `✅ @${winner} (OUR BOT!)\n` : `• @${winner}\n`;
            });
        }

        if (weWon) {
            telegramMessage += `\n🎉 CONGRATULATIONS! 🎉`;
        }

        // Kirim notifikasi (hanya sekali karena sudah ada global tracking)
        await this.sendTelegramNotification(telegramMessage);

        if (weWon) {
            this.log('WIN', `🎊 WE WON! Prize: ${prize || 'Unknown'}`);
        }
    }

    async checkMessage(message) {
        // Prevent race conditions (Double Click Fix)
        while (this.processingMessages.has(message.id)) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        this.processingMessages.add(message.id);

        try {
            // Cek pengumuman pemenang terlebih dahulu
            await this.checkWinnerAnnouncement(message);

            // Skip jika sudah diproses (untuk MESSAGE_UPDATE)
            if (this.processedMessages.has(message.id)) return;

            // Debug: Log semua message yang punya components
            if (message.components && message.components.length > 0) {
                const channelName = await this.fetchChannelName(message.channel_id);
                const guildName = message.guild_id ? await this.fetchGuildName(message.guild_id) : 'DM';
                this.log('INFO', `Message with components detected in [${guildName}] #${channelName}`);

                // Log structure untuk debugging
                if (message.embeds && message.embeds.length > 0) {
                    const embed = message.embeds[0];
                    this.log('INFO', `Embed Title: ${embed.title || 'N/A'}`);
                    if (embed.fields) {
                        this.log('INFO', `Embed Fields: ${embed.fields.map(f => f.name).join(', ')}`);
                    }
                }

                // Log buttons
                for (const row of message.components) {
                    for (const component of row.components) {
                        if (component.type === 2) {
                            const emoji = component.emoji ? component.emoji.name : '';
                            this.log('INFO', `Button: [${emoji} ${component.label || ''}] ID: ${component.custom_id}`);
                        }
                    }
                }
            }

            if (!message.components || message.components.length === 0) return;

            const content = (message.content || '').toLowerCase();
            const embedsStr = JSON.stringify(message.embeds || []).toLowerCase();

            // Deteksi giveaway dari berbagai sumber
            let isGiveaway = content.includes('giveaway') ||
                embedsStr.includes('giveaway') ||
                embedsStr.includes('winner') ||
                embedsStr.includes('hosted by');

            // Deteksi dari embed fields (👥 Winners, 📊 Entries, ⏰ Time Remaining)
            if (!isGiveaway && message.embeds && message.embeds.length > 0) {
                for (const embed of message.embeds) {
                    if (embed.fields && embed.fields.length > 0) {
                        const fieldNames = embed.fields.map(f => (f.name || '').toLowerCase());
                        if (fieldNames.some(name =>
                            name.includes('winners') ||
                            name.includes('entries') ||
                            name.includes('time remaining') ||
                            name.includes('👥') ||
                            name.includes('📊') ||
                            name.includes('⏰'))) {
                            isGiveaway = true;
                            break;
                        }
                    }
                    // Deteksi dari title atau description
                    const title = (embed.title || '').toLowerCase();
                    const desc = (embed.description || '').toLowerCase();
                    if (title.includes('giveaway') || desc.includes('giveaway') ||
                        title.includes('🎉')) {
                        isGiveaway = true;
                        break;
                    }
                }
            }

            if (!isGiveaway) return;

            // Log detail giveaway
            let giveawayInfo = '';
            if (message.embeds && message.embeds.length > 0) {
                const embed = message.embeds[0];
                if (embed.title) giveawayInfo += `"${embed.title}" `;
                if (embed.fields) {
                    const winners = embed.fields.find(f => {
                        const name = (f.name || '').toLowerCase();
                        return name.includes('winner') || name.includes('👥');
                    });
                    const entries = embed.fields.find(f => {
                        const name = (f.name || '').toLowerCase();
                        return name.includes('entries') || name.includes('📊');
                    });
                    const timeRemaining = embed.fields.find(f => {
                        const name = (f.name || '').toLowerCase();
                        return name.includes('time') || name.includes('⏰');
                    });

                    if (winners) giveawayInfo += `| Winners: ${winners.value} `;
                    if (entries) giveawayInfo += `| Entries: ${entries.value} `;
                    if (timeRemaining) giveawayInfo += `| Time: ${timeRemaining.value} `;
                }
            }

            const channelName = await this.fetchChannelName(message.channel_id);
            const guildName = message.guild_id ? await this.fetchGuildName(message.guild_id) : 'DM';
            this.log('INFO', `Giveaway detected in [${guildName}] #${channelName} ${giveawayInfo}`);

            // Kirim notifikasi Telegram hanya sekali per giveaway (berdasarkan message ID)
            if (!notifiedGiveaways.has(message.id)) {
                notifiedGiveaways.add(message.id);

                // Format notifikasi Telegram
                let telegramMessage = `🎉 *GIVEAWAY DETECTED!*\n\n`;
                telegramMessage += `📍 Server: ${guildName}\n`;
                telegramMessage += `📢 Channel: #${channelName}\n`;

                if (message.embeds && message.embeds.length > 0) {
                    const embed = message.embeds[0];
                    if (embed.title) {
                        telegramMessage += `🎁 Prize: ${embed.title}\n`;
                    }
                    if (embed.fields) {
                        const winners = embed.fields.find(f => {
                            const name = (f.name || '').toLowerCase();
                            return name.includes('winner') || name.includes('👥');
                        });
                        const entries = embed.fields.find(f => {
                            const name = (f.name || '').toLowerCase();
                            return name.includes('entries') || name.includes('📊');
                        });
                        const timeRemaining = embed.fields.find(f => {
                            const name = (f.name || '').toLowerCase();
                            return name.includes('time') || name.includes('⏰');
                        });

                        if (winners) telegramMessage += `👥 Winners: ${winners.value}\n`;
                        if (entries) telegramMessage += `📊 Entries: ${entries.value}\n`;
                        if (timeRemaining) telegramMessage += `⏰ Time: ${timeRemaining.value}\n`;
                    }
                }

                telegramMessage += `\n✅ All bots will join automatically!`;

                // Kirim notifikasi (gunakan bot pertama untuk mengirim)
                await this.sendTelegramNotification(telegramMessage);
            }

            for (const row of message.components) {
                for (const component of row.components) {
                    if (component.type === 2) {
                        const label = (component.label || '').toLowerCase();
                        const emoji = component.emoji ? component.emoji.name : '';
                        const customId = (component.custom_id || '').toLowerCase();

                        // Deteksi button Enter/Join (bukan View Entries)
                        const isEnterButton = label.includes('enter') ||
                            label.includes('join') ||
                            label.includes('serta') ||
                            emoji.includes('🎉') ||
                            emoji.includes('🎫') ||
                            customId.includes('giveaway') ||
                            customId.includes('enter');

                        const isViewButton = label.includes('view') ||
                            label.includes('entries') ||
                            emoji.includes('👀');

                        if (isEnterButton && !isViewButton) {
                            this.log('JOIN', `Found Enter Button: [${emoji} ${component.label || ''}]`);

                            // Mark as processed
                            this.processedMessages.add(message.id);

                            // Delay bertahap per bot (20 detik + index bot dalam detik)
                            const baseDelay = 20000; // 20 detik
                            const additionalDelay = (this.index - 1) * 1000; // Tambahan 1 detik per bot
                            const delay = baseDelay + additionalDelay;
                            this.log('INFO', `Waiting ${delay / 1000}s (Bot ${this.index})...`);

                            setTimeout(() => {
                                this.clickButton(message, component);
                            }, delay);

                            return;
                        }
                    }
                }
            }
        } finally {
            this.processingMessages.delete(message.id);
        }
    }

    async clickButton(message, component) {
        try {
            const applicationId = message.application_id || message.author.id;

            const payload = {
                type: 3,
                guild_id: message.guild_id,
                channel_id: message.channel_id,
                message_id: message.id,
                application_id: applicationId,
                session_id: this.sessionId,
                data: {
                    component_type: 2,
                    custom_id: component.custom_id
                }
            };

            const headers = {
                'Authorization': this.token,
                'Content-Type': 'application/json',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            };

            this.log('JOIN', `Clicking button...`);

            await axios.post(`${API_BASE}/interactions`, payload, { headers });

            this.log('SUCCESS', `Joined giveaway! 🎉`);

        } catch (error) {
            if (error.response) {
                this.log('ERROR', `Failed: ${error.response.status} - ${JSON.stringify(error.response.data)}`);
            } else {
                this.log('ERROR', `Failed: ${error.message}`);
            }
        }
    }
}

// Main Execution
console.clear();
console.log(colors.bright + colors.green + "=== DISCORD MULTI-ACCOUNT GIVEAWAY CLI ===" + colors.reset);

// Test Telegram on Startup
(async () => {
    const botToken = process.env.TELEGRAM_BOT_TOKEN || '8407947269:AAHvsQvCqfvWBQlgpty6KhZC7xz0FYS1Hc0';
    const chatId = process.env.TELEGRAM_CHAT_ID || '5764138833';

    if (botToken !== 'YOUR_BOT_TOKEN_HERE' && chatId !== 'YOUR_CHAT_ID_HERE') {
        console.log(colors.cyan + "Testing Telegram Connection..." + colors.reset);
        try {
            await axios.post(`https://api.telegram.org/bot${botToken}/sendMessage`, {
                chat_id: chatId,
                text: "🤖 Giveaway Bot Started! Notification Test."
            });
            console.log(colors.green + "Telegram Test Success! ✅" + colors.reset);
        } catch (e) {
            console.log(colors.red + "Telegram Test Failed! ❌" + colors.reset);
            if (e.response) {
                console.log(colors.red + JSON.stringify(e.response.data) + colors.reset);
            } else {
                console.log(colors.red + e.message + colors.reset);
            }
            console.log(colors.yellow + "Make sure you have STARTED the bot in Telegram (@YourBotName)" + colors.reset);
        }
    }
})();

const TOKEN_FILE = 'token.txt';
let tokens = [];

try {
    // 1. Try loading from Environment Variable
    if (process.env.TOKENS) {
        console.log(colors.cyan + "Loading tokens from Environment Variable..." + colors.reset);
        tokens = process.env.TOKENS.split(/[\n,]+/)
            .map(t => t.trim())
            .filter(t => t.length > 10);
    }
    // 2. Fallback to token.txt
    else if (fs.existsSync(TOKEN_FILE)) {
        const fileContent = fs.readFileSync(TOKEN_FILE, 'utf-8');
        tokens = fileContent
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 10);
    } else {
        console.log(colors.yellow + `File '${TOKEN_FILE}' not found and no TOKENS env var!` + colors.reset);
        console.log("Creating empty token.txt...");
        fs.writeFileSync(TOKEN_FILE, '');
        console.log("Please paste your tokens in token.txt (one per line) OR set TOKENS env var.");
        process.exit(0);
    }

    if (tokens.length === 0) {
        console.log(colors.red + "No tokens found!" + colors.reset);
        process.exit(1);
    }

    console.log(colors.green + `Found ${tokens.length} tokens` + colors.reset);
    console.log("Starting bots in 3 seconds...");

    setTimeout(() => {
        tokens.forEach((token, index) => {
            setTimeout(() => {
                const cleanToken = token.replace(/"/g, '').replace(/\r/g, '').trim();
                const bot = new GiveawayBot(cleanToken, index + 1);
                bot.start();
            }, index * 2000);
        });
    }, 3000);

    // Web server for Render/Railway
    const express = require('express');
    const app = express();
    const PORT = process.env.PORT || 3000;

    app.get('/', (req, res) => {
        res.send('Discord Giveaway Bot is Active! 🤖');
    });

    app.listen(PORT, () => {
        console.log(colors.cyan + `Web server listening on port ${PORT}` + colors.reset);
    });

} catch (error) {
    console.error("Error reading token file:", error);
}

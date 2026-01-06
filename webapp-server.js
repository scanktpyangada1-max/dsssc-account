const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const open = require('open');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'webapp-public')));

// Encryption setup (same as Electron version)
const ENCRYPTION_KEY = crypto.scryptSync('discord-dam-encryption', 'salt', 32);
const IV_LENGTH = 16;

function encrypt(text) {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return iv.toString('hex') + ':' + encrypted;
}

function decrypt(text) {
    const parts = text.split(':');
    const iv = Buffer.from(parts.shift(), 'hex');
    const encryptedText = parts.join(':');
    const decipher = crypto.createDecipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
}

// Data storage
const DATA_FILE = path.join(__dirname, 'webapp-accounts.json');
const ELECTRON_STORE_PATH = path.join(require('os').homedir(), 'AppData', 'Roaming', 'discord-account-manager', 'config.json');

// Auto-import dari electron-store jika ada
function autoImportFromElectron() {
    try {
        if (fs.existsSync(ELECTRON_STORE_PATH)) {
            console.log('📦 Found Electron data, importing...');
            const electronData = JSON.parse(fs.readFileSync(ELECTRON_STORE_PATH, 'utf-8'));

            if (electronData.accounts && electronData.accounts.length > 0) {
                fs.writeFileSync(DATA_FILE, JSON.stringify({ accounts: electronData.accounts }, null, 2));
                console.log(`✅ Imported ${electronData.accounts.length} accounts from Electron`);
                return true;
            }
        }
    } catch (error) {
        console.log('⚠️ Could not import from Electron:', error.message);
    }
    return false;
}

// Initialize data
function initializeData() {
    if (!fs.existsSync(DATA_FILE)) {
        // Try auto-import first
        if (!autoImportFromElectron()) {
            // Create empty data file
            fs.writeFileSync(DATA_FILE, JSON.stringify({ accounts: [] }, null, 2));
            console.log('📝 Created new accounts database');
        }
    } else {
        const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
        console.log(`📊 Loaded ${data.accounts.length} accounts`);
    }
}

function getAccounts() {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    return data.accounts || [];
}

function saveAccounts(accounts) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ accounts }, null, 2));
}

// API Routes

// Get all accounts (without tokens)
app.get('/api/accounts', (req, res) => {
    try {
        const accounts = getAccounts();
        const safeAccounts = accounts.map(acc => ({
            id: acc.id,
            username: acc.username,
            email: acc.email,
            avatar: acc.avatar,
            addedDate: acc.addedDate
        }));
        res.json(safeAccounts);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add account
app.post('/api/accounts', async (req, res) => {
    try {
        let { username, email, token, avatar } = req.body;

        if (!token) {
            return res.status(400).json({ error: 'Token is required' });
        }

        // Auto-fetch user info dari Discord API jika username tidak ada
        if (!username) {
            try {
                const response = await fetch('https://discord.com/api/v9/users/@me', {
                    headers: { 'Authorization': token }
                });

                if (!response.ok) {
                    return res.status(400).json({ error: 'Invalid token or token expired' });
                }

                const userData = await response.json();
                username = userData.username;
                email = email || userData.email;
                avatar = avatar || (userData.avatar ? `https://cdn.discordapp.com/avatars/${userData.id}/${userData.avatar}.png` : null);
            } catch (fetchError) {
                return res.status(400).json({ error: 'Failed to fetch user info from Discord' });
            }
        }

        const accounts = getAccounts();

        // Check if exists
        const exists = accounts.find(acc =>
            (email && acc.email === email) || acc.username === username
        );

        if (exists) {
            return res.status(400).json({ error: 'Account already exists' });
        }

        const newAccount = {
            id: Date.now().toString(),
            username,
            email: email || null,
            token: encrypt(token),
            avatar: avatar || null,
            addedDate: new Date().toISOString()
        };

        accounts.push(newAccount);
        saveAccounts(accounts);

        res.json({
            id: newAccount.id,
            username: newAccount.username,
            email: newAccount.email,
            avatar: newAccount.avatar,
            addedDate: newAccount.addedDate
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete account
app.delete('/api/accounts/:id', (req, res) => {
    try {
        const accounts = getAccounts();
        const filtered = accounts.filter(acc => acc.id !== req.params.id);
        saveAccounts(filtered);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Switch account (open Discord in browser with token)
app.post('/api/accounts/:id/switch', async (req, res) => {
    try {
        const accounts = getAccounts();
        const account = accounts.find(acc => acc.id === req.params.id);

        if (!account) {
            return res.status(404).json({ error: 'Account not found' });
        }

        const token = decrypt(account.token);

        // Return token injection script
        res.json({
            success: true,
            token,
            message: 'Open Discord and run the injection script'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Validate single token
app.post('/api/accounts/:id/validate', async (req, res) => {
    try {
        const accounts = getAccounts();
        const account = accounts.find(acc => acc.id === req.params.id);

        if (!account) {
            return res.status(404).json({ error: 'Account not found' });
        }

        const token = decrypt(account.token);

        const response = await fetch('https://discord.com/api/v9/users/@me', {
            headers: { 'Authorization': token }
        });

        if (response.ok) {
            res.json({ valid: true, error: null });
        } else if (response.status === 401) {
            res.json({ valid: false, error: 'Token expired or invalid' });
        } else {
            res.json({ valid: false, error: `HTTP ${response.status}` });
        }
    } catch (error) {
        res.json({ valid: false, error: error.message });
    }
});

// Validate all tokens
app.post('/api/accounts/validate-all', async (req, res) => {
    try {
        const accounts = getAccounts();
        const results = [];

        for (const account of accounts) {
            try {
                const token = decrypt(account.token);

                const response = await fetch('https://discord.com/api/v9/users/@me', {
                    headers: { 'Authorization': token }
                });

                const valid = response.ok;
                const error = valid ? null : (response.status === 401 ? 'Token expired' : `HTTP ${response.status}`);

                results.push({
                    accountId: account.id,
                    username: account.username,
                    valid,
                    error
                });

                // Delay 2 detik antar request
                if (accounts.indexOf(account) < accounts.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, 2000));
                }
            } catch (error) {
                results.push({
                    accountId: account.id,
                    username: account.username,
                    valid: false,
                    error: error.message
                });
            }
        }

        res.json(results);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Forgot password
app.post('/api/accounts/:id/forgot-password', async (req, res) => {
    try {
        const accounts = getAccounts();
        const account = accounts.find(acc => acc.id === req.params.id);

        if (!account) {
            return res.status(404).json({ error: 'Account not found' });
        }

        if (!account.email) {
            return res.json({ success: false, message: 'No email found for this account' });
        }

        const response = await fetch('https://discord.com/api/v9/auth/forgot', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ login: account.email })
        });

        if (response.ok) {
            res.json({ success: true, message: 'Password reset email sent!' });
        } else if (response.status === 429) {
            res.json({ success: false, message: 'Rate limited. Please try again later.' });
        } else {
            const data = await response.json();
            res.json({ success: false, message: data.message || `HTTP ${response.status}` });
        }
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
});

// Auto reset expired tokens
app.post('/api/accounts/auto-reset', async (req, res) => {
    try {
        const accounts = getAccounts();
        const results = [];

        for (const account of accounts) {
            try {
                // Validasi token
                const token = decrypt(account.token);
                const response = await fetch('https://discord.com/api/v9/users/@me', {
                    headers: { 'Authorization': token }
                });

                const isExpired = !response.ok;

                if (isExpired && account.email) {
                    // Request forgot password
                    await new Promise(resolve => setTimeout(resolve, 5000)); // Delay 5 detik

                    const resetResponse = await fetch('https://discord.com/api/v9/auth/forgot', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ login: account.email })
                    });

                    const resetSuccess = resetResponse.ok;
                    const resetMessage = resetSuccess ? 'Reset email sent' : `Failed: HTTP ${resetResponse.status}`;

                    results.push({
                        accountId: account.id,
                        username: account.username,
                        resetRequested: resetSuccess,
                        error: resetSuccess ? null : resetMessage
                    });
                } else if (isExpired && !account.email) {
                    results.push({
                        accountId: account.id,
                        username: account.username,
                        resetRequested: false,
                        error: 'No email found'
                    });
                } else {
                    results.push({
                        accountId: account.id,
                        username: account.username,
                        resetRequested: false,
                        error: 'Token still valid'
                    });
                }
            } catch (error) {
                results.push({
                    accountId: account.id,
                    username: account.username,
                    resetRequested: false,
                    error: error.message
                });
            }
        }

        res.json(results);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Giveaway Bot Management
const { spawn } = require('child_process');
let giveawayProcess = null;
let giveawayLogs = [];
const MAX_LOGS = 100;

function addGiveawayLog(type, message) {
    const timestamp = new Date().toLocaleTimeString();
    giveawayLogs.push({ timestamp, type, message });
    if (giveawayLogs.length > MAX_LOGS) {
        giveawayLogs.shift();
    }
}

// Start Giveaway Bot
app.post('/api/giveaway/start', (req, res) => {
    try {
        if (giveawayProcess) {
            return res.status(400).json({ error: 'Bot is already running' });
        }

        const accounts = getAccounts();
        if (accounts.length === 0) {
            return res.status(400).json({ error: 'No accounts found' });
        }

        const tokens = accounts.map(acc => decrypt(acc.token)).join('\n');

        // Spawn process
        giveawayProcess = spawn('node', ['cli_giveaway.js'], {
            env: { ...process.env, TOKENS: tokens, PORT: 3005 },
            cwd: __dirname
        });

        addGiveawayLog('SYSTEM', 'Starting Giveaway Bot...');

        giveawayProcess.stdout.on('data', (data) => {
            const lines = data.toString().split('\n');
            lines.forEach(line => {
                if (line.trim()) {
                    // Coba parse warna/format dari console log asli jika perlu, atau raw saja
                    // Hapus kode warna ANSI untuk tampilan web yang bersih
                    const cleanLine = line.replace(/\x1B\[[0-9;]*[mK]/g, '').trim();
                    if (cleanLine) addGiveawayLog('BOT', cleanLine);
                }
            });
        });

        giveawayProcess.stderr.on('data', (data) => {
            const line = data.toString().replace(/\x1B\[[0-9;]*[mK]/g, '').trim();
            if (line) addGiveawayLog('ERROR', line);
        });

        giveawayProcess.on('close', (code) => {
            giveawayProcess = null;
            addGiveawayLog('SYSTEM', `Bot stopped with code ${code}`);
        });

        res.json({ success: true, message: 'Giveaway Bot started' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Stop Giveaway Bot
app.post('/api/giveaway/stop', (req, res) => {
    try {
        if (!giveawayProcess) {
            return res.status(400).json({ error: 'Bot is not running' });
        }

        giveawayProcess.kill();
        giveawayProcess = null;
        addGiveawayLog('SYSTEM', 'Bot stopped by user');
        res.json({ success: true, message: 'Giveaway Bot stopped' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get Giveaway Status & Logs
app.get('/api/giveaway/status', (req, res) => {
    res.json({
        running: !!giveawayProcess,
        logs: giveawayLogs
    });
});

// Initialize and start server
initializeData();

app.listen(PORT, '0.0.0.0', () => {
    const publicIP = '157.230.35.121';
    console.log('');
    console.log('🚀 Discord Account Manager Web App');
    console.log('━'.repeat(50));
    console.log(`📡 Local:    http://localhost:${PORT}`);
    console.log(`🌐 Network:  http://${publicIP}:${PORT}`);
    console.log(` Accounts loaded: ${getAccounts().length}`);
    console.log('━'.repeat(50));
    console.log('');
    console.log('💡 Access from phone/other PC:');
    console.log(`   http://${publicIP}:${PORT}`);
    console.log('');
    console.log('Press Ctrl+C to stop');
});

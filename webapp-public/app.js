// API Base URL
const API_BASE = window.location.origin + '/api';

// DOM Elements
const accountsGrid = document.getElementById('accountsGrid');
const emptyState = document.getElementById('emptyState');
const addAccountBtn = document.getElementById('addAccountBtn');
const addAccountModal = document.getElementById('addAccountModal');
const closeModal = document.getElementById('closeModal');
const cancelBtn = document.getElementById('cancelBtn');
const addAccountForm = document.getElementById('addAccountForm');
const validateAllBtn = document.getElementById('validateAllBtn');
const autoResetBtn = document.getElementById('autoResetBtn');

// State
let accounts = [];

// Load accounts
async function loadAccounts() {
    try {
        const response = await fetch(`${API_BASE}/accounts`);
        accounts = await response.json();
        renderAccounts();
    } catch (error) {
        console.error('Failed to load accounts:', error);
        showNotification('Failed to load accounts', 'error');
    }
}

// Render accounts
function renderAccounts() {
    accountsGrid.innerHTML = '';

    if (accounts.length === 0) {
        emptyState.classList.add('show');
        return;
    }

    emptyState.classList.remove('show');

    accounts.forEach(account => {
        const card = createAccountCard(account);
        accountsGrid.appendChild(card);
    });
}

// Create account card
function createAccountCard(account) {
    const card = document.createElement('div');
    card.className = 'account-card';
    card.dataset.accountId = account.id;

    const initials = getInitials(account.username);
    const addedDate = new Date(account.addedDate).toLocaleDateString();
    const emailDisplay = account.email ? escapeHtml(account.email) : '<span style="color: var(--text-muted); font-style: italic;">No email</span>';

    card.innerHTML = `
        <div class="account-header">
            <div class="account-avatar">
                ${account.avatar ? `<img src="${account.avatar}" alt="${account.username}">` : initials}
            </div>
            <div class="account-info">
                <div class="account-username">${escapeHtml(account.username)}</div>
                <div class="account-email">${emailDisplay}</div>
            </div>
        </div>
        <div class="account-meta">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
            Added ${addedDate}
        </div>
        <div class="account-actions">
            <button class="btn-switch" onclick="switchAccount('${account.id}')">
                <span>Switch Account</span>
            </button>
            <button class="btn-delete" onclick="deleteAccount('${account.id}')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
            </button>
        </div>
    `;

    return card;
}

// Get initials
function getInitials(username) {
    const words = username.trim().split(' ');
    if (words.length >= 2) {
        return (words[0][0] + words[1][0]).toUpperCase();
    }
    return username.substring(0, 2).toUpperCase();
}

// Escape HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Setup event listeners
function setupEventListeners() {
    addAccountBtn.addEventListener('click', () => {
        addAccountModal.classList.add('show');
    });

    closeModal.addEventListener('click', () => {
        addAccountModal.classList.remove('show');
        addAccountForm.reset();
    });

    cancelBtn.addEventListener('click', () => {
        addAccountModal.classList.remove('show');
        addAccountForm.reset();
    });

    addAccountModal.addEventListener('click', (e) => {
        if (e.target === addAccountModal) {
            addAccountModal.classList.remove('show');
            addAccountForm.reset();
        }
    });

    addAccountForm.addEventListener('submit', handleAddAccount);

    validateAllBtn.addEventListener('click', validateAllTokens);
    autoResetBtn.addEventListener('click', autoResetExpired);
}

// Handle add account
async function handleAddAccount(e) {
    e.preventDefault();

    const formData = {
        token: document.getElementById('token').value.trim()
    };

    // Add optional fields only if filled
    const username = document.getElementById('username').value.trim();
    const email = document.getElementById('email').value.trim();
    const avatar = document.getElementById('avatar').value.trim();

    if (username) formData.username = username;
    if (email) formData.email = email;
    if (avatar) formData.avatar = avatar;

    if (!formData.token) {
        showNotification('Token is required', 'error');
        return;
    }

    try {
        const submitBtn = addAccountForm.querySelector('button[type="submit"]');
        submitBtn.innerHTML = '<span class="loading"></span> Fetching info...';
        submitBtn.disabled = true;

        const response = await fetch(`${API_BASE}/accounts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(formData)
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.error);
        }

        const newAccount = await response.json();
        accounts.push(newAccount);
        renderAccounts();

        addAccountModal.classList.remove('show');
        addAccountForm.reset();
        showNotification(`Account added: ${newAccount.username}`, 'success');

        submitBtn.textContent = 'Add Account';
        submitBtn.disabled = false;
    } catch (error) {
        showNotification(error.message || 'Failed to add account', 'error');
        const submitBtn = addAccountForm.querySelector('button[type="submit"]');
        submitBtn.textContent = 'Add Account';
        submitBtn.disabled = false;
    }
}

// Switch account
async function switchAccount(accountId) {
    const card = document.querySelector(`[data-account-id="${accountId}"]`);
    const switchBtn = card.querySelector('.btn-switch');
    const originalContent = switchBtn.innerHTML;

    try {
        switchBtn.innerHTML = '<span class="loading"></span> Loading...';
        switchBtn.disabled = true;

        const response = await fetch(`${API_BASE}/accounts/${accountId}/switch`, {
            method: 'POST'
        });

        const data = await response.json();

        if (data.success) {
            // Detect if mobile
            const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

            if (isMobile) {
                // Mobile: Show modal with instructions
                showMobileSwitchModal(data.token);
            } else {
                // Desktop: Auto-open Discord
                const discordUrl = 'https://discord.com/channels/@me';
                window.open(discordUrl, '_blank');

                setTimeout(() => {
                    showNotification('Discord opened! Check console for injection script.', 'success');
                }, 1000);
            }
        }

        switchBtn.innerHTML = originalContent;
        switchBtn.disabled = false;
    } catch (error) {
        showNotification(error.message || 'Failed to switch account', 'error');
        switchBtn.innerHTML = originalContent;
        switchBtn.disabled = false;
    }
}

// Show mobile switch modal
function showMobileSwitchModal(token) {
    const modal = document.createElement('div');
    modal.className = 'modal show';
    modal.style.zIndex = '10000';

    const injectionScript = `(function(){function login(token){setInterval(()=>{try{document.body.appendChild(document.createElement('iframe')).contentWindow.localStorage.token='"'+token+'"'}catch(e){}},50);setTimeout(()=>{location.reload()},2500)}login('${token}')})();`;

    modal.innerHTML = `
        <div class="modal-content" style="max-width: 500px;">
            <div class="modal-header">
                <h2>📱 Switch Account (Mobile)</h2>
                <button class="modal-close" onclick="this.closest('.modal').remove()">&times;</button>
            </div>
            <div class="modal-body">
                <div style="background: var(--bg-primary); padding: 16px; border-radius: 8px; margin-bottom: 16px;">
                    <h3 style="margin: 0 0 12px 0; font-size: 14px; color: var(--text-secondary);">📋 Copy Token</h3>
                    <div style="display: flex; gap: 8px;">
                        <input type="text" value="${token}" readonly style="flex: 1; padding: 8px; border-radius: 6px; border: 2px solid var(--border-color); background: var(--bg-secondary); color: var(--text-primary); font-family: monospace; font-size: 12px;">
                        <button onclick="navigator.clipboard.writeText('${token}').then(() => {
                            this.textContent = '✓';
                            setTimeout(() => this.textContent = 'Copy', 2000);
                        })" class="btn-primary" style="padding: 8px 16px; white-space: nowrap;">Copy</button>
                    </div>
                </div>
                
                <div style="background: var(--bg-primary); padding: 16px; border-radius: 8px; margin-bottom: 16px;">
                    <h3 style="margin: 0 0 12px 0; font-size: 14px; color: var(--text-secondary);">🔧 Injection Script</h3>
                    <div style="display: flex; gap: 8px;">
                        <textarea readonly style="flex: 1; padding: 8px; border-radius: 6px; border: 2px solid var(--border-color); background: var(--bg-secondary); color: var(--text-primary); font-family: monospace; font-size: 10px; resize: vertical; min-height: 60px;">${injectionScript}</textarea>
                        <button onclick="navigator.clipboard.writeText(\`${injectionScript}\`).then(() => {
                            this.textContent = '✓';
                            setTimeout(() => this.textContent = 'Copy', 2000);
                        })" class="btn-primary" style="padding: 8px 16px; white-space: nowrap;">Copy</button>
                    </div>
                </div>

                <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 12px; border-radius: 8px; color: white; margin-bottom: 12px;">
                    <strong>📱 Steps:</strong><br>
                    1. Copy token or script above<br>
                    2. Open Discord in browser (NOT app!)<br>
                    3. Open console (F12 or inspect)<br>
                    4. Paste and press Enter<br>
                    5. Page will reload with new account
                </div>

                <div style="background: var(--bg-primary); padding: 12px; border-radius: 8px; font-size: 13px;">
                    <strong>💡 Recommended Browsers:</strong><br>
                    • <strong>Kiwi Browser</strong> (has built-in console)<br>
                    • Chrome Desktop Mode<br>
                    • Firefox with Remote Debugging
                </div>
            </div>
            <div class="form-actions">
                <button class="btn-secondary" onclick="this.closest('.modal').remove()">Close</button>
                <button class="btn-primary" onclick="window.open('https://discord.com/login', '_blank'); this.closest('.modal').remove();">Open Discord Web</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
}


// Delete account
async function deleteAccount(accountId) {
    const account = accounts.find(acc => acc.id === accountId);

    if (!confirm(`Are you sure you want to delete ${account.username}?`)) {
        return;
    }

    try {
        await fetch(`${API_BASE}/accounts/${accountId}`, {
            method: 'DELETE'
        });

        accounts = accounts.filter(acc => acc.id !== accountId);
        renderAccounts();
        showNotification('Account deleted successfully', 'success');
    } catch (error) {
        showNotification(error.message || 'Failed to delete account', 'error');
    }
}

// Validate all tokens
async function validateAllTokens() {
    if (accounts.length === 0) {
        showNotification('No accounts to validate', 'error');
        return;
    }

    validateAllBtn.disabled = true;
    validateAllBtn.innerHTML = '<span class="loading"></span> Validating...';

    try {
        showNotification('Validating all tokens... This may take a while.', 'info');

        const response = await fetch(`${API_BASE}/accounts/validate-all`, {
            method: 'POST'
        });

        const results = await response.json();

        // Update UI for each account
        results.forEach(result => {
            updateTokenStatus(result.accountId, result.valid);
        });

        const validCount = results.filter(r => r.valid).length;
        const expiredCount = results.filter(r => !r.valid).length;

        showNotification(`Validation complete: ${validCount} valid, ${expiredCount} expired`, 'success');
    } catch (error) {
        showNotification(`Error validating tokens: ${error.message}`, 'error');
    } finally {
        validateAllBtn.disabled = false;
        validateAllBtn.innerHTML = `
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            Validate All
        `;
    }
}

// Auto reset expired
async function autoResetExpired() {
    if (accounts.length === 0) {
        showNotification('No accounts to process', 'error');
        return;
    }

    if (!confirm('This will validate all tokens and send password reset emails for expired ones. Continue?')) {
        return;
    }

    autoResetBtn.disabled = true;
    autoResetBtn.innerHTML = '<span class="loading"></span> Processing...';

    try {
        showNotification('Processing... This will take several minutes.', 'info');

        const response = await fetch(`${API_BASE}/accounts/auto-reset`, {
            method: 'POST'
        });

        const results = await response.json();

        const resetCount = results.filter(r => r.resetRequested).length;
        const noEmailCount = results.filter(r => r.error === 'No email found').length;
        const validCount = results.filter(r => r.error === 'Token still valid').length;

        let message = `Reset complete:\n`;
        message += `✅ ${resetCount} reset emails sent\n`;
        message += `⚠️ ${noEmailCount} accounts without email\n`;
        message += `✓ ${validCount} tokens still valid`;

        showNotification(message, 'success');
        console.log('Auto Reset Results:', results);
    } catch (error) {
        showNotification(`Error: ${error.message}`, 'error');
    } finally {
        autoResetBtn.disabled = false;
        autoResetBtn.innerHTML = `
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
            </svg>
            Auto Reset
        `;
    }
}

// Update token status badge
function updateTokenStatus(accountId, isValid) {
    const card = document.querySelector(`[data-account-id="${accountId}"]`);
    if (!card) return;

    const existingBadge = card.querySelector('.token-status-badge');
    if (existingBadge) {
        existingBadge.remove();
    }

    const badge = document.createElement('div');
    badge.className = 'token-status-badge';
    badge.style.cssText = `
        position: absolute;
        top: 12px;
        right: 12px;
        padding: 4px 8px;
        border-radius: 12px;
        font-size: 11px;
        font-weight: 600;
        background: ${isValid ? 'var(--success)' : 'var(--danger)'};
        color: white;
        z-index: 10;
    `;
    badge.textContent = isValid ? '✓ Valid' : '✗ Expired';
    badge.title = isValid ? 'Token is valid' : 'Token is expired';

    const accountHeader = card.querySelector('.account-header');
    if (accountHeader) {
        accountHeader.style.position = 'relative';
        accountHeader.appendChild(badge);
    }
}

// Show notification
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${type === 'success' ? 'var(--success)' : type === 'error' ? 'var(--danger)' : 'var(--accent-primary)'};
        color: white;
        padding: 16px 24px;
        border-radius: 12px;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
        z-index: 10000;
        animation: slideInRight 0.3s ease;
        font-weight: 600;
        max-width: 400px;
        white-space: pre-line;
    `;
    notification.textContent = message;

    document.body.appendChild(notification);

    setTimeout(() => {
        notification.style.animation = 'slideOutRight 0.3s ease';
        setTimeout(() => {
            document.body.removeChild(notification);
        }, 300);
    }, 3000);
}

// Add animations
const style = document.createElement('style');
style.textContent = `
    @keyframes slideInRight {
        from {
            opacity: 0;
            transform: translateX(100px);
        }
        to {
            opacity: 1;
            transform: translateX(0);
        }
    }
    
    @keyframes slideOutRight {
        from {
            opacity: 1;
            transform: translateX(0);
        }
        to {
            opacity: 0;
            transform: translateX(100px);
        }
    }

    .loading {
        display: inline-block;
        width: 14px;
        height: 14px;
        border: 2px solid rgba(255,255,255,0.3);
        border-radius: 50%;
        border-top-color: white;
        animation: spin 0.6s linear infinite;
    }

    @keyframes spin {
        to { transform: rotate(360deg); }
    }
`;
document.head.appendChild(style);

// Make functions globally available
window.switchAccount = switchAccount;
window.deleteAccount = deleteAccount;

// Initialize
async function init() {
    await loadAccounts();
    setupEventListeners();

    // Start polling bot status
    pollBotStatus();
    setInterval(pollBotStatus, 2000);
}

// Giveaway Bot Logic
const startBotBtn = document.getElementById('startBotBtn');
const stopBotBtn = document.getElementById('stopBotBtn');
const botStatusBadge = document.getElementById('botStatusBadge');
const botLogs = document.getElementById('botLogs');

function updateBotUI(running) {
    if (running) {
        startBotBtn.style.display = 'none';
        stopBotBtn.style.display = 'flex';
        botStatusBadge.textContent = 'Running';
        botStatusBadge.style.background = 'var(--success)';
    } else {
        startBotBtn.style.display = 'flex';
        stopBotBtn.style.display = 'none';
        botStatusBadge.textContent = 'Stopped';
        botStatusBadge.style.background = 'var(--accent-secondary)';
    }
}

async function startBot() {
    try {
        startBotBtn.disabled = true;
        startBotBtn.innerHTML = '<span class="loading"></span> Starting...';

        const response = await fetch(`${API_BASE}/giveaway/start`, { method: 'POST' });
        const data = await response.json();

        if (!response.ok) throw new Error(data.error);

        showNotification('Giveaway Bot started!', 'success');
        updateBotUI(true);
        pollBotStatus(); // Immediate update
    } catch (error) {
        showNotification(error.message, 'error');
        startBotBtn.disabled = false;
        startBotBtn.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polygon points="5 3 19 12 5 21 5 3"></polygon>
            </svg>
            Start Bot
        `;
    }
}

async function stopBot() {
    try {
        stopBotBtn.disabled = true;
        stopBotBtn.innerHTML = '<span class="loading"></span> Stopping...';

        const response = await fetch(`${API_BASE}/giveaway/stop`, { method: 'POST' });
        const data = await response.json();

        if (!response.ok) throw new Error(data.error);

        showNotification('Giveaway Bot stopped!', 'success');
        updateBotUI(false);
    } catch (error) {
        showNotification(error.message, 'error');
    } finally {
        stopBotBtn.disabled = false;
        stopBotBtn.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="6" y="4" width="4" height="16"></rect>
                <rect x="14" y="4" width="4" height="16"></rect>
            </svg>
            Stop Bot
        `;
    }
}

let lastLogCount = 0;

async function pollBotStatus() {
    try {
        const response = await fetch(`${API_BASE}/giveaway/status`);
        const data = await response.json();

        updateBotUI(data.running);

        if (data.logs && data.logs.length > 0) {
            // Render logs if changed
            if (data.logs.length !== lastLogCount || data.logs.length === 100) { // Simple check
                renderLogs(data.logs);
                lastLogCount = data.logs.length;
            }
        }
    } catch (error) {
        console.error('Failed to poll bot status:', error);
    }
}

function renderLogs(logs) {
    if (logs.length === 0) return;

    botLogs.innerHTML = logs.map(log => {
        let color = 'var(--text-primary)';
        if (log.type === 'ERROR') color = 'var(--danger)';
        if (log.type === 'SUCCESS') color = 'var(--success)';
        if (log.type === 'WARN') color = 'var(--accent-primary)';
        if (log.type === 'SYSTEM') color = 'var(--text-muted)';

        return `<div style="margin-bottom: 4px;">
            <span style="color: var(--text-muted); opacity: 0.7;">[${log.timestamp}]</span>
            <span style="color: ${color}; font-weight: ${log.type === 'ERROR' ? 'bold' : 'normal'}">${escapeHtml(log.message)}</span>
        </div>`;
    }).join('');

    // Auto scroll to bottom
    botLogs.scrollTop = botLogs.scrollHeight;
}

// Add to listeners
const originalSetupListeners = setupEventListeners;

// Override or extend setupEventListeners is tricky if I replace init. 
// Instead, I'll allow init() to call the original setup first.
// But wait, I'm replacing init() entirely in this edit.
// I just need to add the listeners inside the new init() or modify setupEventListeners.

// Let's just hook the listeners in the new init/global scope.
if (startBotBtn) startBotBtn.addEventListener('click', startBot);
if (stopBotBtn) stopBotBtn.addEventListener('click', stopBot);

init();

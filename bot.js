const { default: makeWASocket, useSingleFileAuthState, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const fs = require('fs');
const readline = require('readline');

// File penyimpanan session
const authFile = './auth_info.json';
const { state, saveState } = useSingleFileAuthState(authFile);

// Config bot
const config = {
    pairCode: true,
    browser: ['Termux-Bot', 'Chrome', '1.0'],
    checkInterval: 30000 // 30 detik
};

let sock = null;
let isMonitoring = false;

async function startBot() {
    console.log('╔══════════════════════════════════════╗');
    console.log('║    DITZZ - WhatsApp Status Watcher   ║');
    console.log('║      Pairing Code Edition v1.0       ║');
    console.log('╚══════════════════════════════════════╝\n');

    const { version } = await fetchLatestBaileysVersion();
    
    sock = makeWASocket({
        version,
        printQRInTerminal: false,
        auth: state,
        browser: config.browser,
        generateHighQualityLinkPreview: true,
        emitOwnEvents: false,
        defaultQueryTimeoutMs: 60000,
    });

    // Event handler untuk koneksi
    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, pairingCode } = update;
        
        // Tampilkan pairing code
        if (pairingCode) {
            console.log('════════════════════════════════════════');
            console.log('📱 PAIRING CODE: ' + pairingCode);
            console.log('════════════════════════════════════════');
            console.log('📌 Cara pakai:');
            console.log('1. Buka WhatsApp di HP');
            console.log('2. Tap Menu ⋮ > Linked Devices');
            console.log('3. Tap "Link a Device"');
            console.log('4. Masukkan kode di atas');
            console.log('5. Tap "Link Device"');
            console.log('════════════════════════════════════════\n');
        }
        
        // Handle disconnect
        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== 401;
            console.log('[❌] Koneksi terputus...');
            if (shouldReconnect) {
                console.log('[🔄] Reconnecting in 5 seconds...');
                setTimeout(startBot, 5000);
            } else {
                console.log('[⚠️] Logged out. Hapus file auth_info.json dan jalankan ulang.');
                process.exit(1);
            }
        }
        
        // Koneksi berhasil
        if (connection === 'open') {
            console.log('[✅] WhatsApp connected successfully!');
            console.log('[👤] User: ' + sock.user?.name || 'Unknown');
            console.log('[📱] Phone: ' + sock.user?.id?.split(':')[0] || 'Unknown');
            console.log('[🔍] Starting status monitor...\n');
            
            // Delay sebentar sebelum mulai monitor
            setTimeout(() => {
                monitorStatus();
            }, 3000);
        }
    });

    // Save credentials
    sock.ev.on('creds.update', saveState);
    
    // Handle errors
    sock.ev.on('error', (err) => {
        console.log('[❌] Error:', err.message);
    });
}

// Fungsi utama monitor status
async function monitorStatus() {
    if (isMonitoring) return;
    isMonitoring = true;
    
    console.log('[👁️] Status monitor aktif!');
    console.log('[⏱️] Check interval: ' + (config.checkInterval/1000) + ' detik');
    console.log('[⚡] Mode: Unseen status only\n');
    
    const checkedStatuses = new Set(); // Simpan ID status yang udah dicek
    
    setInterval(async () => {
        try {
            if (!sock || sock.user === null) {
                console.log('[⚠️] Bot belum terkoneksi, skip check...');
                return;
            }
            
            // Ambil semua kontak yang punya status update
            const contacts = await sock.onWhatsApp('all');
            const now = Date.now();
            
            for (const contact of contacts) {
                try {
                    // Dapatkan info status kontak
                    const status = await sock.fetchStatus(contact.jid);
                    
                    if (status && status.status && status.setAt) {
                        const statusId = `${contact.jid}_${status.setAt}`;
                        
                        // Cek apakah status sudah dilihat
                        if (!status.read && !checkedStatuses.has(statusId)) {
                            console.log('════════════════════════════════════════');
                            console.log('[📱] NEW UNSEEN STATUS DETECTED!');
                            console.log('[👤] From: ' + (contact.name || contact.jid.split('@')[0]));
                            console.log('[🕒] Time: ' + new Date(status.setAt * 1000).toLocaleTimeString());
                            console.log('[📝] Status: ' + (status.status.substring(0, 50) + '...'));
                            
                            // Simulasi "melihat" status dengan fetch ulang
                            await sock.fetchStatus(contact.jid);
                            
                            console.log('[✅] Status marked as seen');
                            checkedStatuses.add(statusId);
                 console.log('════════════════════════════════════════\n');
                        }
                    }
                } catch (err) {
                    // Skip error untuk kontak yang tidak ada status
                }
            }
            
            // Bersihkan cache yang sudah lama
            if (checkedStatuses.size > 100) {
                checkedStatuses.clear();
                console.log('[🧹] Cache cleared\n');
            }
            
        } catch (error) {
            console.log('[❌] Monitoring error:', error.message);
        }
    }, config.checkInterval);
}

// Handle terminal commands
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

console.log('\n[ℹ️] Commands: /restart, /exit, /check\n');

rl.on('line', (input) => {
    switch(input.trim()) {
        case '/restart':
            console.log('[🔄] Restarting bot...');
            process.exit(0);
            break;
        case '/exit':
            console.log('[👋] Exiting...');
            process.exit(0);
            break;
        case '/check':
            console.log('[🔍] Manual check triggered');
            if (sock && sock.user) {
                console.log('[✅] Bot is connected');
            } else {
                console.log('[❌] Bot is disconnected');
            }
            break;
        default:
            console.log('[ℹ️] Unknown command');
    }
});

// Handle app termination
process.on('SIGINT', () => {
    console.log('\n[👋] Shutting down...');
    rl.close();
    process.exit(0);
});

// Start bot
startBot();

module.exports = { startBot };

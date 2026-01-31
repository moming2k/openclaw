#!/usr/bin/env node

/**
 * Weekday Travel Report Script (CLI Version)
 * Sends morning travel updates via WhatsApp using Clawdbot CLI
 * Schedule: Monday-Friday at 8:00 AM
 */

import schedule from 'node-schedule';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

// Configuration
const CONFIG = {
    whatsappNumber: '+447311989248',
    schedule: '0 8 * * 1-5', // Mon-Fri at 8:00 AM
    clawdbotPath: '/home/moming2k/project/clawdbot/dist/entry.js',
};

// Travel information
const TRAVEL_INFO = {
    train: {
        from: 'Maidenhead',
        to: 'Liverpool St',
        provider: 'GWR',
        message: 'Check GWR app for Maidenhead -> London Liverpool St live updates'
    },
    traffic: {
        from: '34 Adwell Dr',
        to: 'Maidenhead',
    },
    weather: {
        locations: ['Reading', 'London']
    }
};

/**
 * Generate the travel report message
 */
function generateReport() {
    const today = new Date().toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long'
    });

    let report = `🌅 *Morning Travel Report* - ${today}\n\n`;

    // Train information
    report += `🚆 *Train (${TRAVEL_INFO.train.provider})*\n`;
    report += `${TRAVEL_INFO.train.from} → ${TRAVEL_INFO.train.to}: ${TRAVEL_INFO.train.message}\n\n`;

    // Traffic information
    report += `🚗 *Traffic*\n`;
    report += `${TRAVEL_INFO.traffic.from} → ${TRAVEL_INFO.traffic.to}: Traffic: API key not configured\n\n`;

    // Weather information
    report += `☀️ *Weather*\n`;
    TRAVEL_INFO.weather.locations.forEach(location => {
        report += `${location}: Weather: API key not configured\n`;
    });

    report += `\nHave a great day!`;

    return report;
}

/**
 * Send WhatsApp message via Clawdbot CLI
 */
async function sendWhatsAppMessage(message) {
    try {
        console.log('Sending WhatsApp message via Clawdbot CLI...');

        // Escape the message for shell
        const escapedMessage = message.replace(/"/g, '\\"').replace(/`/g, '\\`').replace(/\$/g, '\\$');

        // Source nvm and use the correct Node version
        const command = `bash -c 'source ~/.nvm/nvm.sh && node ${CONFIG.clawdbotPath} message send --target "${CONFIG.whatsappNumber}" --message "${escapedMessage}"'`;

        const { stdout, stderr } = await execAsync(command);

        if (stderr && !stderr.includes('Warning')) {
            console.error('stderr:', stderr);
        }

        console.log('✅ Message sent successfully');
        if (stdout) {
            console.log('stdout:', stdout);
        }

        return { success: true };
    } catch (error) {
        console.error('❌ Failed to send message:', error.message);
        if (error.stdout) console.error('stdout:', error.stdout);
        if (error.stderr) console.error('stderr:', error.stderr);
        throw error;
    }
}

/**
 * Main function to generate and send the report
 */
async function runReport() {
    console.log('Generating report...');
    const report = generateReport();

    console.log('----------- REPORT PREVIEW -----------');
    console.log(report);
    console.log('--------------------------------------');

    await sendWhatsAppMessage(report);
}

/**
 * Schedule the report
 */
function scheduleReport() {
    console.log(`📅 Scheduling weekday travel report: ${CONFIG.schedule}`);
    console.log(`   Target: ${CONFIG.whatsappNumber}`);
    console.log(`   Clawdbot: ${CONFIG.clawdbotPath}`);

    schedule.scheduleJob(CONFIG.schedule, async () => {
        console.log(`\n⏰ [${new Date().toISOString()}] Running scheduled report...`);
        try {
            await runReport();
        } catch (error) {
            console.error('Error running scheduled report:', error);
        }
    });

    console.log('✅ Scheduler started. Press Ctrl+C to stop.');
    console.log('   Next run: Monday-Friday at 8:00 AM');

    // Keep the process alive
    setInterval(() => { }, 1000 * 60 * 60); // Check every hour
}

// Main execution
const args = process.argv.slice(2);

if (args.includes('--schedule')) {
    scheduleReport();
} else if (args.includes('--run-now')) {
    console.log('Running report immediately...');
    runReport()
        .then(() => {
            console.log('✅ Report sent successfully');
            process.exit(0);
        })
        .catch((error) => {
            console.error('❌ Failed to send report:', error);
            process.exit(1);
        });
} else {
    console.log('Usage: node weekday-travel-report-cli.js --schedule | --run-now');
    console.log('  --schedule: Run as scheduled job (Mon-Fri 8:00 AM)');
    console.log('  --run-now: Send report immediately');
    process.exit(1);
}

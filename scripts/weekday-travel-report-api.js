#!/usr/bin/env node

/**
 * Weekday Travel Report Script (HTTP API Version)
 * Sends morning travel updates via WhatsApp using Clawdbot Gateway HTTP API
 * Schedule: Monday-Friday at 8:00 AM
 */

import schedule from 'node-schedule';
import fetch from 'node-fetch';

// Configuration
const CONFIG = {
    whatsappNumber: '+447311989248',
    gatewayUrl: 'http://localhost:18789',
    schedule: '0 8 * * 1-5', // Mon-Fri at 8:00 AM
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
 * Send WhatsApp message via Clawdbot Gateway HTTP API
 */
async function sendWhatsAppMessage(message) {
    try {
        console.log('Sending WhatsApp message via HTTP API...');

        const response = await fetch(`${CONFIG.gatewayUrl}/api/channels/whatsapp/send`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                to: CONFIG.whatsappNumber,
                message: message
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`HTTP ${response.status}: ${errorText}`);
        }

        const result = await response.json();
        console.log('✅ Message sent successfully:', result);
        return result;
    } catch (error) {
        console.error('❌ Failed to send message:', error.message);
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
    console.log(`   Gateway: ${CONFIG.gatewayUrl}`);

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
    console.log('Usage: node weekday-travel-report-api.js --schedule | --run-now');
    console.log('  --schedule: Run as scheduled job (Mon-Fri 8:00 AM)');
    console.log('  --run-now: Send report immediately');
    process.exit(1);
}

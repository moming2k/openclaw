import schedule from "node-schedule";
import fetch from "node-fetch";
import { execSync } from "child_process";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Configuration
const RECIPIENT = "+447311989248";
// Note: In production you should use real keys in .env
const WEATHER_API_KEY = process.env.OPENWEATHER_API_KEY || "YOUR_OPENWEATHER_KEY";
const GOOGLE_MAPS_KEY = process.env.GOOGLE_MAPS_API_KEY || "YOUR_GOOGLE_MAPS_KEY";

async function getWeatherReport(city) {
  try {
    if (WEATHER_API_KEY.includes("YOUR_")) return "Weather: API key not configured";

    const url = `https://api.openweathermap.org/data/2.5/weather?q=${city},UK&units=metric&appid=${WEATHER_API_KEY}`;
    const res = await fetch(url);
    const data = await res.json();

    if (data.main) {
      return `${data.weather[0].description}, ${Math.round(data.main.temp)}°C`;
    }
    return "Weather: Data unavailable";
  } catch (error) {
    return `Weather error: ${error.message}`;
  }
}

async function getTrafficInfo(origin, destination) {
  try {
    if (GOOGLE_MAPS_KEY.includes("YOUR_")) return "Traffic: API key not configured";

    const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${encodeURIComponent(origin)}&destinations=${encodeURIComponent(destination)}&departure_time=now&key=${GOOGLE_MAPS_KEY}`;
    const res = await fetch(url);
    const data = await res.json();

    if (data.rows?.[0]?.elements?.[0]) {
      const el = data.rows[0].elements[0];
      const duration = el.duration_in_traffic ? el.duration_in_traffic.text : el.duration.text;
      return `${el.distance.text}, ${duration}`;
    }
    return "Traffic: Data unavailable";
  } catch (error) {
    return `Traffic error: ${error.message}`;
  }
}

async function getTrainInfo() {
  return "Check GWR app for Maidenhead -> London Liverpool St live updates";
}

async function sendWhatsAppMessage(message) {
  try {
    console.log("Sending WhatsApp message...");
    const projectRoot = join(__dirname, "..");
    // Escape double quotes and backticks for shell safety
    const safeMessage = message.replace(/"/g, '\\"').replace(/`/g, '\\`');

    const cmd = `cd ${projectRoot} && source ~/.nvm/nvm.sh && pnpm clawdbot send --channel whatsapp --to="${RECIPIENT}" "${safeMessage}"`;
    execSync(cmd, { shell: "/bin/bash", stdio: "inherit" });
    console.log("Message sent via Clawdbot CLI!");
  } catch (error) {
    console.error("Failed to send message:", error.message);
  }
}

export async function generateReport() {
  console.log("Generating report...");

  const [weatherReading, weatherLondon, traffic, train] = await Promise.all([
    getWeatherReport("Reading"),
    getWeatherReport("London"),
    getTrafficInfo("34 Adwell Drive, Maidenhead", "Maidenhead Station"),
    getTrainInfo()
  ]);

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const report = `🌅 *Morning Travel Report* - ${dateStr}

🚆 *Train (GWR)*
Maidenhead → Liverpool St: ${train}

🚗 *Traffic*
34 Adwell Dr → Maidenhead: ${traffic}

☀️ *Weather*
Reading: ${weatherReading}
London: ${weatherLondon}

Have a great day!`;

  console.log("----------- REPORT PREVIEW -----------");
  console.log(report);
  console.log("--------------------------------------");

  await sendWhatsAppMessage(report);
}

// Schedule: Monday-Friday (1-5) at 8:00 AM
if (process.argv.includes("--schedule")) {
  schedule.scheduleJob("0 8 * * 1-5", () => {
    console.log("Running scheduled weekday report...");
    generateReport();
  });
  console.log("Weekday Travel Report Scheduler started. Runs Mon-Fri at 8:00 AM.");
} else if (process.argv.includes("--run-now")) {
  console.log("Running report immediately...");
  generateReport();
} else {
  console.log("Usage: node weekday-travel-report.js --schedule | --run-now");
}

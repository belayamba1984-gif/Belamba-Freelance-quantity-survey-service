export async function tg(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: text.slice(0, 3900) })
    });
  } catch (e) { /* never block the request because Telegram failed */ }
}
export const fmtEat = ms => new Date(ms).toLocaleString("en-GB", {
  timeZone: "Africa/Addis_Ababa", weekday: "short", day: "numeric", month: "short",
  hour: "2-digit", minute: "2-digit", hour12: false
});

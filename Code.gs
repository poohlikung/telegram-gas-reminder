/**
 * Telegram Scheduled Reminder Bot (Google Apps Script)
 *
 * รันระบบแจ้งเตือนเข้า Telegram อัตโนมัติบน Cloud ของ Google ฟรี 24/7
 * ไม่ต้องเปิดคอมพิวเตอร์ทิ้งไว้ รองรับทั้งข้อความ (Text) และรูปภาพ (Photo via Telegram file_id)
 *
 * การตั้งค่าค่าลับ (แนะนำ):
 * Project Settings -> Script Properties -> เพิ่มค่า:
 *   - BOT_TOKEN              : Token จาก @BotFather
 *   - CHAT_ID                : Chat ID ของคุณ (ดูได้จาก @userinfobot)
 *   - DAILY_PHOTO_FILE_ID    : (ไม่บังคับ) Telegram file_id สำหรับรูปแจ้งเตือนรายวัน
 *   - SUN_WED_PHOTO_FILE_ID  : (ไม่บังคับ) Telegram file_id สำหรับรูปแจ้งเตือนวันอาทิตย์/พุธ
 */

const TIMEZONE = 'Asia/Bangkok';
const TIMEZONE_OFFSET = '+07:00';

// ===== ตั้งค่าเวลา (เวลาไทย) =====
const QUIZ_SEND_HOUR = 9;
const QUIZ_SEND_MINUTE = 0;

const MEETING_SEND_HOUR = 17;
const MEETING_SEND_MINUTE = 0;

const DAILY_SEND_HOUR = 18;
const DAILY_SEND_MINUTE = 35;

const SUN_WED_SEND_HOUR = 17;
const SUN_WED_SEND_MINUTE = 0;

// ===== แพทเทิร์นข้อความตัวอย่าง (แก้ไขได้ตามต้องการ) =====
const QUIZ_MESSAGE_TEXT = [
  '📣 แจ้งเตือน Quiz ประจำสัปดาห์',
  '📝 หัวข้อ: .........',
  '⏰ ปิดรับคำตอบวันที่ ...........',
  'สามารถเข้าไปทำแบบทดสอบได้แล้วตอนนี้',
  '.',
  'หากพบปัญหาการใช้งานระบบ สามารถแจ้งผู้ดูแลได้ทันที',
  '👉 https://example.com',
  '',
  'ปล. กรุณาทำแบบทดสอบให้เสร็จภายในวันและเวลาที่กำหนด *'
].join('\n');

const MEETING_MESSAGE_TEXT = [
  '📣 สัปดาห์นี้มีนัดประชุม / เรียนออนไลน์ Zoom Meeting‼',
  'กรุณาเข้าห้องตามวันและเวลาที่กำหนด',
  '.',
  '📌 ระหว่างวันที่ .......... (ตามกลุ่ม/รอบ)',
  '.',
  '----------------------------------',
  '🖥 ติดต่อสอบถาม 🖥',
  'ทีมผู้ดูแลระบบ / ฝ่ายประสานงาน',
  'E-mail : contact@example.com'
].join('\n');

const DAILY_CAPTION_TEXT = '----KEEP Fighting bro----';
const SUN_WED_CAPTION_TEXT = '-----อย่าลืมเข้าประชุม Zoom ตามนัด-----';

// ===== อ่านค่า Config จาก Script Properties =====
function getRequiredProperty_(key) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value || value.startsWith('YOUR_')) {
    throw new Error(
      `ยังไม่ได้ตั้งค่า Script Property "${key}" (ไปที่ Project Settings -> Script Properties)`
    );
  }
  return value.trim();
}

// ===== ฟังก์ชันยิง Telegram Bot API =====
function sendTelegramMessage(text) {
  const botToken = getRequiredProperty_('BOT_TOKEN');
  const chatId = getRequiredProperty_('CHAT_ID');
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ chat_id: chatId, text: text }),
    muteHttpExceptions: true
  });

  const code = response.getResponseCode();
  const body = response.getContentText();
  if (code !== 200) {
    throw new Error(`Telegram sendMessage failed (HTTP ${code}): ${body}`);
  }
  Logger.log('Sent OK: ' + body);
}

function sendTelegramPhoto(photoFileId, caption) {
  const botToken = getRequiredProperty_('BOT_TOKEN');
  const chatId = getRequiredProperty_('CHAT_ID');
  const url = `https://api.telegram.org/bot${botToken}/sendPhoto`;

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: chatId,
      photo: photoFileId,
      caption: caption
    }),
    muteHttpExceptions: true
  });

  const code = response.getResponseCode();
  const body = response.getContentText();
  if (code !== 200) {
    throw new Error(`Telegram sendPhoto failed (HTTP ${code}): ${body}`);
  }
  Logger.log('Photo Sent OK: ' + body);
}

// ===== ฟังก์ชันส่งแจ้งเตือนแต่ละรายการ (กด Run เพื่อทดสอบส่งได้ทันที) =====
function sendWeeklyQuizReminder() {
  sendTelegramMessage(QUIZ_MESSAGE_TEXT);
}

function sendWeeklyMeetingReminder() {
  sendTelegramMessage(MEETING_MESSAGE_TEXT);
}

function sendSunWedPhotoReminder() {
  const fileId = getRequiredProperty_('SUN_WED_PHOTO_FILE_ID');
  sendTelegramPhoto(fileId, SUN_WED_CAPTION_TEXT);
}

function sendDailyPhotoReminder() {
  try {
    const fileId = getRequiredProperty_('DAILY_PHOTO_FILE_ID');
    sendTelegramPhoto(fileId, DAILY_CAPTION_TEXT);
  } finally {
    // ตั้งทริกเกอร์รอบวันถัดไปเสมอ แม้ครั้งนี้อาจส่งไม่สำเร็จชั่วคราว
    scheduleDailyPhotoTrigger_(5 * 60 * 1000);
  }
}

// ===== คำนวณเวลาถัดไปแบบเป๊ะนาที (สำหรับ Daily Trigger แบบ .at()) =====
function getNextTargetDate_(hour, minute, minLeadMs) {
  const now = new Date();
  const dateStr = Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd');
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  let target = new Date(`${dateStr}T${hh}:${mm}:00${TIMEZONE_OFFSET}`);
  if (target.getTime() <= now.getTime() + minLeadMs) {
    target = new Date(target.getTime() + 24 * 60 * 60 * 1000);
  }
  return target;
}

function deleteTriggersByHandler_(handlerName) {
  const triggers = ScriptApp.getProjectTriggers();
  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === handlerName) {
      ScriptApp.deleteTrigger(trigger);
    }
  }
}

function scheduleDailyPhotoTrigger_(minLeadMs) {
  deleteTriggersByHandler_('sendDailyPhotoReminder');

  const nextRun = getNextTargetDate_(DAILY_SEND_HOUR, DAILY_SEND_MINUTE, minLeadMs);
  ScriptApp.newTrigger('sendDailyPhotoReminder')
    .timeBased()
    .at(nextRun)
    .create();

  Logger.log(
    'Next daily photo run scheduled at: ' +
      Utilities.formatDate(nextRun, TIMEZONE, 'yyyy-MM-dd HH:mm:ss')
  );
}

// ===== ฟังก์ชันตั้งเวลา (กด Run ครั้งเดียวเพื่อเปิดใช้งานแต่ละตัว) =====

/** ทุกวันพฤหัสบดี ~09:00 น. (±15 นาทีตามระบบ Google Apps Script) */
function setupThursdayTrigger() {
  deleteTriggersByHandler_('sendWeeklyQuizReminder');
  ScriptApp.newTrigger('sendWeeklyQuizReminder')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.THURSDAY)
    .atHour(QUIZ_SEND_HOUR)
    .nearMinute(QUIZ_SEND_MINUTE)
    .inTimezone(TIMEZONE)
    .create();
  Logger.log('Created Thursday trigger for sendWeeklyQuizReminder');
}

/** ทุกวันศุกร์ ~17:00 น. (±15 นาทีตามระบบ Google Apps Script) */
function setupFridayMeetingTrigger() {
  deleteTriggersByHandler_('sendWeeklyMeetingReminder');
  ScriptApp.newTrigger('sendWeeklyMeetingReminder')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.FRIDAY)
    .atHour(MEETING_SEND_HOUR)
    .nearMinute(MEETING_SEND_MINUTE)
    .inTimezone(TIMEZONE)
    .create();
  Logger.log('Created Friday trigger for sendWeeklyMeetingReminder');
}

/** ทุกวัน เวลา 18:35 น. แบบตรงเวลา (ตั้งรอบวันถัดไปอัตโนมัติด้วย .at()) */
function setupDailyPhotoTrigger() {
  scheduleDailyPhotoTrigger_(0);
}

/** ทุกวันอาทิตย์ และวันพุธ ~17:00 น. */
function setupSunWedPhotoTriggers() {
  deleteTriggersByHandler_('sendSunWedPhotoReminder');

  [ScriptApp.WeekDay.SUNDAY, ScriptApp.WeekDay.WEDNESDAY].forEach((day) => {
    ScriptApp.newTrigger('sendSunWedPhotoReminder')
      .timeBased()
      .onWeekDay(day)
      .atHour(SUN_WED_SEND_HOUR)
      .nearMinute(SUN_WED_SEND_MINUTE)
      .inTimezone(TIMEZONE)
      .create();
  });
  Logger.log('Created Sunday & Wednesday triggers for sendSunWedPhotoReminder');
}

/** เปิดใช้งานทริกเกอร์ทั้งหมดในครั้งเดียว */
function setupAllTriggers() {
  setupThursdayTrigger();
  setupFridayMeetingTrigger();
  setupDailyPhotoTrigger();
  setupSunWedPhotoTriggers();
}

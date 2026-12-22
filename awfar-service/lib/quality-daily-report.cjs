const {
  isValidDateKey,
  localDateKey,
  normalizePermissions,
} = require("./desktop-api.cjs");
const { getQualityEvaluationQuotaSchedule } = require("./quality-evaluation-quota.cjs");
const {
  getDailyQuota,
  getDailyChatEvaluationQuota,
  loadDailyTaskHistory,
} = require("../api/desktop-quality-daily-tasks.js").helpers;

const REPORT_TIME_ZONE = "Africa/Cairo";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RECIPIENTS = 50;
const DAILY_CALL_TARGET = 25;
const DAILY_CHAT_REVIEW_TARGET = 25;

function normalizeQualityDailyReportRecipients(value) {
  if (!Array.isArray(value) || value.length > MAX_RECIPIENTS) {
    return { ok: false, message: `Add no more than ${MAX_RECIPIENTS} email addresses.` };
  }
  const recipients = [];
  const seen = new Set();
  for (const entry of value) {
    const email = String(entry || "").trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
      return { ok: false, message: "Enter valid email addresses for every report recipient." };
    }
    if (!seen.has(email)) {
      recipients.push(email);
      seen.add(email);
    }
  }
  return { ok: true, recipients };
}

function previousLocalDate(now = new Date(), timeZone = REPORT_TIME_ZONE) {
  const today = localDateKey(now, timeZone);
  const previous = new Date(`${today}T12:00:00.000Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
}

function utcRangeAroundLocalDate(date) {
  if (!isValidDateKey(date)) throw new TypeError("A valid report date is required.");
  const start = new Date(`${date}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - 1);
  const end = new Date(`${date}T00:00:00.000Z`);
  end.setUTCDate(end.getUTCDate() + 2);
  return { start, end };
}

function quotaTarget(quota, completedToday) {
  if (!quota) return { scheduled: false, target: 0, detail: "No evaluation target is configured." };
  const date = quota.month;
  const today = quota.reportDate;
  const schedule = quota.schedule;
  const previousCompleted = Math.max(0, quota.completedCount - completedToday);
  const target = Math.max(0, schedule.dueThroughToday - previousCompleted);
  const overdue = Math.max(0, schedule.dueBeforeToday - previousCompleted);
  const dueToday = schedule.todayTarget;
  return {
    scheduled: quota.monthlyTarget > 0 && !quota.isDayOff,
    target,
    detail: [
      `${overdue} overdue before today`,
      `${dueToday} due today`,
      `${quota.completedCount} / ${quota.monthlyTarget} completed for ${date || today}`,
    ].join(" · "),
  };
}

function buildTaskRows(employee, day, quotas) {
  const requirements = employee.taskRequirements || {};
  const evaluationCall = quotaTarget(quotas.call, day.callEvaluations.length);
  const evaluationChat = quotaTarget(quotas.chat, day.chatEvaluations.length);
  const candidates = [
    { key: "listenCalls", label: "Listen to recorded calls", target: DAILY_CALL_TARGET, completed: day.listenedCalls.length, scheduled: true },
    { key: "evaluateCalls", label: "Evaluate calls", ...evaluationCall, completed: day.callEvaluations.length },
    { key: "reviewChats", label: "Review chats", target: DAILY_CHAT_REVIEW_TARGET, completed: day.chatReviews.length, scheduled: true },
    { key: "evaluateChats", label: "Evaluate chats", ...evaluationChat, completed: day.chatEvaluations.length },
    { key: "branchVisit", label: "Visit the branch", target: day.branchVisitDue ? 1 : 0, completed: day.branchVisit ? 1 : 0, scheduled: day.branchVisitDue },
    { key: "odooValidation", label: "Odoo Validation", target: 1, completed: day.odooValidation?.completed ? 1 : 0, scheduled: true },
  ];
  return candidates.map((task) => {
    if (requirements[task.key] === false) return { ...task, status: "Not required", progress: "Not required" };
    if (day.isDayOff) return { ...task, status: "Day off", progress: "Day off" };
    if (!task.scheduled || task.target <= 0) return { ...task, status: "Not scheduled", progress: "Not scheduled" };
    return {
      ...task,
      status: task.completed >= task.target ? "Complete" : "In progress",
      progress: `${task.completed} / ${task.target}`,
    };
  });
}

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatReportTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat("en-US", {
      timeZone: REPORT_TIME_ZONE,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
}

function answerDetails(evaluation) {
  const questions = Array.isArray(evaluation.formSnapshot?.questions) ? evaluation.formSnapshot.questions : [];
  const questionById = new Map(questions.map((question) => [String(question.id || question._id || ""), question]));
  return (Array.isArray(evaluation.answers) ? evaluation.answers : []).map((answer) => {
    const question = questionById.get(String(answer.questionId || answer.id || ""));
    const label = question?.text || question?.label || answer.question || answer.questionText || answer.questionId || "Answer";
    const value = answer.value ?? answer.answer ?? answer.response ?? "";
    return `<li><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</li>`;
  }).join("");
}

function evaluationDetails(evaluation, kind) {
  const reference = kind === "call"
    ? evaluation.callReference || evaluation.callNumber || "Call reference unavailable"
    : evaluation.chatReference || evaluation.customerContact || "Chat reference unavailable";
  const fields = [
    ["Employee", evaluation.employeeName],
    ["Team", evaluation.teamName],
    [kind === "call" ? "Call" : "Chat", reference],
    ["Score", evaluation.score == null ? "" : `${evaluation.score}%`],
    ["Critical", evaluation.isCritical ? evaluation.criticalCategory || evaluation.criticalType || "Yes" : ""],
    ["Feedback", evaluation.feedback],
    ["Evaluated", formatReportTime(evaluation.evaluatedAt || evaluation.createdAt)],
    ...(kind === "chat" ? [
      ["Customer", evaluation.customerName],
      ["Contact", evaluation.customerContact],
      ["Campaign", evaluation.campaign],
      ["Conversation date", evaluation.chatDate],
    ] : []),
  ].filter(([, value]) => value !== "" && value != null);
  return `<li><strong>${escapeHtml(reference)}</strong><ul>${fields.map(([label, value]) => `<li>${escapeHtml(label)}: ${escapeHtml(value)}</li>`).join("")}${answerDetails(evaluation)}</ul></li>`;
}

function taskDetails(employee) {
  const { day } = employee;
  const feedbackByReference = new Map((day.callFeedback || []).map((entry) => [String(entry.reference || ""), entry.feedback]));
  const listenDetails = day.listenedCalls.map((reference) => {
    const feedback = feedbackByReference.get(String(reference));
    return `<li>${escapeHtml(reference)}${feedback ? `<br><span>Feedback: ${escapeHtml(feedback)}</span>` : ""}</li>`;
  }).join("");
  const chatReviewDetails = day.chatReviews.map((review) => {
    const parts = [
      review.employeeName && `Employee: ${review.employeeName}`,
      review.chatId && `Chat ID: ${review.chatId}`,
      review.customerPhone && `Phone: ${review.customerPhone}`,
      review.whatsappUsername && `WhatsApp: ${review.whatsappUsername}`,
      review.campaign && `Campaign: ${review.campaign}`,
      review.conversationStartDate && `Conversation date: ${review.conversationStartDate}`,
      review.reviewedAt && `Reviewed: ${formatReportTime(review.reviewedAt)}`,
    ].filter(Boolean);
    return `<li>${escapeHtml(parts.join(" · ") || "Chat review recorded")}</li>`;
  }).join("");
  const branchDetails = day.branchVisit
    ? ["visitTime", "durationMinutes", "feedback", "recordedAt"].filter((key) => day.branchVisit[key])
      .map((key) => `<li>${escapeHtml(key === "visitTime" ? "Visit time" : key === "durationMinutes" ? "Duration (minutes)" : key === "recordedAt" ? "Recorded" : "Feedback")}: ${escapeHtml(key === "recordedAt" ? formatReportTime(day.branchVisit[key]) : day.branchVisit[key])}</li>`).join("")
    : "";
  const odooDetails = day.odooValidation
    ? `<li>Feedback: ${escapeHtml(day.odooValidation.feedback || "No details recorded")}${day.odooValidation.completedAt ? `<br>Completed: ${escapeHtml(formatReportTime(day.odooValidation.completedAt))}` : ""}</li>`
    : "";
  const dailyFeedbackDetails = day.dailyFeedback?.feedback
    ? `<li>${escapeHtml(day.dailyFeedback.feedback)}${day.dailyFeedback.updatedAt ? `<br>Updated: ${escapeHtml(formatReportTime(day.dailyFeedback.updatedAt))}` : ""}</li>`
    : "";
  const sections = [
    ["Listened calls", listenDetails],
    ["Call evaluations", day.callEvaluations.map((evaluation) => evaluationDetails(evaluation, "call")).join("")],
    ["Chat reviews", chatReviewDetails],
    ["Chat evaluations", day.chatEvaluations.map((evaluation) => evaluationDetails(evaluation, "chat")).join("")],
    ["Branch visit", branchDetails],
    ["Odoo validation", odooDetails],
    ["Daily feedback", dailyFeedbackDetails],
  ];
  return sections.filter(([, content]) => content)
    .map(([title, content]) => `<p><strong>${title}</strong></p><ul>${content}</ul>`)
    .join("");
}

function evaluationText(evaluation, kind) {
  const reference = kind === "call"
    ? evaluation.callReference || evaluation.callNumber || "Call reference unavailable"
    : evaluation.chatReference || evaluation.customerContact || "Chat reference unavailable";
  const details = [
    `${kind === "call" ? "Call" : "Chat"}: ${reference}`,
    evaluation.employeeName && `Employee: ${evaluation.employeeName}`,
    evaluation.teamName && `Team: ${evaluation.teamName}`,
    evaluation.score != null && `Score: ${evaluation.score}%`,
    evaluation.isCritical && `Critical: ${evaluation.criticalCategory || evaluation.criticalType || "Yes"}`,
    evaluation.feedback && `Feedback: ${evaluation.feedback}`,
    formatReportTime(evaluation.evaluatedAt || evaluation.createdAt)
      && `Evaluated: ${formatReportTime(evaluation.evaluatedAt || evaluation.createdAt)}`,
  ];
  if (kind === "chat") {
    details.push(
      evaluation.customerName && `Customer: ${evaluation.customerName}`,
      evaluation.customerContact && `Contact: ${evaluation.customerContact}`,
      evaluation.campaign && `Campaign: ${evaluation.campaign}`,
      evaluation.chatDate && `Conversation date: ${evaluation.chatDate}`,
    );
  }
  const questions = Array.isArray(evaluation.formSnapshot?.questions) ? evaluation.formSnapshot.questions : [];
  const questionById = new Map(questions.map((question) => [String(question.id || question._id || ""), question]));
  for (const answer of Array.isArray(evaluation.answers) ? evaluation.answers : []) {
    const question = questionById.get(String(answer.questionId || answer.id || ""));
    const label = question?.text || question?.label || answer.question || answer.questionText || answer.questionId || "Answer";
    const value = answer.value ?? answer.answer ?? answer.response ?? "";
    details.push(`${label}: ${value}`);
  }
  return details.filter(Boolean).join(" · ");
}

function taskActivityText(day) {
  const lines = [];
  const feedbackByReference = new Map((day.callFeedback || []).map((entry) => [String(entry.reference || ""), entry.feedback]));
  for (const reference of day.listenedCalls || []) {
    const feedback = feedbackByReference.get(String(reference));
    lines.push(`Listened call: ${reference}${feedback ? ` · Feedback: ${feedback}` : ""}`);
  }
  for (const evaluation of day.callEvaluations || []) lines.push(evaluationText(evaluation, "call"));
  for (const review of day.chatReviews || []) {
    const fields = [
      review.employeeName && `Employee: ${review.employeeName}`,
      review.chatId && `Chat ID: ${review.chatId}`,
      review.customerPhone && `Phone: ${review.customerPhone}`,
      review.whatsappUsername && `WhatsApp: ${review.whatsappUsername}`,
      review.campaign && `Campaign: ${review.campaign}`,
      review.conversationStartDate && `Conversation date: ${review.conversationStartDate}`,
      formatReportTime(review.reviewedAt) && `Reviewed: ${formatReportTime(review.reviewedAt)}`,
    ].filter(Boolean);
    lines.push(`Chat review: ${fields.join(" · ") || "Recorded"}`);
  }
  for (const evaluation of day.chatEvaluations || []) lines.push(evaluationText(evaluation, "chat"));
  if (day.branchVisit) {
    lines.push([
      "Branch visit",
      day.branchVisit.visitTime && `Time: ${day.branchVisit.visitTime}`,
      day.branchVisit.durationMinutes && `Duration: ${day.branchVisit.durationMinutes} minutes`,
      day.branchVisit.feedback && `Feedback: ${day.branchVisit.feedback}`,
      formatReportTime(day.branchVisit.recordedAt) && `Recorded: ${formatReportTime(day.branchVisit.recordedAt)}`,
    ].filter(Boolean).join(" · "));
  }
  if (day.odooValidation) {
    lines.push([
      "Odoo Validation",
      day.odooValidation.feedback && `Feedback: ${day.odooValidation.feedback}`,
      formatReportTime(day.odooValidation.completedAt) && `Completed: ${formatReportTime(day.odooValidation.completedAt)}`,
    ].filter(Boolean).join(" · "));
  }
  if (day.dailyFeedback?.feedback) {
    lines.push(`Daily feedback: ${day.dailyFeedback.feedback}${formatReportTime(day.dailyFeedback.updatedAt) ? ` · Updated: ${formatReportTime(day.dailyFeedback.updatedAt)}` : ""}`);
  }
  return lines;
}

function coachingDetails(coaching) {
  if (!coaching.length) return "<p>No coaching records were created on this date.</p>";
  return coaching.map((record) => {
    const fields = [
      ["Employee", record.employeeName],
      ["Team", record.teamName],
      ["Coached by", record.authorName],
      ["What was covered", record.coachingDone || record.coaching],
      ["Next steps", record.nextSteps],
      ["Additional comment", record.comment],
      ["Recorded", formatReportTime(record.createdAt)],
    ].filter(([, value]) => value);
    return `<article><h3>${escapeHtml(record.employeeName || record.leaderName || "Coaching session")}</h3><ul>${fields.map(([label, value]) => `<li><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</li>`).join("")}</ul></article>`;
  }).join("");
}

function renderQualityDailyReport(report) {
  const totalRequired = report.employees.reduce((total, employee) =>
    total + employee.tasks.filter((task) => task.status !== "Not required" && task.status !== "Day off" && task.status !== "Not scheduled").length, 0);
  const totalComplete = report.employees.reduce((total, employee) =>
    total + employee.tasks.filter((task) => task.status === "Complete").length, 0);
  const employees = report.employees.map((employee) => {
    const rows = employee.tasks.map((task) => {
      const status = task.status === "Complete"
        ? "#166534"
        : task.status === "In progress"
          ? "#9a6700"
          : task.status === "Day off"
            ? "#64748b"
            : "#475569";
      const background = task.status === "Complete"
        ? "#dcfce7"
        : task.status === "In progress"
          ? "#fff3c4"
          : task.status === "Day off"
            ? "#e2e8f0"
            : "#f1f5f9";
      return `<tr>
        <td style="padding:12px 10px;border-bottom:1px solid #e8efea;color:#24392d;font-size:13px;">${escapeHtml(task.label)}</td>
        <td style="padding:12px 10px;border-bottom:1px solid #e8efea;color:#52665b;font-size:13px;">${escapeHtml(task.progress)}${task.detail ? `<br><span style="color:#7b8981;font-size:11px;">${escapeHtml(task.detail)}</span>` : ""}</td>
        <td style="padding:12px 10px;border-bottom:1px solid #e8efea;text-align:right;"><span style="display:inline-block;padding:5px 9px;border-radius:999px;background:${background};color:${status};font-size:11px;font-weight:700;white-space:nowrap;">${escapeHtml(task.status)}</span></td>
      </tr>`;
    }).join("");
    const details = taskDetails(employee);
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 16px;border:1px solid #dde8e1;border-radius:12px;background:#ffffff;border-collapse:separate;">
      <tr><td style="padding:16px 16px 12px;border-bottom:1px solid #edf3ef;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="font-size:16px;font-weight:800;color:#173e2d;">${escapeHtml(employee.name)}</td>
          <td style="text-align:right;color:#718078;font-size:12px;">${escapeHtml(employee.teamNames.join(", ") || "No assigned teams")}</td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
          <thead><tr>
            <th align="left" style="padding:8px 10px;border-bottom:2px solid #dce8df;color:#718078;font-size:11px;text-transform:uppercase;letter-spacing:.5px;">Task</th>
            <th align="left" style="padding:8px 10px;border-bottom:2px solid #dce8df;color:#718078;font-size:11px;text-transform:uppercase;letter-spacing:.5px;">Progress</th>
            <th align="right" style="padding:8px 10px;border-bottom:2px solid #dce8df;color:#718078;font-size:11px;text-transform:uppercase;letter-spacing:.5px;">Status</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </td></tr>
      ${details ? `<tr><td style="padding:14px 16px 16px;border-top:1px solid #edf3ef;color:#3e5146;font-size:13px;"><p style="margin:0 0 10px;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:#347052;">Activity details</p>${details}</td></tr>` : '<tr><td style="padding:14px 16px;color:#7b8981;font-size:12px;">No task activity details were recorded.</td></tr>'}
    </table>`;
  }).join("");
  const coaching = coachingDetails(report.coaching);
  const html = `<!doctype html>
    <html lang="en">
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daily Quality Tasks Report</title></head>
      <body style="margin:0;padding:24px 10px;background:#eef4f0;font-family:'Segoe UI',Arial,sans-serif;color:#24392d;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#eef4f0;">
          <tr><td align="center">
            <table role="presentation" width="760" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:760px;margin:0 auto;background:#ffffff;border:1px solid #dbe7df;border-radius:16px;overflow:hidden;">
              <tr><td style="padding:28px 32px;background:#347052;color:#ffffff;">
                <p style="margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.4px;opacity:.88;">Northstar Quality Operations</p>
                <h1 style="margin:0;font-size:24px;line-height:1.25;color:#ffffff;">Daily Quality Tasks Report</h1>
                <p style="margin:8px 0 0;font-size:13px;color:#dfeee6;">Report date: <strong style="color:#ffffff;">${escapeHtml(report.date)}</strong> · ${REPORT_TIME_ZONE}</p>
              </td></tr>
              <tr><td style="padding:20px 24px 8px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:18px;">
                  <tr>
                    <td width="33%" style="padding:0 6px 8px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f8f5;border:1px solid #dde8e1;border-radius:10px;"><tr><td style="padding:14px;"><p style="margin:0;color:#718078;font-size:11px;text-transform:uppercase;">Quality accounts</p><p style="margin:5px 0 0;color:#173e2d;font-size:22px;font-weight:800;">${report.employees.length}</p></td></tr></table></td>
                    <td width="33%" style="padding:0 3px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#edf8f1;border:1px solid #cfe2d5;border-radius:10px;"><tr><td style="padding:14px;"><p style="margin:0;color:#718078;font-size:11px;text-transform:uppercase;">Completed tasks</p><p style="margin:5px 0 0;color:#166534;font-size:22px;font-weight:800;">${totalComplete}</p></td></tr></table></td>
                    <td width="33%" style="padding:0 0 8px 6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fff8e8;border:1px solid #eadbb4;border-radius:10px;"><tr><td style="padding:14px;"><p style="margin:0;color:#718078;font-size:11px;text-transform:uppercase;">Scheduled tasks</p><p style="margin:5px 0 0;color:#9a6700;font-size:22px;font-weight:800;">${totalRequired}</p></td></tr></table></td>
                  </tr>
                </table>
                ${employees}
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:4px 0 0;border:1px solid #dde8e1;border-radius:12px;background:#ffffff;">
                  <tr><td style="padding:16px;color:#24392d;font-size:13px;">
                    <h2 style="margin:0 0 10px;font-size:16px;color:#173e2d;">Coaching recorded</h2>
                    ${coaching}
                  </td></tr>
                </table>
              </td></tr>
              <tr><td style="padding:14px 24px;background:#f7faf8;border-top:1px solid #e4ede7;text-align:center;color:#829087;font-size:11px;">Automatically generated by Northstar Quality Operations</td></tr>
            </table>
          </td></tr>
        </table>
      </body>
    </html>`;
  const text = [
    "Daily Quality Tasks Report",
    `Report date: ${report.date} (${REPORT_TIME_ZONE})`,
    `${report.employees.length} Quality accounts · ${totalComplete} completed tasks · ${totalRequired} scheduled required tasks`,
    ...report.employees.flatMap((employee) => [
      "",
      `${employee.name} — ${employee.teamNames.join(", ") || "No assigned teams"}`,
      ...employee.tasks.map((task) => `- ${task.label}: ${task.progress} (${task.status})${task.detail ? ` — ${task.detail}` : ""}`),
      ...taskActivityText(employee.day).map((line) => `  ${line}`),
    ]),
    "",
    "Coaching recorded",
    ...(report.coaching.length
      ? report.coaching.flatMap((record) => [
        `- ${record.employeeName || record.leaderName || "Coaching session"}${record.teamName ? ` · ${record.teamName}` : ""}`,
        `  Coached by: ${record.authorName || "Unknown"}`,
        ...(record.createdAt ? [`  Recorded: ${formatReportTime(record.createdAt)}`] : []),
        `  What was covered: ${record.coachingDone || record.coaching || "Not recorded"}`,
        `  Next steps: ${record.nextSteps || "Not recorded"}`,
        ...(record.comment ? [`  Additional comment: ${record.comment}`] : []),
      ])
      : ["- No coaching records were created on this date."]),
  ].join("\n");
  return {
    subject: `Daily Quality Tasks Report | ${report.date}`,
    html,
    text,
    totalComplete,
    totalRequired,
  };
}

async function loadQualityDailyReport(database, date) {
  if (!isValidDateKey(date)) throw new TypeError("A valid report date is required.");
  const qualityUsers = await database.collection("users").find(
    { role: "Quality", isActive: { $ne: false }, isLocked: { $ne: true } },
    { projection: { _id: 1, name: 1, username: 1, email: 1, permissions: 1 } },
  ).sort({ name: 1 }).toArray();
  const history = await loadDailyTaskHistory(
    database,
    { user: { role: "Admin" } },
    { period: "day", date },
  );
  if (!history.ok) throw new Error(history.message || "Daily Quality activity could not be loaded.");
  const historyByUser = new Map((history.employees || []).map((employee) => [employee.id, employee]));
  const employeeReports = [];
  for (const user of qualityUsers) {
    const id = String(user._id);
    const historyEmployee = historyByUser.get(id);
    const day = historyEmployee?.days?.[0] || {
      date,
      isDayOff: false,
      branchVisitDue: false,
      listenedCalls: [],
      chatReviews: [],
      branchVisit: null,
      odooValidation: null,
      callFeedback: [],
      callEvaluations: [],
      chatEvaluations: [],
    };
    const permissions = normalizePermissions({ ...user, role: "Quality" });
    const callQuota = permissions.qualityDailyTaskRequirements.evaluateCalls
      ? await getDailyQuota(database, { ...user, role: "Quality" }, permissions, date)
      : null;
    let chatQuota = null;
    if (permissions.qualityDailyTaskRequirements.evaluateChats) {
      const teams = await database.collection("teams").find(
        { qualityOwnerId: id },
        { projection: { _id: 1, chatEvaluationTarget: 1 } },
      ).toArray();
      const teamIds = teams.map((team) => team._id);
      const [employees, trainees] = await Promise.all([
        teamIds.length
          ? database.collection("employees").find(
            { employmentStatus: "Active", teamId: { $in: teamIds } },
            { projection: { _id: 1, teamId: 1, employeeType: 1 } },
          ).toArray()
          : Promise.resolve([]),
        database.collection("trainees").find({}, { projection: { employeeId: 1 } }).toArray(),
      ]);
      const traineeIds = trainees.map((trainee) => trainee.employeeId);
      chatQuota = await getDailyChatEvaluationQuota(
        database,
        { ...user, role: "Quality" },
        permissions,
        date,
        teams,
        employees,
        traineeIds,
      );
    }
    employeeReports.push({
      id,
      name: String(user.name || user.username || user.email || "Quality"),
      teamNames: [...new Set((await database.collection("teams").find(
        { qualityOwnerId: id },
        { projection: { teamName: 1 } },
      ).toArray()).map((team) => String(team.teamName || "")).filter(Boolean))],
      day,
      tasks: buildTaskRows(historyEmployee || { taskRequirements: permissions.qualityDailyTaskRequirements }, day, {
        call: callQuota
          ? {
            month: callQuota.month,
            monthlyTarget: callQuota.monthlyTarget,
            completedCount: callQuota.completedCount,
            todayTarget: callQuota.todayTarget,
            overdueBeforeToday: callQuota.overdueBeforeToday,
            isDayOff: callQuota.isDayOff,
            reportDate: date,
            schedule: getQualityEvaluationQuotaSchedule(
              new Date(`${date}T12:00:00.000Z`),
              permissions.qualityWeeklyDaysOff,
              callQuota.monthlyTarget,
            ),
          }
          : null,
        chat: chatQuota
          ? {
            ...chatQuota,
            reportDate: date,
            schedule: {
              dueThroughToday: chatQuota.dueThroughToday,
              dueBeforeToday: Math.max(0, chatQuota.dueThroughToday - chatQuota.todayTarget),
              todayTarget: chatQuota.todayTarget,
            },
          }
          : null,
      }),
    });
  }
  const { start, end } = utcRangeAroundLocalDate(date);
  const [coachingReports, teamLeaderCoaching] = await Promise.all([
    database.collection("coachingReports").find(
      { createdAt: { $gte: start, $lt: end } },
      { projection: { _id: 0, employeeName: 1, teamName: 1, authorName: 1, coachingDone: 1, nextSteps: 1, createdAt: 1 } },
    ).toArray(),
    database.collection("teamLeaderCoaching").find(
      { createdAt: { $gte: start, $lt: end } },
      { projection: { _id: 0, leaderName: 1, leaderEmail: 1, authorName: 1, coaching: 1, nextSteps: 1, comment: 1, createdAt: 1 } },
    ).toArray(),
  ]);
  const coaching = [
    ...coachingReports.filter((record) => localDateKey(record.createdAt, REPORT_TIME_ZONE) === date),
    ...teamLeaderCoaching.filter((record) => localDateKey(record.createdAt, REPORT_TIME_ZONE) === date),
  ];
  return { date, employees: employeeReports, coaching };
}

module.exports = {
  DAILY_CALL_TARGET,
  DAILY_CHAT_REVIEW_TARGET,
  REPORT_TIME_ZONE,
  buildTaskRows,
  escapeHtml,
  loadQualityDailyReport,
  normalizeQualityDailyReportRecipients,
  previousLocalDate,
  renderQualityDailyReport,
  utcRangeAroundLocalDate,
};

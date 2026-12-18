import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Clock3,
  ClipboardCheck,
  CalendarDays,
  Headphones,
  ListChecks,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
import "./quality-daily-tasks.css";

const DAILY_CALL_TARGET = 25;

function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function errorText(error, fallback) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function QualityDailyTasksPage({ user, onNavigate }) {
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [error, setError] = useState("");
  const [chatReviews, setChatReviews] = useState([]);
  const [chatReviewEmployees, setChatReviewEmployees] = useState([]);
  const [chatReviewCampaigns, setChatReviewCampaigns] = useState([]);
  const [chatCampaignsLoading, setChatCampaignsLoading] = useState(true);
  const [chatCampaignsError, setChatCampaignsError] = useState("");
  const [chatReviewError, setChatReviewError] = useState("");
  const [chatReviewNotice, setChatReviewNotice] = useState("");
  const [savingChatReview, setSavingChatReview] = useState(false);
  const [branchVisitDraft, setBranchVisitDraft] = useState({ visitTime: "", durationMinutes: "", feedback: "" });
  const [savingBranchVisit, setSavingBranchVisit] = useState(false);
  const [branchVisitError, setBranchVisitError] = useState("");
  const [branchVisitNotice, setBranchVisitNotice] = useState("");
  const [odooValidationDraft, setOdooValidationDraft] = useState({ completed: false, feedback: "" });
  const [savingOdooValidation, setSavingOdooValidation] = useState(false);
  const [odooValidationError, setOdooValidationError] = useState("");
  const [odooValidationNotice, setOdooValidationNotice] = useState("");
  const [dailyFeedbackDraft, setDailyFeedbackDraft] = useState("");
  const [savingDailyFeedback, setSavingDailyFeedback] = useState(false);
  const [dailyFeedbackError, setDailyFeedbackError] = useState("");
  const [dailyFeedbackNotice, setDailyFeedbackNotice] = useState("");
  const [historyPeriod, setHistoryPeriod] = useState("day");
  const [historyDate, setHistoryDate] = useState(localDateKey());
  const [historyMonth, setHistoryMonth] = useState(() => localDateKey().slice(0, 7));
  const [dailyTaskHistory, setDailyTaskHistory] = useState(null);
  const [dailyTaskHistoryLoading, setDailyTaskHistoryLoading] = useState(false);
  const [dailyTaskHistoryError, setDailyTaskHistoryError] = useState("");
  const [historyEmployeeSearch, setHistoryEmployeeSearch] = useState("");
  const [chatReviewForm, setChatReviewForm] = useState({
    employeeId: "",
    customerPhone: "",
    whatsappUsername: "",
    chatId: "",
    conversationStartDate: localDateKey(),
    campaign: "",
  });
  const [completedIds, setCompletedIds] = useState([]);

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    setError("");
    try {
      const result = await window.qaDesk.qualityDailyTasks.load();
      if (!result.ok) throw new Error(result.message || "Daily task progress could not be loaded.");
      setSummary(result);
      setCompletedIds(Array.isArray(result.completedCallIds) ? result.completedCallIds : []);
      setChatReviews(Array.isArray(result.chatReviews) ? result.chatReviews : []);
      setBranchVisitDraft({
        visitTime: String(result.branchVisit?.visitTime || ""),
        durationMinutes: result.branchVisit?.durationMinutes == null ? "" : String(result.branchVisit.durationMinutes),
        feedback: String(result.branchVisit?.feedback || ""),
      });
      setOdooValidationDraft({
        completed: Boolean(result.odooValidation?.completed),
        feedback: String(result.odooValidation?.feedback || ""),
      });
      setDailyFeedbackDraft(String(result.dailyFeedback?.feedback || ""));
      const employees = Array.isArray(result.employees) ? result.employees : [];
      setChatReviewEmployees(employees);
      setChatReviewForm((current) => ({
        ...current,
        employeeId: employees.some((employee) => employee.id === current.employeeId)
          ? current.employeeId
          : employees[0]?.id || "",
      }));
    } catch (loadError) {
      setError(errorText(loadError, "Daily task progress could not be loaded."));
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const loadDailyTaskHistory = useCallback(async () => {
    if (!["Admin", "Manager", "Quality"].includes(user?.role)) return;
    setDailyTaskHistoryLoading(true);
    setDailyTaskHistoryError("");
    try {
      const result = await window.qaDesk.qualityDailyTasks.history({
        period: historyPeriod,
        ...(historyPeriod === "month" ? { month: historyMonth } : { date: historyDate }),
      });
      if (!result.ok) throw new Error(result.message || "Daily task history could not be loaded.");
      setDailyTaskHistory(result);
    } catch (loadError) {
      setDailyTaskHistoryError(errorText(loadError, "Daily task history could not be loaded."));
    } finally {
      setDailyTaskHistoryLoading(false);
    }
  }, [historyDate, historyMonth, historyPeriod, user?.role]);

  const loadChatReviewCampaigns = useCallback(async () => {
    setChatCampaignsLoading(true);
    setChatCampaignsError("");
    try {
      const result = await window.qaDesk.awfarKanban.summary();
      if (!result.ok) throw new Error(result.message || "Campaigns could not be loaded.");
      const campaigns = [...new Set((Array.isArray(result.campaigns) ? result.campaigns : [])
        .filter((campaign) => campaign.active !== false)
        .map((campaign) => String(campaign.name || "").trim())
        .filter(Boolean))].sort((a, b) => a.localeCompare(b));
      setChatReviewCampaigns(campaigns);
      setChatReviewForm((current) => ({
        ...current,
        campaign: campaigns.includes(current.campaign) ? current.campaign : campaigns[0] || "",
      }));
      if (!campaigns.length) setChatCampaignsError("No active campaigns are available.");
    } catch (loadError) {
      setChatCampaignsError(errorText(loadError, "Campaigns could not be loaded."));
    } finally {
      setChatCampaignsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "Quality") void loadSummary();
  }, [loadSummary, user?.role]);

  useEffect(() => {
    void loadDailyTaskHistory();
  }, [loadDailyTaskHistory]);

  useEffect(() => {
    if (user?.role === "Quality") void loadChatReviewCampaigns();
  }, [loadChatReviewCampaigns, user?.role]);

  useEffect(() => {
    if (user?.role !== "Quality") return undefined;
    let timer;
    function scheduleMidnightRefresh() {
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(() => {
        const today = localDateKey();
        setChatReviewError("");
        setChatReviewNotice("");
        setOdooValidationError("");
        setOdooValidationNotice("");
        setDailyFeedbackError("");
        setDailyFeedbackNotice("");
        setChatReviewForm((current) => ({ ...current, conversationStartDate: today }));
        void loadSummary();
        scheduleMidnightRefresh();
      }, Math.max(100, midnight.getTime() - now.getTime() + 100));
    }
    scheduleMidnightRefresh();
    return () => window.clearTimeout(timer);
  }, [loadSummary, user?.role]);

  const completionCount = completedIds.length;
  const progressPercent = Math.min(100, (completionCount / DAILY_CALL_TARGET) * 100);
  const evaluationQuota = summary?.evaluationQuota || null;
  const evaluationProgressPercent = evaluationQuota?.monthlyTarget
    ? Math.min(100, (evaluationQuota.completedCount / evaluationQuota.monthlyTarget) * 100)
    : 0;
  const chatEvaluationQuota = summary?.chatEvaluationQuota || null;
  const chatEvaluationProgressPercent = chatEvaluationQuota?.monthlyTarget
    ? Math.min(100, (chatEvaluationQuota.completedCount / chatEvaluationQuota.monthlyTarget) * 100)
    : 0;
  const canOpenEvaluation = user?.role === "Admin"
    || user?.permissions?.pages?.includes("Quality Evaluation");
  const canOpenChatEvaluation = user?.role === "Admin"
    || user?.permissions?.pages?.includes("Chat Evaluation");
  const evaluationTaskStatus = evaluationQuota?.isDayOff
    ? "Not scheduled"
    : evaluationQuota?.todayTarget > 0
      ? evaluationQuota.availableToday === 0 ? "Completed" : "To do"
      : evaluationQuota?.overdueBeforeToday > 0 ? "Overdue" : "Not scheduled";
  const chatEvaluationTaskStatus = chatEvaluationQuota?.isDayOff
    ? "Not scheduled"
    : chatEvaluationQuota?.todayTarget > 0
      ? chatEvaluationQuota.availableToday === 0 ? "Completed" : "To do"
      : chatEvaluationQuota?.overdueBeforeToday > 0 ? "Overdue" : "Not scheduled";

  async function submitChatReview(event) {
    event.preventDefault();
    if (!summary?.date) return;
    if (!chatReviewForm.customerPhone.trim()
      && !chatReviewForm.whatsappUsername.trim()
      && !chatReviewForm.chatId.trim()) {
      setChatReviewError("Enter a customer phone number, WhatsApp username, or chat ID.");
      return;
    }
    setSavingChatReview(true);
    setChatReviewError("");
    setChatReviewNotice("");
    try {
      const result = await window.qaDesk.qualityDailyTasks.completeChatReview({
        ...chatReviewForm,
        date: summary.date,
      });
      if (Array.isArray(result.chatReviews)) setChatReviews(result.chatReviews);
      if (!result.ok) throw new Error(result.message || "The chat review could not be saved.");
      setChatReviewNotice("Chat review recorded.");
      setChatReviewForm((current) => ({
        ...current,
        customerPhone: "",
        whatsappUsername: "",
        chatId: "",
        conversationStartDate: localDateKey(),
      }));
    } catch (saveError) {
      setChatReviewError(errorText(saveError, "The chat review could not be saved."));
    } finally {
      setSavingChatReview(false);
    }
  }

  async function submitBranchVisit(event) {
    event.preventDefault();
    if (!summary?.date) return;
    setSavingBranchVisit(true);
    setBranchVisitError("");
    setBranchVisitNotice("");
    try {
      const result = await window.qaDesk.qualityDailyTasks.saveBranchVisit({
        date: summary.date,
        visitTime: branchVisitDraft.visitTime,
        durationMinutes: Number(branchVisitDraft.durationMinutes),
        feedback: branchVisitDraft.feedback,
      });
      if (!result.ok) throw new Error(result.message || "The branch visit could not be saved.");
      setSummary((current) => current ? { ...current, branchVisit: result.branchVisit, branchVisitDue: true } : current);
      setBranchVisitNotice("Branch visit saved for today.");
      void loadDailyTaskHistory();
    } catch (saveError) {
      setBranchVisitError(errorText(saveError, "The branch visit could not be saved."));
    } finally {
      setSavingBranchVisit(false);
    }
  }

  async function submitOdooValidation(event) {
    event.preventDefault();
    if (!summary?.date) return;
    setSavingOdooValidation(true);
    setOdooValidationError("");
    setOdooValidationNotice("");
    try {
      const result = await window.qaDesk.qualityDailyTasks.saveOdooValidation({
        date: summary.date,
        completed: odooValidationDraft.completed,
        feedback: odooValidationDraft.feedback,
      });
      if (!result.ok) throw new Error(result.message || "Odoo Validation could not be saved.");
      setSummary((current) => current ? { ...current, odooValidation: result.odooValidation } : current);
      setOdooValidationDraft({
        completed: true,
        feedback: String(result.odooValidation?.feedback || ""),
      });
      setOdooValidationNotice("Odoo Validation saved for today.");
      void loadDailyTaskHistory();
    } catch (saveError) {
      setOdooValidationError(errorText(saveError, "Odoo Validation could not be saved."));
    } finally {
      setSavingOdooValidation(false);
    }
  }

  async function submitDailyFeedback(event) {
    event.preventDefault();
    if (!summary?.date) return;
    setSavingDailyFeedback(true);
    setDailyFeedbackError("");
    setDailyFeedbackNotice("");
    try {
      const result = await window.qaDesk.qualityDailyTasks.saveDailyFeedback({
        date: summary.date,
        feedback: dailyFeedbackDraft,
      });
      if (!result.ok) throw new Error(result.message || "Daily feedback could not be saved.");
      setSummary((current) => current ? { ...current, dailyFeedback: result.dailyFeedback } : current);
      setDailyFeedbackDraft(String(result.dailyFeedback?.feedback || ""));
      setDailyFeedbackNotice("Daily feedback saved.");
      void loadDailyTaskHistory();
    } catch (saveError) {
      setDailyFeedbackError(errorText(saveError, "Daily feedback could not be saved."));
    } finally {
      setSavingDailyFeedback(false);
    }
  }

  const isOffDay = summary?.isDayOff === true;
  const canViewDailyTaskHistory = ["Admin", "Manager", "Quality"].includes(user?.role);
  const isManagementReport = ["Admin", "Manager"].includes(user?.role);
  const filteredReportEmployees = useMemo(() => {
    const query = historyEmployeeSearch.trim().toLocaleLowerCase();
    return (dailyTaskHistory?.employees || []).filter((employee) =>
      !query || String(employee.name || "").toLocaleLowerCase().includes(query));
  }, [dailyTaskHistory?.employees, historyEmployeeSearch]);
  const reportTotals = useMemo(() => filteredReportEmployees.reduce((totals, employee) => {
    for (const day of employee.days || []) {
      totals.listenedCalls += (day.listenedCalls || []).length;
      totals.callEvaluations += (day.callEvaluations || []).length;
      totals.chatReviews += (day.chatReviews || []).length;
      totals.chatEvaluations += (day.chatEvaluations || []).length;
      totals.branchVisits += day.branchVisit ? 1 : 0;
      totals.odooValidations += day.odooValidation?.completed ? 1 : 0;
    }
    return totals;
  }, {
    listenedCalls: 0,
    callEvaluations: 0,
    chatReviews: 0,
    chatEvaluations: 0,
    branchVisits: 0,
    odooValidations: 0,
  }), [filteredReportEmployees]);
  const reportTaskMetrics = [
    { key: "listenedCalls", requirement: "listenCalls", label: "Calls listened", icon: Headphones },
    { key: "callEvaluations", requirement: "evaluateCalls", label: "Call evaluations", icon: ClipboardCheck },
    { key: "chatReviews", requirement: "reviewChats", label: "Chats reviewed", icon: MessageSquare },
    { key: "chatEvaluations", requirement: "evaluateChats", label: "Chat evaluations", icon: MessageSquare },
    { key: "branchVisits", requirement: "branchVisit", label: "Branch visits", icon: CalendarDays },
    { key: "odooValidations", requirement: "odooValidation", label: "Odoo validations", icon: CheckCircle2 },
  ];
  const employeeReportTotals = (employee) => (employee.days || []).reduce((totals, day) => {
    totals.listenedCalls += (day.listenedCalls || []).length;
    totals.callEvaluations += (day.callEvaluations || []).length;
    totals.chatReviews += (day.chatReviews || []).length;
    totals.chatEvaluations += (day.chatEvaluations || []).length;
    totals.branchVisits += day.branchVisit ? 1 : 0;
    totals.odooValidations += day.odooValidation?.completed ? 1 : 0;
    return totals;
  }, {
    listenedCalls: 0,
    callEvaluations: 0,
    chatReviews: 0,
    chatEvaluations: 0,
    branchVisits: 0,
    odooValidations: 0,
  });
  const reportDayHasActivity = (day) => Boolean(
    day.listenedCalls?.length
    || day.callFeedback?.length
    || day.callEvaluations?.length
    || day.chatReviews?.length
    || day.chatEvaluations?.length
    || day.branchVisit
    || day.odooValidation?.completed
    || day.dailyFeedback?.feedback,
  );
  const renderEvaluationDetails = (evaluation, kind, index) => {
    const questions = Array.isArray(evaluation.formSnapshot?.questions) ? evaluation.formSnapshot.questions : [];
    const answers = evaluation.answers && typeof evaluation.answers === "object" ? evaluation.answers : {};
    return (
      <article className="qdt-report-evaluation" key={`${kind}-${evaluation.callReference || evaluation.chatReference || index}`}>
        <div className="qdt-report-evaluation-heading">
          <strong>{kind === "call" ? evaluation.callReference || `Call ${evaluation.callIndex || ""}` : evaluation.chatReference || "Chat evaluation"}</strong>
          <span>{Number.isFinite(Number(evaluation.score)) ? `${evaluation.score}%` : "Score unavailable"}</span>
        </div>
        <p>
          {[
            evaluation.employeeName && `Employee: ${evaluation.employeeName}`,
            evaluation.teamName && `Team: ${evaluation.teamName}`,
            evaluation.callNumber && `Phone: ${evaluation.callNumber}`,
            evaluation.customerName && `Customer: ${evaluation.customerName}`,
            evaluation.customerContact && `Contact: ${evaluation.customerContact}`,
            evaluation.campaign && `Campaign: ${evaluation.campaign}`,
            evaluation.isCritical && `Critical: ${evaluation.criticalType || evaluation.criticalCategory || "Yes"}`,
            evaluation.evaluatorName && `Evaluated by: ${evaluation.evaluatorName}`,
          ].filter(Boolean).join(" · ")}
        </p>
        {questions.length > 0 && (
          <dl className="qdt-report-answers">
            {questions.map((question) => {
              const answer = answers[question.id];
              if (answer === undefined || answer === null || answer === "") return null;
              return <div key={question.id}><dt>{question.label}</dt><dd>{Array.isArray(answer) ? answer.join(", ") : String(answer)}</dd></div>;
            })}
          </dl>
        )}
        {evaluation.feedback && <blockquote>{evaluation.feedback}</blockquote>}
      </article>
    );
  };
  const renderReportDay = (day, employee) => (
    <article className="qdt-report-day" key={day.date}>
      <header>
        <strong>{new Date(`${day.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</strong>
        <span>{(day.listenedCalls || []).length} listened · {(day.callEvaluations || []).length} call evals · {(day.chatReviews || []).length} chats reviewed · {(day.chatEvaluations || []).length} chat evals{day.isDayOff ? " · Scheduled day off" : ""}</span>
      </header>
      {!reportDayHasActivity(day) && <p className="qdt-report-empty-day">No task activity recorded.</p>}
      {!day.isDayOff && employee.taskRequirements?.listenCalls !== false && <p className="qdt-report-target">Calls listened: {(day.listenedCalls || []).length} / 25</p>}
      {!day.isDayOff && employee.taskRequirements?.reviewChats !== false && <p className="qdt-report-target">Chats reviewed: {(day.chatReviews || []).length} / 25</p>}
      {!day.isDayOff && day.branchVisitDue && employee.taskRequirements?.branchVisit !== false && !day.branchVisit && <p className="qdt-report-target">Branch visit scheduled · not recorded</p>}
      {!day.isDayOff && employee.taskRequirements?.odooValidation !== false && !day.odooValidation?.completed && <p className="qdt-report-target">Odoo Validation · not recorded</p>}
      {day.odooValidation?.completed && <div className="qdt-report-note"><strong>Odoo Validation</strong><p>{day.odooValidation.feedback}</p></div>}
      {day.dailyFeedback?.feedback && <div className="qdt-report-note"><strong>Daily feedback</strong><p>{day.dailyFeedback.feedback}</p></div>}
      {day.branchVisit && <div className="qdt-report-note"><strong>Branch visit · {day.branchVisit.visitTime} · {day.branchVisit.durationMinutes} minutes</strong><p>{day.branchVisit.feedback}</p></div>}
      {day.listenedCalls?.length > 0 && <details className="qdt-report-records"><summary>Calls listened ({day.listenedCalls.length})</summary><ul>{day.listenedCalls.map((callId) => <li key={callId}>{callId}</li>)}</ul></details>}
      {day.callFeedback?.length > 0 && <details className="qdt-report-records"><summary>Call feedback ({day.callFeedback.length})</summary><ul>{day.callFeedback.map((entry) => <li key={entry.reference}><strong>{entry.reference}</strong><span>{entry.feedback}</span></li>)}</ul></details>}
      {day.chatReviews?.length > 0 && <details className="qdt-report-records"><summary>Chat reviews ({day.chatReviews.length})</summary><ul>{day.chatReviews.map((review) => <li key={review.id}><strong>{review.employeeName} · {review.campaign}</strong><span>{[review.customerPhone, review.whatsappUsername, review.chatId].filter(Boolean).join(" · ")}</span></li>)}</ul></details>}
      {day.callEvaluations?.length > 0 && <details className="qdt-report-records"><summary>Call evaluation details ({day.callEvaluations.length})</summary>{day.callEvaluations.map((evaluation, index) => renderEvaluationDetails(evaluation, "call", index))}</details>}
      {day.chatEvaluations?.length > 0 && <details className="qdt-report-records"><summary>Chat evaluation details ({day.chatEvaluations.length})</summary>{day.chatEvaluations.map((evaluation, index) => renderEvaluationDetails(evaluation, "chat", index))}</details>}
    </article>
  );
  const chatReviewProgress = Math.min(100, (chatReviews.length / 25) * 100);
  const taskRequirements = summary?.qualityDailyTaskRequirements || {};
  const isTaskRequired = (key) => taskRequirements[key] !== false;
  const routeMapTasks = [
    ...(isTaskRequired("listenCalls") ? [{
      id: "qdt-listen-calls",
      icon: Headphones,
      title: "Listen to calls",
      detail: `${completionCount} / ${DAILY_CALL_TARGET} calls`,
      complete: completionCount >= DAILY_CALL_TARGET,
      started: completionCount > 0,
    }] : []),
    ...(evaluationQuota && isTaskRequired("evaluateCalls") ? [{
      id: "qdt-evaluation-card",
      icon: ClipboardCheck,
      title: "Evaluate calls",
      detail: evaluationQuota.todayTarget > 0
        ? `${evaluationQuota.todayTarget} due today · ${evaluationQuota.availableToday} available`
        : evaluationQuota.overdueBeforeToday > 0
          ? `${evaluationQuota.overdueBeforeToday} overdue · ${evaluationQuota.availableToday} available`
          : "No evaluations scheduled today",
      complete: evaluationTaskStatus === "Completed",
      started: evaluationTaskStatus === "Overdue",
      status: evaluationTaskStatus,
    }] : []),
    ...(chatEvaluationQuota && isTaskRequired("evaluateChats") ? [{
      id: "qdt-chat-evaluation-card",
      icon: MessageSquare,
      title: "Evaluate chats",
      detail: chatEvaluationQuota.todayTarget > 0
        ? `${chatEvaluationQuota.todayTarget} due today · ${chatEvaluationQuota.availableToday} available`
        : chatEvaluationQuota.overdueBeforeToday > 0
          ? `${chatEvaluationQuota.overdueBeforeToday} overdue · ${chatEvaluationQuota.availableToday} available`
          : "No chat evaluations scheduled today",
      complete: chatEvaluationTaskStatus === "Completed",
      started: chatEvaluationTaskStatus === "Overdue",
      status: chatEvaluationTaskStatus,
    }] : []),
    ...(isTaskRequired("reviewChats") ? [{
      id: "qdt-chat-review",
      icon: MessageSquare,
      title: "Review chats",
      detail: `${chatReviews.length} / 25 chats`,
      complete: chatReviews.length >= 25,
      started: chatReviews.length > 0,
    }] : []),
    ...(summary?.branchVisitDue && isTaskRequired("branchVisit") ? [{
      id: "qdt-branch-visit",
      icon: CalendarDays,
      title: "Visit the branch",
      detail: summary.branchVisit ? "Visit details recorded" : "Scheduled for today",
      complete: Boolean(summary.branchVisit),
      started: false,
    }] : []),
    ...(isTaskRequired("odooValidation") ? [{
      id: "qdt-odoo-validation",
      icon: CheckCircle2,
      title: "Odoo Validation",
      detail: summary?.odooValidation?.completed ? "Validation completed" : "Feedback required",
      complete: Boolean(summary?.odooValidation?.completed),
      started: false,
    }] : []),
  ];
  const scheduledRouteTasks = routeMapTasks.filter((task) => task.status !== "Not scheduled");
  const completedRouteTasks = scheduledRouteTasks.filter((task) => task.complete).length;
  const routeCompletionPercent = scheduledRouteTasks.length
    ? Math.round((completedRouteTasks / scheduledRouteTasks.length) * 100)
    : 0;
  const allScheduledTasksComplete = scheduledRouteTasks.length > 0
    && completedRouteTasks === scheduledRouteTasks.length;

  if (isManagementReport) {
    const reportTitle = dailyTaskHistory?.period === "month"
      ? new Date(`${dailyTaskHistory.startDate.slice(0, 7)}-01T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" })
      : dailyTaskHistory?.startDate || historyDate;
    return (
      <section className="quality-daily-tasks qdt-management" aria-labelledby="quality-daily-tasks-title">
        <header className="qdt-intro">
          <span className="qdt-icon"><BarChart3 size={23} /></span>
          <div>
            <span className="qdt-eyebrow">QUALITY PERFORMANCE REPORTS</span>
            <h2 id="quality-daily-tasks-title">Daily Quality Tasks</h2>
            <p>Review daily and monthly task activity across every Quality employee.</p>
          </div>
        </header>
        <section className="qdt-report-panel" aria-label="Quality task reports">
          <header className="qdt-report-heading">
            <div><span className="qdt-eyebrow">TEAM-WIDE OVERVIEW</span><h3>{dailyTaskHistory ? `Activity for ${reportTitle}` : "Quality team activity"}</h3><p>Counts include the six recurring task categories and their available task records.</p></div>
            <form className="qdt-history-filters" onSubmit={(event) => { event.preventDefault(); void loadDailyTaskHistory(); }}>
              <label><span>Report period</span><select value={historyPeriod} onChange={(event) => setHistoryPeriod(event.target.value)}><option value="day">Daily</option><option value="month">Monthly</option></select></label>
              {historyPeriod === "month"
                ? <label><span>Month</span><input type="month" value={historyMonth} onChange={(event) => setHistoryMonth(event.target.value)} required /></label>
                : <label><span>Date</span><input type="date" value={historyDate} onChange={(event) => setHistoryDate(event.target.value)} required /></label>}
              <button type="submit" disabled={dailyTaskHistoryLoading}><CalendarDays size={15} />Apply filters</button>
            </form>
          </header>
          {dailyTaskHistoryError && <div className="qdt-message qdt-error" role="alert"><AlertCircle size={16} />{dailyTaskHistoryError}</div>}
          {dailyTaskHistoryLoading && <div className="qdt-state"><LoaderCircle size={18} className="qdt-spin" />Loading Quality reports...</div>}
          {!dailyTaskHistoryLoading && dailyTaskHistory && (
            <>
              <div className="qdt-report-stats">
                <article className="qdt-report-staff"><span><Users size={17} />Quality employees</span><strong>{filteredReportEmployees.length}</strong><small>{historyEmployeeSearch.trim() ? "Matching employees" : "In this report"}</small></article>
                {reportTaskMetrics.map((metric) => {
                  const MetricIcon = metric.icon;
                  return <article key={metric.key}><span><MetricIcon size={16} />{metric.label}</span><strong>{reportTotals[metric.key]}</strong><small>{historyPeriod === "month" ? "Selected month" : "Selected day"}</small></article>;
                })}
              </div>
              <label className="qdt-report-search"><Search size={16} /><input value={historyEmployeeSearch} onChange={(event) => setHistoryEmployeeSearch(event.target.value)} placeholder="Search Quality employees..." /></label>
              {!filteredReportEmployees.length
                ? <div className="qdt-empty-state"><Users size={25} /><h3>{dailyTaskHistory.employees.length ? "No matching employees" : "No Quality accounts found"}</h3><p>{dailyTaskHistory.employees.length ? "Try another employee name." : "There are no Quality accounts available for this report."}</p></div>
                : <div className="qdt-report-employees">
                  {filteredReportEmployees.map((employee) => {
                    const totals = employeeReportTotals(employee);
                    const activeDays = employee.days.filter(reportDayHasActivity);
                    return (
                      <article className="qdt-report-employee" key={employee.id}>
                        <header className="qdt-report-employee-heading">
                          <div><span className="qdt-report-avatar"><Users size={17} /></span><div><h4>{employee.name}</h4><small>{historyPeriod === "month" ? `${activeDays.length} active days` : "Daily activity details"}</small></div></div>
                          <span className="qdt-report-employee-total">{Object.values(totals).reduce((sum, value) => sum + value, 0)} task records</span>
                        </header>
                        <div className="qdt-report-employee-metrics">
                          {reportTaskMetrics.map((metric) => <div key={metric.key}><span>{metric.label}</span><strong>{employee.taskRequirements?.[metric.requirement] === false ? "N/A" : totals[metric.key]}</strong></div>)}
                        </div>
                        <details className="qdt-report-employee-details">
                          <summary>{historyPeriod === "month" ? `View daily records (${activeDays.length} active days)` : "View task details"}</summary>
                          <div className="qdt-report-days">
                            {(historyPeriod === "month" ? activeDays : employee.days).map((day) => renderReportDay(day, employee))}
                            {historyPeriod === "month" && activeDays.length === 0 && <p className="qdt-report-empty-day">No task activity was recorded during this month.</p>}
                          </div>
                        </details>
                      </article>
                    );
                  })}
                </div>}
            </>
          )}
        </section>
      </section>
    );
  }

  return (
    <section className="quality-daily-tasks" aria-labelledby="quality-daily-tasks-title">
      <header className="qdt-intro">
        <span className="qdt-icon"><ListChecks size={23} /></span>
        <div>
          <span className="qdt-eyebrow">QUALITY TEAM WORKSPACE</span>
          <h2 id="quality-daily-tasks-title">Daily Quality Tasks</h2>
          <p>Complete your required daily quality tasks and track your progress.</p>
        </div>
      </header>

      {!summaryLoading && summary && !isOffDay && user?.role === "Quality" && routeMapTasks.length > 0 && (
        <nav className="qdt-route-map" aria-label="Today's task map">
          <div className="qdt-route-top">
            <div className="qdt-route-heading">
              <div>
                <span className="qdt-eyebrow">YOUR DAILY WORKFLOW</span>
                <h3>Today's task map</h3>
                <p>Your progress updates as you finish each task.</p>
              </div>
              <time dateTime={summary.date}>
                {new Date(`${summary.date}T12:00:00`).toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </time>
            </div>
            <div className="qdt-route-overview">
              <div className="qdt-route-overview-icon"><CheckCircle2 size={19} /></div>
              <div><strong>{completedRouteTasks} <span>/ {scheduledRouteTasks.length}</span></strong><small>tasks complete</small></div>
            </div>
          </div>
          <div className="qdt-route-progress-area">
            <div className="qdt-route-progress-copy">
              <span>{allScheduledTasksComplete ? "All scheduled tasks complete" : "Today's completion"}</span>
              <strong>{routeCompletionPercent}%</strong>
            </div>
            <div
              className="qdt-route-progress-track"
              role="progressbar"
              aria-label="Today's required task completion"
              aria-valuenow={routeCompletionPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${routeCompletionPercent}%` }} />
            </div>
          </div>
          {allScheduledTasksComplete && (
            <div className="qdt-route-congratulations" role="status">
              <span><CheckCircle2 size={19} /></span>
              <div><strong>Outstanding work!</strong><p>All of today's scheduled tasks are complete. Thank you for your dedication.</p></div>
            </div>
          )}
          <div className="qdt-route-stops">
            {routeMapTasks.map((task, index) => {
              const TaskIcon = task.icon;
              const status = task.status || (task.complete ? "Completed" : task.started ? "In progress" : "To do");
              return (
                <a
                  className={`qdt-route-stop${task.complete ? " is-complete" : task.started ? " is-progress" : ""}${status === "Not scheduled" ? " is-not-scheduled" : ""}`}
                  href={`#${task.id}`}
                  key={task.id}
                  aria-label={`${task.title}: ${task.complete ? "Completed" : status}. ${task.detail}`}
                >
                  <span className="qdt-route-node">{task.complete ? <CheckCircle2 size={21} /> : <TaskIcon size={20} />}<b>{String(index + 1).padStart(2, "0")}</b></span>
                  <span className="qdt-route-stop-copy">
                    <strong>{task.title}</strong>
                    <small>{task.detail}</small>
                    {task.complete && <span className="qdt-route-thanks"><Check size={13} />Thanks for completing this task!</span>}
                  </span>
                  <span className={`qdt-route-status${task.complete ? " is-complete" : ""}`}>
                    {task.complete && <Check size={13} />}
                    {task.complete ? "Completed" : status}
                  </span>
                </a>
              );
            })}
          </div>
        </nav>
      )}
      {!summaryLoading && summary && !isOffDay && user?.role === "Quality" && routeMapTasks.length === 0 && (
        <div className="qdt-empty-state"><ClipboardCheck size={25} /><h3>No required daily tasks</h3><p>Your administrator has marked all daily tasks as not required for your account.</p></div>
      )}

      {summaryLoading ? (
        <div className="qdt-state"><LoaderCircle size={20} className="qdt-spin" />Loading today's progress...</div>
      ) : summary && isTaskRequired("listenCalls") && (
        <section className="qdt-progress-card" id="qdt-listen-calls" aria-label="Daily listening progress">
          <div className="qdt-progress-copy">
            <span>CALLS LISTENED TODAY</span>
            <strong><bdi>{completionCount}</bdi><small> / {DAILY_CALL_TARGET}</small></strong>
            <p>Completed recordings with saved feedback are counted automatically.</p>
          </div>
          <div className="qdt-progress-visual" aria-hidden="true">
            <div className="qdt-progress-track"><span style={{ width: `${progressPercent}%` }} /></div>
            <span>{Math.floor(progressPercent)}% complete</span>
          </div>
          <div className="qdt-listening-actions">
            <div className="qdt-reset-note"><RefreshCw size={14} />Progress resets at midnight.</div>
            {canOpenEvaluation && onNavigate && (
              <button type="button" className="qdt-evaluation-action" onClick={() => onNavigate("Quality Evaluation")}>
                <Headphones size={15} />Listen to calls
              </button>
            )}
          </div>
        </section>
      )}

      {evaluationQuota && isTaskRequired("evaluateCalls") && (
        <section className="qdt-evaluation-card" id="qdt-evaluation-card" aria-label="Monthly call evaluation progress">
          <div className="qdt-evaluation-heading">
            <div>
              <span className="qdt-eyebrow">MONTHLY CALL EVALUATIONS</span>
              <h3>Evaluate recorded calls</h3>
              <p>The target is the combined monthly &quot;Calls evaluated&quot; goal for employees assigned to your Quality account. It is distributed across recurring workdays; one-time holidays do not reduce the target.</p>
            </div>
            {canOpenEvaluation && onNavigate && (
              <button type="button" className="qdt-evaluation-action" onClick={() => onNavigate("Quality Evaluation")}>
                <ClipboardCheck size={15} />Open call evaluations
              </button>
            )}
          </div>
          <div className="qdt-evaluation-stats">
            <div><span>Today's target</span><strong>{evaluationQuota.todayTarget}</strong></div>
            <div><span>Monthly target</span><strong>{evaluationQuota.monthlyTarget}</strong></div>
            <div><span>Completed this month</span><strong>{evaluationQuota.completedCount}</strong></div>
            <div><span>Overdue before today</span><strong>{evaluationQuota.overdueBeforeToday}</strong></div>
            <div><span>Available today</span><strong>{evaluationQuota.availableToday}</strong></div>
          </div>
          <div className="qdt-evaluation-progress" role="progressbar" aria-label="Monthly call evaluation progress" aria-valuenow={Math.round(evaluationProgressPercent)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${evaluationProgressPercent}%` }} />
          </div>
          <p className="qdt-evaluation-note">
            {evaluationQuota.isDayOff
              ? "Evaluations are unavailable today. Any due evaluations will carry to your next working day."
              : evaluationQuota.todayTarget
                ? "Today's evaluation is included in the daily maximum above."
                : "No new evaluation is scheduled for today; any previous backlog remains available."}
            {" "}Unfinished evaluations do not carry into the next month.
          </p>
        </section>
      )}

      {chatEvaluationQuota && isTaskRequired("evaluateChats") && (
        <section className="qdt-evaluation-card" id="qdt-chat-evaluation-card" aria-label="Monthly chat evaluation progress">
          <div className="qdt-evaluation-heading">
            <div>
              <span className="qdt-eyebrow">MONTHLY CHAT EVALUATIONS</span>
              <h3>Evaluate chats</h3>
              <p>The team chat targets assigned to your Quality account are distributed across working days, excluding recurring days off and configured holidays.</p>
            </div>
            {canOpenChatEvaluation && onNavigate && (
              <button type="button" className="qdt-evaluation-action" onClick={() => onNavigate("Chat Evaluation")}>
                <MessageSquare size={15} />Open chat evaluations
              </button>
            )}
          </div>
          <div className="qdt-evaluation-stats">
            <div><span>Today's target</span><strong>{chatEvaluationQuota.todayTarget}</strong></div>
            <div><span>Monthly target</span><strong>{chatEvaluationQuota.monthlyTarget}</strong></div>
            <div><span>Completed this month</span><strong>{chatEvaluationQuota.completedCount}</strong></div>
            <div><span>Overdue before today</span><strong>{chatEvaluationQuota.overdueBeforeToday}</strong></div>
            <div><span>Available today</span><strong>{chatEvaluationQuota.availableToday}</strong></div>
          </div>
          <div className="qdt-evaluation-progress" role="progressbar" aria-label="Monthly chat evaluation progress" aria-valuenow={Math.round(chatEvaluationProgressPercent)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${chatEvaluationProgressPercent}%` }} />
          </div>
          <p className="qdt-evaluation-note">
            {chatEvaluationQuota.isDayOff
              ? "Chat evaluations are unavailable today. Any due evaluations will carry to your next working day."
              : chatEvaluationQuota.todayTarget
                ? "Today's chat evaluation target is included in the daily maximum above."
                : "No new chat evaluation is scheduled for today; any previous backlog remains available."}
            {" "}Unfinished evaluations do not carry into the next month.
          </p>
        </section>
      )}

      {error && <div className="qdt-message qdt-error" role="alert"><AlertCircle size={17} />{error}<button type="button" aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button></div>}
      {!isOffDay && summary && isTaskRequired("reviewChats") && (
        <section className="qdt-chat-review" id="qdt-chat-review" aria-label="Daily chat review task">
          <header className="qdt-chat-heading">
            <div className="qdt-chat-title">
              <span className="qdt-chat-icon"><MessageSquare size={20} /></span>
              <div>
                <span className="qdt-eyebrow">RECURRING DAILY TASK</span>
                <h3>Review chats</h3>
                <p>Record each reviewed conversation with its agent, reference, start date, and campaign.</p>
              </div>
            </div>
            <div className="qdt-chat-count"><strong>{chatReviews.length}</strong><span>/ 25 reviewed today</span></div>
          </header>
          <div className="qdt-chat-progress" role="progressbar" aria-label="Daily chat review progress" aria-valuenow={Math.min(chatReviews.length, 25)} aria-valuemin={0} aria-valuemax={25}>
            <span style={{ width: `${chatReviewProgress}%` }} />
          </div>
          {chatReviewError && <div className="qdt-message qdt-error" role="alert"><AlertCircle size={16} />{chatReviewError}<button type="button" aria-label="Dismiss error" onClick={() => setChatReviewError("")}><X size={14} /></button></div>}
          {chatReviewNotice && <div className="qdt-message qdt-notice" role="status"><CheckCircle2 size={16} />{chatReviewNotice}<button type="button" aria-label="Dismiss message" onClick={() => setChatReviewNotice("")}><X size={14} /></button></div>}
          <form className="qdt-chat-form" onSubmit={(event) => void submitChatReview(event)}>
            <div className="qdt-chat-fields">
              <label>
                <span>Agent whose chat was reviewed</span>
                <select
                  required
                  value={chatReviewForm.employeeId}
                  onChange={(event) => setChatReviewForm((current) => ({ ...current, employeeId: event.target.value }))}
                  disabled={!chatReviewEmployees.length || savingChatReview}
                >
                  <option value="">Select an employee</option>
                  {chatReviewEmployees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}
                </select>
              </label>
              <label>
                <span>Conversation start date</span>
                <input
                  type="date"
                  required
                  max={localDateKey()}
                  value={chatReviewForm.conversationStartDate}
                  onChange={(event) => setChatReviewForm((current) => ({ ...current, conversationStartDate: event.target.value }))}
                  disabled={savingChatReview}
                />
              </label>
              <label>
                <span>Campaign</span>
                <select
                  required
                  value={chatReviewForm.campaign}
                  onChange={(event) => setChatReviewForm((current) => ({ ...current, campaign: event.target.value }))}
                  disabled={chatCampaignsLoading || !chatReviewCampaigns.length || savingChatReview}
                >
                  <option value="">{chatCampaignsLoading ? "Loading campaigns..." : "Select a campaign"}</option>
                  {chatReviewCampaigns.map((campaign) => <option value={campaign} key={campaign}>{campaign}</option>)}
                </select>
              </label>
              <div className="qdt-chat-references">
                <span>Conversation reference <small>Enter at least one</small></span>
                <div>
                  <label><span>Customer phone</span><input type="tel" value={chatReviewForm.customerPhone} onChange={(event) => setChatReviewForm((current) => ({ ...current, customerPhone: event.target.value }))} maxLength={80} placeholder="Customer phone number" disabled={savingChatReview} /></label>
                  <label><span>WhatsApp username</span><input value={chatReviewForm.whatsappUsername} onChange={(event) => setChatReviewForm((current) => ({ ...current, whatsappUsername: event.target.value }))} maxLength={120} placeholder="WhatsApp username" disabled={savingChatReview} /></label>
                  <label><span>Chat ID</span><input value={chatReviewForm.chatId} onChange={(event) => setChatReviewForm((current) => ({ ...current, chatId: event.target.value }))} maxLength={160} placeholder="Conversation ID" disabled={savingChatReview} /></label>
                </div>
              </div>
            </div>
            {chatCampaignsError && <div className="qdt-chat-options-error" role="alert"><span>{chatCampaignsError}</span><button type="button" onClick={() => void loadChatReviewCampaigns()} disabled={chatCampaignsLoading}><RefreshCw size={14} className={chatCampaignsLoading ? "qdt-spin" : ""} />Retry</button></div>}
            {!chatReviewEmployees.length && <p className="qdt-chat-options-error" role="status">No active employees are available for this account.</p>}
            <button className="qdt-chat-submit" type="submit" disabled={savingChatReview || !chatReviewEmployees.length || chatCampaignsLoading || !chatReviewCampaigns.length}>
              {savingChatReview ? <><LoaderCircle size={15} className="qdt-spin" />Saving review...</> : <><Check size={15} />Record chat review</>}
            </button>
          </form>
          {chatReviews.length > 0 && (
            <div className="qdt-chat-records">
              <div className="qdt-chat-records-heading"><strong>Today's reviewed conversations</strong><span>{chatReviews.length} recorded</span></div>
              <div className="qdt-chat-record-list">
                {[...chatReviews].reverse().map((review, index) => (
                  <article key={review.id}>
                    <span className="qdt-chat-record-number">{chatReviews.length - index}</span>
                    <div><strong>{review.employeeName}</strong><span>{review.campaign} · Started {review.conversationStartDate}</span><small>{[review.customerPhone, review.whatsappUsername, review.chatId].filter(Boolean).join(" · ")}</small></div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
      {!isOffDay && summary?.branchVisitDue && isTaskRequired("branchVisit") && user?.role === "Quality" && (
        <section className="qdt-branch-visit" id="qdt-branch-visit" aria-label="Branch visit task">
          <header className="qdt-branch-visit-heading">
            <span className="qdt-branch-visit-icon"><CalendarDays size={19} /></span>
            <div><span className="qdt-eyebrow">SCHEDULED DAILY TASK</span><h3>Visit the branch</h3><p>Record the visit time, duration, and feedback for today.</p></div>
            {summary.branchVisit && <span className="qdt-branch-visit-saved"><Check size={14} />Saved</span>}
          </header>
          {branchVisitError && <div className="qdt-message qdt-error" role="alert"><AlertCircle size={16} />{branchVisitError}</div>}
          {branchVisitNotice && <div className="qdt-message qdt-notice" role="status"><CheckCircle2 size={16} />{branchVisitNotice}</div>}
          <form className="qdt-branch-visit-form" onSubmit={(event) => void submitBranchVisit(event)}>
            <label><span>Visit time</span><input type="time" required value={branchVisitDraft.visitTime} onChange={(event) => setBranchVisitDraft((current) => ({ ...current, visitTime: event.target.value }))} disabled={savingBranchVisit} /></label>
            <label><span>Visit duration (minutes)</span><input type="number" min="1" max="1440" step="1" required value={branchVisitDraft.durationMinutes} onChange={(event) => setBranchVisitDraft((current) => ({ ...current, durationMinutes: event.target.value }))} disabled={savingBranchVisit} /></label>
            <label className="qdt-branch-visit-feedback"><span>Visit feedback</span><textarea required maxLength={2000} rows={4} value={branchVisitDraft.feedback} onChange={(event) => setBranchVisitDraft((current) => ({ ...current, feedback: event.target.value }))} placeholder="Summarize what was completed during the visit..." disabled={savingBranchVisit} /></label>
            <button type="submit" className="qdt-branch-visit-submit" disabled={savingBranchVisit || !branchVisitDraft.visitTime || !branchVisitDraft.durationMinutes || !branchVisitDraft.feedback.trim()}>
              {savingBranchVisit ? <><LoaderCircle size={15} className="qdt-spin" />Saving...</> : <><Check size={15} />{summary.branchVisit ? "Update visit" : "Save visit"}</>}
            </button>
          </form>
        </section>
      )}

      {!summaryLoading && summary && !isOffDay && isTaskRequired("odooValidation") && user?.role === "Quality" && (
        <section className="qdt-branch-visit qdt-odoo-validation" id="qdt-odoo-validation" aria-label="Odoo Validation task">
          <header className="qdt-branch-visit-heading">
            <span className="qdt-branch-visit-icon"><CheckCircle2 size={19} /></span>
            <div><span className="qdt-eyebrow">DAILY TASK</span><h3>Odoo Validation</h3><p>Confirm today's Odoo validation and record your feedback.</p></div>
            {summary?.odooValidation && <span className="qdt-branch-visit-saved"><Check size={14} />Completed</span>}
          </header>
          {odooValidationError && <div className="qdt-message qdt-error" role="alert"><AlertCircle size={16} />{odooValidationError}</div>}
          {odooValidationNotice && <div className="qdt-message qdt-notice" role="status"><CheckCircle2 size={16} />{odooValidationNotice}</div>}
          <form className="qdt-branch-visit-form" onSubmit={(event) => void submitOdooValidation(event)}>
            <label className="qdt-odoo-validation-check">
              <input
                type="checkbox"
                checked={odooValidationDraft.completed}
                onChange={(event) => setOdooValidationDraft((current) => ({ ...current, completed: event.target.checked }))}
                disabled={savingOdooValidation || Boolean(summary?.odooValidation)}
              />
              <span>Odoo Validation completed</span>
            </label>
            <label className="qdt-branch-visit-feedback"><span>Feedback</span><textarea required maxLength={2000} rows={4} value={odooValidationDraft.feedback} onChange={(event) => setOdooValidationDraft((current) => ({ ...current, feedback: event.target.value }))} placeholder="Write your feedback about today's Odoo validation..." disabled={savingOdooValidation} /></label>
            <button type="submit" className="qdt-branch-visit-submit" disabled={savingOdooValidation || !odooValidationDraft.completed || !odooValidationDraft.feedback.trim()}>
              {savingOdooValidation ? <><LoaderCircle size={15} className="qdt-spin" />Saving...</> : <><Check size={15} />{summary?.odooValidation ? "Update feedback" : "Complete Odoo Validation"}</>}
            </button>
          </form>
        </section>
      )}

      {!summaryLoading && summary && user?.role === "Quality" && (
        <section className="qdt-branch-visit qdt-daily-feedback" aria-label="Daily feedback">
          <header className="qdt-branch-visit-heading">
            <span className="qdt-branch-visit-icon"><MessageSquare size={19} /></span>
            <div><span className="qdt-eyebrow">DAILY FEEDBACK</span><h3>Your feedback for today</h3><p>This feedback will be included in the daily Quality email report.</p></div>
            {summary.dailyFeedback && <span className="qdt-branch-visit-saved"><Check size={14} />Saved</span>}
          </header>
          {dailyFeedbackError && <div className="qdt-message qdt-error" role="alert"><AlertCircle size={16} />{dailyFeedbackError}</div>}
          {dailyFeedbackNotice && <div className="qdt-message qdt-notice" role="status"><CheckCircle2 size={16} />{dailyFeedbackNotice}</div>}
          <form className="qdt-branch-visit-form" onSubmit={(event) => void submitDailyFeedback(event)}>
            <label className="qdt-branch-visit-feedback"><span>Daily feedback</span><textarea required maxLength={2000} rows={4} value={dailyFeedbackDraft} onChange={(event) => setDailyFeedbackDraft(event.target.value)} placeholder="Share your feedback or summary for today..." disabled={savingDailyFeedback} /></label>
            <button type="submit" className="qdt-branch-visit-submit" disabled={savingDailyFeedback || !dailyFeedbackDraft.trim()}>
              {savingDailyFeedback ? <><LoaderCircle size={15} className="qdt-spin" />Saving...</> : <><Check size={15} />{summary.dailyFeedback ? "Update feedback" : "Save feedback"}</>}
            </button>
          </form>
        </section>
      )}

      {canViewDailyTaskHistory && (
        <section className="qdt-history" aria-label="Daily Quality Task history">
          <header className="qdt-history-heading">
            <div><span className="qdt-eyebrow">QUALITY TASK ACTIVITY</span><h3>Daily task history</h3><p>Review Odoo Validation, calls, chat reviews, and branch visits by employee and date.</p></div>
          </header>
          <form className="qdt-history-filters" onSubmit={(event) => { event.preventDefault(); void loadDailyTaskHistory(); }}>
            <label><span>Filter by</span><select value={historyPeriod} onChange={(event) => setHistoryPeriod(event.target.value)}><option value="day">Day</option><option value="month">Month</option></select></label>
            {historyPeriod === "month"
              ? <label><span>Month</span><input type="month" value={historyMonth} onChange={(event) => setHistoryMonth(event.target.value)} required /></label>
              : <label><span>Day</span><input type="date" value={historyDate} onChange={(event) => setHistoryDate(event.target.value)} required /></label>}
            <button type="submit" disabled={dailyTaskHistoryLoading}><CalendarDays size={15} />Apply filters</button>
          </form>
          {dailyTaskHistoryError && <div className="qdt-message qdt-error" role="alert"><AlertCircle size={16} />{dailyTaskHistoryError}</div>}
          {dailyTaskHistoryLoading && <div className="qdt-state"><LoaderCircle size={18} className="qdt-spin" />Loading task history...</div>}
          {!dailyTaskHistoryLoading && dailyTaskHistory?.employees?.length === 0 && <div className="qdt-empty"><Users size={20} /><strong>No Quality accounts found</strong></div>}
          {!dailyTaskHistoryLoading && dailyTaskHistory?.employees?.map((employee) => {
            const totalCalls = employee.days.reduce((total, day) => total + day.listenedCalls.length, 0);
            const totalChats = employee.days.reduce((total, day) => total + day.chatReviews.length, 0);
            const totalVisits = employee.days.filter((day) => day.branchVisit).length;
            const totalOdooValidations = employee.days.filter((day) => day.odooValidation?.completed).length;
            const renderDay = (day) => (
              <article className="qdt-history-day" key={day.date}>
                <header><strong>{day.date}</strong><span>{day.odooValidation?.completed ? "Odoo completed" : "Odoo pending"} · {day.listenedCalls.length} calls · {day.chatReviews.length} chats · {day.branchVisit ? "Visit recorded" : "No visit"}</span></header>
                {day.odooValidation?.completed && <div className="qdt-history-visit qdt-history-odoo"><strong>Odoo Validation</strong><span>Completed</span><p>{day.odooValidation.feedback}</p></div>}
                {day.dailyFeedback?.feedback && <div className="qdt-history-visit"><strong>Daily feedback</strong><p>{day.dailyFeedback.feedback}</p></div>}
                {day.branchVisit && <div className="qdt-history-visit"><strong>Branch visit</strong><span><Clock3 size={13} />{day.branchVisit.visitTime} · {day.branchVisit.durationMinutes} minutes</span><p>{day.branchVisit.feedback}</p></div>}
                {day.listenedCalls.length > 0 && <details className="qdt-history-details"><summary>Calls listened ({day.listenedCalls.length})</summary><ul>{day.listenedCalls.map((callId) => <li key={callId}>{callId}</li>)}</ul></details>}
                {day.callFeedback.length > 0 && <details className="qdt-history-details"><summary>Call feedback ({day.callFeedback.length})</summary><ul>{day.callFeedback.map((entry) => <li key={entry.reference}><strong>{entry.reference}</strong><span>{entry.feedback}</span></li>)}</ul></details>}
                {day.chatReviews.length > 0 && <details className="qdt-history-details"><summary>Reviewed chats ({day.chatReviews.length})</summary><ul>{day.chatReviews.map((review) => <li key={review.id}><strong>{review.employeeName} · {review.campaign}</strong><span>{[review.customerPhone, review.whatsappUsername, review.chatId].filter(Boolean).join(" · ")}</span></li>)}</ul></details>}
                {!day.odooValidation?.completed && !day.listenedCalls.length && !day.chatReviews.length && !day.branchVisit && !day.dailyFeedback?.feedback && <p className="qdt-history-empty-day">No tasks recorded.</p>}
              </article>
            );
            const daysContent = employee.days.map(renderDay);
            return (
              <article className="qdt-history-employee" key={employee.id}>
                <header><strong>{employee.name}</strong><span>{totalOdooValidations} Odoo validations · {totalCalls} calls · {totalChats} chats · {totalVisits} branch visits</span></header>
                {dailyTaskHistory.period === "month"
                  ? <details className="qdt-history-month"><summary>View daily activity ({employee.days.length} days)</summary><div>{daysContent}</div></details>
                  : daysContent}
              </article>
            );
          })}
        </section>
      )}
      {!summaryLoading && !summary && !error && <div className="qdt-empty-state"><ClipboardCheck size={25} /><h3>Daily progress is unavailable</h3><p>Refresh the page or contact your administrator.</p></div>}
    </section>
  );
}

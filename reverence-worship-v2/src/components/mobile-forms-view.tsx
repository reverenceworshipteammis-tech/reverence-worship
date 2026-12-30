"use client";

import { MobileSearch } from "./mobile-search";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FilePlus2,
  Layers3,
  LoaderCircle,
  Lock,
  Presentation,
  Redo2,
  Trash2,
  Undo2,
} from "lucide-react";
import { IntercessionQuestionImages } from "@/components/intercession-question-images";
import { IntercessionRichText } from "@/components/intercession-rich-text";
import {
  IntercessionTakeForm,
  type TakeFormSubmitResult,
} from "@/components/intercession-take-form";
import {
  formatIntercessionMarks,
  type IntercessionFormSettings,
} from "@/lib/intercession-form-domain";
import { intercessionRichTextToPlainText } from "@/lib/intercession-rich-text";
import type { IntercessionQuestionCondition } from "@/lib/intercession-form-rules";
import type { IntercessionQuestionImage } from "@/lib/intercession-question-images";
import type { CommitmentProfileValues } from "@/lib/membership-commitment";
import type { MembershipTypeMapping } from "@/lib/membership-question";

export type FormItem = {
  id: number;
  title: string;
  description: string | null;
  question_count: number;
  limit_one_response: boolean;
  is_quiz: boolean;
  submission_opens_at: string | null;
  submission_deadline: string | null;
  availability_message: string | null;
  has_submitted: boolean;
  submitted_at: string | null;
  status: "available" | "completed" | "unavailable";
  status_label: string;
};

export type FormResultItem = {
  id: number;
  form_id: number;
  form_title: string;
  form_description: string | null;
  question_count: number;
  submitted_at: string;
  score: number | null;
  earned_points: number | null;
  total_points: number | null;
  result_status: string;
  status_label: string;
};
export type MobileReportItem = {
  id: number;
  user_name: string;
  membership_category: string;
  form_id: number;
  form_title: string;
  submitted_at: string;
  score: number | null;
  status: string;
};
type ManagedForm = {
  id: number;
  title: string;
  description: string | null;
  isActive: boolean;
  updatedAt: string;
  submissions: number;
};

export type MobileFormDetailPayload = {
  form: {
    id: number;
    title: string;
    description: string | null;
    version: number;
  };
  questions: Array<{
    id: string;
    type: string;
    label: string;
    description: string;
    required: boolean;
    options: string[];
    rows: string[];
    columns: string[];
    min: number;
    max: number;
    correctAnswers?: string[];
    correctAnswer?: string;
    points?: number;
    images: IntercessionQuestionImage[];
    condition: IntercessionQuestionCondition | null;
    membershipTypeMapping?: MembershipTypeMapping | null;
  }>;
  settings: IntercessionFormSettings;
  already_submitted: boolean;
  submission_id: number | null;
  availability: string | null;
  commitment_ineligible: boolean;
  member_profile: CommitmentProfileValues | null;
};

export type MobileSubmissionDetailPayload =
  | {
      kind: "commitment";
      id: number;
      commitment_id: number;
      year: number;
      accepted_at: string;
      form_title: string;
      form_description: string | null;
      member_name: string;
      allow_view_response: boolean;
      profile: Array<{ key: string; label: string; value: string }>;
      questions: Array<{
        id: string;
        label: string;
        images: IntercessionQuestionImage[];
        answer: string;
        answer_is_file: boolean;
      }>;
      profile_changes: Array<{
        key: string;
        label: string;
        before: string;
        after: string;
      }>;
    }
  | {
      kind: "submission";
      id: number;
      form_id: number;
      form_title: string;
      form_title_plain: string;
      form_description: string | null;
      submitted_at: string;
      is_quiz: boolean;
      result_state:
        | "submitted"
        | "awaiting_review"
        | "pending_release"
        | "available"
        | "private";
      result_status: string;
      status_label: string;
      can_view_score: boolean;
      allow_view_response: boolean;
      show_question_numbers: boolean;
      show_correct_answers: boolean;
      allow_partial_points: boolean;
      score: number | null;
      earned_points: number | null;
      total_points: number | null;
      comment: string;
      questions: Array<{
        index: number;
        display_number: number | null;
        type: string;
        label: string;
        description: string;
        images: IntercessionQuestionImage[];
        answer: string;
        answer_is_file: boolean;
        correct: boolean | null;
        earned_points: number | null;
        points: number | null;
        correct_response: string | null;
        partial_credit_deducted: boolean;
      }>;
    };

function formStatusBadge(status: FormItem["status"]) {
  if (status === "completed") return "bg-emerald-100 text-emerald-700";
  if (status === "unavailable") return "bg-amber-100 text-amber-800";
  return "bg-blue-50 text-blue-700";
}

function formatSubmissionAnswer(value: unknown): string {
  if (value === null || value === undefined || value === "") return "No answer";
  if (Array.isArray(value))
    return value.map((item) => formatSubmissionAnswer(item)).join(", ");
  if (typeof value === "object")
    return Object.values(value as Record<string, unknown>)
      .map((item) => formatSubmissionAnswer(item))
      .join(", ");
  return String(value);
}

function formatSubmissionScore(score: number | null): string {
  if (score === null || !Number.isFinite(score)) return "—";
  const normalized = score > 10 ? score / 10 : score;
  return Number.isInteger(normalized)
    ? String(normalized)
    : normalized.toFixed(1);
}

export function MobileFormsView({
  forms,
  results,
  reports,
  canManageForms,
  canCreateForms,
  canViewReports,
  onLoadFormDetail,
  onLoadSubmissionSummary,
  onSubmitForm,
  onLoadSubmissionDetail,
  onSubmittedRefresh,
  onCreateForm,
  onLoadManagedForms,
  onUpdateForm,
}: {
  forms: FormItem[];
  results: FormResultItem[];
  reports: MobileReportItem[];
  canManageForms: boolean;
  canCreateForms: boolean;
  canViewReports: boolean;
  onLoadFormDetail: (
    formId: number,
    editMode?: boolean,
  ) => Promise<MobileFormDetailPayload>;
  onLoadSubmissionSummary: (formId: number) => Promise<{
    summaries: Array<{
      questionId: string;
      label: string;
      kind: string;
      responseCount: number;
      totalSubmissions: number;
      series: Array<{ label: string; count: number; percentage: number }>;
      textResponses: string[];
      average: number | null;
    }>;
    totalSubmissions: number;
    records: Array<{
      name: string;
      score: number | null;
      submittedAt: string;
      answers: unknown[];
    }>;
  }>;
  onSubmitForm: (
    formId: number,
    formData: FormData,
  ) => Promise<TakeFormSubmitResult>;
  onLoadSubmissionDetail: (
    submissionId: number,
  ) => Promise<MobileSubmissionDetailPayload>;
  onSubmittedRefresh: () => Promise<void>;
  onCreateForm: (payload: {
    title: string;
    description: string;
    questions: Array<{
      id: string;
      type: string;
      label: string;
      description: string;
      required: boolean;
      options: string[];
      correctAnswer?: string;
      correctAnswers?: string[];
      points?: number;
    }>;
  }) => Promise<void>;
  onLoadManagedForms: () => Promise<{
    forms: ManagedForm[];
    counts: { active: number; archived: number };
  }>;
  onUpdateForm: (payload: {
    id: number;
    title: string;
    description: string;
    questions: Array<{
      id: string;
      type: string;
      label: string;
      description: string;
      required: boolean;
      options: string[];
      correctAnswer?: string;
      correctAnswers?: string[];
      points?: number;
    }>;
  }) => Promise<void>;
}) {
  const [section, setSection] = useState<
    "available" | "results" | "manage" | "reports"
  >("available");
  const [manageFilter, setManageFilter] = useState<"active" | "archived">(
    "active",
  );
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("Untitled form");
  const [newDescription, setNewDescription] = useState("");
  const [newQuestions, setNewQuestions] = useState([
    {
      id: "question-1",
      type: "multiple_choice",
      label: "Untitled question",
      description: "",
      required: false,
      options: ["Option 1"],
      correctAnswer: "",
      correctAnswers: [] as string[],
      points: 1,
    },
  ]);
  const [createError, setCreateError] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editorTab, setEditorTab] = useState<"questions" | "settings">(
    "questions",
  );
  const [settingsMode, setSettingsMode] = useState<"quiz" | "advanced">("quiz");
  const [templateOpen, setTemplateOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [submissionsForm, setSubmissionsForm] = useState<ManagedForm | null>(
    null,
  );
  const [submissionQuestions, setSubmissionQuestions] = useState<string[]>([]);
  const [submissionSummaries, setSubmissionSummaries] = useState<
    Array<{
      questionId: string;
      label: string;
      kind: string;
      responseCount: number;
      totalSubmissions: number;
      series: Array<{ label: string; count: number; percentage: number }>;
      textResponses: string[];
      average: number | null;
    }>
  >([]);
  const [chartModes, setChartModes] = useState<Record<string, "pie" | "bar">>(
    {},
  );
  const [submissionView, setSubmissionView] = useState<"summary" | "manage">(
    "summary",
  );
  const [submissionRecords, setSubmissionRecords] = useState<
    Array<{
      name: string;
      score: number | null;
      submittedAt: string;
      answers: unknown[];
    }>
  >([]);
  const [submissionQuery, setSubmissionQuery] = useState("");
  const [selectedSubmission, setSelectedSubmission] = useState<{
    name: string;
    score: number | null;
    submittedAt: string;
    answers: unknown[];
  } | null>(null);
  const [reviewSubmission, setReviewSubmission] = useState<{
    name: string;
    score: number | null;
    submittedAt: string;
    answers: unknown[];
  } | null>(null);
  const [selectedReport, setSelectedReport] = useState<{
    name: string;
    membership: string;
    id: number;
  } | null>(null);
  useEffect(() => {
    if (!submissionsForm) return;
    setSubmissionView("summary");
    setSubmissionQuery("");
    void onLoadSubmissionSummary(submissionsForm.id)
      .then((data) => setSubmissionRecords(data.records))
      .catch(() => undefined);
  }, [onLoadSubmissionSummary, submissionsForm]);
  const [advancedSettings, setAdvancedSettings] = useState({
    notifyAdmin: false,
    notifyUserReviewed: false,
    sendReceipt: false,
    allowEditing: false,
    allowExport: true,
    includeTimestamps: true,
    allowWithoutQuestions: false,
  });
  const [quizSettings, setQuizSettings] = useState({
    isQuiz: false,
    releaseGrade: "after_submission",
    showCorrectAnswers: true,
    acceptResponses: true,
    userCanViewResponses: true,
    limitOneResponse: true,
    requireLogin: true,
    maximumResponses: 200,
    opensAt: "",
    closesAt: "",
    thankYouMessage: "Thank you. Your response has been recorded.",
    submitButtonLabel: "Submit",
    closedFormMessage: "This form is no longer accepting responses.",
    continueTo: "",
    showProgressBar: false,
    shuffleQuestions: false,
    showQuestionNumbers: true,
    defaultPoints: 1,
    requiredByDefault: true,
    publishByDefault: false,
    allowPartialPoints: true,
  });
  const [managedForms, setManagedForms] = useState<ManagedForm[]>([]);
  const [managedCounts, setManagedCounts] = useState({
    active: 0,
    archived: 0,
  });
  const [selectedManaged, setSelectedManaged] = useState<ManagedForm | null>(
    null,
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [previewForm, setPreviewForm] =
    useState<MobileFormDetailPayload | null>(null);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">(
    "desktop",
  );
  const [query, setQuery] = useState("");
  const [reportQuery, setReportQuery] = useState("");
  const [reportFilter, setReportFilter] = useState<
    "user" | "date" | "form" | "status" | "membership"
  >("user");
  const visibleForms = forms.filter((form) =>
    form.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [openedForm, setOpenedForm] = useState<MobileFormDetailPayload | null>(
    null,
  );
  const [openedSubmission, setOpenedSubmission] =
    useState<MobileSubmissionDetailPayload | null>(null);

  async function openForm(formId: number) {
    setDetailError("");
    setDetailLoading(true);
    setOpenedSubmission(null);
    try {
      const payload = await onLoadFormDetail(formId);
      setOpenedForm(payload);
    } catch (reason) {
      setDetailError(
        reason instanceof Error ? reason.message : "Unable to load this form.",
      );
    } finally {
      setDetailLoading(false);
    }
  }

  async function openSubmission(submissionId: number) {
    setDetailError("");
    setDetailLoading(true);
    setOpenedForm(null);
    try {
      const payload = await onLoadSubmissionDetail(submissionId);
      setOpenedSubmission(payload);
    } catch (reason) {
      setDetailError(
        reason instanceof Error
          ? reason.message
          : "Unable to load this result.",
      );
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleSubmit(formId: number, formData: FormData) {
    const result = await onSubmitForm(formId, formData);
    if (result.ok) {
      await onSubmittedRefresh();
    }
    return result;
  }

  async function createForm() {
    setCreateError("");
    try {
      if (editingId)
        await onUpdateForm({
          id: editingId,
          title: newTitle,
          description: newDescription,
          questions: newQuestions,
        });
      else
        await onCreateForm({
          title: newTitle,
          description: newDescription,
          questions: newQuestions,
        });
      setCreating(false);
      setEditingId(null);
      await onSubmittedRefresh();
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : "Unable to save form.",
      );
    }
  }
  async function editManagedForm(formId: number) {
    try {
      const detail = await onLoadFormDetail(formId, true);
      setEditingId(formId);
      setNewTitle(intercessionRichTextToPlainText(detail.form.title));
      setNewDescription(
        detail.form.description
          ? intercessionRichTextToPlainText(detail.form.description)
          : "",
      );
      setNewQuestions(
        detail.questions.map((question) => ({
          id: question.id,
          type: question.type,
          label: intercessionRichTextToPlainText(question.label),
          description: intercessionRichTextToPlainText(question.description),
          required: question.required,
          options: question.options.map((option) =>
            intercessionRichTextToPlainText(option),
          ),
          correctAnswer: question.correctAnswer
            ? intercessionRichTextToPlainText(question.correctAnswer)
            : "",
          correctAnswers: (Array.isArray(question.correctAnswers)
            ? question.correctAnswers
            : typeof question.correctAnswer === "string" &&
                question.correctAnswer
              ? [question.correctAnswer]
              : []
          ).map((answer) => intercessionRichTextToPlainText(answer)),
          points: question.points ?? 1,
        })),
      );
      setSelectedManaged(null);
      setCreating(true);
    } catch (error) {
      setDetailError(
        error instanceof Error
          ? error.message
          : "Unable to load form for editing.",
      );
    }
  }
  async function openManage() {
    setSection("manage");
    try {
      const data = await onLoadManagedForms();
      setManagedForms(data.forms);
      setManagedCounts(data.counts);
    } catch (error) {
      setDetailError(
        error instanceof Error
          ? error.message
          : "Unable to load managed forms.",
      );
    }
  }
  async function copyFormLink(formId: number) {
    const link = `${window.location.origin}/admin/forms/${formId}/take`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setDetailError(
        "Unable to copy the link. Please copy it from the browser address bar.",
      );
    }
  }
  async function previewManagedForm(formId: number) {
    try {
      setPreviewForm(await onLoadFormDetail(formId));
      setSelectedManaged(null);
    } catch (error) {
      setDetailError(
        error instanceof Error ? error.message : "Unable to load preview.",
      );
    }
  }

  function renderSubmissionsView() {
    if (!submissionsForm) return null;
    const records = submissionRecords.filter((record) =>
      record.name.toLowerCase().includes(submissionQuery.toLowerCase()),
    );
    const scoredRecords = submissionRecords
      .map((record) => record.score)
      .filter(
        (score): score is number =>
          typeof score === "number" && Number.isFinite(score),
      );
    const rawAverage = scoredRecords.length
      ? scoredRecords.reduce((sum, score) => sum + score, 0) /
        scoredRecords.length
      : null;
    const averageScore =
      rawAverage === null
        ? "—"
        : (rawAverage <= 1
            ? rawAverage * 100
            : rawAverage <= 10
              ? rawAverage * 10
              : rawAverage
          ).toFixed(1);
    if (submissionView === "manage")
      return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-100">
          <div className="mx-auto min-h-full max-w-md bg-white">
            <div className="border-b border-slate-200 p-4">
              <button
                onClick={() => setSubmissionView("summary")}
                className="text-xs font-semibold text-slate-700"
              >
                ← Back
              </button>
              <h2 className="mt-5 text-sm font-bold">
                {submissionsForm.title}
              </h2>
            </div>
            <div className="flex border-b border-slate-200 px-4">
              <button
                onClick={() => setSubmissionView("summary")}
                className="px-3 py-3 text-xs text-slate-500"
              >
                ▥ Summary
              </button>
              <button className="border-b-2 border-blue-600 px-3 py-3 text-xs font-bold text-blue-700">
                ▤ Manage
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 border-b border-slate-200 bg-slate-50 p-3">
              <div className="rounded-lg bg-blue-50 p-3 text-[10px]">
                Total Submissions{" "}
                <b className="float-right text-sm text-blue-700">
                  {submissionsForm.submissions}
                </b>
              </div>
              <div className="rounded-lg bg-emerald-50 p-3 text-[10px]">
                Average Score{" "}
                <b className="float-right text-sm text-emerald-700">
                  {averageScore}%
                </b>
              </div>
            </div>
            <div className="border-b border-slate-200 bg-slate-50 p-3">
              <p className="text-[10px] font-semibold">Filter by</p>
              <div className="mt-2 grid grid-cols-[1fr_68px_68px] gap-2">
                <select className="rounded-lg border border-slate-200 p-2 text-xs">
                  <option>Name</option>
                  <option>Date</option>
                  <option>Score</option>
                </select>
                <button
                  onClick={() => setSubmissionQuery("")}
                  className="rounded-lg border border-slate-200 text-xs"
                >
                  ↻ Reset
                </button>
                <button className="rounded-lg border border-emerald-200 text-xs text-emerald-700">
                  ▧ Excel
                </button>
              </div>
              <p className="mt-3 text-[10px] font-semibold">Name</p>
              <input
                value={submissionQuery}
                onChange={(event) => setSubmissionQuery(event.target.value)}
                placeholder="Search respondent name"
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
              />
              <p className="mt-2 text-[10px] text-slate-500">
                Showing {records.length} of {submissionRecords.length}{" "}
                submissions
              </p>
            </div>
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 p-3 text-[10px] text-slate-500">
              <span>
                Sort by{" "}
                <select className="ml-2 rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-700">
                  <option>Date</option>
                  <option>Name</option>
                  <option>Score</option>
                </select>
              </span>
              <button className="rounded-lg border border-slate-200 bg-white p-2">
                ↓
              </button>
              <b>Select</b>
            </div>
            <div className="space-y-2 p-3">
              {records.map((record, index) => (
                <article
                  key={`${record.name}-${index}`}
                  onClick={() => setSelectedSubmission(record)}
                  className="rounded-xl border border-slate-200 p-3 shadow-sm"
                >
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{record.name}</span>
                    <span className="text-slate-400">›</span>
                  </div>
                  <div className="mt-3 flex justify-between text-[10px] text-slate-500">
                    <span>
                      Marks{" "}
                      <b className="text-slate-700">
                        {formatSubmissionScore(record.score)} / 10
                      </b>
                    </span>
                    <span>
                      ▦ {new Date(record.submittedAt).toLocaleString()}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      );
    return null;
  }

  function updateQuestion(
    index: number,
    update: (
      question: (typeof newQuestions)[number],
    ) => (typeof newQuestions)[number],
  ) {
    setNewQuestions((current) =>
      current.map((question, questionIndex) =>
        questionIndex === index ? update(question) : question,
      ),
    );
  }

  function renderFormEditor() {
    if (editorTab === "settings")
      return (
        <div className="space-y-3">
          <button
            onClick={() => setEditorTab("questions")}
            className="text-xs font-semibold text-blue-700"
          >
            ← Questions
          </button>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => setSettingsMode("quiz")}
              className={`rounded-lg py-2 text-xs font-bold ${settingsMode === "quiz" ? "bg-blue-600 text-white" : "text-slate-700"}`}
            >
              Quiz
            </button>
            <button
              onClick={() => setSettingsMode("advanced")}
              className={`rounded-lg py-2 text-xs font-bold ${settingsMode === "advanced" ? "bg-blue-600 text-white" : "text-slate-700"}`}
            >
              Advanced
            </button>
          </div>
          {settingsMode === "advanced" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
              {(
                [
                  [
                    "Notify admin on submission",
                    "Send notification when someone submits",
                    "notifyAdmin",
                  ],
                  [
                    "Notify user when reviewed",
                    "Notify when score is released",
                    "notifyUserReviewed",
                  ],
                  [
                    "Send response receipt",
                    "Send members or guests with an email address a submission receipt",
                    "sendReceipt",
                  ],
                  [
                    "Allow response editing",
                    "Give respondents a secure, time-limited edit link after submission",
                    "allowEditing",
                  ],
                  [
                    "Allow response export",
                    "Admin can download CSV or Excel workbooks",
                    "allowExport",
                  ],
                  [
                    "Include timestamps in export",
                    "Show submission times in downloaded files",
                    "includeTimestamps",
                  ],
                  [
                    "Allow submission without questions",
                    "Let this form record the respondent and submission time without requiring an answer",
                    "allowWithoutQuestions",
                  ],
                ] as const
              ).map(([label, hint, key]) => (
                <label
                  key={key}
                  className="flex items-start justify-between gap-3 border-b border-slate-100 py-4"
                >
                  <span>
                    <b className="block text-xs text-slate-900">{label}</b>
                    <small className="block max-w-[250px] text-[10px] text-slate-500">
                      {hint}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    checked={advancedSettings[key]}
                    onChange={(event) =>
                      setAdvancedSettings((current) => ({
                        ...current,
                        [key]: event.target.checked,
                      }))
                    }
                    className="mt-1 size-4 accent-blue-600"
                  />
                </label>
              ))}
            </section>
          ) : null}
          <section
            className={`rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm ${settingsMode === "advanced" ? "hidden" : ""}`}
          >
            {(
              [
                [
                  "Make this a quiz",
                  "Assign point values, set correct answers",
                  "isQuiz",
                ],
                [
                  "Show correct answers",
                  "Show correct answers to respondents when their quiz result is released",
                  "showCorrectAnswers",
                ],
                [
                  "Accept responses",
                  "Temporarily open or close this form without archiving it",
                  "acceptResponses",
                ],
                [
                  "User can view their responses",
                  "Allow users to see their submitted answers",
                  "userCanViewResponses",
                ],
                [
                  "Limit to 1 response",
                  "Prevent users from submitting more than once",
                  "limitOneResponse",
                ],
                [
                  "Require login to submit",
                  "Only authenticated users can submit responses",
                  "requireLogin",
                ],
                [
                  "Show progress bar",
                  "Display progress during form filling",
                  "showProgressBar",
                ],
                [
                  "Shuffle question order",
                  "Randomize question order for each user",
                  "shuffleQuestions",
                ],
                [
                  "Show question numbers",
                  "Display numbering on questions",
                  "showQuestionNumbers",
                ],
              ] as const
            ).map(([label, hint, key]) => (
              <div key={key}>
                {key === "acceptResponses" ? (
                  <p className="border-b border-slate-100 pt-4 pb-2 text-xs font-bold">
                    Responses
                  </p>
                ) : null}
                {key === "showProgressBar" ? (
                  <p className="border-b border-slate-100 pt-4 pb-2 text-xs font-bold">
                    Presentation
                  </p>
                ) : null}
                <label className="flex items-start justify-between gap-3 border-b border-slate-100 py-3">
                  <span>
                    <b className="block text-xs text-slate-900">{label}</b>
                    <small className="block text-[10px] text-slate-500">
                      {hint}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(quizSettings[key])}
                    onChange={(event) =>
                      setQuizSettings((current) => ({
                        ...current,
                        [key]: event.target.checked,
                      }))
                    }
                    className="mt-1 size-4 accent-blue-600"
                  />
                </label>
              </div>
            ))}
            <div className="border-b border-slate-100 py-3">
              <p className="text-xs font-semibold">Release grade</p>
              {[
                ["after_submission", "Immediately after submission"],
                ["manual_review", "Later, after manual review"],
                ["never", "Never show score"],
              ].map(([value, label]) => (
                <label
                  key={value}
                  className="mt-2 flex items-center gap-2 text-xs"
                >
                  <input
                    type="radio"
                    name="release-grade"
                    checked={quizSettings.releaseGrade === value}
                    onChange={() =>
                      setQuizSettings((current) => ({
                        ...current,
                        releaseGrade: value,
                      }))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
            <label className="block border-b border-slate-100 py-3 text-xs">
              Maximum responses
              <input
                type="number"
                min="0"
                value={quizSettings.maximumResponses}
                onChange={(event) =>
                  setQuizSettings((current) => ({
                    ...current,
                    maximumResponses: Number(event.target.value) || 0,
                  }))
                }
                className="mt-2 w-full rounded-lg border border-slate-200 p-2"
              />
              <small className="text-[10px] text-slate-500">
                Use 0 for no response limit.
              </small>
            </label>
            <div className="grid gap-3 border-b border-slate-100 py-3">
              <label className="text-xs">
                Opens at
                <input
                  type="datetime-local"
                  value={quizSettings.opensAt}
                  onChange={(event) =>
                    setQuizSettings((current) => ({
                      ...current,
                      opensAt: event.target.value,
                    }))
                  }
                  className="mt-2 w-full rounded-lg border border-slate-200 p-2"
                />
              </label>
              <label className="text-xs">
                Closes at
                <input
                  type="datetime-local"
                  value={quizSettings.closesAt}
                  onChange={(event) =>
                    setQuizSettings((current) => ({
                      ...current,
                      closesAt: event.target.value,
                    }))
                  }
                  className="mt-2 w-full rounded-lg border border-slate-200 p-2"
                />
              </label>
            </div>
            {[
              ["Thank-you message", "thankYouMessage"],
              ["Submit button label", "submitButtonLabel"],
              ["Closed-form message", "closedFormMessage"],
              ["Continue to (optional)", "continueTo"],
            ].map(([label, key]) => (
              <label
                key={key}
                className="block border-b border-slate-100 py-3 text-xs"
              >
                {label}
                {key.includes("Message") ? (
                  <textarea
                    value={String(
                      quizSettings[key as keyof typeof quizSettings],
                    )}
                    onChange={(event) =>
                      setQuizSettings((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                    className="mt-2 w-full rounded-lg border border-slate-200 p-2"
                  />
                ) : (
                  <input
                    value={String(
                      quizSettings[key as keyof typeof quizSettings],
                    )}
                    onChange={(event) =>
                      setQuizSettings((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                    className="mt-2 w-full rounded-lg border border-slate-200 p-2"
                  />
                )}
              </label>
            ))}
            <p className="border-b border-slate-100 pt-4 pb-2 text-xs font-bold">
              Defaults
            </p>
            <label className="block border-b border-slate-100 py-3 text-xs">
              Default points
              <input
                type="number"
                min="0"
                value={quizSettings.defaultPoints}
                onChange={(event) =>
                  setQuizSettings((current) => ({
                    ...current,
                    defaultPoints: Number(event.target.value) || 0,
                  }))
                }
                className="mt-2 w-20 rounded-lg border border-slate-200 p-2"
              />
            </label>
            {(
              [
                [
                  "Make questions required by default",
                  "Users must answer all questions",
                  "requiredByDefault",
                ],
                [
                  "Publish form by default",
                  "Form will be visible immediately",
                  "publishByDefault",
                ],
                [
                  "Allow partial points for checkboxes",
                  "Award partial credit for correct selections",
                  "allowPartialPoints",
                ],
              ] as const
            ).map(([label, hint, key]) => (
              <label
                key={key}
                className="flex items-start justify-between gap-3 border-b border-slate-100 py-3"
              >
                <span>
                  <b className="block text-xs">{label}</b>
                  <small className="text-[10px] text-slate-500">{hint}</small>
                </span>
                <input
                  type="checkbox"
                  checked={quizSettings[key]}
                  onChange={(event) =>
                    setQuizSettings((current) => ({
                      ...current,
                      [key]: event.target.checked,
                    }))
                  }
                  className="mt-1 size-4 accent-blue-600"
                />
              </label>
            ))}
          </section>
        </div>
      );
    return (
      <div className="space-y-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
          <div className="grid grid-cols-6 gap-1.5">
            {[Undo2, Redo2, Layers3, BookOpen, FilePlus2, Presentation].map(
              (Icon, iconIndex) => (
                <button
                  key={iconIndex}
                  type="button"
                  onClick={() => {
                    if (iconIndex === 2) setTemplateOpen(true);
                    if (iconIndex === 3) setLibraryOpen(true);
                  }}
                  className="grid h-9 place-items-center rounded-lg border border-blue-100 text-blue-600"
                  aria-label={
                    [
                      "Undo",
                      "Redo",
                      "Start from a template",
                      "Question library",
                      "Add question",
                      "Preview",
                    ][iconIndex]
                  }
                >
                  <Icon className="size-4" />
                </button>
              ),
            )}
          </div>
          <div className="mt-1.5 grid grid-cols-[1fr_88px] gap-2">
            <button
              onClick={() => void createForm()}
              className="rounded-lg bg-blue-600 py-2.5 text-sm font-bold text-white"
            >
              ✓ {editingId ? "Save form" : "Create form"}
            </button>
            <div className="grid place-items-center rounded-lg border border-emerald-200 bg-emerald-50 text-[10px] font-bold text-emerald-700">
              {newQuestions.reduce(
                (total, question) => total + (question.points ?? 1),
                0,
              )}{" "}
              Points
            </div>
          </div>
          <div className="mt-2 flex border-t border-slate-100 pt-2 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setEditorTab("questions")}
              className="border-b-2 border-blue-600 px-2 pb-2 text-blue-700"
            >
              ☷ Questions
            </button>
            <button
              type="button"
              onClick={() => setEditorTab("settings")}
              className="px-3 pb-2 text-slate-500"
            >
              ⚙ Settings
            </button>
          </div>
        </div>
        <button
          onClick={() => {
            setCreating(false);
            setEditingId(null);
          }}
          className="text-xs font-semibold text-blue-700"
        >
          ← Back to forms
        </button>
        {createError ? (
          <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">
            {createError}
          </p>
        ) : null}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="w-full border-b border-blue-200 p-1 text-xl font-bold text-slate-700 outline-none"
          />
          <input
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Add a description (optional)"
            className="mt-3 w-full p-1 text-sm text-slate-500 outline-none"
          />
        </div>
        {newQuestions.map((question, index) => (
          <div
            key={question.id}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <input
              value={question.label}
              onChange={(e) =>
                updateQuestion(index, (item) => ({
                  ...item,
                  label: e.target.value,
                }))
              }
              className="w-full border-b border-slate-200 p-2 text-sm font-semibold"
              placeholder="Untitled question"
            />
            <textarea
              value={question.description}
              onChange={(e) =>
                updateQuestion(index, (item) => ({
                  ...item,
                  description: e.target.value,
                }))
              }
              placeholder="Description (optional)"
              className="mt-2 w-full border-b border-slate-100 p-2 text-xs"
            />
            <select
              value={question.type}
              onChange={(e) =>
                updateQuestion(index, (item) => ({
                  ...item,
                  type: e.target.value,
                }))
              }
              className="mt-3 w-full rounded-lg border border-slate-200 p-2 text-sm"
            >
              <option value="multiple_choice">Multiple choice</option>
              <option value="short_answer">Short answer</option>
              <option value="paragraph">Paragraph</option>
              <option value="checkboxes">Checkboxes</option>
            </select>
            {question.type === "paragraph" ? (
              <>
                <div className="mt-3 rounded-lg bg-slate-50 p-3 font-serif text-sm leading-6 text-slate-900">
                  <IntercessionRichText value={question.label} />
                </div>
                {question.description ? (
                  <div className="mt-2 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                    <IntercessionRichText value={question.description} />
                  </div>
                ) : null}
                <input
                  value={question.correctAnswer ?? ""}
                  onChange={(e) =>
                    updateQuestion(index, (item) => ({
                      ...item,
                      correctAnswer: e.target.value,
                    }))
                  }
                  placeholder="Correct answer (optional)"
                  className="mt-3 w-full rounded-lg border border-slate-200 p-2 text-sm"
                />
              </>
            ) : null}
            {question.type === "multiple_choice" ||
            question.type === "checkboxes" ? (
              <div className="mt-3 space-y-2">
                {question.options.map((option, optionIndex) => (
                  <div
                    key={`${question.id}-${optionIndex}`}
                    className="border-b border-slate-200 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        value={option}
                        onChange={(event) =>
                          updateQuestion(index, (item) => {
                            const options = item.options.map(
                              (value, currentIndex) =>
                                currentIndex === optionIndex
                                  ? event.target.value
                                  : value,
                            );
                            const correctAnswers = (
                              item.correctAnswers ?? []
                            ).map((value) =>
                              value === option ? event.target.value : value,
                            );
                            return { ...item, options, correctAnswers };
                          })
                        }
                        className="min-w-0 flex-1 border-0 p-1 text-sm outline-none"
                      />
                      <button
                        type="button"
                        disabled={optionIndex === 0}
                        onClick={() =>
                          updateQuestion(index, (item) => {
                            if (optionIndex === 0) return item;
                            const options = [...item.options];
                            [options[optionIndex - 1], options[optionIndex]] = [
                              options[optionIndex],
                              options[optionIndex - 1],
                            ];
                            return { ...item, options };
                          })
                        }
                        className="text-blue-700 disabled:text-slate-300"
                        aria-label="Move option up"
                      >
                        <ChevronUp className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={optionIndex === question.options.length - 1}
                        onClick={() =>
                          updateQuestion(index, (item) => {
                            if (optionIndex >= item.options.length - 1)
                              return item;
                            const options = [...item.options];
                            [options[optionIndex], options[optionIndex + 1]] = [
                              options[optionIndex + 1],
                              options[optionIndex],
                            ];
                            return { ...item, options };
                          })
                        }
                        className="text-blue-700 disabled:text-slate-300"
                        aria-label="Move option down"
                      >
                        <ChevronDown className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion(index, (item) => {
                            if (item.options.length <= 1) return item;
                            const options = item.options.filter(
                              (_, currentIndex) => currentIndex !== optionIndex,
                            );
                            return {
                              ...item,
                              options,
                              correctAnswers: (
                                item.correctAnswers ?? []
                              ).filter((value) => value !== option),
                            };
                          })
                        }
                        className="text-rose-600"
                        aria-label="Remove option"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <label className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                      <input
                        type={
                          question.type === "multiple_choice"
                            ? "radio"
                            : "checkbox"
                        }
                        name={`correct-${question.id}`}
                        checked={
                          question.correctAnswers?.includes(option) ?? false
                        }
                        onChange={(event) =>
                          updateQuestion(index, (item) => ({
                            ...item,
                            correctAnswers: event.target.checked
                              ? [...(item.correctAnswers ?? []), option]
                              : (item.correctAnswers ?? []).filter(
                                  (value) => value !== option,
                                ),
                          }))
                        }
                        aria-label={`Mark ${option} correct`}
                      />{" "}
                      <span>Correct</span>
                    </label>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    updateQuestion(index, (item) => ({
                      ...item,
                      options: [
                        ...item.options,
                        `Option ${item.options.length + 1}`,
                      ],
                    }))
                  }
                  className="text-xs font-semibold text-blue-700"
                >
                  Add option
                </button>
              </div>
            ) : null}
            <label className="mt-3 flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={question.required}
                onChange={(e) =>
                  updateQuestion(index, (item) => ({
                    ...item,
                    required: e.target.checked,
                  }))
                }
              />{" "}
              Required <span className="ml-2">Points</span>
              <input
                type="number"
                min="0"
                value={question.points ?? 1}
                onChange={(e) =>
                  updateQuestion(index, (item) => ({
                    ...item,
                    points: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-14 rounded border border-slate-200 p-1 text-center"
              />
            </label>
          </div>
        ))}
        <button
          onClick={() =>
            setNewQuestions((current) => [
              ...current,
              {
                id: `question-${current.length + 1}`,
                type: "multiple_choice",
                label: "Untitled question",
                description: "",
                required: false,
                options: ["Option 1"],
                correctAnswer: "",
                correctAnswers: [],
                points: 1,
              },
            ])
          }
          className="w-full rounded-xl border border-blue-200 bg-white py-2 text-sm font-semibold text-blue-700"
        >
          ＋ Add question
        </button>
        {templateOpen ? (
          <div
            className="fixed inset-0 z-50 bg-black/30 p-3"
            onClick={() => setTemplateOpen(false)}
          >
            <div
              className="mx-auto max-w-md rounded-2xl bg-white p-4 shadow-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="font-bold">Start from a template</h3>
                <button
                  onClick={() => setTemplateOpen(false)}
                  className="text-xl text-slate-400"
                >
                  ×
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {[
                  [
                    "Attendance",
                    "A one-click meeting or event attendance form.",
                  ],
                  [
                    "Registration",
                    "Contact details and attendance confirmation.",
                  ],
                  ["Event feedback", "Rating and open feedback of activity."],
                  [
                    "Simple survey",
                    "A balanced starting point for collecting opinions.",
                  ],
                  ["Quiz", "A scored questions."],
                  [
                    "Annual commitment",
                    "Prefilled member details and required annual membership acceptance.",
                  ],
                ].map(([name, description]) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      setNewTitle(name);
                      setNewDescription(description);
                      setNewQuestions([
                        {
                          id: "question-1",
                          type:
                            name === "Quiz" ? "multiple_choice" : "paragraph",
                          label: name === "Quiz" ? "Question 1" : description,
                          description: "",
                          required: name !== "Event feedback",
                          options:
                            name === "Quiz" ? ["Option 1", "Option 2"] : [],
                          correctAnswer: "",
                          correctAnswers: [],
                          points: name === "Quiz" ? 1 : 0,
                        },
                      ]);
                      setTemplateOpen(false);
                    }}
                    className="block w-full rounded-xl border border-slate-200 p-3 text-left"
                  >
                    <b className="block text-xs">{name}</b>
                    <span className="mt-1 block text-xs text-slate-500">
                      {description}
                    </span>
                    <span className="mt-2 block text-[11px] font-semibold text-blue-700">
                      Use template
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
        {libraryOpen ? (
          <div
            className="fixed inset-0 z-50 bg-black/30 p-3"
            onClick={() => setLibraryOpen(false)}
          >
            <div
              className="mx-auto max-w-md rounded-2xl bg-white p-4 shadow-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="font-bold">Question library</h3>
                <button
                  onClick={() => setLibraryOpen(false)}
                  className="text-xl text-slate-400"
                >
                  ×
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {newQuestions.map((question, questionIndex) => (
                  <div
                    key={question.id}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">
                        {questionIndex + 1}.{" "}
                        {intercessionRichTextToPlainText(question.label) ||
                          "Untitled question"}
                      </p>
                      <span className="text-[10px] text-slate-500">
                        {question.type === "multiple_choice"
                          ? "Multiple choice"
                          : question.type}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNewQuestions((current) => [
                          ...current,
                          { ...question, id: `question-${Date.now()}` },
                        ]);
                        setLibraryOpen(false);
                      }}
                      className="rounded-lg bg-blue-600 px-3 py-2 text-[11px] font-bold text-white"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setNewQuestions((current) =>
                          current.filter((_, index) => index !== questionIndex),
                        )
                      }
                      className="rounded-lg border border-rose-200 px-2 py-2 text-rose-600"
                      aria-label="Delete library question"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  if (detailLoading) {
    return (
      <div className="grid place-items-center py-14 text-slate-500">
        <LoaderCircle className="size-6 animate-spin text-blue-600" />
        <p className="mt-2 text-xs">Loading full details…</p>
      </div>
    );
  }

  if (openedForm) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setOpenedForm(null)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700"
        >
          <ArrowLeft className="size-4" />
          Back to Available Forms
        </button>

        {openedForm.commitment_ineligible ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center text-sm text-amber-900">
            This commitment is not available for your membership type.
          </div>
        ) : openedForm.availability ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center text-sm text-amber-900">
            {openedForm.availability}
          </div>
        ) : (
          <IntercessionTakeForm
            form={openedForm.form}
            questions={openedForm.questions}
            settings={openedForm.settings}
            alreadySubmitted={openedForm.already_submitted}
            memberProfile={openedForm.member_profile ?? undefined}
            embedded
            onSubmitForm={handleSubmit}
            onContinue={() => setOpenedForm(null)}
            onViewResult={
              openedForm.submission_id
                ? () => {
                    const submissionId = openedForm.submission_id!;
                    setOpenedForm(null);
                    setSection("results");
                    void openSubmission(submissionId);
                  }
                : () => {
                    setOpenedForm(null);
                    setSection("results");
                  }
            }
          />
        )}
      </div>
    );
  }

  if (openedSubmission) {
    if (openedSubmission.kind === "commitment") {
      return (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setOpenedSubmission(null)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700"
          >
            <ArrowLeft className="size-4" />
            Back to My Results
          </button>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
              Accepted · {openedSubmission.year}
            </span>
            <h2 className="mt-3 text-lg font-bold text-slate-900">
              <IntercessionRichText value={openedSubmission.form_title} />
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {openedSubmission.member_name} · {openedSubmission.accepted_at}
            </p>
            {openedSubmission.form_description ? (
              <p className="mt-2 text-sm text-slate-600">
                <IntercessionRichText
                  value={openedSubmission.form_description}
                />
              </p>
            ) : null}
          </section>

          {!openedSubmission.allow_view_response ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center">
              <Lock className="mx-auto mb-2 size-7 text-amber-600" />
              <p className="text-sm font-semibold text-amber-900">
                Response review is unavailable
              </p>
              <p className="mt-1 text-xs text-amber-700">
                The form owner has disabled viewing submitted answers.
              </p>
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">
                  Information confirmed for {openedSubmission.year}
                </h3>
                <dl className="mt-3 grid gap-3">
                  {openedSubmission.profile.map((field) => (
                    <div
                      key={field.key}
                      className="border-b border-slate-100 pb-2 last:border-0 last:pb-0"
                    >
                      <dt className="text-[11px] font-semibold text-slate-500">
                        {field.label}
                      </dt>
                      <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-900">
                        {field.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              {openedSubmission.questions.length ? (
                <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-900">
                    Submitted answers
                  </h3>
                  {openedSubmission.questions.map((question) => (
                    <article
                      key={question.id}
                      className="space-y-2 border-b border-slate-100 pb-3 last:border-0 last:pb-0"
                    >
                      <h4 className="text-sm font-semibold text-slate-900">
                        <IntercessionRichText value={question.label} />
                      </h4>
                      <IntercessionQuestionImages images={question.images} />
                      {question.answer_is_file ? (
                        <a
                          href={question.answer}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-sm font-semibold text-blue-700 underline underline-offset-2"
                        >
                          View submitted file
                        </a>
                      ) : (
                        <p className="whitespace-pre-wrap break-words text-sm text-slate-600">
                          {question.answer}
                        </p>
                      )}
                    </article>
                  ))}
                </section>
              ) : null}

              {openedSubmission.profile_changes.length ? (
                <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-900">
                    Profile changes
                  </h3>
                  {openedSubmission.profile_changes.map((change) => (
                    <div
                      key={change.key}
                      className="rounded-xl bg-slate-50 p-3"
                    >
                      <h4 className="text-xs font-semibold text-slate-900">
                        {change.label}
                      </h4>
                      <p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-600">
                        {change.before} → {change.after}
                      </p>
                    </div>
                  ))}
                </section>
              ) : null}
            </>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setOpenedSubmission(null)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700"
        >
          <ArrowLeft className="size-4" />
          Back to My Results
        </button>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-sky-100 bg-gradient-to-br from-white via-sky-50 to-cyan-50/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                Your submission
              </p>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                <CheckCircle2 className="size-3.5" />
                {openedSubmission.status_label}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-bold text-slate-900">
              <IntercessionRichText value={openedSubmission.form_title} />
            </h2>
            {openedSubmission.form_description ? (
              <p className="mt-1 text-xs leading-5 text-slate-600">
                <IntercessionRichText
                  value={openedSubmission.form_description}
                />
              </p>
            ) : null}
            <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <CalendarDays className="size-3.5" />
              Submitted {openedSubmission.submitted_at}
            </p>
          </div>

          {openedSubmission.is_quiz && !openedSubmission.can_view_score ? (
            <div className="border-b border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              {openedSubmission.result_state === "awaiting_review"
                ? "Your submission is awaiting review."
                : openedSubmission.result_state === "pending_release"
                  ? "Your result has been reviewed and is waiting to be released."
                  : "The score for this form is private."}
            </div>
          ) : null}

          <div className="space-y-3 bg-slate-50 p-4">
            {openedSubmission.allow_view_response ? (
              <>
                {openedSubmission.questions.map((question) => (
                  <article
                    key={question.index}
                    className="rounded-xl border border-slate-200 bg-white p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {question.display_number !== null ? (
                          <span className="mr-1.5 text-blue-600">
                            {question.display_number}.
                          </span>
                        ) : null}
                        <IntercessionRichText value={question.label} />
                      </h3>
                      {question.correct !== null ? (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            question.correct
                              ? "bg-green-100 text-green-700"
                              : question.earned_points &&
                                  question.earned_points > 0
                                ? "bg-blue-100 text-blue-700"
                                : "bg-red-100 text-red-700"
                          }`}
                        >
                          {question.earned_points !== null &&
                          question.points !== null
                            ? `${formatIntercessionMarks(question.earned_points)} / ${formatIntercessionMarks(question.points)}`
                            : "Scored"}
                        </span>
                      ) : null}
                    </div>
                    {question.description ? (
                      <p className="mt-1 text-xs text-slate-500">
                        <IntercessionRichText value={question.description} />
                      </p>
                    ) : null}
                    <IntercessionQuestionImages
                      images={question.images}
                      className="mt-3"
                    />
                    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Answer
                      </p>
                      {question.answer_is_file ? (
                        <a
                          href={question.answer}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-semibold text-blue-700 underline underline-offset-2"
                        >
                          Open uploaded file
                        </a>
                      ) : (
                        <p className="whitespace-pre-wrap break-words text-xs leading-5 text-slate-800">
                          {question.answer}
                        </p>
                      )}
                    </div>
                    {question.correct_response ? (
                      <div className="mt-2.5 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5">
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-green-700">
                          Correct response
                        </p>
                        <p className="whitespace-pre-wrap break-words text-xs leading-5 text-green-900">
                          {question.correct_response}
                        </p>
                      </div>
                    ) : null}
                    {question.partial_credit_deducted ? (
                      <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
                        Marking rule: If you choose one wrong answer, you lose
                        the credit for one correct answer.
                      </p>
                    ) : null}
                  </article>
                ))}
                {openedSubmission.comment ? (
                  <section className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Comment
                    </h3>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-xs text-slate-800">
                      {openedSubmission.comment}
                    </p>
                  </section>
                ) : null}
              </>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center">
                <Lock className="mx-auto mb-2 size-7 text-amber-600" />
                <h3 className="text-sm font-semibold text-amber-900">
                  Response review is unavailable
                </h3>
                <p className="mt-1 text-xs text-amber-700">
                  The form owner has disabled viewing submitted answers.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative z-[60]">{renderSubmissionsView()}</div>
      {selectedSubmission ? (
        <div
          className="fixed inset-0 z-[70] bg-black/30"
          onClick={() => setSelectedSubmission(null)}
        >
          <div
            className="absolute inset-x-0 bottom-0 mx-auto max-w-md rounded-t-2xl bg-white p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-slate-300" />
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold">Actions</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {selectedSubmission.name}
                </p>
              </div>
              <button
                onClick={() => setSelectedSubmission(null)}
                className="grid size-9 place-items-center rounded-full bg-slate-100 text-xl text-slate-500"
              >
                ×
              </button>
            </div>
            <button
              onClick={() => {
                setReviewSubmission(selectedSubmission);
                setSelectedSubmission(null);
              }}
              className="mt-3 w-full rounded-xl bg-slate-50 p-3 text-left text-xs font-semibold text-slate-700"
            >
              ♧ &nbsp; Review response
            </button>
          </div>
        </div>
      ) : null}
      {reviewSubmission ? (
        <div className="fixed inset-0 z-[80] overflow-y-auto bg-slate-100">
          <div className="mx-auto min-h-full max-w-md bg-white">
            <div className="flex items-start justify-between border-b p-4">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase text-rose-500">
                  Review submission
                </p>
                <h3 className="truncate text-sm font-bold">
                  {submissionsForm?.title}
                </h3>
                <p className="mt-2 text-xs text-slate-500">
                  {reviewSubmission.name} ·{" "}
                  {new Date(reviewSubmission.submittedAt).toLocaleString()}
                </p>
              </div>
              <span className="ml-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700">
                {formatSubmissionScore(reviewSubmission.score)} / 10
              </span>
              <button
                onClick={() => setReviewSubmission(null)}
                className="ml-2 text-xl text-slate-400"
              >
                ×
              </button>
            </div>
            <div className="space-y-3 p-3">
              {submissionQuestions.map((question, index) => (
                <article
                  key={`${question}-${index}`}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <p className="font-serif text-xs font-bold leading-5">
                    {index + 1}. <IntercessionRichText value={question} />
                  </p>
                  <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                    {formatSubmissionAnswer(reviewSubmission.answers[index])}
                  </p>
                </article>
              ))}
            </div>
            <div className="sticky bottom-0 border-t bg-white p-3">
              <button
                onClick={() => setReviewSubmission(null)}
                className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-bold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {creating ? renderFormEditor() : null}
      {!creating ? null : null}
      {!creating ? (
        <>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSection("available")}
              className={`rounded-lg px-1.5 py-1.5 text-[11px] font-bold transition ${
                section === "available"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600"
              }`}
            >
              Available
            </button>
            <button
              type="button"
              onClick={() => setSection("results")}
              className={`rounded-lg px-1.5 py-1.5 text-[11px] font-bold transition ${
                section === "results"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600"
              }`}
            >
              My Results
            </button>
            {canManageForms ? (
              <button
                type="button"
                onClick={() => void openManage()}
                className={`rounded-lg px-1.5 py-1.5 text-[11px] font-bold ${section === "manage" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}
              >
                Manage
              </button>
            ) : null}
            {canViewReports ? (
              <button
                type="button"
                onClick={() => setSection("reports")}
                className={`rounded-lg px-1.5 py-1.5 text-[11px] font-bold ${section === "reports" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}
              >
                Reports
              </button>
            ) : null}
          </div>

          {detailError ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {detailError}
            </p>
          ) : null}

          {section === "available" ? (
            <div className="grid gap-2.5">
              <MobileSearch
                label="Search forms"
                value={query}
                onChange={setQuery}
              />
              {query && !visibleForms.length ? (
                <p role="status">No matching forms.</p>
              ) : null}
              {visibleForms.map((form) => (
                <button
                  key={form.id}
                  type="button"
                  onClick={() => void openForm(form.id)}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-blue-300"
                >
                  <b className="min-w-0 flex-1 text-sm text-slate-900">
                    {form.title}
                  </b>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${formStatusBadge(form.status)}`}
                  >
                    {form.status_label}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-slate-400" />
                </button>
              ))}
              {!query && !forms.length ? (
                <p className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                  No available forms right now.
                </p>
              ) : null}
            </div>
          ) : section === "results" ? (
            <div className="grid gap-2.5">
              {results.map((result) => (
                <button
                  key={result.id}
                  type="button"
                  onClick={() => void openSubmission(result.id)}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-blue-300"
                >
                  <b className="min-w-0 flex-1 truncate text-sm text-slate-900">
                    {result.form_title}
                  </b>
                  <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    {result.status_label}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-slate-400" />
                </button>
              ))}
              {!results.length ? (
                <p className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                  No form results yet.
                </p>
              ) : null}
            </div>
          ) : section === "manage" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => setManageFilter("active")}
                  className={`min-h-[72px] rounded-xl px-3 py-2.5 text-left ${manageFilter === "active" ? "bg-blue-600 text-white shadow-sm" : "border border-slate-200 bg-white text-slate-700 shadow-sm"}`}
                >
                  <span className="block text-[10px] font-medium">Active</span>
                  <b className="mt-1 block text-xl leading-none">
                    {managedCounts.active}
                  </b>
                </button>
                <button
                  onClick={() => setManageFilter("archived")}
                  className={`min-h-[72px] rounded-xl px-3 py-2.5 text-left ${manageFilter === "archived" ? "bg-blue-600 text-white shadow-sm" : "border border-slate-200 bg-white text-slate-700 shadow-sm"}`}
                >
                  <span className="block text-[10px] font-medium">
                    Archived
                  </span>
                  <b className="mt-1 block text-xl leading-none">
                    {managedCounts.archived}
                  </b>
                </button>
                {canCreateForms ? (
                  <button
                    onClick={() => setCreating(true)}
                    className="min-h-[72px] rounded-xl bg-blue-600 px-2 py-2.5 text-center text-xs font-bold text-white shadow-sm"
                  >
                    ＋ Create form
                  </button>
                ) : null}
              </div>
              {canCreateForms ? (
                <button onClick={() => setCreating(true)} className="hidden">
                  ＋ Create Form
                </button>
              ) : null}
              <MobileSearch
                label="Search forms..."
                value={query}
                onChange={setQuery}
              />
              {managedForms
                .filter(
                  (form) =>
                    (manageFilter === "active"
                      ? form.isActive
                      : !form.isActive) &&
                    form.title.toLowerCase().includes(query.toLowerCase()),
                )
                .map((form) => (
                  <article
                    key={form.id}
                    onClick={() => setSelectedManaged(form)}
                    className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>Submissions {form.submissions}</span>
                      <span
                        className={`rounded-full px-2 py-1 ${form.isActive ? "bg-blue-100 text-blue-700" : "bg-slate-200 text-slate-600"}`}
                      >
                        {form.isActive ? "Active" : "Archived"}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-bold text-slate-900">
                      <IntercessionRichText value={form.title} />
                    </h3>
                    <div className="mt-1 line-clamp-2 text-xs text-slate-500">
                      {form.description ? (
                        <IntercessionRichText value={form.description} />
                      ) : (
                        "No description provided."
                      )}
                    </div>
                  </article>
                ))}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <label className="text-[10px] font-semibold text-slate-600">
                  Filter by
                </label>
                <div className="mt-2 flex gap-2">
                  <select
                    value={reportFilter}
                    onChange={(event) =>
                      setReportFilter(event.target.value as typeof reportFilter)
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs"
                  >
                    <option value="user">User name</option>
                    <option value="date">Date</option>
                    <option value="form">Form</option>
                    <option value="status">Status</option>
                    <option value="membership">Membership category</option>
                  </select>
                  <input
                    value={reportQuery}
                    onChange={(event) => setReportQuery(event.target.value)}
                    placeholder="Search..."
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                  <button
                    onClick={() => {
                      setReportQuery("");
                      setReportFilter("user");
                    }}
                    className="rounded-lg bg-slate-100 px-3 py-2 text-xs"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-blue-100 bg-blue-50 p-2.5">
                  <b className="text-lg text-blue-700">{results.length}</b>
                  <span className="ml-2 text-[10px] text-slate-500">All</span>
                </div>
                <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-2.5">
                  <b className="text-lg text-emerald-600">
                    {
                      results.filter(
                        (result) => result.result_status === "completed",
                      ).length
                    }
                  </b>
                  <span className="ml-2 text-[10px] text-slate-500">100%</span>
                </div>
                <div className="rounded-lg border border-amber-100 bg-amber-50 p-2.5">
                  <b className="text-lg text-amber-600">
                    {
                      results.filter(
                        (result) => result.result_status !== "completed",
                      ).length
                    }
                  </b>
                  <span className="ml-2 text-[10px] text-slate-500">
                    Partial
                  </span>
                </div>
                <div className="rounded-lg border border-rose-100 bg-rose-50 p-2.5">
                  <b className="text-lg text-rose-600">0</b>
                  <span className="ml-2 text-[10px] text-slate-500">0%</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button className="hidden">☷ Filter by⌄</button>
                <button className="hidden">↻ Reset</button>
                <button className="hidden">⇩ Export</button>
              </div>
              <div className="space-y-2">
                {(reports.length
                  ? Array.from(
                      new Map(
                        reports.map((report) => [report.user_name, report]),
                      ).values(),
                    ).map((report) => ({
                      id: report.id,
                      form_id: report.form_id,
                      form_title: report.user_name,
                      form_description: report.membership_category,
                      question_count: 0,
                      submitted_at: report.submitted_at,
                      score: report.score,
                      earned_points: report.score,
                      total_points: 100,
                      result_status: report.status,
                      status_label: report.status,
                    }))
                  : results
                )
                  .filter(
                    (result) =>
                      !reportQuery ||
                      result.form_title
                        .toLowerCase()
                        .includes(reportQuery.toLowerCase()) ||
                      result.status_label
                        .toLowerCase()
                        .includes(reportQuery.toLowerCase()),
                  )
                  .map((result) => {
                    const part = result.total_points
                      ? ((result.earned_points ?? 0) / result.total_points) *
                        100
                      : 0;
                    const points = result.total_points
                      ? ((result.earned_points ?? 0) / result.total_points) *
                        100
                      : 0;
                    return (
                      <article
                        key={result.id}
                        className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="text-sm font-bold">
                              {reports.find((report) => report.id === result.id)
                                ?.user_name ?? result.form_title}
                            </h3>
                            <p className="text-[10px] text-slate-500">
                              {result.form_description ||
                                reports.find(
                                  (report) => report.id === result.id,
                                )?.membership_category ||
                                "Permanent"}
                            </p>
                          </div>
                          <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] text-amber-700">
                            {result.status_label || "Partial"}
                          </span>
                        </div>
                        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-lg bg-blue-50 p-2">
                            <p className="text-[9px] text-blue-700">
                              SUBMITTED
                            </p>
                            <b className="text-xs text-blue-700">
                              {result.earned_points ?? 0}/
                              {result.total_points ?? result.question_count}
                            </b>
                          </div>
                          <div className="rounded-lg bg-slate-50 p-2">
                            <p className="text-[9px] text-slate-500">PART.</p>
                            <b className="text-xs">{part.toFixed(1)}%</b>
                          </div>
                          <div className="rounded-lg bg-purple-50 p-2">
                            <p className="text-[9px] text-purple-700">POINTS</p>
                            <b className="text-xs text-purple-700">
                              {points.toFixed(1)}%
                            </b>
                          </div>
                        </div>
                        <button
                          onClick={() =>
                            setSelectedReport({
                              name: result.form_title,
                              membership:
                                result.form_description || "Permanent",
                              id: result.id,
                            })
                          }
                          className="mt-2 w-full rounded-lg bg-blue-50 py-2 text-xs font-semibold text-blue-700"
                        >
                          ▧ View Details
                        </button>
                      </article>
                    );
                  })}
              </div>
              {!results.length ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                  No reports yet.
                </p>
              ) : null}
            </div>
          )}
          {selectedReport ? (
            <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-100">
              <div className="mx-auto min-h-full max-w-md bg-white">
                <div className="border-b border-slate-200 p-4">
                  <button
                    onClick={() => setSelectedReport(null)}
                    className="float-right text-xl text-slate-400"
                  >
                    ×
                  </button>
                  <p className="text-[10px] font-semibold uppercase text-blue-600">
                    User progress
                  </p>
                  <h2 className="mt-1 text-base font-bold">
                    {selectedReport.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selectedReport.membership}
                  </p>
                </div>
                <div className="space-y-2 bg-slate-50 p-4">
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                    <b className="text-lg text-blue-700">20</b>
                    <span className="ml-2 text-[10px] text-slate-500">
                      Submitted
                    </span>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                    <b className="text-lg text-emerald-600">41</b>
                    <span className="ml-2 text-[10px] text-slate-500">
                      Total Forms
                    </span>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <b className="text-lg text-amber-600">49</b>
                    <span className="ml-2 text-[10px] text-slate-500">
                      Participation
                    </span>
                  </div>
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                    <b className="text-lg text-rose-600">77</b>
                    <span className="ml-2 text-[10px] text-slate-500">
                      Points
                    </span>
                  </div>
                </div>
                <div className="space-y-2 p-4">
                  {(forms.length
                    ? forms
                    : reports
                        .filter(
                          (report) => report.user_name === selectedReport.name,
                        )
                        .map((report) => ({
                          id: report.form_id,
                          title: report.form_title,
                        }))
                  ).map((form) => {
                    const report = reports.find(
                      (item) =>
                        item.user_name === selectedReport.name &&
                        item.form_id === form.id,
                    );
                    const percentage =
                      report?.score == null
                        ? null
                        : report.score <= 1
                          ? report.score * 100
                          : report.score <= 10
                            ? report.score * 10
                            : report.score;
                    return (
                      <article
                        key={form.id}
                        className="rounded-lg border border-slate-200 p-3"
                      >
                        <p className="text-xs font-bold">{form.title}</p>
                        <p className="text-[10px] text-slate-400">
                          {report
                            ? `Submitted ${new Date(report.submitted_at).toLocaleDateString()}`
                            : "No submission"}
                        </p>
                        <span
                          className={`mt-2 inline-block rounded-full px-2 py-1 text-[10px] ${report ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}
                        >
                          {report
                            ? `Submitted · ${percentage?.toFixed(0)}%`
                            : "Not Started"}
                        </span>
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
          {selectedManaged ? (
            <div
              className="fixed inset-0 z-50 bg-black/30"
              onClick={() => setSelectedManaged(null)}
            >
              <div
                className="absolute inset-x-0 bottom-0 mx-auto max-w-md rounded-t-2xl bg-white p-4 shadow-2xl"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-slate-300" />
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-base font-bold">Actions</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedManaged.title}
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedManaged(null)}
                    className="grid size-9 place-items-center rounded-full bg-slate-100 text-xl text-slate-500"
                  >
                    ×
                  </button>
                </div>
                <div className="mt-4 grid gap-2">
                  <button
                    onClick={() => void copyFormLink(selectedManaged.id)}
                    className="rounded-xl bg-blue-50 p-3 text-left text-xs font-semibold text-blue-700"
                  >
                    🔗 &nbsp; {copiedLink ? "Link copied" : "Copy link"}
                  </button>
                  <button
                    onClick={() => void previewManagedForm(selectedManaged.id)}
                    className="rounded-xl bg-blue-50 p-3 text-left text-xs font-semibold text-blue-700"
                  >
                    ▣ &nbsp; Preview
                  </button>
                  <button
                    onClick={() => void editManagedForm(selectedManaged.id)}
                    className="rounded-xl bg-blue-50 p-3 text-left text-xs font-semibold text-blue-700"
                  >
                    ✎ &nbsp; Edit
                  </button>
                  <button className="rounded-xl bg-blue-50 p-3 text-left text-xs font-semibold text-blue-700">
                    Review
                  </button>
                  <button className="rounded-xl bg-blue-50 p-3 text-left text-xs font-semibold text-blue-700">
                    Archive
                  </button>
                  <button className="rounded-xl bg-blue-50 p-3 text-left text-xs font-semibold text-blue-700">
                    ▣ &nbsp; Copy
                  </button>
                  <button
                    onClick={() =>
                      void (async () => {
                        const detail = await onLoadFormDetail(
                          selectedManaged.id,
                          true,
                        );
                        const analytics = await onLoadSubmissionSummary(
                          selectedManaged.id,
                        );
                        setSubmissionQuestions(
                          detail.questions.map((question) => question.label),
                        );
                        setSubmissionSummaries(analytics.summaries);
                        setSubmissionsForm(selectedManaged);
                        setSelectedManaged(null);
                      })()
                    }
                    className="rounded-xl bg-blue-50 p-3 text-left text-xs font-semibold text-blue-700"
                  >
                    ♧ &nbsp; Submissions
                  </button>
                  <button className="rounded-xl bg-rose-50 p-3 text-left text-xs font-semibold text-rose-700">
                    ♙ &nbsp; Delete
                  </button>
                </div>
              </div>
            </div>
          ) : null}
          {submissionsForm ? (
            <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-100">
              <div className="mx-auto min-h-full max-w-md bg-white">
                <div className="border-b border-slate-200 p-4">
                  <button
                    onClick={() => setSubmissionsForm(null)}
                    className="text-xs font-semibold text-slate-700"
                  >
                    ← Back
                  </button>
                  <div className="mt-5 flex items-center justify-between">
                    <h2 className="text-sm font-bold">
                      {submissionsForm.title}
                    </h2>
                    <span className="rounded-full bg-slate-100 px-3 py-2 text-[10px]">
                      ♧ {submissionsForm.submissions} Responses
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 border-b border-slate-200 bg-slate-50 p-3">
                  <div className="rounded-lg bg-blue-50 p-3 text-[10px]">
                    Total Submissions{" "}
                    <b className="float-right text-sm text-blue-700">
                      {submissionsForm.submissions}
                    </b>
                  </div>
                  <div className="rounded-lg bg-emerald-50 p-3 text-[10px]">
                    Average Score{" "}
                    <b className="float-right text-sm text-emerald-700">—</b>
                  </div>
                </div>
                <div className="flex border-b border-slate-200 px-4">
                  <button className="border-b-2 border-blue-600 px-3 py-3 text-xs font-bold text-blue-700">
                    ▥ &nbsp; Summary
                  </button>
                  <button
                    onClick={() => setSubmissionView("manage")}
                    className={`px-3 py-3 text-xs ${submissionView === "manage" ? "border-b-2 border-blue-600 font-bold text-blue-700" : "text-slate-500"}`}
                  >
                    ▤ &nbsp; Manage
                  </button>
                </div>
                <div className="m-3 space-y-3">
                  {submissionSummaries.length ? (
                    submissionSummaries.map((summary, index) => (
                      <div
                        key={summary.questionId}
                        className="rounded-xl border border-slate-200 p-4"
                      >
                        <p className="font-serif text-xs font-bold leading-5">
                          {index + 1}.{" "}
                          <IntercessionRichText value={summary.label} />
                        </p>
                        <p className="mt-3 text-xs text-slate-500">
                          {summary.responseCount} answered ·{" "}
                          {Math.max(
                            0,
                            summary.totalSubmissions - summary.responseCount,
                          )}{" "}
                          skipped · 100% response rate
                        </p>
                        {summary.series.length ? (
                          <div className="mt-3">
                            <div className="mb-3 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setChartModes((current) => ({
                                    ...current,
                                    [summary.questionId]: "pie",
                                  }))
                                }
                                className={`rounded-lg px-3 py-2 text-[10px] font-semibold ${chartModes[summary.questionId] !== "bar" ? "bg-blue-50 text-blue-700" : "text-slate-500"}`}
                              >
                                ◔ Pie
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setChartModes((current) => ({
                                    ...current,
                                    [summary.questionId]: "bar",
                                  }))
                                }
                                className={`rounded-lg px-3 py-2 text-[10px] font-semibold ${chartModes[summary.questionId] === "bar" ? "bg-blue-50 text-blue-700" : "text-slate-500"}`}
                              >
                                ▥ Bar
                              </button>
                            </div>
                            {chartModes[summary.questionId] === "bar" ? (
                              <div className="space-y-2">
                                {summary.series.map((item) => (
                                  <div
                                    key={item.label}
                                    className="text-[10px] text-slate-600"
                                  >
                                    <div className="flex justify-between">
                                      <span>{item.label}</span>
                                      <b>
                                        {item.count} ({item.percentage}%)
                                      </b>
                                    </div>
                                    <div className="mt-1 h-2 rounded-full bg-slate-100">
                                      <div
                                        className="h-2 rounded-full bg-blue-600"
                                        style={{ width: item.percentage + "%" }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <>
                                <div
                                  className="mx-auto my-4 grid size-44 place-items-center rounded-full"
                                  style={{
                                    background: `conic-gradient(${summary.series.map((item, colorIndex) => `${["#2563eb", "#dc2626", "#f59e0b", "#16a34a", "#7c3aed"][colorIndex % 5]} ${summary.series.slice(0, colorIndex).reduce((sum, previous) => sum + previous.percentage, 0)}% ${summary.series.slice(0, colorIndex + 1).reduce((sum, previous) => sum + previous.percentage, 0)}%`).join(", ")})`,
                                  }}
                                >
                                  <div className="grid size-24 place-items-center rounded-full bg-white text-[10px] font-bold text-slate-500">
                                    {summary.responseCount}
                                  </div>
                                </div>
                                <div className="mt-4 space-y-2">
                                  {summary.series.map((item, colorIndex) => (
                                    <div
                                      key={item.label}
                                      className="flex items-center justify-between text-[10px] text-slate-600"
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        <span
                                          className="size-2.5 shrink-0 rounded-full"
                                          style={{
                                            backgroundColor: [
                                              "#2563eb",
                                              "#dc2626",
                                              "#f59e0b",
                                              "#16a34a",
                                              "#7c3aed",
                                            ][colorIndex % 5],
                                          }}
                                        />
                                        <span className="truncate">
                                          {item.label}
                                        </span>
                                      </span>
                                      <b className="ml-2 shrink-0">
                                        {item.count} ({item.percentage}%)
                                      </b>
                                    </div>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        ) : summary.textResponses.length ? (
                          <div className="mt-2 space-y-1">
                            {summary.textResponses
                              .slice(0, 4)
                              .map((response, responseIndex) => (
                                <p
                                  key={responseIndex}
                                  className="rounded bg-slate-50 p-2 text-xs"
                                >
                                  {response}
                                </p>
                              ))}
                          </div>
                        ) : null}
                      </div>
                    ))
                  ) : (
                    <div className="rounded-xl border border-slate-200 p-4 text-xs text-slate-500">
                      Loading question summaries…
                    </div>
                  )}
                  <div className="flex justify-between border-t pt-3 text-xs font-semibold text-slate-600">
                    <button>▦ &nbsp; View data</button>
                    <button className="text-blue-600">⇩ &nbsp; Export⌄</button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
          {previewForm ? (
            <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-100">
              <div className="mx-auto min-h-full max-w-md bg-white">
                <div className="flex items-center justify-between border-b p-4">
                  <h3 className="font-bold">▣ &nbsp; Form Preview</h3>
                  <button
                    onClick={() => setPreviewForm(null)}
                    className="text-xl text-slate-400"
                  >
                    ×
                  </button>
                </div>
                <div className="flex justify-center gap-2 bg-slate-50 p-2">
                  <button
                    onClick={() => setPreviewMode("desktop")}
                    className={`rounded-lg px-4 py-2 text-xs font-bold ${previewMode === "desktop" ? "bg-blue-600 text-white" : "text-slate-600"}`}
                  >
                    ▣ Desktop
                  </button>
                  <button
                    onClick={() => setPreviewMode("mobile")}
                    className={`rounded-lg px-4 py-2 text-xs font-bold ${previewMode === "mobile" ? "bg-blue-600 text-white" : "text-slate-600"}`}
                  >
                    ▯ Mobile
                  </button>
                </div>
                <div
                  className={`${previewMode === "desktop" ? "mx-2" : "mx-4"} my-3 rounded-2xl bg-sky-50 p-4`}
                >
                  <h2 className="text-lg font-bold text-slate-900">
                    <IntercessionRichText value={previewForm.form.title} />
                  </h2>
                  {previewForm.form.description ? (
                    <div className="mt-2 text-xs leading-5 text-slate-600">
                      <IntercessionRichText
                        value={previewForm.form.description}
                      />
                    </div>
                  ) : null}
                </div>
                <div className="space-y-3 p-3">
                  {previewForm.questions.map((question, index) => (
                    <div
                      key={question.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <p className="font-serif text-sm font-bold leading-6">
                        {index + 1}.{" "}
                        <IntercessionRichText value={question.label} />
                      </p>
                      {question.description ? (
                        <p className="mt-3 text-xs text-slate-600">
                          <IntercessionRichText value={question.description} />
                        </p>
                      ) : null}
                      {question.options.map((option) => (
                        <div
                          key={option}
                          className="mt-3 rounded-lg border border-slate-200 p-3 text-xs text-slate-700"
                        >
                          □ &nbsp; <IntercessionRichText value={option} />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

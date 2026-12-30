"use client";

import { MobileSearch } from "./mobile-search";
import { useState } from "react";
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronRight, ExternalLink, LoaderCircle, Lock } from "lucide-react";
import { IntercessionQuestionImages } from "@/components/intercession-question-images";
import { IntercessionRichText } from "@/components/intercession-rich-text";
import { IntercessionTakeForm, type TakeFormSubmitResult } from "@/components/intercession-take-form";
import { formatIntercessionMarks, type IntercessionFormSettings } from "@/lib/intercession-form-domain";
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

export type MobileFormDetailPayload = {
  form: { id: number; title: string; description: string | null; version: number };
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
      profile_changes: Array<{ key: string; label: string; before: string; after: string }>;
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
      result_state: "submitted" | "awaiting_review" | "pending_release" | "available" | "private";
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

export function MobileFormsView({
  forms,
  results,
  canManageForms,
  canCreateForms,
  canViewReports,
  onLoadFormDetail,
  onSubmitForm,
  onLoadSubmissionDetail,
  onSubmittedRefresh,
}: {
  forms: FormItem[];
  results: FormResultItem[];
  canManageForms: boolean;
  canCreateForms: boolean;
  canViewReports: boolean;
  onLoadFormDetail: (formId: number) => Promise<MobileFormDetailPayload>;
  onSubmitForm: (formId: number, formData: FormData) => Promise<TakeFormSubmitResult>;
  onLoadSubmissionDetail: (submissionId: number) => Promise<MobileSubmissionDetailPayload>;
  onSubmittedRefresh: () => Promise<void>;
}) {
  const [section, setSection] = useState<"available" | "results" | "manage" | "reports">("available");
  const [manageFilter, setManageFilter] = useState<"active" | "archived">("active");
  const [query, setQuery] = useState("");
  const visibleForms = forms.filter((form) => form.title.toLowerCase().includes(query.trim().toLowerCase()));
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [openedForm, setOpenedForm] = useState<MobileFormDetailPayload | null>(null);
  const [openedSubmission, setOpenedSubmission] = useState<MobileSubmissionDetailPayload | null>(null);

  async function openForm(formId: number) {
    setDetailError("");
    setDetailLoading(true);
    setOpenedSubmission(null);
    try {
      const payload = await onLoadFormDetail(formId);
      setOpenedForm(payload);
    } catch (reason) {
      setDetailError(reason instanceof Error ? reason.message : "Unable to load this form.");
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
      setDetailError(reason instanceof Error ? reason.message : "Unable to load this result.");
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
                <IntercessionRichText value={openedSubmission.form_description} />
              </p>
            ) : null}
          </section>

          {!openedSubmission.allow_view_response ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center">
              <Lock className="mx-auto mb-2 size-7 text-amber-600" />
              <p className="text-sm font-semibold text-amber-900">Response review is unavailable</p>
              <p className="mt-1 text-xs text-amber-700">The form owner has disabled viewing submitted answers.</p>
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">
                  Information confirmed for {openedSubmission.year}
                </h3>
                <dl className="mt-3 grid gap-3">
                  {openedSubmission.profile.map((field) => (
                    <div key={field.key} className="border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                      <dt className="text-[11px] font-semibold text-slate-500">{field.label}</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-900">
                        {field.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              {openedSubmission.questions.length ? (
                <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-900">Submitted answers</h3>
                  {openedSubmission.questions.map((question) => (
                    <article key={question.id} className="space-y-2 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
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
                        <p className="whitespace-pre-wrap break-words text-sm text-slate-600">{question.answer}</p>
                      )}
                    </article>
                  ))}
                </section>
              ) : null}

              {openedSubmission.profile_changes.length ? (
                <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-900">Profile changes</h3>
                  {openedSubmission.profile_changes.map((change) => (
                    <div key={change.key} className="rounded-xl bg-slate-50 p-3">
                      <h4 className="text-xs font-semibold text-slate-900">{change.label}</h4>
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
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">Your submission</p>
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
                <IntercessionRichText value={openedSubmission.form_description} />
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
                  <article key={question.index} className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {question.display_number !== null ? (
                          <span className="mr-1.5 text-blue-600">{question.display_number}.</span>
                        ) : null}
                        <IntercessionRichText value={question.label} />
                      </h3>
                      {question.correct !== null ? (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            question.correct
                              ? "bg-green-100 text-green-700"
                              : question.earned_points && question.earned_points > 0
                                ? "bg-blue-100 text-blue-700"
                                : "bg-red-100 text-red-700"
                          }`}
                        >
                          {question.earned_points !== null && question.points !== null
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
                    <IntercessionQuestionImages images={question.images} className="mt-3" />
                    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Answer</p>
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
                        Marking rule: If you choose one wrong answer, you lose the credit for one correct answer.
                      </p>
                    ) : null}
                  </article>
                ))}
                {openedSubmission.comment ? (
                  <section className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <h3 className="text-xs font-semibold text-slate-900">Comment</h3>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-xs text-slate-800">
                      {openedSubmission.comment}
                    </p>
                  </section>
                ) : null}
              </>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center">
                <Lock className="mx-auto mb-2 size-7 text-amber-600" />
                <h3 className="text-sm font-semibold text-amber-900">Response review is unavailable</h3>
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
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setSection("available")}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
            section === "available" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"
          }`}
        >
          Available
        </button>
        <button
          type="button"
          onClick={() => setSection("results")}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
            section === "results" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"
          }`}
        >
          My Results
        </button>
        {canManageForms ? <button type="button" onClick={() => setSection("manage")} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${section === "manage" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>Manage</button> : null}
        {canViewReports ? <button type="button" onClick={() => setSection("reports")} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${section === "reports" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>Reports</button> : null}
      </div>

      {detailError ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{detailError}</p>
      ) : null}

      {canManageForms ? (
        <a
          href="/admin/intercession"
          className="flex items-center justify-between rounded-2xl border border-blue-200 bg-blue-50 p-3.5 text-xs font-bold text-blue-800"
        >
          <span>Open Intercession & Spiritual Action Plans</span>
          <ExternalLink className="size-4" />
        </a>
      ) : null}

      {section === "available" ? (
        <div className="grid gap-2.5">
          <MobileSearch label="Search forms" value={query} onChange={setQuery} />
          {query && !visibleForms.length ? <p role="status">No matching forms.</p> : null}
          {visibleForms.map((form) => (
            <button
              key={form.id}
              type="button"
              onClick={() => void openForm(form.id)}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-blue-300"
            >
              <b className="min-w-0 flex-1 text-sm text-slate-900">{form.title}</b>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${formStatusBadge(form.status)}`}>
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
              <b className="min-w-0 flex-1 truncate text-sm text-slate-900">{result.form_title}</b>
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
      ) : section === "manage" ? <div className="space-y-3"><div className="flex rounded-xl bg-slate-100 p-1"><button onClick={() => setManageFilter("active")} className={`flex-1 rounded-lg py-2 text-xs font-bold ${manageFilter === "active" ? "bg-blue-600 text-white" : "text-slate-600"}`}>Active</button><button onClick={() => setManageFilter("archived")} className={`flex-1 rounded-lg py-2 text-xs font-bold ${manageFilter === "archived" ? "bg-blue-600 text-white" : "text-slate-600"}`}>Archived</button></div>{canCreateForms ? <a href="/admin/intercession/forms/create" className="block rounded-xl bg-blue-600 py-2.5 text-center text-sm font-bold text-white">＋ Create Form</a> : null}<MobileSearch label="Search forms..." value={query} onChange={setQuery} />{visibleForms.map((form) => <article key={form.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"><div className="flex items-center justify-between text-[10px] text-slate-500"><span>Submissions</span><span className="rounded-full bg-blue-100 px-2 py-1 text-blue-700">{form.status_label}</span></div><h3 className="mt-2 text-sm font-bold text-slate-900">{form.title}</h3><p className="mt-1 line-clamp-2 text-xs text-slate-500">{form.description || "No description provided."}</p><a href={`/admin/intercession/forms/${form.id}/edit`} className="mt-3 inline-block text-xs font-bold text-blue-700">Edit form</a></article>)}</div> : <div className="space-y-3"><div className="rounded-xl bg-slate-50 p-4 text-center"><p className="text-sm font-bold">Reports</p><p className="mt-1 text-xs text-slate-500">Review form participation and submission reports.</p><a href="/admin/intercession?section=reports" className="mt-3 inline-block rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white">Open Reports</a></div></div>}
    </div>
  );
}

"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Info } from "lucide-react";
import { ApiError, api } from "@/lib/client/api";
import { AmountError, formatAmount, parseAmount, parsePercent, splitAmount } from "@/lib/money";
import type { BountyView } from "@/lib/types";
import { WalletGate } from "./app-shell";
import { useApp } from "./providers";
import { Callout, Field, cx, utc } from "./ui";

type Form = {
  repo: string;
  issueNo: string;
  title: string;
  acceptanceCriteria: string;
  baseBranch: string;
  developerLogin: string;
  developerAddress: string;
  reviewerLogin: string;
  reviewerAddress: string;
  total: string;
  reviewerPercent: string;
  expiresAt: string; // "YYYY-MM-DDTHH:mm" in UTC
};

const STEPS = ["Issue", "Roles & terms", "Preview"] as const;
const FIELD_STEP: Record<string, number> = {
  repo: 0, issueNo: 0, title: 0, acceptanceCriteria: 0, baseBranch: 0,
  developerLogin: 1, developerAddress: 1, reviewerLogin: 1, reviewerAddress: 1, total: 1, reviewerPercent: 1, expiresAt: 1, amount: 1,
};

const toUtcInput = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 16);
const fromUtcInput = (s: string) => Math.floor(Date.parse(`${s}:00Z`) / 1000);

export function CreateBounty({ edit }: { edit?: BountyView }) {
  const router = useRouter();
  const { me, issueFor } = useApp();
  const [step, setStep] = useState(0);
  const [repos, setRepos] = useState<{ fullName: string; defaultBranch: string }[] | null>(null);
  const [issueTitle, setIssueTitle] = useState<string | null>(edit?.issue.title ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState<Form>(() =>
    edit
      ? {
          repo: edit.repo.fullName, issueNo: String(edit.issue.number), title: edit.title, acceptanceCriteria: edit.acceptanceCriteria,
          baseBranch: edit.baseBranch, developerLogin: edit.developer.login, developerAddress: edit.developer.address,
          reviewerLogin: edit.reviewer.login, reviewerAddress: edit.reviewer.address, total: formatAmount(BigInt(edit.totalUnits), { grouping: false }),
          reviewerPercent: String(edit.reviewerBps / 100), expiresAt: toUtcInput(edit.expiresAt),
        }
      : {
          repo: "", issueNo: "", title: "", acceptanceCriteria: "", baseBranch: "main", developerLogin: "", developerAddress: "",
          reviewerLogin: "", reviewerAddress: "", total: "100", reviewerPercent: "20", expiresAt: toUtcInput(Math.floor(Date.now() / 1000) + 14 * 86400),
        },
  );
  const set = (k: keyof Form) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: "" }));
  };

  useEffect(() => {
    if (!me?.user || edit) return;
    api<{ repos: { fullName: string; defaultBranch: string }[] }>("/api/github?repos=1")
      .then((r) => {
        setRepos(r.repos);
        if (r.repos[0]) setF((x) => (x.repo ? x : { ...x, repo: r.repos[0].fullName, baseBranch: r.repos[0].defaultBranch }));
      })
      .catch(() => setRepos([]));
  }, [me?.user, edit]);

  const lookupIssue = async () => {
    if (!f.repo || !f.issueNo) return;
    try {
      const r = await api<{ issue: { title: string; state: string } | null }>(`/api/github?repo=${encodeURIComponent(f.repo)}&issue=${encodeURIComponent(f.issueNo)}`);
      setIssueTitle(r.issue?.title ?? null);
      if (r.issue && !f.title) setF((x) => ({ ...x, title: r.issue!.title }));
      if (r.issue?.state === "closed") setErrors((x) => ({ ...x, issueNo: "This issue is closed" }));
    } catch (e) {
      setIssueTitle(null);
      setErrors((x) => ({ ...x, issueNo: (e as Error).message }));
    }
  };

  const preview = useMemo(() => {
    try {
      const total = parseAmount(f.total);
      const bps = parsePercent(f.reviewerPercent);
      return { total, bps, ...splitAmount(total, bps), error: null };
    } catch (e) {
      return { error: e instanceof AmountError ? e.message : "Check the amounts" };
    }
  }, [f.total, f.reviewerPercent]);

  const localCheck = (s: number) => {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!f.repo) e.repo = "Choose a repository";
      if (!/^\d+$/.test(f.issueNo)) e.issueNo = "Enter the issue number";
      if (!f.title.trim()) e.title = "Give the bounty a title";
      if (!f.acceptanceCriteria.trim()) e.acceptanceCriteria = "Write what must be true for the fix to count";
      if (!f.baseBranch.trim()) e.baseBranch = "Name the base branch";
    } else if (s === 1) {
      if (!f.developerLogin.trim()) e.developerLogin = "Enter the developer's GitHub username";
      if (!f.reviewerLogin.trim()) e.reviewerLogin = "Enter the reviewer's GitHub username";
      if (f.developerLogin.trim() && f.developerLogin.trim().toLowerCase() === f.reviewerLogin.trim().toLowerCase()) e.reviewerLogin = "Developer and reviewer must be different people";
      if (!/^0x[0-9a-fA-F]{40}$/.test(f.developerAddress.trim())) e.developerAddress = "Enter a 0x wallet address";
      if (!/^0x[0-9a-fA-F]{40}$/.test(f.reviewerAddress.trim())) e.reviewerAddress = "Enter a 0x wallet address";
      if (preview.error) e.total = preview.error;
      if (!f.expiresAt || fromUtcInput(f.expiresAt) < Date.now() / 1000 + 600) e.expiresAt = "Pick a time at least 10 minutes from now";
    }
    setErrors(e);
    return !Object.values(e).some(Boolean);
  };

  const save = async () => {
    setSaving(true);
    setFormError(null);
    const body = { ...f, issueNo: Number(f.issueNo), expiresAt: fromUtcInput(f.expiresAt) };
    try {
      const r = edit
        ? await api<{ id: string }>(`/api/bounties/${edit.id}`, { method: "PATCH", body: { ...body, version: edit.version } })
        : await api<{ id: string }>("/api/bounties", { body });
      router.push(`/app/bounties/${r.id}`);
      router.refresh();
    } catch (e) {
      const err = e as ApiError;
      if (err.field && FIELD_STEP[err.field] !== undefined) {
        setErrors({ [err.field === "amount" ? "total" : err.field]: err.message });
        setStep(FIELD_STEP[err.field]);
      } else setFormError(err.message);
      setSaving(false);
    }
  };

  const gate = issueFor();
  const ids = (k: string) => ({ id: k, "aria-invalid": !!errors[k] || undefined, "aria-describedby": errors[k] ? `${k}-error` : undefined });

  return (
    <div className="grid gap-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <ol className="flex gap-2 lg:flex-col lg:gap-1" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1 lg:flex-none">
            <button
              type="button"
              disabled={i > step}
              onClick={() => setStep(i)}
              aria-current={i === step ? "step" : undefined}
              className={cx(
                "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                i === step ? "bg-white/[0.06] text-text" : i < step ? "text-muted hover:text-text" : "text-faint",
              )}
            >
              <span className={cx("num grid size-5 shrink-0 place-items-center rounded-full text-[0.6875rem]", i < step ? "bg-mint text-mint-ink" : i === step ? "bg-text text-bg" : "bg-white/[0.08]")}>
                {i < step ? <Check size={11} aria-hidden /> : i + 1}
              </span>
              <span className="truncate">{s}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid gap-6">
        {gate && gate.kind !== "mismatch" && <WalletGate issue={gate} />}
        <form
          className="card grid gap-5 p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (step < 2) {
              if (localCheck(step)) setStep(step + 1);
            } else save();
          }}
          noValidate
        >
          {step === 0 && (
            <div key="s0" className="animate-fade-blur-in grid gap-5">
              <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_8rem]">
                <Field id="repo" label="Repository" error={errors.repo} hint={repos && !repos.length && !edit ? "No public repositories where you are admin or maintainer." : "Public repositories you administer or maintain."}>
                  {edit ? (
                    <input className="field" value={f.repo} disabled {...ids("repo")} />
                  ) : (
                    <select
                      className="field"
                      value={f.repo}
                      onChange={(e) => {
                        const r = repos?.find((x) => x.fullName === e.target.value);
                        setF((x) => ({ ...x, repo: e.target.value, baseBranch: r?.defaultBranch ?? x.baseBranch }));
                      }}
                      disabled={!repos}
                      {...ids("repo")}
                    >
                      {!repos && <option>Loading…</option>}
                      {repos?.map((r) => (
                        <option key={r.fullName}>{r.fullName}</option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field id="issueNo" label="Issue" error={errors.issueNo}>
                  <input className="field num" inputMode="numeric" placeholder="42" value={f.issueNo} onChange={set("issueNo")} onBlur={lookupIssue} disabled={!!edit} {...ids("issueNo")} />
                </Field>
              </div>
              {issueTitle && (
                <p className="animate-slide-up-fade -mt-2 text-[0.8125rem] text-muted">
                  #{f.issueNo} · {issueTitle}
                </p>
              )}
              <Field id="title" label="Bounty title" error={errors.title}>
                <input className="field" value={f.title} onChange={set("title")} maxLength={140} {...ids("title")} />
              </Field>
              <Field id="acceptanceCriteria" label="Acceptance criteria" error={errors.acceptanceCriteria} hint="What the reviewer checks and what must be true when the PR merges.">
                <textarea className="field min-h-28" value={f.acceptanceCriteria} onChange={set("acceptanceCriteria")} {...ids("acceptanceCriteria")} />
              </Field>
              <Field id="baseBranch" label="Base branch" error={errors.baseBranch} hint="The PR must target this branch.">
                <input className="field max-w-xs font-mono" value={f.baseBranch} onChange={set("baseBranch")} {...ids("baseBranch")} />
              </Field>
            </div>
          )}

          {step === 1 && (
            <div key="s1" className="animate-fade-blur-in grid gap-6">
              {(["developer", "reviewer"] as const).map((r) => (
                <fieldset key={r} className="grid gap-4 rounded-xl bg-white/[0.02] p-4 ring-1 ring-inset ring-line sm:grid-cols-2">
                  <legend className="sr-only">{r}</legend>
                  <p className="text-sm font-medium text-text sm:col-span-2">{r === "developer" ? "Developer · writes the fix" : "Reviewer · tests the PR"}</p>
                  <Field id={`${r}Login`} label="GitHub username" error={errors[`${r}Login`]}>
                    <input className="field" placeholder={r === "developer" ? "andi-dev" : "budi-review"} value={f[`${r}Login`]} onChange={set(`${r}Login`)} autoComplete="off" {...ids(`${r}Login`)} />
                  </Field>
                  <Field id={`${r}Address`} label="Payout wallet" error={errors[`${r}Address`]} hint="They prove control of it before accepting.">
                    <input className="field font-mono text-[0.8125rem]" placeholder="0x…" value={f[`${r}Address`]} onChange={set(`${r}Address`)} autoComplete="off" spellCheck={false} {...ids(`${r}Address`)} />
                  </Field>
                </fieldset>
              ))}
              <div className="grid gap-5 sm:grid-cols-3">
                <Field id="total" label="Total (tUSD8)" error={errors.total}>
                  <input className="field num" inputMode="decimal" value={f.total} onChange={set("total")} {...ids("total")} />
                </Field>
                <Field id="reviewerPercent" label="Reviewer share (%)" error={errors.reviewerPercent} hint="Default split is 80/20.">
                  <input className="field num" inputMode="decimal" value={f.reviewerPercent} onChange={set("reviewerPercent")} {...ids("reviewerPercent")} />
                </Field>
                <Field id="expiresAt" label="Expires (UTC)" error={errors.expiresAt}>
                  <input className="field num" type="datetime-local" value={f.expiresAt} onChange={set("expiresAt")} {...ids("expiresAt")} />
                </Field>
              </div>
              {!preview.error && "reviewer" in preview && (
                <p className="text-[0.8125rem] text-muted">
                  Reviewer gets <span className="num text-text">{formatAmount(preview.reviewer!)}</span>, developer gets{" "}
                  <span className="num text-text">{formatAmount(preview.developer!)}</span> tUSD8. The reviewer share rounds down to 6 decimals.
                </p>
              )}
            </div>
          )}

          {step === 2 && "reviewer" in preview && !preview.error && (
            <div key="s2" className="animate-fade-blur-in grid gap-5">
              <div className="receipt grid gap-2.5 px-5 py-7">
                <p className="text-sm font-medium text-text">{f.title}</p>
                <p className="text-[0.8125rem] text-faint">
                  {f.repo} #{f.issueNo} → {f.baseBranch}
                </p>
                <div className="my-2 border-t border-dashed border-line-strong" />
                {[
                  [`Reviewer · @${f.reviewerLogin}`, formatAmount(preview.reviewer!)],
                  [`Developer · @${f.developerLogin}`, formatAmount(preview.developer!)],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-baseline gap-3 text-[0.8125rem]">
                    <span className="text-muted">{k}</span>
                    <span className="leader" aria-hidden />
                    <span className="num text-text">{v}</span>
                  </div>
                ))}
                <div className="flex items-baseline gap-3 text-sm font-medium">
                  <span className="text-text">Total locked at funding</span>
                  <span className="leader" aria-hidden />
                  <span className="num text-text">{formatAmount(preview.total!)} tUSD8</span>
                </div>
                <div className="my-2 border-t border-dashed border-line-strong" />
                <p className="text-[0.8125rem] text-muted">Expires {utc(fromUtcInput(f.expiresAt))}</p>
              </div>
              <div className="flex gap-3 rounded-xl bg-white/[0.03] p-4 text-[0.8125rem] text-muted ring-1 ring-inset ring-line">
                <Info size={16} className="mt-0.5 shrink-0 text-blue" aria-hidden />
                <p>
                  Saving creates {edit ? `terms v${edit.version + 1} and resets both acceptances` : "a draft"}. Both contributors then sign in, verify their wallets and accept. You fund afterwards, and from then on the terms are locked. Unpaid shares return to your wallet after expiry; evidence you have not approved by then does not stop the refund.
                </p>
              </div>
            </div>
          )}

          {formError && <Callout tone="red" title={formError} />}

          <div className="flex items-center justify-between gap-3 border-t border-line pt-5">
            {step > 0 ? (
              <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>
                <ArrowLeft size={15} aria-hidden /> Back
              </button>
            ) : (
              <span />
            )}
            <button type="submit" className="btn btn-primary" disabled={saving || (step === 2 && !!gate)}>
              {step < 2 ? (
                <>
                  Continue <ArrowRight size={15} aria-hidden />
                </>
              ) : saving ? (
                "Saving…"
              ) : edit ? (
                `Save terms v${edit.version + 1}`
              ) : (
                "Save draft"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

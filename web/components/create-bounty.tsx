"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Bot, Check, FlaskConical, Info, PiggyBank, UserCheck, Wallet } from "lucide-react";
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
  payoutMode: "proof" | "manual";
  testPath: string;
  testName: string;
  expectedFailure: string;
  attestor: string;
  fundingSource: "wallet" | "budget";
  reviewerAgentId: string;
  minReviewerFeedback: string;
};

const STEPS = ["Issue", "Roles & terms", "Preview"] as const;
const FIELD_STEP: Record<string, number> = {
  repo: 0, issueNo: 0, title: 0, acceptanceCriteria: 0, baseBranch: 0,
  developerLogin: 1, developerAddress: 1, reviewerLogin: 1, reviewerAddress: 1, total: 1, reviewerPercent: 1, expiresAt: 1, amount: 1,
  testPath: 1, testName: 1, expectedFailure: 1, attestor: 1, fundingSource: 1, reviewerAgentId: 1, minReviewerFeedback: 1,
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
          payoutMode: edit.payoutMode, testPath: edit.proofSpec?.testPath ?? "", testName: edit.proofSpec?.testName ?? "",
          expectedFailure: edit.proofSpec?.expectedFailure ?? "", attestor: edit.proofSpec?.attestor ?? "",
          fundingSource: edit.funding.source, reviewerAgentId: edit.reviewerAgent?.agentId ?? "",
          minReviewerFeedback: String(edit.reviewerAgent?.minFeedback ?? 0),
        }
      : {
          repo: "", issueNo: "", title: "", acceptanceCriteria: "", baseBranch: "main", developerLogin: "", developerAddress: "",
          reviewerLogin: "", reviewerAddress: "", total: "100", reviewerPercent: "20", expiresAt: toUtcInput(Math.floor(Date.now() / 1000) + 14 * 86400),
          payoutMode: "proof", testPath: "", testName: "", expectedFailure: "", attestor: "",
          fundingSource: "wallet", reviewerAgentId: "", minReviewerFeedback: "0",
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

  type Server = { attestor: string | null; relayer: string | null; budget?: string | null; keeper?: string | null; erc8004?: { identity: string | null } };
  const [server, setServer] = useState<Server | null>(null);
  useEffect(() => {
    api<Server>("/api/attestor").then(setServer).catch(() => setServer({ attestor: null, relayer: null }));
  }, []);
  const budgetReady = !!server?.budget && !!server?.keeper;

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
      if (f.payoutMode === "proof") {
        if (!/\.(test|spec)\.[cm]?[jt]s$/.test(f.testPath.trim())) e.testPath = "Name the test file, for example tests/invoice-jpy.test.js";
        if (!f.testName.trim()) e.testName = "Name the test that must fail now and pass after the fix";
        if (!f.expectedFailure.trim()) e.expectedFailure = "Describe the failure that proves the bug";
        if (f.attestor.trim() && !/^0x[0-9a-fA-F]{40}$/.test(f.attestor.trim())) e.attestor = "Enter a 0x address or leave it empty";
        if (!f.attestor.trim() && !server?.attestor) e.attestor = "This server has no attestor; enter one";
        if (f.reviewerAgentId.trim() && !/^#?\d{1,30}$/.test(f.reviewerAgentId.trim())) e.reviewerAgentId = "Enter the agent's ERC-8004 id, a whole number";
        if (!/^\d{1,4}$/.test(f.minReviewerFeedback.trim() || "0")) e.minReviewerFeedback = "Enter a whole number";
        else if (Number(f.minReviewerFeedback || 0) > 0 && !f.reviewerAgentId.trim()) e.reviewerAgentId = "A minimum number of ratings needs an agent id";
      }
      if (f.fundingSource === "budget") {
        if (f.payoutMode !== "proof") e.fundingSource = "Funding from a budget needs Pay on CI proof";
        else if (f.attestor.trim() && server?.attestor && f.attestor.trim().toLowerCase() !== server.attestor.toLowerCase())
          e.fundingSource = "Funding from a budget uses this server's attestor; leave the attestor empty";
      }
    }
    setErrors(e);
    return !Object.values(e).some(Boolean);
  };

  const save = async () => {
    setSaving(true);
    setFormError(null);
    const body = {
      ...f, issueNo: Number(f.issueNo), expiresAt: fromUtcInput(f.expiresAt),
      reviewerAgentId: f.payoutMode === "proof" ? f.reviewerAgentId.trim().replace(/^#/, "") || null : null,
      minReviewerFeedback: f.payoutMode === "proof" && f.reviewerAgentId.trim() ? Number(f.minReviewerFeedback || 0) : 0,
    };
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
              <fieldset className="grid gap-3">
                <legend className="mb-2 text-sm font-medium text-text">How payouts are released</legend>
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Payout mode">
                  {([
                    ["proof", FlaskConical, "Pay on CI proof", "Reviewer is paid when the agreed test fails on the current code. Developer is paid when the same test passes after the merge. Works for people and AI agents."],
                    ["manual", UserCheck, "Approve each payout", "You read the review and the merged PR and sign each release from your wallet."],
                  ] as const).map(([mode, Icon, title, body]) => (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={f.payoutMode === mode}
                      onClick={() => setF((x) => ({ ...x, payoutMode: mode }))}
                      className={cx(
                        "grid gap-1.5 rounded-xl p-4 text-left ring-1 ring-inset transition-colors",
                        f.payoutMode === mode ? "bg-white/[0.05] ring-white/25" : "ring-line hover:bg-white/[0.02]",
                      )}
                    >
                      <span className="flex items-center gap-2 text-sm font-medium text-text">
                        <Icon size={15} aria-hidden className={f.payoutMode === mode ? "text-mint" : "text-muted"} /> {title}
                      </span>
                      <span className="text-[0.8125rem] leading-relaxed text-muted">{body}</span>
                    </button>
                  ))}
                </div>
                {f.payoutMode === "proof" && (
                  <div className="grid gap-4 rounded-xl bg-white/[0.02] p-4 ring-1 ring-inset ring-line sm:grid-cols-2">
                    <Field id="testPath" label="Test file" error={errors.testPath} hint="The reproduction PR may only add this file.">
                      <input className="field font-mono text-[0.8125rem]" placeholder="tests/invoice-jpy.test.js" value={f.testPath} onChange={set("testPath")} spellCheck={false} {...ids("testPath")} />
                    </Field>
                    <Field id="testName" label="Test name" error={errors.testName} hint="Fails before the fix, passes after it.">
                      <input className="field" placeholder="JPY total rounds once, not per line" value={f.testName} onChange={set("testName")} {...ids("testName")} />
                    </Field>
                    <Field id="expectedFailure" label="Failure that proves the bug" error={errors.expectedFailure} hint="Text the failing assertion must contain.">
                      <input className="field font-mono text-[0.8125rem]" placeholder="999 !== 1000" value={f.expectedFailure} onChange={set("expectedFailure")} spellCheck={false} {...ids("expectedFailure")} />
                    </Field>
                    <Field
                      id="attestor"
                      label="Attestor"
                      error={errors.attestor}
                      hint={server?.attestor ? `Empty uses this server's attestor ${server.attestor.slice(0, 6)}…${server.attestor.slice(-4)}. It signs CI results and never holds funds.` : "Address that signs CI results. It can never be paid."}
                    >
                      <input className="field font-mono text-[0.8125rem]" placeholder={server?.attestor ?? "0x…"} value={f.attestor} onChange={set("attestor")} spellCheck={false} {...ids("attestor")} />
                    </Field>
                    <p className="flex items-start gap-2 text-[0.8125rem] text-muted sm:col-span-2">
                      <Bot size={15} className="mt-0.5 shrink-0 text-faint" aria-hidden />
                      The reviewer can be an AI agent with its own GitHub account and wallet, like <span className="font-mono text-text">repro-agent</span>. It is paid on the same evidence as a person.
                    </p>
                    {server?.erc8004?.identity && (
                      <>
                        <Field id="reviewerAgentId" label="Reviewer's ERC-8004 agent id (optional)" error={errors.reviewerAgentId} hint="The reviewer's wallet must own this agent in the Identity Registry to accept.">
                          <input className="field num" inputMode="numeric" placeholder="none" value={f.reviewerAgentId} onChange={set("reviewerAgentId")} {...ids("reviewerAgentId")} />
                        </Field>
                        <Field id="minReviewerFeedback" label="Minimum Bountwin ratings" error={errors.minReviewerFeedback} hint="0 accepts a new agent. Ratings are read from the Reputation Registry.">
                          <input className="field num" inputMode="numeric" value={f.minReviewerFeedback} onChange={set("minReviewerFeedback")} {...ids("minReviewerFeedback")} />
                        </Field>
                      </>
                    )}
                  </div>
                )}
              </fieldset>
              <fieldset className="grid gap-3">
                <legend className="mb-2 text-sm font-medium text-text">Who pays</legend>
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Funding source">
                  {([
                    ["wallet", Wallet, "From my wallet", "You sign once to lock the money when both contributors have accepted.", true],
                    ["budget", PiggyBank, "From my budget", budgetReady
                      ? "The Bountwin keeper funds it from your BountwinBudget as soon as both accept, within the cap and expiry you set. No signature per bounty."
                      : "Not available on this server: no budget contract or keeper is configured.", budgetReady],
                  ] as const).map(([src, Icon, title, body, enabled]) => (
                    <button
                      key={src}
                      type="button"
                      role="radio"
                      aria-checked={f.fundingSource === src}
                      disabled={!enabled}
                      onClick={() => {
                        setF((x) => ({ ...x, fundingSource: src }));
                        setErrors((x) => ({ ...x, fundingSource: "" }));
                      }}
                      className={cx(
                        "grid gap-1.5 rounded-xl p-4 text-left ring-1 ring-inset transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                        f.fundingSource === src ? "bg-white/[0.05] ring-white/25" : "ring-line hover:bg-white/[0.02]",
                      )}
                    >
                      <span className="flex items-center gap-2 text-sm font-medium text-text">
                        <Icon size={15} aria-hidden className={f.fundingSource === src ? "text-mint" : "text-muted"} /> {title}
                      </span>
                      <span className="text-[0.8125rem] leading-relaxed text-muted">{body}</span>
                    </button>
                  ))}
                </div>
                {errors.fundingSource && <p id="fundingSource-error" className="text-[0.8125rem] text-red">{errors.fundingSource}</p>}
                {f.fundingSource === "budget" && (
                  <p className="text-[0.8125rem] text-muted">
                    Manage the deposit, the cap and the keeper&apos;s session on the{" "}
                    <a href="/app/budget" className="text-text underline underline-offset-2">Budget page</a>. You can revoke the keeper there in one transaction.
                  </p>
                )}
              </fieldset>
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
                {f.payoutMode === "proof" ? (
                  <div className="grid gap-1 text-[0.8125rem] text-muted">
                    <p>
                      Paid on CI proof: <span className="font-mono text-text">{f.testPath}</span> › <span className="text-text">{f.testName}</span>
                    </p>
                    <p>
                      Reviewer: fails with <span className="font-mono text-text">{f.expectedFailure}</span> on the current code. Developer: the same file passes after the merge.
                    </p>
                    <p>Attestor <span className="font-mono text-text">{(f.attestor.trim() || server?.attestor || "").slice(0, 10)}…</span></p>
                    {f.reviewerAgentId.trim() && (
                      <p>
                        Reviewer must own ERC-8004 agent <span className="font-mono text-text">#{f.reviewerAgentId.trim().replace(/^#/, "")}</span>
                        {Number(f.minReviewerFeedback || 0) > 0 && <> with at least {Number(f.minReviewerFeedback)} Bountwin rating{Number(f.minReviewerFeedback) === 1 ? "" : "s"}</>}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-[0.8125rem] text-muted">You approve each payout from your wallet.</p>
                )}
                <p className="text-[0.8125rem] text-muted">
                  {f.fundingSource === "budget" ? "Funded from your budget by the Bountwin keeper once both accept" : "Funded from your wallet"}
                </p>
                <p className="text-[0.8125rem] text-muted">Expires {utc(fromUtcInput(f.expiresAt))}</p>
              </div>
              <div className="flex gap-3 rounded-xl bg-white/[0.03] p-4 text-[0.8125rem] text-muted ring-1 ring-inset ring-line">
                <Info size={16} className="mt-0.5 shrink-0 text-blue" aria-hidden />
                <p>
                  Saving creates {edit ? `terms v${edit.version + 1} and resets both acceptances` : "a draft"}. Both contributors then sign in, verify their wallets and accept.{" "}
                  {f.fundingSource === "budget"
                    ? "The keeper then funds it from your budget, and from then on the terms are locked. Unpaid shares return to your budget after expiry."
                    : "You fund afterwards, and from then on the terms are locked. Unpaid shares return to your wallet after expiry; evidence you have not approved by then does not stop the refund."}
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

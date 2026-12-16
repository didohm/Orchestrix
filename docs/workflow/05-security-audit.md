# Security Audit Report — Untitled Project

<!-- wf:guide Stage 5 artifact. Never paste real secret values into this document. Replace every wf:fill marker. -->

## Executive Summary
<!-- wf:fill -->
Overall security posture and risk rating (Low / Medium / High / Critical), finding counts by severity and status, and whether the project is clear to ship with documented residual risk.

## Scope & Methodology
<!-- wf:fill -->
What was reviewed (code, configuration, dependencies, runtime), tools run (`wf security scan`, dependency audit, manual OWASP review), and limitations.

## Threat Model
<!-- wf:fill -->
Assets, actors, trust boundaries, entry points, and the most relevant abuse cases for this application.

## Findings
<!-- wf:fill -->
Table and details for every SEC-xxx finding and every SCAN-xxx hit (including triaged false positives): id, severity, category, location, redacted evidence, impact, remediation, status. Every security finding id and triaged scan id must appear. Never include raw secrets.

## Secrets & Credentials
<!-- wf:fill -->
Secret storage approach, `.gitignore` coverage, `.env.example` contents (names only), rotation guidance, and scan results/counts.

## Dependency & Configuration Review
<!-- wf:fill -->
Dependency audit results (or why unavailable), security headers, CORS, cookies/sessions, TLS, environment configuration, logging, and client-exposed variables.

## Recommended Fixes
<!-- wf:fill -->
Prioritized remediation guidance for all findings, including deferred medium/low items, with concrete steps and verification advice.

## Remediation Status
<!-- wf:fill -->
What was fixed and retested during Stage 5, what was accepted as false positive, and the post-fix verification/scan results.

## Residual Risk
<!-- wf:fill -->
What risk remains after remediation, why it is acceptable, and follow-up actions (such as credential rotation or production hardening) that remain for the owner.

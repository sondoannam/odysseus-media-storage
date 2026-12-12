# Warehouse v1 Implementation Plan

> **For agentic workers:** Use the repository validation path; implement and verify task by task.

**Goal:** Prove brief-to-pack and derivative-to-reviewed-catalog in a real warehouse.
**Architecture:** Versioned JSON catalog with portable locking and an interchangeable transport boundary.
**Tech Stack:** Node 24, node:test, rclone, FFmpeg, private Google Drive.
**Spec:** docs/superpowers/specs/2026-12-12-warehouse-v1-design.md

- [x] Pin upstream and retain the agent entrypoint, map, workflow and license.
- [x] Build validation, explainable shortlist, contributions and immutable packs with red/green failure tests.
- [x] Verify source licenses, build genuine previewable starter assets and transport them to Drive.
- [x] Exercise two distinct studio briefs, exact-byte recovery and round-trip intake, then deliver with fresh verification.

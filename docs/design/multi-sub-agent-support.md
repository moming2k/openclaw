# Multi Sub-Agent Support: Design Proposal

## Status: Draft

## Problem Statement

OpenClaw currently supports spawning sub-agents via the `sessions_spawn` tool, but with significant limitations:

1. **No nested spawning** - Sub-agents cannot spawn their own sub-agents (`sessions-spawn-tool.ts:122-127` explicitly blocks this)
2. **Flat registry** - The subagent registry (`subagent-registry.ts`) tracks runs in a flat map with no parent-child tree structure
3. **Single concurrency lane** - All sub-agents share `CommandLane.Subagent`, with no per-parent or depth-based concurrency control
4. **No coordination primitives** - Sub-agents cannot communicate with each other, only report back to the requester
5. **No fan-out/fan-in** - No mechanism for a parent to spawn N sub-agents and wait for all results before continuing
6. **No resource budgets** - No limits on total concurrent sub-agents, token spend, or time across an agent tree

## Current Architecture

### What exists today

```
Main Agent (session: agent:main:telegram:user:123)
  └── sessions_spawn(task="research X")
        └── Subagent (session: agent:main:subagent:<uuid>)
              ├── Runs on CommandLane.Subagent
              ├── Gets a system prompt via buildSubagentSystemPrompt()
              ├── On completion: announce back to requester via subagent-announce.ts
              └── CANNOT call sessions_spawn (hard block)
```

### Key files

| File | Role |
|------|------|
| `src/agents/tools/sessions-spawn-tool.ts` | The `sessions_spawn` tool - spawns one sub-agent |
| `src/agents/subagent-registry.ts` | Flat in-memory + disk registry of spawned runs |
| `src/agents/subagent-announce.ts` | Announces completion back to requester session |
| `src/agents/subagent-announce-queue.ts` | Queues announcements when requester is busy |
| `src/agents/lanes.ts` | Lane constants (Subagent, Nested) |
| `src/process/lanes.ts` | Lane enum with Main, Cron, Subagent, Nested |
| `src/config/types.agents.ts` | Agent config types including `subagents` section |
| `src/agents/agent-scope.ts` | Agent resolution and config lookup |
| `src/auto-reply/reply/commands-subagents.ts` | `/subagents` management command |
| `src/routing/session-key.ts` | Session key parsing, `isSubagentSessionKey()` |

## Proposal: Three Layers of Improvement

### Layer 1: Multiple Concurrent Sub-Agents (Low Effort)

The system already supports spawning multiple sub-agents from a single parent. The main gap is **orchestration** - the parent has no way to wait for multiple sub-agents and collect their results.

#### Changes needed

**1a. Add a `sessions_wait_all` tool**

A new tool that blocks until a set of sub-agent runs complete (or timeout):

```typescript
// src/agents/tools/sessions-wait-tool.ts
const SessionsWaitAllToolSchema = Type.Object({
  runIds: Type.Array(Type.String()),
  timeoutSeconds: Type.Optional(Type.Number({ minimum: 0 })),
});
```

This calls `agent.wait` for each run in parallel and returns a collected result:

```json
{
  "results": [
    { "runId": "abc", "status": "ok", "reply": "Found 3 results..." },
    { "runId": "def", "status": "ok", "reply": "Analysis complete..." },
    { "runId": "ghi", "status": "error", "error": "Timeout" }
  ]
}
```

**Implementation notes:**
- Use `Promise.allSettled` over the existing `callGateway({ method: "agent.wait" })` for each run
- Read child session transcripts via `readLatestAssistantReply()` for completed runs
- This avoids the current pattern where the parent must wait for each announce individually

**1b. Add a `sessions_collect` tool**

Read the latest output from one or more sub-agent sessions without waiting:

```typescript
const SessionsCollectToolSchema = Type.Object({
  sessionKeys: Type.Array(Type.String()),
  includeStatus: Type.Optional(Type.Boolean()),
});
```

Returns the latest assistant reply from each session, plus run status.

**1c. Enhance the announce flow for batch completion**

Currently `runSubagentAnnounceFlow` sends one announce per sub-agent completion. When multiple sub-agents complete near-simultaneously, the parent gets interrupted multiple times.

Add a **batching window** (configurable, e.g. 5s default) that collects completions and sends a single combined announce:

```typescript
// In subagent-announce-queue.ts
type BatchedAnnounce = {
  items: AnnounceQueueItem[];
  batchWindowMs: number;
  timer?: NodeJS.Timeout;
};
```

**1d. Config additions**

```yaml
agents:
  defaults:
    subagents:
      maxConcurrent: 5          # max active sub-agents per parent session
      batchAnnounceMs: 5000     # batch completion announcements
```

```typescript
// In types.agents.ts, extend the subagents config
subagents?: {
  allowAgents?: string[];
  model?: string | { primary?: string; fallbacks?: string[] };
  thinking?: string;
  maxConcurrent?: number;        // NEW
  batchAnnounceMs?: number;      // NEW
};
```

### Layer 2: Nested Sub-Agents (Medium Effort)

Allow sub-agents to spawn their own sub-agents, creating a tree of agent work.

#### Changes needed

**2a. Lift the `isSubagentSessionKey` restriction**

In `sessions-spawn-tool.ts:122-127`, the check blocks all sub-agent sessions from spawning. Replace with a depth check:

```typescript
// Before (current):
if (isSubagentSessionKey(requesterSessionKey)) {
  return jsonResult({
    status: "forbidden",
    error: "sessions_spawn is not allowed from sub-agent sessions",
  });
}

// After (proposed):
const depth = resolveSubagentDepth(requesterSessionKey);
const maxDepth = cfg.agents?.defaults?.subagents?.maxDepth ?? 3;
if (depth >= maxDepth) {
  return jsonResult({
    status: "forbidden",
    error: `Maximum sub-agent nesting depth (${maxDepth}) reached`,
  });
}
```

**2b. Add depth tracking to session keys**

Extend the session key format to encode depth:

```
Current:  agent:main:subagent:<uuid>
Proposed: agent:main:subagent:<uuid>           (depth 1)
          agent:main:subagent:<uuid>:sub:<uuid> (depth 2)
```

Or simpler - store depth as metadata in the registry:

```typescript
export type SubagentRunRecord = {
  // ... existing fields
  depth: number;              // NEW: 0 = top-level, 1 = spawned by sub-agent, etc.
  parentRunId?: string;       // NEW: the run that spawned this one
  rootRequesterSessionKey: string; // NEW: the original (non-subagent) session
};
```

**2c. Tree-aware registry**

Convert the flat registry to support tree queries:

```typescript
// New functions in subagent-registry.ts
export function listSubagentTree(rootSessionKey: string): SubagentRunRecord[];
export function getSubagentParent(runId: string): SubagentRunRecord | undefined;
export function getSubagentChildren(runId: string): SubagentRunRecord[];
export function getSubagentDepth(runId: string): number;
```

**2d. Cascading announcement**

When a leaf sub-agent completes, announce to its parent (which may itself be a sub-agent). The parent can then decide whether to announce up to its own parent or continue working.

```
Root Agent
  ├── SubA (depth 1)
  │     ├── SubA1 (depth 2) → completes → announces to SubA
  │     └── SubA2 (depth 2) → completes → announces to SubA
  │     SubA collects results → announces to Root
  └── SubB (depth 1) → completes → announces to Root
```

**2e. Resource budgets cascade down**

```yaml
agents:
  defaults:
    subagents:
      maxDepth: 3
      maxTotalDescendants: 20     # total sub-agents in the tree
      maxTokenBudget: 1000000     # shared token budget across the tree
```

Each spawn decrements the remaining budget. The budget is tracked on the `rootRequesterSessionKey` and passed down.

### Layer 3: Inter-Agent Communication (Higher Effort)

Enable sub-agents to communicate with each other, not just with their parent.

#### Changes needed

**3a. `sessions_send_peer` tool**

Allow a sub-agent to send a message to a sibling (another sub-agent sharing the same parent):

```typescript
const SessionsSendPeerToolSchema = Type.Object({
  targetRunId: Type.String(),      // or targetSessionKey
  message: Type.String(),
  waitForReply: Type.Optional(Type.Boolean()),
});
```

Access control: only allow communication within the same sub-agent tree (same `rootRequesterSessionKey`).

**3b. Shared scratchpad**

A lightweight shared memory space for sub-agents under the same root:

```typescript
const SessionsScratchpadToolSchema = Type.Object({
  action: Type.String(),           // "read" | "write" | "append"
  key: Type.String(),
  value: Type.Optional(Type.String()),
});
```

Stored per root session, accessible by all sub-agents in the tree. Enables patterns like:
- Map-reduce: each sub-agent writes partial results; parent reads all
- Pipeline: sub-agent A writes output; sub-agent B reads it as input
- Coordination: sub-agents write status updates; parent monitors progress

**3c. Event bus for sub-agent trees**

Extend `agent-events.ts` to support scoped event subscriptions:

```typescript
// Subscribe to all events in a sub-agent tree
onSubagentTreeEvent(rootSessionKey: string, listener: AgentEventListener): () => void;
```

This enables real-time monitoring of distributed agent work.

## Implementation Priority

| Priority | Feature | Effort | Impact |
|----------|---------|--------|--------|
| **P0** | `sessions_wait_all` tool | Low | Enables fan-out/fan-in pattern |
| **P0** | `maxConcurrent` config | Low | Safety guardrail for parallel spawns |
| **P1** | Batch announce | Medium | Reduces parent interruptions |
| **P1** | `sessions_collect` tool | Low | Lets parent poll sub-agent progress |
| **P1** | Lift nesting restriction (with depth limit) | Medium | Enables hierarchical decomposition |
| **P2** | Tree-aware registry | Medium | Foundation for nested management |
| **P2** | Cascading announcements | Medium | Required for nested sub-agents |
| **P2** | Resource budgets | Medium | Safety for deep trees |
| **P3** | Peer communication | High | Advanced coordination |
| **P3** | Shared scratchpad | Medium | Shared state across sub-agents |
| **P3** | Event bus scoping | Medium | Observability for trees |

## Migration / Backwards Compatibility

- All changes are additive; existing `sessions_spawn` behavior is preserved
- The nesting depth default (`maxDepth: 3`) means single-level spawns continue to work
- New tools (`sessions_wait_all`, `sessions_collect`) are opt-in via the agent's tool set
- Config additions have sensible defaults; no existing configs break

## Open Questions

1. **Token budget enforcement** - Should we enforce budgets at the gateway level (hard block) or advisory (warn in system prompt)?
2. **Cleanup cascading** - When a parent sub-agent is stopped, should all its children be stopped too? (Probably yes.)
3. **Cross-agent nesting** - Should a sub-agent running as `agentId=research` be allowed to spawn under `agentId=writer`? This creates complex permission trees.
4. **Transcript management** - Deep trees could create many session files. Should we auto-compact or stream transcripts?
5. **Sandbox isolation** - Do nested sub-agents inherit the parent's sandbox settings, or do they get their own scope?

## Summary

The codebase is well-structured for this evolution. The key insight is that the existing `sessions_spawn` + `subagent-registry` + `subagent-announce` pipeline already handles the hard parts (cross-process coordination, lifecycle tracking, announcement delivery). The main gaps are:

1. **No fan-out/fan-in** - solved by `sessions_wait_all`
2. **Nesting blocked** - solved by replacing the hard block with a depth limit
3. **Flat registry** - solved by adding `depth`/`parentRunId`/`rootRequesterSessionKey` fields
4. **No sibling communication** - solved by peer-send and shared scratchpad

Starting with Layer 1 (concurrent sub-agents with `sessions_wait_all`) delivers immediate value with low risk.

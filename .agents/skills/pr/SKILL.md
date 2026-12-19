---
name: pr
description: "Use when writing a PR body."
metadata:
  credits:
    skill: show-me
    author: Dex Horthy
    organisation: Humanlayer
    url: "https://github.com/humanlayer/skills/blob/main/plugins/show-me/skills/show-me/SKILL.md"
---

Use this template for writing the PR body:

```markdown
## Summary

<diagram, diff-sketch, or tree>

## Evidence

- **Before:** <screenshot/output/failing test run>
  **After:** <screenshot/output/passing test run>

## 🧪 How to test

### 🧰 Before you start

<tools and versions, free ports, accounts or seed data, terminals to open>

### 1. <one action> · 🖥️ 🅰️

<command or click path>

✅ <exact expected output, status or screen>

### 🧹 Clean up

<stop and remove what the steps started>

### 🤖 Checked by the agent

<steps run, OS and tool versions; not checked: steps and why>

## Merge Danger

**Door:** <one-way or two-way>

<optional: description>

**Blast Radius:** <one-word description>

<optional: potential ramifications of merge>
```

## Sections

Skip all preambles and keep prose brief. Use the user's domain language from `GLOSSARY.md`.

### Summary

Pick the smallest view that makes the key point clear.

- Show logic or an algorithm as pseudocode:

```text
on(save)
  if content is unchanged
    return cached result
  write new content
  return fresh result
```

- Show runtime control flow as a call tree:

```text
submitForm
  createSession
    persistPrompt
    launchAgent
  navigateToSession
```

- Show UI structure as a component tree, including state and module boundaries that matter:

```text
<SessionPage> (apps/example/src/routes/session.tsx)
  useSessionEvents()
  <SessionToolbar>
    <RunSkillButton> (packages/ui)
```

- Show file responsibility or a broad refactor as a shallow file tree:

```text
src/
├── commands/       # parses user actions
├── sessions/       # owns session state
└── transport/      # sends API requests
```

- Show component interaction, control flow, or data flow with Mermaid:

```mermaid
sequenceDiagram
    participant User
    participant UI
    participant Daemon
    User->>UI: choose command
    UI->>Daemon: send expanded prompt
    Daemon-->>UI: stream result
```

- Use `diff` when the point is what changes and the surrounding shape already exists. Match the diff shape to the topic.

For a component change:

```diff
 <SessionPage>
   useSessionEvents()
   <SessionToolbar>
+    <RunSkillButton />
   <SessionTimeline>
+    <SkillResultCard />
```

For a file-layout change:

```diff
 src/
 ├── commands/
+│   └── show-me.ts       # expands the slash command
 ├── sessions/
-└── transport.ts
+└── transport/
+    ├── client.ts
+    └── stream.ts
```

For a call-tree or call-stack change:

```diff
 submitForm
   createSession
     persistPrompt
+    expandSkillMention
     launchAgent
-  navigateToSession
+  navigateToSession
+    subscribeToEvents
```

For a state or control-flow change:

```diff
 on(save)
-  write content
+  if content is unchanged
+    return cached result
+  write new content
+  invalidate cache
```

- Show the whole block when most of it is new, when omitted context would hide ownership or order, or when the user needs a copyable target shape:

```ts
function expandSkill(command: string): string {
  const skillName = command.slice(1);
  return `use the ${skillName} skill`;
}
```

#### Guidance

Place each visual next to the short text it supports. Keep only the calls, files, props, states, and boundaries needed to answer the user's current question or the options to resolve the current discussion point.

You may use one of these, you may use several, it is unlikely you will use all of them. Use your judgement and don't overwhelm the user.

### Evidence

Concrete evidence that the change works. Show a before and after.

Screenshots are S-tier - when the environment is set up for it and the change is visual.

Execution-based evidence is A-tier. Test results, console output. Show the exact test that now fails and passes, using pseudocode.

### How to test

Write it for a **tester**: someone who has never seen the code or this conversation and follows the steps literally, top to bottom.

- **🧰 Before you start** lists everything the steps assume: tools and the version check for each (`node -v` → `v26.x`), ports that must be free, accounts or seed data, and the terminals to open in the repo root (🅰️, 🅱️).
- **Each numbered step is one action.** Its heading names the action and the terminal it runs in. A fenced command or a click path follows, then a ✅ line with the exact output, status code or screen the tester should see.
- **Each step is self-contained.** It repeats the `export`, `cd` or sign-in it depends on, so a tester who opens a new terminal or starts at step 4 still succeeds. A back-reference ("as in step 3") is where a tester gets stranded.
- **Failure paths the change handles** get their own steps, marked ❌ in the heading, each with the ✅ outcome the tester should see.
- **🧹 Clean up** stops what the steps started and removes what they created.

When the change has nothing to run (docs, comments), the steps say what to open and the ✅ lines say what the tester should find there.

Each emoji has one meaning; use these and only these:

| Emoji | Meaning |
| --- | --- |
| 🧪 | the section heading |
| 🧰 | what the steps assume |
| 🖥️ 🅰️ / 🅱️ | the terminal a step runs in |
| ✅ | the expected result of a step |
| ❌ | a step that exercises a failure path |
| 🧹 | clean up |
| 🤖 | what the agent checked |

**Run every step yourself before publishing**, in order, from a clean state, and write each ✅ line from what you actually saw. Under **🤖 Checked by the agent**, name the OS and tool versions you ran on and list each step you could not run (a UI with no browser, a third-party service) with the reason. The section is done when every step is either run with a matching ✅ or listed as not checked.

### Merge Danger

Describe whether it's a one-way or two-way door. You can walk back through two-way doors, but not one-way doors. A PR that is cheap to roll back is lower risk. Changes that involve destructive actions or hard-to-reverse decisions are one-way doors.

The blast radius is the potential impact or scope of the changes introduced by this PR. Consider all possibilities. Examples are layout shift, breakages for consumers, mobile responsiveness, etc.

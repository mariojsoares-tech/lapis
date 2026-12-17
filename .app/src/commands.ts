// Slash commands the chat understands, shared by the chat and the lifecycle
// so both can offer them as buttons.

export type SlashCommand = {
  name: string;
  /** Plain-language button text, e.g. "Write the opportunity". */
  label: string;
  args: string;
  description: string;
  phase: string | null;
};

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    name: "log",
    label: "Log a note",
    args: "<text>",
    description: "Append a neutral entry to thinking-log.md.",
    phase: null,
  },
  {
    name: "forward",
    label: "Log as moving forward",
    args: "<text>",
    description: "Log a 'moving forward' decision (green check).",
    phase: null,
  },
  {
    name: "park",
    label: "Park it",
    args: "<text>",
    description: "Log a 'park this' decision (red cross).",
    phase: null,
  },
  {
    name: "decision",
    label: "Log a decision",
    args: "<text> [ -- reason]",
    description: "Log a decision to the thinking-log as a point in time.",
    phase: null,
  },
  {
    name: "feedback",
    label: "Add feedback",
    args: "<url> -- <title> -- <description> [-- <segment>]",
    description:
      "Save a feedback link with a title, a description, and optionally the customer segment it came from.",
    phase: "feedback",
  },
  {
    name: "opportunity-writer",
    label: "Write the opportunity",
    args: "<input>",
    description: "Draft an opportunity write-up.",
    phase: "opportunity",
  },
  {
    name: "roadmap-item-writer",
    label: "Write the roadmap item",
    args: "<input>",
    description: "Draft a roadmap item from an opportunity.",
    phase: "roadmap",
  },
  {
    name: "prototype",
    label: "Add a prototype link",
    args: "<url> [title]",
    description: "Save a prototype link (e.g. Claude Design) to the Prototyping phase.",
    phase: "prototyping",
  },
  {
    name: "design-task-writer",
    label: "Write a design task",
    args: "<input>",
    description: "Draft a Jira-ready design task.",
    phase: "design",
  },
  {
    name: "business-case",
    label: "Build the business case",
    args: "",
    description: "Generate a Business Case from the opportunity content (Confluence-ready Markdown).",
    phase: "design",
  },
  {
    name: "development",
    label: "Link the dev epic",
    args: "<epic-url> | <note>",
    description: "Set the Development epic link, or add an update/note to its card.",
    phase: "development",
  },
  {
    name: "epic-writer",
    label: "Write the epic text",
    args: "[notes]",
    description:
      "Write the text to paste into the epic: Why, Assumptions, Hypothesis, Success Criteria, Additional Information.",
    phase: "development",
  },
  {
    name: "story-writer",
    label: "Write the user stories",
    args: "<figma-link>",
    description:
      "Start a discussion about the user stories for a ready-for-dev Figma design. On your OK, Claude writes one card per story: Why, Acceptance Criteria, Telemetrics.",
    phase: "development",
  },
  {
    name: "measure",
    label: "Plan how to measure",
    args: "",
    description: "Draft a measurement plan (what to measure, why, how, and the target) for this opportunity.",
    phase: "measurement",
  },
  {
    name: "market-research",
    label: "Research the market",
    args: "<topic>",
    description: "Run live web research and produce a structured research card.",
    phase: "research",
  },
  {
    name: "meeting",
    label: "Analyze a meeting",
    args: "<transcript>",
    description: "Analyze a meeting transcript into a structured record.",
    phase: null,
  },
  {
    name: "brainstorm",
    label: "Start a brainstorm",
    args: "<topic>",
    description: "Open a persistent sparring-partner brainstorm. Exit with /brainstorm-end.",
    phase: null,
  },
  {
    name: "brainstorm-end",
    label: "End the brainstorm",
    args: "",
    description: "End the current brainstorm session.",
    phase: null,
  },
  {
    name: "roadmap",
    label: "Draft Now / Next / Later",
    args: "[guidance]",
    description: "Draft a Now / Next / Later roadmap doc across all opportunities.",
    phase: null,
  },
  {
    name: "llm-council",
    label: "Ask the council",
    args: "<question>",
    description: "Council of 5 advisors deliberates and produces a verdict document.",
    phase: "research",
  },
  {
    name: "positioning-ideas",
    label: "Find positioning",
    args: "",
    description: "Position the opportunity against the existing market research.",
    phase: "research",
  },
  {
    name: "opportunity-revise",
    label: "Revise the opportunity",
    args: "[notes]",
    description: "Revise the opportunity in place using the latest council verdict.",
    phase: "research",
  },
];

/** Commands that run straight away when clicked; the rest need input first. */
export function runsWithoutInput(cmd: SlashCommand): boolean {
  return cmd.args === "" || cmd.args.startsWith("[");
}

/** Known commands mentioned as `/name` in a piece of text, in order, once each. */
export function commandsMentioned(text: string): SlashCommand[] {
  const found: SlashCommand[] = [];
  for (const m of text.matchAll(/(?:^|[\s`(])\/([a-z][a-z0-9-]*)/g)) {
    const cmd = SLASH_COMMANDS.find((c) => c.name === m[1]);
    if (cmd && !found.includes(cmd)) found.push(cmd);
  }
  return found;
}

/** The suggested next step for each phase that is still empty, in lifecycle order. */
export const PHASE_NEXT_STEP: { phase: string; command: string }[] = [
  { phase: "opportunity", command: "opportunity-writer" },
  { phase: "research", command: "market-research" },
  { phase: "roadmap", command: "roadmap-item-writer" },
  { phase: "prototyping", command: "prototype" },
  { phase: "design", command: "design-task-writer" },
  { phase: "development", command: "development" },
  { phase: "measurement", command: "measure" },
];

export function commandByName(name: string): SlashCommand | undefined {
  return SLASH_COMMANDS.find((c) => c.name === name);
}

/** Commands that take much longer and use far more of your Claude plan than a normal chat turn. */
export const HEAVY_COMMANDS = ["llm-council", "business-case"] as const;

/** The heavy command a chat message starts with, or null. */
export function heavyCommandOf(message: string): (typeof HEAVY_COMMANDS)[number] | null {
  const m = /^\/([a-z0-9-]+)(\s|$)/.exec(message.trim());
  return (HEAVY_COMMANDS as readonly string[]).includes(m?.[1] ?? "") ? (m![1] as (typeof HEAVY_COMMANDS)[number]) : null;
}

export function heavyCommandWarning(cmd: (typeof HEAVY_COMMANDS)[number]): string {
  const what =
    cmd === "llm-council"
      ? "starts five advisors and a chairman, so it runs several Claude sessions in one go"
      : "reads everything in this opportunity and writes a long document";
  return `/${cmd} ${what}. It takes a few minutes and uses much more of your Claude plan than a normal message. Run it?`;
}

import {
  addCard,
  advanceCard,
  clearDoneCards,
  COLUMN_LABELS,
  deleteCard,
  findCardByShortId,
  findCardByTitle,
  getCardsByColumn,
  KANBAN_COLUMNS,
  moveCard,
  setCardProcessing,
  type KanbanColumn,
  type KanbanPriority,
  type KanbanState,
} from "./kanban.ts";

export type BoardCommandResult = {
  handled: boolean;
  response: string | null;
  /** If set, send this message to the agent via chat. */
  agentMessage: string | null;
  /** If true, switch UI to kanban tab. */
  switchToKanban: boolean;
};

/** Returns true if the message looks like a /board command. */
export function isBoardCommand(text: string): boolean {
  const trimmed = text.trim().toLowerCase();
  return trimmed === "/board" || trimmed.startsWith("/board ");
}

function shortId(id: string): string {
  // Last 6 chars for display
  return id.length > 6 ? id.slice(-6) : id;
}

function parseColumn(raw: string): KanbanColumn | null {
  const lower = raw.toLowerCase().replace(/\s+/g, "-");
  if (KANBAN_COLUMNS.includes(lower as KanbanColumn)) {
    return lower as KanbanColumn;
  }
  // Aliases
  const aliases: Record<string, KanbanColumn> = {
    wip: "in-progress",
    progress: "in-progress",
    doing: "in-progress",
    reviewing: "review",
    done: "done",
    complete: "done",
    completed: "done",
    back: "backlog",
    next: "todo",
  };
  return aliases[lower] ?? null;
}

function parsePriority(raw: string): KanbanPriority | null {
  const lower = raw.toLowerCase();
  if (lower === "low" || lower === "medium" || lower === "high") {
    return lower;
  }
  return null;
}

export function handleBoardCommand(state: KanbanState, text: string): BoardCommandResult {
  const trimmed = text.trim();
  const parts = trimmed.split(/\s+/);
  const subcommand = parts[1]?.toLowerCase() ?? "";

  if (!subcommand || subcommand === "help") {
    return {
      handled: true,
      switchToKanban: true,
      agentMessage: null,
      response: [
        "Kanban Board Commands:",
        "  /board                    - Show board (switch to Kanban tab)",
        "  /board add <title>        - Add card to backlog",
        "  /board move <id> <column> - Move card to column",
        "  /board advance <id>       - Move card to next column",
        "  /board process <id>       - Ask agent to work on this task",
        "  /board delete <id>        - Remove a card",
        "  /board list [column]      - List cards",
        "  /board clear-done         - Remove all done cards",
        "  /board help               - Show this help",
        "",
        "Columns: backlog, todo, in-progress, review, done",
        "Priority: low, medium, high (default: medium)",
        "Tip: use --priority=high or --col=todo flags with /board add",
      ].join("\n"),
    };
  }

  if (subcommand === "add") {
    const rest = parts.slice(2);
    if (rest.length === 0) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: "Usage: /board add <title> [--priority=low|medium|high] [--col=<column>]",
      };
    }
    let priority: KanbanPriority = "medium";
    let column: KanbanColumn = "backlog";
    const titleParts: string[] = [];
    for (const part of rest) {
      if (part.startsWith("--priority=")) {
        const p = parsePriority(part.slice("--priority=".length));
        if (p) priority = p;
      } else if (part.startsWith("--col=")) {
        const c = parseColumn(part.slice("--col=".length));
        if (c) column = c;
      } else {
        titleParts.push(part);
      }
    }
    const title = titleParts.join(" ");
    if (!title) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: "Card title cannot be empty.",
      };
    }
    const card = addCard(state, title, { priority, column });
    return {
      handled: true,
      switchToKanban: true,
      agentMessage: null,
      response: `Added card "${card.title}" [${shortId(card.id)}] to ${COLUMN_LABELS[card.column]}.`,
    };
  }

  if (subcommand === "move") {
    const idArg = parts[2];
    const colArg = parts[3];
    if (!idArg || !colArg) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: "Usage: /board move <card-id> <column>",
      };
    }
    const card =
      findCardByShortId(state.kanbanBoard, idArg) ?? findCardByTitle(state.kanbanBoard, idArg);
    if (!card) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: `Card "${idArg}" not found.`,
      };
    }
    const col = parseColumn(colArg);
    if (!col) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: `Unknown column "${colArg}". Valid: ${KANBAN_COLUMNS.join(", ")}`,
      };
    }
    moveCard(state, card.id, col);
    return {
      handled: true,
      switchToKanban: true,
      agentMessage: null,
      response: `Moved "${card.title}" to ${COLUMN_LABELS[col]}.`,
    };
  }

  if (subcommand === "advance") {
    const idArg = parts[2];
    if (!idArg) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: "Usage: /board advance <card-id>",
      };
    }
    const card =
      findCardByShortId(state.kanbanBoard, idArg) ?? findCardByTitle(state.kanbanBoard, idArg);
    if (!card) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: `Card "${idArg}" not found.`,
      };
    }
    const nextCol = advanceCard(state, card.id);
    if (!nextCol) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: `"${card.title}" is already in the last column.`,
      };
    }
    return {
      handled: true,
      switchToKanban: true,
      agentMessage: null,
      response: `Advanced "${card.title}" to ${COLUMN_LABELS[nextCol]}.`,
    };
  }

  if (subcommand === "process") {
    const idArg = parts[2];
    if (!idArg) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: "Usage: /board process <card-id>",
      };
    }
    const card =
      findCardByShortId(state.kanbanBoard, idArg) ?? findCardByTitle(state.kanbanBoard, idArg);
    if (!card) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: `Card "${idArg}" not found.`,
      };
    }
    // Move to in-progress and mark as processing
    moveCard(state, card.id, "in-progress");
    setCardProcessing(state, card.id, true);
    const agentPrompt = [
      `Please work on the following task from the Kanban board:`,
      ``,
      `Task: ${card.title}`,
      card.description ? `Description: ${card.description}` : null,
      `Priority: ${card.priority}`,
      card.labels.length > 0 ? `Labels: ${card.labels.join(", ")}` : null,
      ``,
      `When you are done, let me know so I can advance the card to review.`,
    ]
      .filter((line) => line !== null)
      .join("\n");
    return {
      handled: true,
      switchToKanban: false,
      agentMessage: agentPrompt,
      response: `Processing "${card.title}" - sending to agent...`,
    };
  }

  if (subcommand === "delete" || subcommand === "remove") {
    const idArg = parts[2];
    if (!idArg) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: "Usage: /board delete <card-id>",
      };
    }
    const card =
      findCardByShortId(state.kanbanBoard, idArg) ?? findCardByTitle(state.kanbanBoard, idArg);
    if (!card) {
      return {
        handled: true,
        switchToKanban: false,
        agentMessage: null,
        response: `Card "${idArg}" not found.`,
      };
    }
    const title = card.title;
    deleteCard(state, card.id);
    return {
      handled: true,
      switchToKanban: true,
      agentMessage: null,
      response: `Deleted card "${title}".`,
    };
  }

  if (subcommand === "list" || subcommand === "ls") {
    const colArg = parts[2];
    const col = colArg ? parseColumn(colArg) : null;
    const columns = col ? [col] : KANBAN_COLUMNS;
    const lines: string[] = [];
    for (const c of columns) {
      const cards = getCardsByColumn(state.kanbanBoard, c);
      lines.push(`${COLUMN_LABELS[c]} (${cards.length}):`);
      if (cards.length === 0) {
        lines.push("  (empty)");
      }
      for (const card of cards) {
        const pri = card.priority !== "medium" ? ` [${card.priority}]` : "";
        const proc = card.agentProcessing ? " (agent processing)" : "";
        lines.push(`  [${shortId(card.id)}] ${card.title}${pri}${proc}`);
      }
      lines.push("");
    }
    return {
      handled: true,
      switchToKanban: true,
      agentMessage: null,
      response: lines.join("\n"),
    };
  }

  if (subcommand === "clear-done" || subcommand === "cleanup") {
    const count = clearDoneCards(state);
    return {
      handled: true,
      switchToKanban: true,
      agentMessage: null,
      response:
        count > 0
          ? `Cleared ${count} done card${count > 1 ? "s" : ""}.`
          : "No done cards to clear.",
    };
  }

  return {
    handled: true,
    switchToKanban: false,
    agentMessage: null,
    response: `Unknown board command "${subcommand}". Type /board help for usage.`,
  };
}

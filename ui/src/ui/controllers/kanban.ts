const STORAGE_KEY = "openclaw.kanban.v1";

export type KanbanColumn = "backlog" | "todo" | "in-progress" | "review" | "done";

export const KANBAN_COLUMNS: KanbanColumn[] = ["backlog", "todo", "in-progress", "review", "done"];

export const COLUMN_LABELS: Record<KanbanColumn, string> = {
  backlog: "Backlog",
  todo: "To Do",
  "in-progress": "In Progress",
  review: "Review",
  done: "Done",
};

export type KanbanPriority = "low" | "medium" | "high";

export type KanbanCard = {
  id: string;
  title: string;
  description: string;
  column: KanbanColumn;
  priority: KanbanPriority;
  labels: string[];
  createdAt: number;
  updatedAt: number;
  agentProcessing: boolean;
};

export type KanbanBoard = {
  cards: KanbanCard[];
};

export type KanbanState = {
  kanbanBoard: KanbanBoard;
  kanbanDragCardId: string | null;
  kanbanDragOverColumn: KanbanColumn | null;
  kanbanEditCardId: string | null;
  kanbanFilterColumn: KanbanColumn | "all";
  kanbanFilterPriority: KanbanPriority | "all";
};

let idCounter = 0;

function generateId(): string {
  idCounter += 1;
  return `kb-${Date.now()}-${idCounter}`;
}

export function loadKanbanBoard(): KanbanBoard {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { cards: [] };
    }
    const parsed = JSON.parse(raw) as Partial<KanbanBoard>;
    if (!Array.isArray(parsed.cards)) {
      return { cards: [] };
    }
    return { cards: parsed.cards };
  } catch {
    return { cards: [] };
  }
}

function saveKanbanBoard(board: KanbanBoard) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(board));
  } catch {
    // localStorage full or unavailable
  }
}

export function addCard(
  state: KanbanState,
  title: string,
  opts?: {
    description?: string;
    column?: KanbanColumn;
    priority?: KanbanPriority;
    labels?: string[];
  },
): KanbanCard {
  const now = Date.now();
  const card: KanbanCard = {
    id: generateId(),
    title: title.trim(),
    description: opts?.description?.trim() ?? "",
    column: opts?.column ?? "backlog",
    priority: opts?.priority ?? "medium",
    labels: opts?.labels ?? [],
    createdAt: now,
    updatedAt: now,
    agentProcessing: false,
  };
  state.kanbanBoard = {
    cards: [...state.kanbanBoard.cards, card],
  };
  saveKanbanBoard(state.kanbanBoard);
  return card;
}

export function moveCard(state: KanbanState, cardId: string, column: KanbanColumn): boolean {
  const cards = state.kanbanBoard.cards;
  const index = cards.findIndex((c) => c.id === cardId);
  if (index < 0) {
    return false;
  }
  const updated = { ...cards[index], column, updatedAt: Date.now() };
  const next = [...cards];
  next[index] = updated;
  state.kanbanBoard = { cards: next };
  saveKanbanBoard(state.kanbanBoard);
  return true;
}

export function updateCard(
  state: KanbanState,
  cardId: string,
  patch: Partial<Pick<KanbanCard, "title" | "description" | "priority" | "labels">>,
): boolean {
  const cards = state.kanbanBoard.cards;
  const index = cards.findIndex((c) => c.id === cardId);
  if (index < 0) {
    return false;
  }
  const updated = { ...cards[index], ...patch, updatedAt: Date.now() };
  const next = [...cards];
  next[index] = updated;
  state.kanbanBoard = { cards: next };
  saveKanbanBoard(state.kanbanBoard);
  return true;
}

export function deleteCard(state: KanbanState, cardId: string): boolean {
  const cards = state.kanbanBoard.cards;
  const index = cards.findIndex((c) => c.id === cardId);
  if (index < 0) {
    return false;
  }
  state.kanbanBoard = { cards: cards.filter((c) => c.id !== cardId) };
  saveKanbanBoard(state.kanbanBoard);
  return true;
}

export function setCardProcessing(
  state: KanbanState,
  cardId: string,
  processing: boolean,
): boolean {
  const cards = state.kanbanBoard.cards;
  const index = cards.findIndex((c) => c.id === cardId);
  if (index < 0) {
    return false;
  }
  const updated = { ...cards[index], agentProcessing: processing, updatedAt: Date.now() };
  const next = [...cards];
  next[index] = updated;
  state.kanbanBoard = { cards: next };
  saveKanbanBoard(state.kanbanBoard);
  return true;
}

/** Advance a card to the next column in the pipeline. Returns the new column or null if already done. */
export function advanceCard(state: KanbanState, cardId: string): KanbanColumn | null {
  const cards = state.kanbanBoard.cards;
  const card = cards.find((c) => c.id === cardId);
  if (!card) {
    return null;
  }
  const colIndex = KANBAN_COLUMNS.indexOf(card.column);
  if (colIndex < 0 || colIndex >= KANBAN_COLUMNS.length - 1) {
    return null;
  }
  const nextCol = KANBAN_COLUMNS[colIndex + 1];
  moveCard(state, cardId, nextCol);
  return nextCol;
}

export function getCardsByColumn(board: KanbanBoard, column: KanbanColumn): KanbanCard[] {
  return board.cards.filter((c) => c.column === column);
}

export function findCardByShortId(board: KanbanBoard, shortId: string): KanbanCard | undefined {
  const lower = shortId.toLowerCase();
  return board.cards.find((c) => c.id.toLowerCase().endsWith(lower) || c.id === shortId);
}

export function findCardByTitle(board: KanbanBoard, title: string): KanbanCard | undefined {
  const lower = title.toLowerCase();
  return board.cards.find((c) => c.title.toLowerCase() === lower);
}

export function clearDoneCards(state: KanbanState): number {
  const before = state.kanbanBoard.cards.length;
  state.kanbanBoard = {
    cards: state.kanbanBoard.cards.filter((c) => c.column !== "done"),
  };
  saveKanbanBoard(state.kanbanBoard);
  return before - state.kanbanBoard.cards.length;
}

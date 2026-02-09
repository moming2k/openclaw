import { html, nothing } from "lit";
import {
  COLUMN_LABELS,
  KANBAN_COLUMNS,
  type KanbanBoard,
  type KanbanCard,
  type KanbanColumn,
  type KanbanPriority,
  getCardsByColumn,
} from "../controllers/kanban.ts";

export type KanbanProps = {
  board: KanbanBoard;
  dragCardId: string | null;
  dragOverColumn: KanbanColumn | null;
  editCardId: string | null;
  filterColumn: KanbanColumn | "all";
  filterPriority: KanbanPriority | "all";
  onAddCard: (title: string, column: KanbanColumn) => void;
  onMoveCard: (cardId: string, column: KanbanColumn) => void;
  onDeleteCard: (cardId: string) => void;
  onEditCard: (cardId: string | null) => void;
  onUpdateCard: (
    cardId: string,
    patch: Partial<Pick<KanbanCard, "title" | "description" | "priority">>,
  ) => void;
  onProcessCard: (cardId: string) => void;
  onAdvanceCard: (cardId: string) => void;
  onDragStart: (cardId: string) => void;
  onDragOver: (column: KanbanColumn) => void;
  onDragEnd: () => void;
  onDrop: (column: KanbanColumn) => void;
  onFilterColumnChange: (column: KanbanColumn | "all") => void;
  onFilterPriorityChange: (priority: KanbanPriority | "all") => void;
  onClearDone: () => void;
};

function shortId(id: string): string {
  return id.length > 6 ? id.slice(-6) : id;
}

function priorityBadge(priority: KanbanPriority) {
  const cls = `kanban-priority kanban-priority--${priority}`;
  return html`<span class="${cls}">${priority}</span>`;
}

function renderCardEdit(card: KanbanCard, props: KanbanProps) {
  return html`
    <div class="kanban-card kanban-card--editing">
      <div class="kanban-card__edit-form">
        <label class="kanban-card__edit-label">Title</label>
        <input
          class="kanban-card__edit-input"
          type="text"
          .value=${card.title}
          @change=${(e: Event) => {
            const input = e.target as HTMLInputElement;
            props.onUpdateCard(card.id, { title: input.value });
          }}
        />
        <label class="kanban-card__edit-label">Description</label>
        <textarea
          class="kanban-card__edit-textarea"
          .value=${card.description}
          rows="3"
          @change=${(e: Event) => {
            const textarea = e.target as HTMLTextAreaElement;
            props.onUpdateCard(card.id, { description: textarea.value });
          }}
        ></textarea>
        <label class="kanban-card__edit-label">Priority</label>
        <select
          class="kanban-card__edit-select"
          .value=${card.priority}
          @change=${(e: Event) => {
            const select = e.target as HTMLSelectElement;
            props.onUpdateCard(card.id, { priority: select.value as KanbanPriority });
          }}
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
        <div class="kanban-card__edit-actions">
          <button class="btn btn--sm" @click=${() => props.onEditCard(null)}>Done</button>
        </div>
      </div>
    </div>
  `;
}

function renderCard(card: KanbanCard, props: KanbanProps) {
  if (props.editCardId === card.id) {
    return renderCardEdit(card, props);
  }
  const isProcessing = card.agentProcessing;
  const isLast = card.column === "done";
  return html`
    <div
      class="kanban-card ${isProcessing ? "kanban-card--processing" : ""}"
      draggable="true"
      @dragstart=${(e: DragEvent) => {
        e.dataTransfer?.setData("text/plain", card.id);
        props.onDragStart(card.id);
      }}
      @dragend=${() => props.onDragEnd()}
    >
      <div class="kanban-card__header">
        <span class="kanban-card__id">${shortId(card.id)}</span>
        ${priorityBadge(card.priority)}
        ${
          isProcessing
            ? html`
                <span class="kanban-card__processing-badge">Agent</span>
              `
            : nothing
        }
      </div>
      <div class="kanban-card__title">${card.title}</div>
      ${card.description ? html`<div class="kanban-card__desc">${card.description}</div>` : nothing}
      <div class="kanban-card__actions">
        <button
          class="kanban-card__btn"
          title="Edit card"
          @click=${() => props.onEditCard(card.id)}
        >Edit</button>
        ${
          !isLast
            ? html`<button
              class="kanban-card__btn kanban-card__btn--advance"
              title="Move to next column"
              @click=${() => props.onAdvanceCard(card.id)}
            >Advance</button>`
            : nothing
        }
        ${
          !isProcessing
            ? html`<button
              class="kanban-card__btn kanban-card__btn--process"
              title="Send to agent for processing"
              @click=${() => props.onProcessCard(card.id)}
            >Process</button>`
            : nothing
        }
        <button
          class="kanban-card__btn kanban-card__btn--delete"
          title="Delete card"
          @click=${() => props.onDeleteCard(card.id)}
        >Del</button>
      </div>
    </div>
  `;
}

function renderColumn(column: KanbanColumn, props: KanbanProps) {
  const cards = getCardsByColumn(props.board, column);
  const isDragOver = props.dragOverColumn === column;
  return html`
    <div
      class="kanban-column ${isDragOver ? "kanban-column--drag-over" : ""}"
      @dragover=${(e: DragEvent) => {
        e.preventDefault();
        props.onDragOver(column);
      }}
      @dragleave=${() => props.onDragOver(null as unknown as KanbanColumn)}
      @drop=${(e: DragEvent) => {
        e.preventDefault();
        props.onDrop(column);
      }}
    >
      <div class="kanban-column__header">
        <span class="kanban-column__title">${COLUMN_LABELS[column]}</span>
        <span class="kanban-column__count">${cards.length}</span>
      </div>
      <div class="kanban-column__cards">
        ${cards.map((card) => renderCard(card, props))}
      </div>
      <div class="kanban-column__add">
        <button
          class="kanban-column__add-btn"
          @click=${() => {
            const title = prompt("Card title:");
            if (title?.trim()) {
              props.onAddCard(title.trim(), column);
            }
          }}
        >+ Add Card</button>
      </div>
    </div>
  `;
}

export function renderKanban(props: KanbanProps) {
  const totalCards = props.board.cards.length;
  const doneCount = getCardsByColumn(props.board, "done").length;
  const processingCount = props.board.cards.filter((c) => c.agentProcessing).length;

  return html`
    <div class="kanban-container">
      <div class="kanban-toolbar">
        <div class="kanban-toolbar__stats">
          <span class="kanban-toolbar__stat">${totalCards} card${totalCards !== 1 ? "s" : ""}</span>
          ${
            processingCount > 0
              ? html`<span class="kanban-toolbar__stat kanban-toolbar__stat--processing">${processingCount} processing</span>`
              : nothing
          }
          ${
            doneCount > 0
              ? html`<button class="btn btn--sm btn--muted" @click=${() => props.onClearDone()}>Clear ${doneCount} done</button>`
              : nothing
          }
        </div>
        <div class="kanban-toolbar__hint">
          Drag cards between columns, or use <code>/board</code> commands in chat
        </div>
      </div>
      <div class="kanban-board">
        ${KANBAN_COLUMNS.map((col) => renderColumn(col, props))}
      </div>
    </div>
  `;
}

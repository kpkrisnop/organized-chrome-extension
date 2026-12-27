import { useState, useRef } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { getFaviconUrl, getHost } from "../utils/helpers";

export default function Card({ card, listId, onOpen, onDelete, onEdit }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: card.id,
    data: { type: "card", card, listId },
  });

  const [isEditMode, setIsEditMode] = useState(false);
  const [showDialog, setShowDialog] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const opened = useRef({}); // what the dialog showed first: only what was changed in it is saved
  const hoverTimer = useRef(null);

  const name = card.customTitle || card.title || card.url;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  function handleLinkClick(e) {
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // Chrome opens it in a new tab or window
    e.preventDefault();
    onOpen(card.url);
  }

  function handleActionClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (isEditMode) {
      opened.current = { customTitle: card.customTitle || card.title || "", url: card.url || "" };
      setEditTitle(opened.current.customTitle);
      setEditUrl(opened.current.url);
      setShowDialog(true);
      setIsEditMode(false);
      clearTimeout(hoverTimer.current);
    } else {
      onDelete(card.id);
    }
  }

  function handleActionMouseEnter() {
    hoverTimer.current = setTimeout(() => setIsEditMode(true), 1000);
  }

  function handleActionMouseLeave() {
    clearTimeout(hoverTimer.current);
    setIsEditMode(false);
  }

  function handleSaveEdit() {
    const changes = {};
    if (editTitle !== opened.current.customTitle) changes.customTitle = editTitle.trim();
    if (editUrl !== opened.current.url && editUrl.trim()) changes.url = editUrl.trim();
    if (Object.keys(changes).length) onEdit(card.id, changes);
    setShowDialog(false);
  }

  function handleDialogKeyDown(e) {
    if (e.key === "Enter") handleSaveEdit();
    if (e.key === "Escape") setShowDialog(false);
  }

  return (
    <>
      <div
        ref={setNodeRef}
        style={style}
        className={`card${isDragging ? " card--dragging" : ""}`}
        {...attributes}
        {...listeners}
      >
        <img
          src={card.favIconUrl || getFaviconUrl(card.url)}
          className="card-favicon"
          alt=""
          onError={(e) => {
            e.target.style.display = "none";
          }}
        />
        <div className="card-text">
          <a
            href={card.url}
            className="card-link"
            title={`${name}\n${card.url}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleLinkClick}
            draggable={false}
          >
            {name}
          </a>
          <span className="card-host">{getHost(card.url)}</span>
        </div>
        <button
          className={`card-action${isEditMode ? " card-action--edit" : ""}`}
          onClick={handleActionClick}
          onMouseEnter={handleActionMouseEnter}
          onMouseLeave={handleActionMouseLeave}
          title={isEditMode ? "Edit" : "Remove"}
        >
          {isEditMode ? (
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"
              />
            </svg>
          ) : (
            "×"
          )}
        </button>
      </div>

      {showDialog && (
        <div
          className="edit-dialog-overlay"
          onClick={() => setShowDialog(false)}
        >
          <div className="edit-dialog" onClick={(e) => e.stopPropagation()}>
            <p className="edit-dialog-title">Edit Link</p>
            <label className="edit-dialog-label">Title</label>
            <input
              className="edit-dialog-input"
              value={editTitle}
              autoFocus
              onChange={(e) => setEditTitle(e.target.value)}
              onKeyDown={handleDialogKeyDown}
            />
            <label className="edit-dialog-label">URL</label>
            <input
              className="edit-dialog-input"
              value={editUrl}
              onChange={(e) => setEditUrl(e.target.value)}
              onKeyDown={handleDialogKeyDown}
            />
            <div className="edit-dialog-actions">
              <button className="card-input-save" onClick={handleSaveEdit}>
                Save
              </button>
              <button
                className="card-input-cancel"
                onClick={() => setShowDialog(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

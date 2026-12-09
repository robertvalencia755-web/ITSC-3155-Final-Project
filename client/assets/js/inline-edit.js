import { createElement, Pencil, Check, X, Trash2 } from "lucide";
import "../css/inline-edit.css";

/**
 * Attaches an admin pencil button next to `element` that opens a seamless
 * inline editor in place when clicked. Idempotent if called multiple times.
 */
export function attachInlineEdit({
    element,
    type = "text",
    getValue,
    getOptions,
    ariaLabel,
    placeholder = "",
    maxLength,
    onSave,
}) {
    if (!element || element.parentElement?.classList.contains("editable-field")) {
        return;
    }

    const wrapper = document.createElement("div");
    wrapper.className = "editable-field";
    element.parentNode.insertBefore(wrapper, element);
    wrapper.appendChild(element);

    const pencilBtn = document.createElement("button");
    pencilBtn.type = "button";
    pencilBtn.className = "admin-edit-pencil-btn";
    pencilBtn.setAttribute("aria-label", ariaLabel);
    pencilBtn.title = ariaLabel;

    const pencilIcon = createElement(Pencil);
    pencilIcon.setAttribute("aria-hidden", "true");
    pencilBtn.appendChild(pencilIcon);
    wrapper.appendChild(pencilBtn);

    let activeForm = null;

    function closeEditor() {
        if (activeForm) {
            activeForm.remove();
            activeForm = null;
        }
        element.hidden = false;
        pencilBtn.hidden = false;
    }

    pencilBtn.addEventListener("click", async () => {
        if (activeForm) return;

        element.hidden = true;
        pencilBtn.hidden = true;

        const form = document.createElement("form");
        form.className = "inline-edit-form";
        form.noValidate = true;

        let inputEl;
        if (type === "select") {
            inputEl = document.createElement("select");
            inputEl.className = "inline-edit-select";
            inputEl.setAttribute("aria-label", ariaLabel);

            const options = typeof getOptions === "function" ? await getOptions() : [];
            const currentVal = String(getValue() ?? "");
            options.forEach((opt) => {
                const optionEl = document.createElement("option");
                optionEl.value = String(opt.value);
                optionEl.textContent = opt.label;
                if (String(opt.value) === currentVal) {
                    optionEl.selected = true;
                }
                inputEl.appendChild(optionEl);
            });
        } else {
            inputEl = document.createElement("input");
            inputEl.type = "text";
            inputEl.className = "inline-edit-input";
            inputEl.value = String(getValue() ?? "");
            inputEl.placeholder = placeholder;
            inputEl.setAttribute("aria-label", ariaLabel);
            if (maxLength) {
                inputEl.maxLength = maxLength;
            }
        }

        const saveBtn = document.createElement("button");
        saveBtn.type = "submit";
        saveBtn.className = "inline-edit-action-btn inline-edit-save-btn";
        saveBtn.setAttribute("aria-label", "Save");
        saveBtn.title = "Save";
        const checkIcon = createElement(Check);
        checkIcon.setAttribute("aria-hidden", "true");
        saveBtn.appendChild(checkIcon);

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "inline-edit-action-btn inline-edit-cancel-btn";
        cancelBtn.setAttribute("aria-label", "Cancel");
        cancelBtn.title = "Cancel";
        const xIcon = createElement(X);
        xIcon.setAttribute("aria-hidden", "true");
        cancelBtn.appendChild(xIcon);

        const errorEl = document.createElement("span");
        errorEl.className = "inline-edit-error";
        errorEl.setAttribute("role", "alert");
        errorEl.hidden = true;

        form.append(inputEl, saveBtn, cancelBtn, errorEl);
        wrapper.appendChild(form);
        activeForm = form;

        inputEl.focus();
        if (inputEl instanceof HTMLInputElement) {
            inputEl.select();
        }

        cancelBtn.addEventListener("click", () => {
            closeEditor();
            pencilBtn.focus();
        });

        inputEl.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                e.preventDefault();
                closeEditor();
                pencilBtn.focus();
            }
        });

        form.addEventListener("submit", async (e) => {
            e.preventDefault();
            errorEl.hidden = true;
            errorEl.textContent = "";

            const nextValue = inputEl.value;
            inputEl.disabled = true;
            saveBtn.disabled = true;
            cancelBtn.disabled = true;

            try {
                await onSave(nextValue);
                closeEditor();
            } catch (error) {
                errorEl.textContent = error?.message || "Failed to save changes.";
                errorEl.hidden = false;
                inputEl.disabled = false;
                saveBtn.disabled = false;
                cancelBtn.disabled = false;
                inputEl.focus();
            }
        });
    });
}

/**
 * Creates an edit button for a review author to open the review editor.
 */
export function createEditReviewButton({ onClick }) {
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "review-edit-btn";
    editBtn.setAttribute("aria-label", "Edit review");
    editBtn.title = "Edit review";

    const pencilIcon = createElement(Pencil);
    pencilIcon.setAttribute("aria-hidden", "true");
    const btnLabel = document.createElement("span");
    btnLabel.textContent = "Edit";
    editBtn.append(pencilIcon, btnLabel);

    editBtn.addEventListener("click", () => {
        if (typeof onClick === "function") {
            onClick();
        }
    });

    return editBtn;
}

/**
 * Creates a delete button with an inline two-step confirmation
 * for removing a review directly from the course page.
 */
export function createAdminDeleteReviewControl({ onDelete, onError }) {
    const container = document.createElement("div");
    container.className = "review-delete-control";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "review-delete-btn";
    deleteBtn.setAttribute("aria-label", "Delete review");
    deleteBtn.title = "Delete review";

    const trashIcon = createElement(Trash2);
    trashIcon.setAttribute("aria-hidden", "true");
    const btnLabel = document.createElement("span");
    btnLabel.textContent = "Delete";
    deleteBtn.append(trashIcon, btnLabel);

    const confirmBox = document.createElement("div");
    confirmBox.className = "review-delete-confirm";
    confirmBox.hidden = true;

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "review-delete-confirm-btn";
    confirmBtn.textContent = "Confirm Delete";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "review-delete-cancel-btn";
    cancelBtn.textContent = "Cancel";

    confirmBox.append(confirmBtn, cancelBtn);
    container.append(deleteBtn, confirmBox);

    deleteBtn.addEventListener("click", () => {
        deleteBtn.hidden = true;
        confirmBox.hidden = false;
        cancelBtn.focus();
    });

    cancelBtn.addEventListener("click", () => {
        confirmBox.hidden = true;
        deleteBtn.hidden = false;
        deleteBtn.focus();
    });

    confirmBtn.addEventListener("click", async () => {
        confirmBtn.disabled = true;
        cancelBtn.disabled = true;
        confirmBtn.textContent = "Deleting...";

        try {
            await onDelete();
        } catch (error) {
            confirmBtn.disabled = false;
            cancelBtn.disabled = false;
            confirmBtn.textContent = "Confirm Delete";
            confirmBox.hidden = true;
            deleteBtn.hidden = false;
            if (typeof onError === "function") {
                onError(error?.message || "Failed to delete review.");
            }
        }
    });

    return container;
}

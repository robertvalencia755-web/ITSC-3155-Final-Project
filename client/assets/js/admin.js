import { API_URL } from "./session.js";

const status = document.querySelector("#admin-status");
const content = document.querySelector("#admin-content");
const welcome = document.querySelector("#admin-welcome");

const filterButtons = document.querySelectorAll("[data-status-filter]");
const pendingCountPill = document.querySelector("#pending-requests-count");
const feedbackBox = document.querySelector("#admin-requests-feedback");
const requestsContainer = document.querySelector("#course-requests-container");

const approveModal = document.querySelector("#approve-request-modal");
const approveModalClose = document.querySelector("#approve-modal-close");
const approveModalCancel = document.querySelector("#approve-modal-cancel");
const approveModalSummary = document.querySelector("#approve-modal-summary");
const approveDuplicateWarning = document.querySelector("#approve-duplicate-warning");
const approveForm = document.querySelector("#approve-request-form");
const approveCodeInput = document.querySelector("#approve-course-code");
const approveModalError = document.querySelector("#approve-modal-error");
const approveSubmitBtn = document.querySelector("#approve-modal-submit");

const rejectModal = document.querySelector("#reject-request-modal");
const rejectModalClose = document.querySelector("#reject-modal-close");
const rejectModalCancel = document.querySelector("#reject-modal-cancel");
const rejectModalSummary = document.querySelector("#reject-modal-summary");
const rejectForm = document.querySelector("#reject-request-form");
const rejectReasonInput = document.querySelector("#reject-reason-input");
const rejectModalError = document.querySelector("#reject-modal-error");
const rejectSubmitBtn = document.querySelector("#reject-modal-submit");

let currentFilter = "all";
let activeApproveRequest = null;
let activeRejectRequest = null;

function formatDate(isoString) {
    if (!isoString) return "N/A";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "N/A";
    return date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

function showFeedback(message, type) {
    if (!feedbackBox) return;
    feedbackBox.textContent = message;
    feedbackBox.className = `admin-feedback ${type}`;
    feedbackBox.hidden = false;
}

function clearFeedback() {
    if (!feedbackBox) return;
    feedbackBox.textContent = "";
    feedbackBox.hidden = true;
}

function formatDuplicateText(matches) {
    if (!Array.isArray(matches) || matches.length === 0) return "";
    const summary = matches
        .map((m) => `${m.course_code} – ${m.course_name} (${m.department_name})`)
        .join("; ");
    return `Potential duplicate in catalogue: ${summary}`;
}

async function loadCourseRequests() {
    if (!requestsContainer) return;

    requestsContainer.replaceChildren();
    const loading = document.createElement("p");
    loading.className = "empty-requests-state";
    loading.textContent = "Loading course requests...";
    requestsContainer.appendChild(loading);

    try {
        const [filteredRes, allPendingRes] = await Promise.all([
            fetch(`${API_URL}/admin/course-requests?status=${encodeURIComponent(currentFilter)}`, {
                credentials: "include",
            }),
            currentFilter === "pending"
                ? Promise.resolve(null)
                : fetch(`${API_URL}/admin/course-requests?status=pending`, {
                      credentials: "include",
                  }),
        ]);

        if (!filteredRes.ok) {
            const errData = await filteredRes.json().catch(() => ({}));
            throw new Error(errData.error || "Unable to load course requests.");
        }

        const requests = await filteredRes.json();

        let pendingCount = 0;
        if (currentFilter === "pending") {
            pendingCount = requests.length;
        } else if (allPendingRes && allPendingRes.ok) {
            const pendingList = await allPendingRes.json();
            pendingCount = pendingList.length;
        } else {
            pendingCount = requests.filter((r) => r.status === "Pending").length;
        }

        if (pendingCountPill) {
            pendingCountPill.textContent = `${pendingCount} Pending`;
        }

        renderRequestsTable(requests);
    } catch (error) {
        console.error("Failed to load course requests:", error);
        requestsContainer.replaceChildren();
        const errEl = document.createElement("p");
        errEl.className = "empty-requests-state";
        errEl.textContent = error.message || "Unable to load course requests.";
        requestsContainer.appendChild(errEl);
    }
}

function renderRequestsTable(requests) {
    requestsContainer.replaceChildren();

    if (!Array.isArray(requests) || requests.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty-requests-state";
        empty.textContent =
            currentFilter === "all"
                ? "No course requests have been submitted yet."
                : `No ${currentFilter} course requests found.`;
        requestsContainer.appendChild(empty);
        return;
    }

    const table = document.createElement("table");
    table.className = "requests-table";

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");
    const headers = [
        "Course Name",
        "Course Code",
        "Department",
        "Description",
        "Requesting Student",
        "Date Submitted",
        "Current Status",
        "Actions",
    ];
    headers.forEach((label) => {
        const th = document.createElement("th");
        th.textContent = label;
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);

    const tbody = document.createElement("tbody");

    requests.forEach((reqItem) => {
        const tr = document.createElement("tr");
        if (reqItem.status === "Pending") {
            tr.className = "row-pending";
        }

        // Course Name
        const nameTd = document.createElement("td");
        nameTd.dataset.label = "Course Name";
        const titleEl = document.createElement("div");
        titleEl.className = "course-title-cell";
        titleEl.textContent = reqItem.course_name;
        nameTd.appendChild(titleEl);

        if (reqItem.status === "Pending" && reqItem.duplicate_matches?.length > 0) {
            const dupWarning = document.createElement("div");
            dupWarning.className = "duplicate-warning";
            dupWarning.textContent = formatDuplicateText(reqItem.duplicate_matches);
            nameTd.appendChild(dupWarning);
        }

        // Course Code
        const codeTd = document.createElement("td");
        codeTd.dataset.label = "Course Code";
        if (reqItem.course_code) {
            const badge = document.createElement("span");
            badge.className = "code-badge";
            badge.textContent = reqItem.course_code;
            codeTd.appendChild(badge);
        } else {
            const muted = document.createElement("span");
            muted.className = "code-muted";
            muted.textContent = "Not provided";
            codeTd.appendChild(muted);
        }

        // Department
        const deptTd = document.createElement("td");
        deptTd.dataset.label = "Department";
        deptTd.textContent = reqItem.department_name;

        // Description (+ optional reason)
        const descTd = document.createElement("td");
        descTd.dataset.label = "Description";
        descTd.className = "description-cell";
        const descText = document.createElement("div");
        descText.textContent = reqItem.course_description;
        descTd.appendChild(descText);

        if (reqItem.reason) {
            const reasonDiv = document.createElement("div");
            reasonDiv.className = "reason-note";
            const strong = document.createElement("strong");
            strong.textContent = "Reason: ";
            reasonDiv.append(strong, document.createTextNode(reqItem.reason));
            descTd.appendChild(reasonDiv);
        }

        // Requesting Student
        const studentTd = document.createElement("td");
        studentTd.dataset.label = "Requesting Student";
        const studentName = document.createElement("div");
        studentName.textContent = reqItem.student_username;
        const studentEmail = document.createElement("div");
        studentEmail.className = "student-meta";
        studentEmail.textContent = reqItem.student_email;
        studentTd.append(studentName, studentEmail);

        // Date Submitted
        const dateTd = document.createElement("td");
        dateTd.dataset.label = "Date Submitted";
        dateTd.textContent = formatDate(reqItem.created_at);

        // Current Status (+ audit info)
        const statusTd = document.createElement("td");
        statusTd.dataset.label = "Current Status";
        const statusBadge = document.createElement("span");
        statusBadge.className = `status-badge status-${reqItem.status.toLowerCase()}`;
        statusBadge.textContent = reqItem.status;
        statusTd.appendChild(statusBadge);

        if (reqItem.reviewed_at) {
            const audit = document.createElement("div");
            audit.className = "review-audit";
            const reviewerName = reqItem.reviewed_by_username || "Admin";
            audit.textContent = `By ${reviewerName} on ${formatDate(reqItem.reviewed_at)}`;
            statusTd.appendChild(audit);
        }
        if (reqItem.status === "Rejected" && reqItem.rejection_reason) {
            const rejNote = document.createElement("div");
            rejNote.className = "review-audit";
            rejNote.textContent = `Reason: ${reqItem.rejection_reason}`;
            statusTd.appendChild(rejNote);
        }

        // Actions
        const actionsTd = document.createElement("td");
        actionsTd.dataset.label = "Actions";
        if (reqItem.status === "Pending") {
            const btnGroup = document.createElement("div");
            btnGroup.className = "action-buttons";

            const approveBtn = document.createElement("button");
            approveBtn.type = "button";
            approveBtn.className = "admin-btn admin-btn-approve";
            approveBtn.textContent = "Approve";
            approveBtn.addEventListener("click", () => openApproveModal(reqItem));

            const rejectBtn = document.createElement("button");
            rejectBtn.type = "button";
            rejectBtn.className = "admin-btn admin-btn-reject";
            rejectBtn.textContent = "Reject";
            rejectBtn.addEventListener("click", () => openRejectModal(reqItem));

            btnGroup.append(approveBtn, rejectBtn);
            actionsTd.appendChild(btnGroup);
        } else {
            const doneText = document.createElement("span");
            doneText.className = "code-muted";
            doneText.textContent = "Reviewed";
            actionsTd.appendChild(doneText);
        }

        tr.append(nameTd, codeTd, deptTd, descTd, studentTd, dateTd, statusTd, actionsTd);
        tbody.appendChild(tr);
    });

    table.append(thead, tbody);
    requestsContainer.appendChild(table);
}

// ── Approve Modal ────────────────────────────────────────────────────────────

function openApproveModal(reqItem) {
    if (!approveModal) return;
    activeApproveRequest = reqItem;

    if (approveModalError) {
        approveModalError.textContent = "";
        approveModalError.hidden = true;
    }

    if (approveModalSummary) {
        approveModalSummary.replaceChildren();
        const line1 = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = reqItem.course_name;
        line1.append(strong, document.createTextNode(` (${reqItem.department_name})`));

        const line2 = document.createElement("div");
        line2.className = "student-meta";
        line2.textContent = `Requested by ${reqItem.student_username} on ${formatDate(reqItem.created_at)}`;
        approveModalSummary.append(line1, line2);
    }

    if (approveDuplicateWarning) {
        const warningText = formatDuplicateText(reqItem.duplicate_matches);
        if (warningText) {
            approveDuplicateWarning.textContent = `${warningText}. Please verify before approving.`;
            approveDuplicateWarning.hidden = false;
        } else {
            approveDuplicateWarning.textContent = "";
            approveDuplicateWarning.hidden = true;
        }
    }

    if (approveCodeInput) {
        approveCodeInput.value = reqItem.course_code || "";
    }

    if (approveSubmitBtn) {
        approveSubmitBtn.disabled = false;
        approveSubmitBtn.textContent = "Approve & Add Course";
    }

    approveModal.hidden = false;
    approveCodeInput?.focus();
}

function closeApproveModal() {
    if (!approveModal) return;
    approveModal.hidden = true;
    activeApproveRequest = null;
    if (approveModalError) {
        approveModalError.textContent = "";
        approveModalError.hidden = true;
    }
}

if (approveModalClose) approveModalClose.addEventListener("click", closeApproveModal);
if (approveModalCancel) approveModalCancel.addEventListener("click", closeApproveModal);
if (approveModal) {
    approveModal.addEventListener("click", (e) => {
        if (e.target === approveModal) closeApproveModal();
    });
}

if (approveForm) {
    approveForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!activeApproveRequest) return;

        const courseCode = approveCodeInput?.value.trim() ?? "";
        if (!courseCode) {
            if (approveModalError) {
                approveModalError.textContent = "Please enter a course code before approving.";
                approveModalError.hidden = false;
            }
            approveCodeInput?.focus();
            return;
        }

        if (approveSubmitBtn) {
            approveSubmitBtn.disabled = true;
            approveSubmitBtn.textContent = "Approving...";
        }

        try {
            const response = await fetch(
                `${API_URL}/admin/course-requests/${activeApproveRequest.request_id}/approve`,
                {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ course_code: courseCode }),
                }
            );

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || "Unable to approve course request.");
            }

            const approvedName = activeApproveRequest.course_name;
            closeApproveModal();
            showFeedback(
                `Approved "${approvedName}" and added ${data.course?.course_code || courseCode} to the catalogue.`,
                "success"
            );
            await loadCourseRequests();
        } catch (error) {
            if (approveModalError) {
                approveModalError.textContent = error.message || "Unable to approve course request.";
                approveModalError.hidden = false;
            }
        } finally {
            if (approveSubmitBtn) {
                approveSubmitBtn.disabled = false;
                approveSubmitBtn.textContent = "Approve & Add Course";
            }
        }
    });
}

// ── Reject Modal ─────────────────────────────────────────────────────────────

function openRejectModal(reqItem) {
    if (!rejectModal) return;
    activeRejectRequest = reqItem;

    if (rejectModalError) {
        rejectModalError.textContent = "";
        rejectModalError.hidden = true;
    }

    if (rejectModalSummary) {
        rejectModalSummary.replaceChildren();
        const strong = document.createElement("strong");
        strong.textContent = reqItem.course_name;
        const codePart = reqItem.course_code ? ` (${reqItem.course_code})` : "";
        rejectModalSummary.append(
            strong,
            document.createTextNode(`${codePart} — ${reqItem.department_name}`)
        );
    }

    if (rejectReasonInput) {
        rejectReasonInput.value = "";
    }

    if (rejectSubmitBtn) {
        rejectSubmitBtn.disabled = false;
        rejectSubmitBtn.textContent = "Reject Request";
    }

    rejectModal.hidden = false;
    rejectReasonInput?.focus();
}

function closeRejectModal() {
    if (!rejectModal) return;
    rejectModal.hidden = true;
    activeRejectRequest = null;
    if (rejectModalError) {
        rejectModalError.textContent = "";
        rejectModalError.hidden = true;
    }
}

if (rejectModalClose) rejectModalClose.addEventListener("click", closeRejectModal);
if (rejectModalCancel) rejectModalCancel.addEventListener("click", closeRejectModal);
if (rejectModal) {
    rejectModal.addEventListener("click", (e) => {
        if (e.target === rejectModal) closeRejectModal();
    });
}

if (rejectForm) {
    rejectForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!activeRejectRequest) return;

        if (rejectSubmitBtn) {
            rejectSubmitBtn.disabled = true;
            rejectSubmitBtn.textContent = "Rejecting...";
        }

        try {
            const response = await fetch(
                `${API_URL}/admin/course-requests/${activeRejectRequest.request_id}/reject`,
                {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        rejection_reason: rejectReasonInput?.value.trim() || null,
                    }),
                }
            );

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || "Unable to reject course request.");
            }

            const rejectedName = activeRejectRequest.course_name;
            closeRejectModal();
            showFeedback(`Rejected request for "${rejectedName}".`, "success");
            await loadCourseRequests();
        } catch (error) {
            if (rejectModalError) {
                rejectModalError.textContent = error.message || "Unable to reject course request.";
                rejectModalError.hidden = false;
            }
        } finally {
            if (rejectSubmitBtn) {
                rejectSubmitBtn.disabled = false;
                rejectSubmitBtn.textContent = "Reject Request";
            }
        }
    });
}

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        if (approveModal && !approveModal.hidden) closeApproveModal();
        if (rejectModal && !rejectModal.hidden) closeRejectModal();
    }
});

filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        const nextFilter = btn.dataset.statusFilter || "all";
        if (nextFilter === currentFilter) return;

        currentFilter = nextFilter;
        filterButtons.forEach((b) => b.classList.toggle("active", b === btn));
        clearFeedback();
        loadCourseRequests();
    });
});

// ── Admin Auth Check & Initialization ────────────────────────────────────────

async function initializeAdmin() {
    try {
        const response = await fetch(`${API_URL}/admin/status`, {
            credentials: "include",
        });

        if (response.status === 401) {
            window.location.replace(
                "/pages/auth/logIn_page.html?next=/pages/admin.html"
            );
            return;
        }

        if (response.status === 403) {
            status.textContent =
                "Access denied. Administrator privileges are required.";
            return;
        }

        if (!response.ok) {
            throw new Error("Unable to verify administrator access.");
        }

        const data = await response.json();

        status.textContent = "Administrator access granted.";
        welcome.textContent = `Welcome, ${data.user.username}!`;

        content.hidden = false;
        await loadCourseRequests();
    } catch (error) {
        status.textContent =
            "Unable to verify administrator access. Please try again later.";

        console.error(error);
    }
}

initializeAdmin();

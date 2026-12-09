  import { API_URL } from "./session.js";

  const status = document.querySelector("#admin-status");
  const content = document.querySelector("#admin-content");
  const welcome = document.querySelector("#admin-welcome");

  const usersList = document.querySelector("#users-list");
  const totalUsers = document.querySelector("#total-users");
  const totalAdmins = document.querySelector("#total-admins");
  const totalRequests = document.querySelector("#total-requests");
  const feedback = document.querySelector("#admin-feedback");

  const pendingCountPill =
  document.querySelector("#pending-requests-count");
  const feedbackBox = document.querySelector("#admin-requests-feedback");
  const requestsContainer =
  document.querySelector("#course-requests-container");

  const seeAllUsersBtn = document.querySelector("#see-all-users");
  const seeAllCourseRequestsBtn = document.querySelector("#see-all-course-requests");
  const seeAllProfRequestsBtn = document.querySelector("#see-all-prof-requests");

  const seeAllModal = document.querySelector("#see-all-modal");
  const seeAllModalTitle = document.querySelector("#see-all-modal-title");
  const seeAllModalSubtitle = document.querySelector("#see-all-modal-subtitle");
  const seeAllModalClose = document.querySelector("#see-all-modal-close");
  const seeAllFilterToolbar = document.querySelector("#see-all-filter-toolbar");
  const seeAllFilterButtons = document.querySelectorAll("[data-see-all-filter]");
  const seeAllModalFeedback = document.querySelector("#see-all-modal-feedback");
  const seeAllModalBody = document.querySelector("#see-all-modal-body");

  const approveModal = document.querySelector("#approve-request-modal");
  const approveModalClose = document.querySelector("#approve-modal-close");
  const approveModalCancel =
  document.querySelector("#approve-modal-cancel");
  const approveModalSummary =
  document.querySelector("#approve-modal-summary");
  const approveDuplicateWarning =
  document.querySelector("#approve-duplicate-warning");
  const approveForm = document.querySelector("#approve-request-form");
  const approveCodeInput = document.querySelector("#approve-course-code");
  const approveModalError = document.querySelector("#approve-modal-error");
  const approveSubmitBtn = document.querySelector("#approve-modal-submit");

  const rejectModal = document.querySelector("#reject-request-modal");
  const rejectModalClose = document.querySelector("#reject-modal-close");
  const rejectModalCancel = document.querySelector("#reject-modal-cancel");
  const rejectModalSummary =
  document.querySelector("#reject-modal-summary");
  const rejectForm = document.querySelector("#reject-request-form");
  const rejectReasonInput = document.querySelector("#reject-reason-input");
  const rejectModalError = document.querySelector("#reject-modal-error");
  const rejectSubmitBtn = document.querySelector("#reject-modal-submit");

  const PREVIEW_LIMIT = 4;

  let currentAdminId = null;
  let busy = false;
  let allUsers = [];
  let allCourseRequests = [];
  let allProfessorRequests = [];
  let activeSeeAllType = null;
  let seeAllFilter = "all";
  let activeApproveRequest = null;
  let activeRejectRequest = null;

  function sortByMostRecent(items, idField) {
      return [...items].sort((a, b) => {
          const timeA = a?.created_at ? new Date(a.created_at).getTime() : 0;
          const timeB = b?.created_at ? new Date(b.created_at).getTime() : 0;
          if (timeB !== timeA) return timeB - timeA;
          return (b?.[idField] ?? 0) - (a?.[idField] ?? 0);
      });
  }

  // Make authenticated administrator requests.
  async function adminRequest(path, method = "GET") {
      const response = await fetch(`${API_URL}/admin${path}`, {
          method,
          credentials: "include"
      });

      if (response.status === 401) {
          content.hidden = true;

          window.location.replace(
              "/pages/auth/logIn_page.html?next=/pages/admin.html"
          );

          throw new Error("Your session has expired.");
      }

      if (response.status === 403) {
          // Recheck access because some actions are forbidden
          // even for administrators.
          const access = await fetch(`${API_URL}/admin/status`, {
              credentials: "include"
          });

          if (access.status === 401 || access.status === 403) {
              content.hidden = true;
              status.textContent = "Administrator access is required.";
          }
      }

      const data = await response.json().catch(() => null);

      if (!response.ok) {
          throw new Error(data?.error || "The request could not be completed.");
      }

      return data;
  }

  // Display success or error feedback for user management.
  function showFeedback(message, isError = false) {
      feedback.textContent = message;
      feedback.classList.toggle("error", isError);
      feedback.hidden = false;
      if (activeSeeAllType === "users" && seeAllModalFeedback) {
          seeAllModalFeedback.textContent = message;
          seeAllModalFeedback.className = `admin-feedback ${isError ? "error" : "success"}`;
          seeAllModalFeedback.hidden = false;
      }
  }

  // Display success or error feedback for course requests.
  function showRequestFeedback(message, type) {
      if (feedbackBox) {
          feedbackBox.textContent = message;
          feedbackBox.className = `admin-feedback ${type}`;
          feedbackBox.hidden = false;
      }
      if (activeSeeAllType === "course-requests" && seeAllModalFeedback) {
          seeAllModalFeedback.textContent = message;
          seeAllModalFeedback.className = `admin-feedback ${type}`;
          seeAllModalFeedback.hidden = false;
      }
  }

  function clearSeeAllFeedback() {
      if (!seeAllModalFeedback) return;
      seeAllModalFeedback.textContent = "";
      seeAllModalFeedback.hidden = true;
  }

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

  function formatDuplicateText(matches) {
      if (!Array.isArray(matches) || matches.length === 0) return "";
      const summary = matches
          .map((m) => `${m.course_code} – ${m.course_name}
          (${m.department_name})`)
          .join("; ");
      return `Potential duplicate in catalogue: ${summary}`;
  }

  // Create safe table cells.
  function createCell(value) {
      const cell = document.createElement("td");
      cell.textContent = value ?? "—";
      return cell;
  }

  // Create role and verification labels.
  function createLabel(text, className = "") {
      const label = document.createElement("span");
      label.className = `role-label ${className}`;
      label.textContent = text;
      return label;
  }

  // Create an action button.
  function createButton(text, handler, className = "") {
      const button = document.createElement("button");

      button.type = "button";
      button.className = `admin-button ${className}`;
      button.textContent = text;

      button.addEventListener("click", handler);

      return button;
  }

  // Display loading, empty, or error messages inside a table.
  function showTableMessage(table, message) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");

      cell.colSpan = 5;
      cell.className = "empty-state";
      cell.textContent = message;

      row.appendChild(cell);
      table.replaceChildren(row);
  }

  function renderUsersRows(tbody, users) {
      tbody.replaceChildren();

      if (users.length === 0) {
          showTableMessage(tbody, "No user accounts found.");
          return;
      }

      users.forEach(user => {
          const row = document.createElement("tr");

          const username = user.user_id === currentAdminId
              ? `${user.username} (You)`
              : user.username;

          row.appendChild(createCell(username));
          row.appendChild(createCell(user.email));

          const roleCell = document.createElement("td");

          roleCell.appendChild(
              createLabel(
                  user.is_admin ? "Admin" : "User",
                  user.is_admin ? "administrator" : ""
              )
          );

          row.appendChild(roleCell);

          const verificationCell = document.createElement("td");

          verificationCell.appendChild(
              createLabel(
                  user.uncc_verified_at ? "Verified" : "Unverified",
                  user.uncc_verified_at ? "verified" : ""
              )
          );

          row.appendChild(verificationCell);

          const actionCell = document.createElement("td");
          const actions = document.createElement("div");

          actions.className = "admin-actions";

          if (user.is_admin || user.user_id === currentAdminId) {
              const message = document.createElement("span");

              message.className = "protected-account";
              message.textContent = "Protected account";

              actions.appendChild(message);
          } else {
              const promoteButton = createButton(
                  "Promote to Admin",
                  () => promoteUser(user)
              );

              const deleteButton = createButton(
                  "Delete",
                  () => deleteUser(user),
                  "danger"
              );

              promoteButton.setAttribute(
                  "aria-label",
                  `Promote ${user.username} to administrator`
              );

              deleteButton.setAttribute(
                  "aria-label",
                  `Delete account for ${user.username}`
              );

              actions.append(promoteButton, deleteButton);
          }

          actionCell.appendChild(actions);
          row.appendChild(actionCell);

          tbody.appendChild(row);
      });
  }

  function renderUsersTable(container, users) {
      container.replaceChildren();

      const tableWrap = document.createElement("div");
      tableWrap.className = "table-container";
      tableWrap.tabIndex = 0;
      tableWrap.setAttribute("role", "region");
      tableWrap.setAttribute("aria-label", "All user accounts");

      const table = document.createElement("table");
      table.className = "admin-table";

      const thead = document.createElement("thead");
      const headerRow = document.createElement("tr");
      ["Username", "Email", "Role", "Verification", "Actions"].forEach((label) => {
          const th = document.createElement("th");
          th.scope = "col";
          th.textContent = label;
          headerRow.appendChild(th);
      });
      thead.appendChild(headerRow);

      const tbody = document.createElement("tbody");
      renderUsersRows(tbody, users);

      table.append(thead, tbody);
      tableWrap.appendChild(table);
      container.appendChild(tableWrap);
  }

  // Retrieve and display all users (limited to most recent 4 on main dashboard).
  async function loadUsers() {
      try {
          const users = await adminRequest("/users");
          allUsers = sortByMostRecent(Array.isArray(users) ? users : [], "user_id");

          totalUsers.textContent = allUsers.length;

          totalAdmins.textContent = allUsers.filter(
              user => user.is_admin
          ).length;

          renderUsersRows(usersList, allUsers.slice(0, PREVIEW_LIMIT));

          if (activeSeeAllType === "users") {
              renderSeeAllModalBody();
          }

      } catch (error) {
          allUsers = [];
          totalUsers.textContent = "—";
          totalAdmins.textContent = "—";

          showTableMessage(usersList, "Unable to load user accounts.");
          showFeedback(error.message, true);
      }
  }

  // Prevent overlapping dashboard actions.
  async function runAction(action) {
      if (busy) return;

      busy = true;

      content.querySelectorAll("button").forEach(button => {
          button.disabled = true;
      });

      try {
          await action();
      } catch (error) {
          showFeedback(error.message, true);
      } finally {
          busy = false;

          content.querySelectorAll("button").forEach(button => {
              button.disabled = false;
          });
      }
  }

  // Promote a regular user.
  async function promoteUser(user) {
      if (busy) return;

      const confirmed = window.confirm(
          `Promote ${user.username} to administrator?\n\n` +
          "This grants access to administrative tools, including " +
          "user management and course approval."
      );

      if (!confirmed) return;

      await runAction(async () => {
          await adminRequest(
              `/users/${user.user_id}/promote`,
              "PATCH"
          );

          showFeedback(`${user.username} is now an administrator.`);

          await loadUsers();
      });
  }

  // Delete a regular user account.
  async function deleteUser(user) {
      if (busy) return;

      const confirmed = window.confirm(
          `Permanently delete ${user.username}?\n\n` +
          "Their account, reviews, and sessions will be removed. " +
          "This action cannot be undone."
      );

      if (!confirmed) return;

      await runAction(async () => {
          await adminRequest(`/users/${user.user_id}`, "DELETE");

          showFeedback(`${user.username}'s account was deleted.`);

          await Promise.all([loadUsers(), loadCourseRequests()]);
      });
  }

  // ── Course Requests Management ───────────────────────────────────────────────

  async function loadCourseRequests() {
      if (!requestsContainer) return;

      requestsContainer.replaceChildren();
      const loading = document.createElement("p");
      loading.className = "empty-requests-state";
      loading.textContent = "Loading course requests...";
      requestsContainer.appendChild(loading);

      try {
          const response = await fetch(`${API_URL}/admin/course-requests?status=all`, {
              credentials: "include",
          });

          if (!response.ok) {
              const errData = await response.json().catch(() => ({}));
              throw new Error(errData.error || "Unable to load course requests.");
          }

          const requests = await response.json();
          allCourseRequests = sortByMostRecent(Array.isArray(requests) ? requests : [], "request_id");

          const pendingCount = allCourseRequests.filter((r) => r.status === "Pending").length;

          if (pendingCountPill) {
              pendingCountPill.textContent = `${pendingCount} Pending`;
          }
          if (totalRequests) {
              totalRequests.textContent = String(pendingCount);
          }

          renderRequestsTable(
              requestsContainer,
              allCourseRequests.slice(0, PREVIEW_LIMIT),
              "No course requests have been submitted yet."
          );

          if (activeSeeAllType === "course-requests") {
              renderSeeAllModalBody();
          }
      } catch (error) {
          console.error("Failed to load course requests:", error);
          allCourseRequests = [];
          if (totalRequests) {
              totalRequests.textContent = "—";
          }
          requestsContainer.replaceChildren();
          const errEl = document.createElement("p");
          errEl.className = "empty-requests-state";
          errEl.textContent = error.message || "Unable to load course requests.";
          requestsContainer.appendChild(errEl);
      }
  }

  function renderRequestsTable(container, requests, emptyMessage = "No course requests found.") {
      container.replaceChildren();

      if (!Array.isArray(requests) || requests.length === 0) {
          const empty = document.createElement("p");
          empty.className = "empty-requests-state";
          empty.textContent = emptyMessage;
          container.appendChild(empty);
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

          if (reqItem.status === "Pending" &&
          reqItem.duplicate_matches?.length > 0) {
              const dupWarning = document.createElement("div");
              dupWarning.className = "duplicate-warning";
              dupWarning.textContent =
              formatDuplicateText(reqItem.duplicate_matches);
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
              reasonDiv.append(strong,
              document.createTextNode(reqItem.reason));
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
          statusBadge.className = `status-badge
          status-${reqItem.status.toLowerCase()}`;
          statusBadge.textContent = reqItem.status;
          statusTd.appendChild(statusBadge);

          if (reqItem.reviewed_at) {
              const audit = document.createElement("div");
              audit.className = "review-audit";
              const reviewerName = reqItem.reviewed_by_username || "Admin";
              audit.textContent = `By ${reviewerName} on
              ${formatDate(reqItem.reviewed_at)}`;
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
              approveBtn.addEventListener("click", () =>
              openApproveModal(reqItem));

              const rejectBtn = document.createElement("button");
              rejectBtn.type = "button";
              rejectBtn.className = "admin-btn admin-btn-reject";
              rejectBtn.textContent = "Reject";
              rejectBtn.addEventListener("click", () =>
              openRejectModal(reqItem));

              btnGroup.append(approveBtn, rejectBtn);
              actionsTd.appendChild(btnGroup);
          } else {
              const doneText = document.createElement("span");
              doneText.className = "code-muted";
              doneText.textContent = "Reviewed";
              actionsTd.appendChild(doneText);
          }

          tr.append(nameTd, codeTd, deptTd, descTd, studentTd, dateTd,
          statusTd, actionsTd);
          tbody.appendChild(tr);
      });

      table.append(thead, tbody);
      container.appendChild(table);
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
          line1.append(strong, document.createTextNode(`
          (${reqItem.department_name})`));

          const line2 = document.createElement("div");
          line2.className = "student-meta";
          line2.textContent = `Requested by ${reqItem.student_username} on
          ${formatDate(reqItem.created_at)}`;
          approveModalSummary.append(line1, line2);
      }

      if (approveDuplicateWarning) {
          const warningText =
          formatDuplicateText(reqItem.duplicate_matches);
          if (warningText) {
              approveDuplicateWarning.textContent = `${warningText}. Please
              verify before approving.`;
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

  if (approveModalClose) approveModalClose.addEventListener("click",
  closeApproveModal);
  if (approveModalCancel) approveModalCancel.addEventListener("click",
  closeApproveModal);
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
                  `${API_URL}/admin/course-requests/${activeApproveRequest.
                  request_id}/approve`,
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
              showRequestFeedback(
                  `Approved "${approvedName}" and added
                  ${data.course?.course_code || courseCode} to the
                  catalogue.`,
                  "success"
              );
              await Promise.all([loadCourseRequests(), loadCatalogueData()]);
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
          const codePart = reqItem.course_code ? `
          (${reqItem.course_code})` : "";
          rejectModalSummary.append(
              strong,
              document.createTextNode(`${codePart} —
              ${reqItem.department_name}`)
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

  if (rejectModalClose) rejectModalClose.addEventListener("click",
  closeRejectModal);
  if (rejectModalCancel) rejectModalCancel.addEventListener("click",
  closeRejectModal);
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
                          rejection_reason: rejectReasonInput?.value.trim()
                          || null,
                      }),
                  }
              );

              const data = await response.json().catch(() => ({}));
              if (!response.ok) {
                  throw new Error(data.error || "Unable to reject course request.");
              }

              const rejectedName = activeRejectRequest.course_name;
              closeRejectModal();
              showRequestFeedback(`Rejected request for
              "${rejectedName}".`, "success");
              await Promise.all([loadCourseRequests(), loadCatalogueData()]);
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
          if (approveModal && !approveModal.hidden) {
              closeApproveModal();
              return;
          }
          if (rejectModal && !rejectModal.hidden) {
              closeRejectModal();
              return;
          }
          if (seeAllModal && !seeAllModal.hidden) {
              closeSeeAllModal();
          }
      }
  });

  // ── See All Popup Modal ───────────────────────────────────────────────────────

  function filterByStatus(items, statusFilter) {
      if (statusFilter === "all") return items;
      return items.filter((item) => item.status?.toLowerCase() === statusFilter);
  }

  function renderSeeAllModalBody() {
      if (!seeAllModalBody || !activeSeeAllType) return;

      if (activeSeeAllType === "users") {
          renderUsersTable(seeAllModalBody, allUsers);
          return;
      }

      if (activeSeeAllType === "course-requests") {
          const filtered = filterByStatus(allCourseRequests, seeAllFilter);
          const emptyMsg = seeAllFilter === "all"
              ? "No course requests have been submitted yet."
              : `No ${seeAllFilter} course requests found.`;
          renderRequestsTable(seeAllModalBody, filtered, emptyMsg);
          return;
      }

      if (activeSeeAllType === "professor-requests") {
          const filtered = filterByStatus(allProfessorRequests, seeAllFilter);
          const emptyMsg = seeAllFilter === "all"
              ? "No professor requests submitted yet."
              : `No ${seeAllFilter} professor requests found.`;
          renderProfessorRequestsTable(seeAllModalBody, filtered, emptyMsg);
          return;
      }

      if (activeSeeAllType?.startsWith("catalogue-")) {
          const tab = activeSeeAllType.replace("catalogue-", "");
          renderCatalogueTableIntoContainer(seeAllModalBody, tab, getFilteredCatalogueItems(tab));
      }
  }

  function openSeeAllModal(type) {
      if (!seeAllModal) return;

      activeSeeAllType = type;
      seeAllFilter = "all";
      clearSeeAllFeedback();

      seeAllFilterButtons.forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.seeAllFilter === "all");
      });

      const showFilters = type === "course-requests" || type === "professor-requests";
      if (seeAllFilterToolbar) {
          seeAllFilterToolbar.hidden = !showFilters;
      }

      if (type === "users") {
          if (seeAllModalTitle) seeAllModalTitle.textContent = "All Users";
          if (seeAllModalSubtitle) seeAllModalSubtitle.textContent = "All registered CourseLens accounts, most recent first.";
      } else if (type === "course-requests") {
          if (seeAllModalTitle) seeAllModalTitle.textContent = "All Course Requests";
          if (seeAllModalSubtitle) seeAllModalSubtitle.textContent = "All student-submitted course requests, most recent first.";
      } else if (type === "professor-requests") {
          if (seeAllModalTitle) seeAllModalTitle.textContent = "All Professor Requests";
          if (seeAllModalSubtitle) seeAllModalSubtitle.textContent = "All student-submitted professor requests, most recent first.";
      } else if (type === "catalogue-courses") {
          if (seeAllModalTitle) seeAllModalTitle.textContent = "All Courses";
          if (seeAllModalSubtitle) seeAllModalSubtitle.textContent = "All courses in the CourseLens catalogue.";
      } else if (type === "catalogue-professors") {
          if (seeAllModalTitle) seeAllModalTitle.textContent = "All Professors";
          if (seeAllModalSubtitle) seeAllModalSubtitle.textContent = "All professors in the CourseLens catalogue.";
      } else if (type === "catalogue-departments") {
          if (seeAllModalTitle) seeAllModalTitle.textContent = "All Departments";
          if (seeAllModalSubtitle) seeAllModalSubtitle.textContent = "All academic departments in the CourseLens catalogue.";
      }

      renderSeeAllModalBody();
      seeAllModal.hidden = false;
  }

  function closeSeeAllModal() {
      if (!seeAllModal) return;
      seeAllModal.hidden = true;
      activeSeeAllType = null;
      clearSeeAllFeedback();
  }

  if (seeAllUsersBtn) {
      seeAllUsersBtn.addEventListener("click", () => openSeeAllModal("users"));
  }
  if (seeAllCourseRequestsBtn) {
      seeAllCourseRequestsBtn.addEventListener("click", () => openSeeAllModal("course-requests"));
  }
  if (seeAllProfRequestsBtn) {
      seeAllProfRequestsBtn.addEventListener("click", () => openSeeAllModal("professor-requests"));
  }
  if (seeAllModalClose) {
      seeAllModalClose.addEventListener("click", closeSeeAllModal);
  }
  if (seeAllModal) {
      seeAllModal.addEventListener("click", (e) => {
          if (e.target === seeAllModal) closeSeeAllModal();
      });
  }

  seeAllFilterButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
          const nextFilter = btn.dataset.seeAllFilter || "all";
          if (nextFilter === seeAllFilter) return;

          seeAllFilter = nextFilter;
          seeAllFilterButtons.forEach((b) => b.classList.toggle("active", b === btn));
          clearSeeAllFeedback();
          renderSeeAllModalBody();
      });
  });

  // Verify administrator access before displaying private data.
  async function initializeAdmin() {
      try {
          const data = await adminRequest("/status");

          currentAdminId = data.user.user_id;

          status.textContent = "Administrator access granted.";
          welcome.textContent = `Welcome, ${data.user.username}!`;

          content.hidden = false;

          await runAction(async () => {
              await Promise.all([loadUsers(), loadCourseRequests(), loadProfessorRequests(), loadCatalogueData()]);
          });

      } catch (error) {
          content.hidden = true;
          status.textContent = error.message;
      }
  }

  // Refresh controls.
  document.querySelector("#refresh-users")
      ?.addEventListener("click", () => runAction(loadUsers));

  const profRequestsContainer = document.querySelector("#professor-requests-container");
  const pendingProfRequestsCount = document.querySelector("#pending-prof-requests-count");
  const profFeedbackBox = document.querySelector("#admin-prof-requests-feedback");

  function showProfRequestFeedback(message, type) {
      if (profFeedbackBox) {
          profFeedbackBox.textContent = message;
          profFeedbackBox.className = `admin-feedback ${type}`;
          profFeedbackBox.hidden = false;
      }
      if (activeSeeAllType === "professor-requests" && seeAllModalFeedback) {
          seeAllModalFeedback.textContent = message;
          seeAllModalFeedback.className = `admin-feedback ${type}`;
          seeAllModalFeedback.hidden = false;
      }
  }

  async function loadProfessorRequests() {
      if (!profRequestsContainer) return;
      try {
          const response = await fetch(`${API_URL}/admin/professor-requests`, {
              credentials: "include",
          });
          if (!response.ok) {
              throw new Error("Failed to load professor requests.");
          }
          const requests = await response.json();
          allProfessorRequests = sortByMostRecent(Array.isArray(requests) ? requests : [], "request_id");

          const pendingCount = allProfessorRequests.filter((r) => r.status === "Pending").length;
          if (pendingProfRequestsCount) {
              pendingProfRequestsCount.textContent = `${pendingCount} Pending`;
          }

          renderProfessorRequestsTable(
              profRequestsContainer,
              allProfessorRequests.slice(0, PREVIEW_LIMIT),
              "No professor requests submitted yet."
          );

          if (activeSeeAllType === "professor-requests") {
              renderSeeAllModalBody();
          }
      } catch (error) {
          allProfessorRequests = [];
          profRequestsContainer.replaceChildren();
          const p = document.createElement("p");
          p.className = "empty-requests-state";
          p.textContent = error.message || "Unable to load professor requests.";
          profRequestsContainer.appendChild(p);
      }
  }

  function renderProfessorRequestsTable(container, requests, emptyMessage = "No professor requests submitted yet.") {
      if (!container) return;
      container.replaceChildren();

      if (!requests || requests.length === 0) {
          const p = document.createElement("p");
          p.className = "empty-requests-state";
          p.textContent = emptyMessage;
          container.appendChild(p);
          return;
      }

      const table = document.createElement("table");
      table.className = "requests-table";

      const thead = document.createElement("thead");
      const headerRow = document.createElement("tr");
      ["Professor Name", "Department", "Course", "Submitted By", "Date", "Status", "Actions"].forEach((label) => {
          const th = document.createElement("th");
          th.scope = "col";
          th.textContent = label;
          headerRow.appendChild(th);
      });
      thead.appendChild(headerRow);

      const tbody = document.createElement("tbody");
      requests.forEach((reqItem) => {
          const tr = document.createElement("tr");

          const nameTd = document.createElement("td");
          nameTd.dataset.label = "Professor Name";
          nameTd.textContent = reqItem.professor_name;

          const deptTd = document.createElement("td");
          deptTd.dataset.label = "Department";
          deptTd.textContent = reqItem.department_name;

          const courseTd = document.createElement("td");
          courseTd.dataset.label = "Course";
          courseTd.textContent = reqItem.course_code ? `${reqItem.course_code}` : "—";

          const studentTd = document.createElement("td");
          studentTd.dataset.label = "Submitted By";
          studentTd.textContent = reqItem.requester_username;

          const dateTd = document.createElement("td");
          dateTd.dataset.label = "Date";
          dateTd.textContent = formatDate(reqItem.created_at);

          const statusTd = document.createElement("td");
          statusTd.dataset.label = "Status";
          const badge = document.createElement("span");
          badge.className = `status-badge status-${reqItem.status.toLowerCase()}`;
          badge.textContent = reqItem.status;
          statusTd.appendChild(badge);

          const actionsTd = document.createElement("td");
          actionsTd.dataset.label = "Actions";
          if (reqItem.status === "Pending") {
              const btnGroup = document.createElement("div");
              btnGroup.className = "action-buttons";

              const approveBtn = document.createElement("button");
              approveBtn.type = "button";
              approveBtn.className = "admin-btn admin-btn-approve";
              approveBtn.textContent = "Approve";
              approveBtn.addEventListener("click", async () => {
                  try {
                      const res = await fetch(`${API_URL}/admin/professor-requests/${reqItem.request_id}/approve`, {
                          method: "POST",
                          credentials: "include",
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok) throw new Error(data.error || "Unable to approve professor request.");
                      showProfRequestFeedback(`Approved Professor "${reqItem.professor_name}".`, "success");
                      await Promise.all([loadProfessorRequests(), loadCatalogueData()]);
                  } catch (err) {
                      showProfRequestFeedback(err.message, "error");
                  }
              });

              const rejectBtn = document.createElement("button");
              rejectBtn.type = "button";
              rejectBtn.className = "admin-btn admin-btn-reject";
              rejectBtn.textContent = "Reject";
              rejectBtn.addEventListener("click", async () => {
                  try {
                      const res = await fetch(`${API_URL}/admin/professor-requests/${reqItem.request_id}/reject`, {
                          method: "POST",
                          credentials: "include",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ rejection_reason: null }),
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok) throw new Error(data.error || "Unable to reject professor request.");
                      showProfRequestFeedback(`Rejected request for "${reqItem.professor_name}".`, "success");
                      await loadProfessorRequests();
                  } catch (err) {
                      showProfRequestFeedback(err.message, "error");
                  }
              });

              btnGroup.append(approveBtn, rejectBtn);
              actionsTd.appendChild(btnGroup);
          } else {
              const doneText = document.createElement("span");
              doneText.className = "code-muted";
              doneText.textContent = "Reviewed";
              actionsTd.appendChild(doneText);
          }

          tr.append(nameTd, deptTd, courseTd, studentTd, dateTd, statusTd, actionsTd);
          tbody.appendChild(tr);
      });

      table.append(thead, tbody);
      container.appendChild(table);
  }

  // ── Create Course / Professor / Department Modal ───────────────────────────

  const openAddCourseBtn = document.querySelector("#open-add-course-btn");
  const openAddProfBtn = document.querySelector("#open-add-professor-btn");
  const openAddDeptBtn = document.querySelector("#open-add-department-btn");

  const createModal = document.querySelector("#create-catalogue-modal");
  const createModalClose = document.querySelector("#create-modal-close");
  const createModalCancel = document.querySelector("#create-modal-cancel");
  const createModalTabs = document.querySelectorAll("[data-create-tab]");
  const createForm = document.querySelector("#create-catalogue-form");
  const createModalError = document.querySelector("#create-modal-error");
  const createModalSubmit = document.querySelector("#create-modal-submit");

  const createCourseFields = document.querySelector("#create-course-fields");
  const createCourseDeptSelect = document.querySelector("#create-course-department");
  const createCourseCodeInput = document.querySelector("#create-course-code");
  const createCourseNameInput = document.querySelector("#create-course-name");

  const createProfFields = document.querySelector("#create-professor-fields");
  const createProfDeptSelect = document.querySelector("#create-prof-department");
  const createProfNameInput = document.querySelector("#create-prof-name");

  const createDeptFields = document.querySelector("#create-department-fields");
  const createDeptNameInput = document.querySelector("#create-dept-name");

  let activeCreateTab = "course";
  let catalogueDepartments = [];

  function setCreateModalError(message) {
      if (!createModalError) return;
      createModalError.textContent = message || "";
      createModalError.hidden = !message;
  }

  function populateDeptSelect(selectEl) {
      if (!selectEl) return;
      const prevValue = selectEl.value;
      selectEl.replaceChildren();
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Select a department...";
      selectEl.appendChild(placeholder);

      catalogueDepartments.forEach((dept) => {
          const opt = document.createElement("option");
          opt.value = String(dept.department_id);
          opt.textContent = dept.department_name;
          selectEl.appendChild(opt);
      });

      if (prevValue) {
          selectEl.value = prevValue;
      }
  }

  async function ensureDepartmentsLoaded() {
      if (catalogueDepartments.length > 0) {
          populateDeptSelect(createCourseDeptSelect);
          populateDeptSelect(createProfDeptSelect);
          return;
      }
      const res = await fetch(`${API_URL}/departments`);
      if (!res.ok) {
          throw new Error("Failed to load departments.");
      }
      catalogueDepartments = await res.json();
      populateDeptSelect(createCourseDeptSelect);
      populateDeptSelect(createProfDeptSelect);
  }

  function setCreateTab(tab) {
      activeCreateTab = tab;
      setCreateModalError("");

      createModalTabs.forEach((btn) => {
          const isMatch = btn.dataset.createTab === tab;
          btn.classList.toggle("active", isMatch);
          btn.setAttribute("aria-selected", String(isMatch));
      });

      if (createCourseFields) createCourseFields.hidden = tab !== "course";
      if (createProfFields) createProfFields.hidden = tab !== "professor";
      if (createDeptFields) createDeptFields.hidden = tab !== "department";

      if (createModalSubmit) {
          createModalSubmit.textContent =
              tab === "course"
                  ? "Add Course"
                  : tab === "professor"
                  ? "Add Professor"
                  : "Add Department";
      }
  }

  async function openCreateModal(initialTab) {
      if (!createModal) return;
      createForm?.reset();
      setCreateTab(initialTab);
      createModal.hidden = false;

      if (initialTab !== "department") {
          try {
              await ensureDepartmentsLoaded();
          } catch (err) {
              setCreateModalError(err.message);
          }
      }

      if (initialTab === "course") createCourseDeptSelect?.focus();
      else if (initialTab === "professor") createProfDeptSelect?.focus();
      else createDeptNameInput?.focus();
  }

  function closeCreateModal() {
      if (!createModal) return;
      createModal.hidden = true;
      setCreateModalError("");
  }

  openAddCourseBtn?.addEventListener("click", () => openCreateModal("course"));
  openAddProfBtn?.addEventListener("click", () => openCreateModal("professor"));
  openAddDeptBtn?.addEventListener("click", () => openCreateModal("department"));

  createModalClose?.addEventListener("click", closeCreateModal);
  createModalCancel?.addEventListener("click", closeCreateModal);
  createModal?.addEventListener("click", (e) => {
      if (e.target === createModal) closeCreateModal();
  });

  document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && createModal && !createModal.hidden) {
          closeCreateModal();
      }
  });

  createModalTabs.forEach((btn) => {
      btn.addEventListener("click", async () => {
          const tab = btn.dataset.createTab;
          if (!tab) return;
          setCreateTab(tab);
          if (tab !== "department") {
              try {
                  await ensureDepartmentsLoaded();
              } catch (err) {
                  setCreateModalError(err.message);
              }
          }
      });
  });

  createForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      setCreateModalError("");

      let endpoint = "";
      let payload = {};
      let successMessage = "";

      if (activeCreateTab === "course") {
          const departmentId = Number(createCourseDeptSelect?.value);
          const courseCode = createCourseCodeInput?.value.trim() ?? "";
          const courseName = createCourseNameInput?.value.trim() ?? "";
          if (!departmentId || !courseCode || !courseName) {
              setCreateModalError("Department, course code, and course name are required.");
              return;
          }
          endpoint = `${API_URL}/courses`;
          payload = { department_id: departmentId, course_code: courseCode, course_name: courseName };
      } else if (activeCreateTab === "professor") {
          const departmentId = Number(createProfDeptSelect?.value);
          const name = createProfNameInput?.value.trim() ?? "";
          if (!departmentId || name.length < 2) {
              setCreateModalError("Department and a valid professor name (at least 2 characters) are required.");
              return;
          }
          endpoint = `${API_URL}/professors`;
          payload = { department_id: departmentId, name };
      } else {
          const departmentName = createDeptNameInput?.value.trim() ?? "";
          if (departmentName.length < 2) {
              setCreateModalError("Please enter a department name (at least 2 characters).");
              return;
          }
          endpoint = `${API_URL}/departments`;
          payload = { department_name: departmentName };
      }

      if (createModalSubmit) {
          createModalSubmit.disabled = true;
          createModalSubmit.textContent = "Adding...";
      }

      try {
          const res = await fetch(endpoint, {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
              throw new Error(data.error || "Failed to create entry.");
          }

          if (activeCreateTab === "course") {
              successMessage = `Course "${data.course_code} — ${data.course_name}" added to the catalogue.`;
          } else if (activeCreateTab === "professor") {
              successMessage = `Professor "${data.name}" added to ${data.department_name || "the catalogue"}.`;
          } else {
              catalogueDepartments = [...catalogueDepartments, data].sort((a, b) =>
                  a.department_name.localeCompare(b.department_name)
              );
              populateDeptSelect(createCourseDeptSelect);
              populateDeptSelect(createProfDeptSelect);
              successMessage = `Department "${data.department_name}" added to the catalogue.`;
          }

          closeCreateModal();
          showFeedback(successMessage);
          await loadCatalogueData();
      } catch (err) {
          setCreateModalError(err.message || "Failed to create entry.");
      } finally {
          if (createModalSubmit) {
              createModalSubmit.disabled = false;
              setCreateTab(activeCreateTab);
          }
      }
  });

  // ── Catalogue Management (Courses / Professors / Departments) ─────────────

  const refreshCatalogueBtn = document.querySelector("#refresh-catalogue");
  const seeAllCatalogueBtn = document.querySelector("#see-all-catalogue");
  const catalogueTabBtns = document.querySelectorAll("[data-catalogue-tab]");
  const catalogueCoursesCount = document.querySelector("#catalogue-courses-count");
  const catalogueProfessorsCount = document.querySelector("#catalogue-professors-count");
  const catalogueDepartmentsCount = document.querySelector("#catalogue-departments-count");
  const catalogueSearchInput = document.querySelector("#catalogue-search-input");
  const catalogueDeptFilter = document.querySelector("#catalogue-dept-filter");
  const catalogueFeedback = document.querySelector("#catalogue-feedback");
  const catalogueTableHead = document.querySelector("#catalogue-table-head");
  const catalogueTableBody = document.querySelector("#catalogue-table-body");

  let allCourses = [];
  let allProfessors = [];
  let activeCatalogueTab = "courses";
  let catalogueSearch = "";
  let catalogueDeptFilterId = "";

  function showCatalogueFeedback(message, isError = false) {
      if (catalogueFeedback) {
          catalogueFeedback.textContent = message;
          catalogueFeedback.className = `admin-feedback ${isError ? "error" : "success"}`;
          catalogueFeedback.hidden = false;
      }
      if (activeSeeAllType?.startsWith("catalogue-") && seeAllModalFeedback) {
          seeAllModalFeedback.textContent = message;
          seeAllModalFeedback.className = `admin-feedback ${isError ? "error" : "success"}`;
          seeAllModalFeedback.hidden = false;
      }
  }

  function populateCatalogueDeptFilter() {
      if (!catalogueDeptFilter) return;
      const prev = catalogueDeptFilter.value;
      catalogueDeptFilter.replaceChildren();

      const allOpt = document.createElement("option");
      allOpt.value = "";
      allOpt.textContent = "All Departments";
      catalogueDeptFilter.appendChild(allOpt);

      catalogueDepartments.forEach((dept) => {
          const opt = document.createElement("option");
          opt.value = String(dept.department_id);
          opt.textContent = dept.department_name;
          catalogueDeptFilter.appendChild(opt);
      });

      if (prev && catalogueDepartments.some((d) => String(d.department_id) === prev)) {
          catalogueDeptFilter.value = prev;
      } else {
          catalogueDeptFilterId = "";
      }
  }

  function updateCatalogueCounts() {
      if (catalogueCoursesCount) catalogueCoursesCount.textContent = String(allCourses.length);
      if (catalogueProfessorsCount) catalogueProfessorsCount.textContent = String(allProfessors.length);
      if (catalogueDepartmentsCount) catalogueDepartmentsCount.textContent = String(catalogueDepartments.length);
  }

  function getFilteredCatalogueItems(tab) {
      const q = catalogueSearch.trim().toLowerCase();
      const deptId = catalogueDeptFilterId ? Number(catalogueDeptFilterId) : null;

      if (tab === "courses") {
          return allCourses.filter((c) => {
              if (deptId && Number(c.department_id) !== deptId) return false;
              if (!q) return true;
              return (
                  (c.course_code || "").toLowerCase().includes(q) ||
                  (c.course_name || "").toLowerCase().includes(q) ||
                  (c.department_name || "").toLowerCase().includes(q)
              );
          });
      }

      if (tab === "professors") {
          return allProfessors.filter((p) => {
              if (deptId && Number(p.department_id) !== deptId) return false;
              if (!q) return true;
              return (
                  (p.name || "").toLowerCase().includes(q) ||
                  (p.department_name || "").toLowerCase().includes(q)
              );
          });
      }

      return catalogueDepartments.filter((d) => {
          if (!q) return true;
          return (d.department_name || "").toLowerCase().includes(q);
      });
  }

  function createNavLink(text, href) {
      const link = document.createElement("a");
      link.className = "catalogue-nav-link";
      link.href = href;
      link.textContent = text;
      return link;
  }

  function createActionLink(text, href) {
      const link = document.createElement("a");
      link.className = "admin-button secondary";
      link.href = href;
      link.textContent = text;
      return link;
  }

  async function deleteCatalogueEntry(tab, id, label) {
      let endpoint = "";
      let confirmMsg = "";

      if (tab === "courses") {
          endpoint = `${API_URL}/courses/${id}`;
          confirmMsg = `Delete course "${label}"? This will also permanently delete its professor associations and reviews.`;
      } else if (tab === "professors") {
          endpoint = `${API_URL}/professors/${id}`;
          confirmMsg = `Delete professor "${label}"? This will also permanently delete their course associations and reviews.`;
      } else {
          endpoint = `${API_URL}/departments/${id}`;
          confirmMsg = `Delete department "${label}"? Departments with existing courses or professors cannot be deleted until those are removed.`;
      }

      if (!window.confirm(confirmMsg)) {
          return;
      }

      try {
          const res = await fetch(endpoint, {
              method: "DELETE",
              credentials: "include",
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
              throw new Error(data.error || "Failed to delete entry.");
          }

          showCatalogueFeedback(data.message || `Deleted "${label}".`);
          await loadCatalogueData();
      } catch (err) {
          showCatalogueFeedback(err.message || "Failed to delete entry.", true);
      }
  }

  function renderCatalogueTableRows(thead, tbody, tab, items) {
      if (!thead || !tbody) return;
      thead.replaceChildren();
      tbody.replaceChildren();

      const headerRow = document.createElement("tr");
      const columns =
          tab === "courses"
              ? ["Code", "Course Name", "Department", "Reviews", "Actions"]
              : tab === "professors"
              ? ["Professor", "Department", "Reviews", "Actions"]
              : ["Department", "Courses", "Professors", "Actions"];

      columns.forEach((colName) => {
          const th = document.createElement("th");
          th.scope = "col";
          th.textContent = colName;
          headerRow.appendChild(th);
      });
      thead.appendChild(headerRow);

      if (items.length === 0) {
          const row = document.createElement("tr");
          const cell = document.createElement("td");
          cell.colSpan = columns.length;
          cell.className = "empty-state";
          cell.textContent = `No ${tab} found.`;
          row.appendChild(cell);
          tbody.appendChild(row);
          return;
      }

      const courseCountByDept = new Map();
      const profCountByDept = new Map();
      if (tab === "departments") {
          allCourses.forEach((c) => {
              const id = Number(c.department_id);
              courseCountByDept.set(id, (courseCountByDept.get(id) || 0) + 1);
          });
          allProfessors.forEach((p) => {
              const id = Number(p.department_id);
              profCountByDept.set(id, (profCountByDept.get(id) || 0) + 1);
          });
      }

      items.forEach((item) => {
          const row = document.createElement("tr");
          const actionsCell = document.createElement("td");
          const actions = document.createElement("div");
          actions.className = "table-actions";

          if (tab === "courses") {
              const courseHref = `/pages/course.html?id=${encodeURIComponent(item.course_id)}`;
              row.appendChild(createCell(item.course_code));

              const nameCell = document.createElement("td");
              nameCell.appendChild(createNavLink(item.course_name, courseHref));
              row.appendChild(nameCell);

              row.appendChild(createCell(item.department_name));
              row.appendChild(createCell(String(Number(item.review_count || 0))));

              actions.appendChild(createActionLink("View", courseHref));
              actions.appendChild(
                  createButton(
                      "Delete",
                      () => deleteCatalogueEntry("courses", item.course_id, `${item.course_code} — ${item.course_name}`),
                      "danger"
                  )
              );
          } else if (tab === "professors") {
              const profHref = `/pages/professor.html?id=${encodeURIComponent(item.professor_id)}`;

              const nameCell = document.createElement("td");
              nameCell.appendChild(createNavLink(item.name, profHref));
              row.appendChild(nameCell);

              row.appendChild(createCell(item.department_name));
              row.appendChild(createCell(String(Number(item.review_count || 0))));

              actions.appendChild(createActionLink("View", profHref));
              actions.appendChild(
                  createButton(
                      "Delete",
                      () => deleteCatalogueEntry("professors", item.professor_id, item.name),
                      "danger"
                  )
              );
          } else {
              const deptHref = `/pages/catalogue.html?department_id=${encodeURIComponent(item.department_id)}`;
              const deptId = Number(item.department_id);

              const nameCell = document.createElement("td");
              nameCell.appendChild(createNavLink(item.department_name, deptHref));
              row.appendChild(nameCell);

              row.appendChild(createCell(String(courseCountByDept.get(deptId) || 0)));
              row.appendChild(createCell(String(profCountByDept.get(deptId) || 0)));

              actions.appendChild(createActionLink("Browse", deptHref));
              actions.appendChild(
                  createButton(
                      "Delete",
                      () => deleteCatalogueEntry("departments", item.department_id, item.department_name),
                      "danger"
                  )
              );
          }

          actionsCell.appendChild(actions);
          row.appendChild(actionsCell);
          tbody.appendChild(row);
      });
  }

  function renderCatalogueTableIntoContainer(container, tab, items) {
      if (!container) return;
      const wrap = document.createElement("div");
      wrap.className = "table-container";
      const table = document.createElement("table");
      table.className = "admin-table";
      const thead = document.createElement("thead");
      const tbody = document.createElement("tbody");
      renderCatalogueTableRows(thead, tbody, tab, items);
      table.append(thead, tbody);
      wrap.appendChild(table);
      container.replaceChildren(wrap);
  }

  function renderCatalogueTable() {
      const filtered = getFilteredCatalogueItems(activeCatalogueTab);
      const isFiltering = Boolean(catalogueSearch.trim() || (activeCatalogueTab !== "departments" && catalogueDeptFilterId));
      const previewItems = isFiltering ? filtered : filtered.slice(0, PREVIEW_LIMIT);
      renderCatalogueTableRows(catalogueTableHead, catalogueTableBody, activeCatalogueTab, previewItems);
  }

  function setCatalogueTab(tab) {
      activeCatalogueTab = tab;
      catalogueTabBtns.forEach((btn) => {
          const isMatch = btn.dataset.catalogueTab === tab;
          btn.classList.toggle("active", isMatch);
          btn.setAttribute("aria-selected", String(isMatch));
      });

      if (catalogueDeptFilter) {
          catalogueDeptFilter.hidden = tab === "departments";
      }

      if (catalogueSearchInput) {
          catalogueSearchInput.placeholder =
              tab === "courses"
                  ? "Search courses by code, name, or department..."
                  : tab === "professors"
                  ? "Search professors by name or department..."
                  : "Search departments by name...";
      }

      renderCatalogueTable();
  }

  async function loadCatalogueData() {
      try {
          const [coursesRes, professorsRes, deptsRes] = await Promise.all([
              fetch(`${API_URL}/courses`),
              fetch(`${API_URL}/professors`),
              fetch(`${API_URL}/departments`),
          ]);

          if (!coursesRes.ok || !professorsRes.ok || !deptsRes.ok) {
              throw new Error("Failed to load catalogue data.");
          }

          const [courses, professors, departments] = await Promise.all([
              coursesRes.json(),
              professorsRes.json(),
              deptsRes.json(),
          ]);

          allCourses = Array.isArray(courses) ? courses : [];
          allProfessors = Array.isArray(professors) ? professors : [];
          catalogueDepartments = Array.isArray(departments) ? departments : [];

          updateCatalogueCounts();
          populateCatalogueDeptFilter();
          populateDeptSelect(createCourseDeptSelect);
          populateDeptSelect(createProfDeptSelect);
          renderCatalogueTable();

          if (activeSeeAllType?.startsWith("catalogue-")) {
              renderSeeAllModalBody();
          }
      } catch (err) {
          showCatalogueFeedback(err.message || "Failed to load catalogue data.", true);
      }
  }

  catalogueTabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
          const tab = btn.dataset.catalogueTab;
          if (!tab) return;
          setCatalogueTab(tab);
      });
  });

  catalogueSearchInput?.addEventListener("input", (e) => {
      catalogueSearch = e.target.value || "";
      renderCatalogueTable();
  });

  catalogueDeptFilter?.addEventListener("change", (e) => {
      catalogueDeptFilterId = e.target.value || "";
      renderCatalogueTable();
  });

  refreshCatalogueBtn?.addEventListener("click", () => loadCatalogueData());
  seeAllCatalogueBtn?.addEventListener("click", () => {
      openSeeAllModal(`catalogue-${activeCatalogueTab}`);
  });

  initializeAdmin();
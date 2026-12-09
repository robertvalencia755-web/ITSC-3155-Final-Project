
import { API_URL, getCurrentUser } from "./session.js";

const searchForm = document.querySelector("#catalogue-search-form");
const searchInput = document.querySelector("#course-search");
const departmentFilter = document.querySelector("#department-filter");
const professorFilter = document.querySelector("#professor-filter");
const resultsList = document.querySelector("#results-list");
const resultsCount = document.querySelector("#results-count");

const requestCourseBtn = document.querySelector("#request-course-btn");
const requestModal = document.querySelector("#request-course-modal");
const requestModalClose = document.querySelector("#request-modal-close");
const requestCancelBtn = document.querySelector("#request-cancel-btn");
const requestAuthCancelBtn = document.querySelector("#request-auth-cancel");
const requestAuthNotice = document.querySelector("#request-auth-notice");
const requestForm = document.querySelector("#request-course-form");
const reqCourseName = document.querySelector("#req-course-name");
const reqCourseCode = document.querySelector("#req-course-code");
const reqDepartment = document.querySelector("#req-department");
const reqDescription = document.querySelector("#req-course-description");
const reqReason = document.querySelector("#req-course-reason");
const requestFormError = document.querySelector("#request-form-error");
const requestSubmitBtn = document.querySelector("#request-submit-btn");
const requestConfirmationBanner = document.querySelector("#request-confirmation-banner");

const requestProfBtn = document.querySelector("#request-professor-btn");
const requestProfModal = document.querySelector("#request-professor-modal");
const requestProfModalClose = document.querySelector("#request-prof-modal-close");
const requestProfCancelBtn = document.querySelector("#request-prof-cancel-btn");
const requestProfAuthCancelBtn = document.querySelector("#request-prof-auth-cancel");
const requestProfAuthNotice = document.querySelector("#request-prof-auth-notice");
const requestProfForm = document.querySelector("#request-professor-form");
const reqProfName = document.querySelector("#req-prof-name");
const reqProfDepartment = document.querySelector("#req-prof-department");
const reqProfReason = document.querySelector("#req-prof-reason");
const requestProfFormError = document.querySelector("#request-prof-form-error");
const requestProfSubmitBtn = document.querySelector("#request-prof-submit-btn");

// Load department and professor options
async function loadFilters() {
    try {
        const [departmentsResponse, professorsResponse] = await Promise.all([
            fetch(`${API_URL}/departments`),
            fetch(`${API_URL}/professors`)
        ]);

        if (!departmentsResponse.ok || !professorsResponse.ok) {
            throw new Error("Unable to load filters");
        }

        const departments = await departmentsResponse.json();
        const professors = await professorsResponse.json();

        departments.forEach((department) => {
            const filterOption = document.createElement("option");
            filterOption.value = department.department_id;
            filterOption.textContent = department.department_name;
            departmentFilter.appendChild(filterOption);

            if (reqDepartment) {
                const requestOption = document.createElement("option");
                requestOption.value = department.department_id;
                requestOption.textContent = department.department_name;
                reqDepartment.appendChild(requestOption);
            }

            if (reqProfDepartment) {
                const profRequestOption = document.createElement("option");
                profRequestOption.value = department.department_id;
                profRequestOption.textContent = department.department_name;
                reqProfDepartment.appendChild(profRequestOption);
            }
        });

        professors.forEach((professor) => {
            const option = document.createElement("option");
            option.value = professor.professor_id;
            option.textContent = professor.name;
            professorFilter.appendChild(option);
        });

    } catch (error) {
        console.error("Failed to load filters:", error);
    }
}

// Fetch courses using the selected search criteria
async function searchCourses() {
    const params = new URLSearchParams();

    const query = searchInput.value.trim();
    const departmentId = departmentFilter.value;
    const professorId = professorFilter.value;

    if (query) {
        params.append("q", query);
    }

    if (departmentId) {
        params.append("department_id", departmentId);
    }

    if (professorId) {
        params.append("professor_id", professorId);
    }

    resultsCount.textContent = "Loading courses...";
    resultsList.replaceChildren();

    try {
        const response = await fetch(
            `${API_URL}/courses?${params.toString()}`
        );

        if (!response.ok) {
            throw new Error("Unable to fetch courses");
        }

        const courses = await response.json();

        displayCourses(courses);

    } catch (error) {
        console.error("Course search failed:", error);

        resultsCount.textContent = "Unable to load courses.";

        const message = document.createElement("p");
        message.className = "results-message";
        message.textContent = "Please try again later.";

        resultsList.appendChild(message);
    }
}

// Display the matching courses
function displayCourses(courses) {
    resultsList.replaceChildren();

    resultsCount.textContent =
        `${courses.length} course(s) found`;

    if (courses.length === 0) {
        const message = document.createElement("p");
        message.className = "results-message";
        message.textContent = "No courses found. Try different search criteria.";

        resultsList.appendChild(message);
        return;
    }

    courses.forEach((course) => {
        const card = document.createElement("a");
        card.className = "course-card";
        card.href = `/pages/course.html?id=${encodeURIComponent(course.course_id)}`;

        const department = document.createElement("span");
        department.className = "dept";
        department.textContent = course.department_name;

        const name = document.createElement("h3");
        name.textContent = course.course_name;

        const code = document.createElement("p");
        code.className = "code";
        code.textContent = course.course_code;

        const rating = document.createElement("div");
        rating.className = "rating-pill";

        rating.textContent =
            course.avg_rating === null
                ? "No ratings yet"
                : `${Number(course.avg_rating).toFixed(1)} / 5 ★`;

        card.append(department, name, code, rating);
        resultsList.appendChild(card);
    });
}

// Handle search form submission
searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    searchCourses();
});

// Handle clearing the filters
searchForm.addEventListener("reset", () => {
    setTimeout(() => {
        searchCourses();
    }, 0);
});

// ── Request Course Modal ─────────────────────────────────────────────────────

function showRequestError(message) {
    if (!requestFormError) return;
    requestFormError.textContent = message;
    requestFormError.hidden = false;
}

function clearRequestError() {
    if (!requestFormError) return;
    requestFormError.textContent = "";
    requestFormError.hidden = true;
}

async function openRequestModal() {
    if (!requestModal) return;

    clearRequestError();
    if (requestSubmitBtn) {
        requestSubmitBtn.disabled = false;
        requestSubmitBtn.textContent = "Submit Request";
    }

    const user = await getCurrentUser();
    if (!user) {
        if (requestAuthNotice) requestAuthNotice.hidden = false;
        if (requestForm) requestForm.hidden = true;
    } else {
        if (requestAuthNotice) requestAuthNotice.hidden = true;
        if (requestForm) requestForm.hidden = false;
    }

    requestModal.hidden = false;
    if (user && reqCourseName) {
        reqCourseName.focus();
    }
}

function closeRequestModal() {
    if (!requestModal) return;
    requestModal.hidden = true;
    clearRequestError();
    if (requestForm) {
        requestForm.reset();
    }
}

function showConfirmationBanner(courseName) {
    if (!requestConfirmationBanner) return;
    requestConfirmationBanner.replaceChildren();

    const text = document.createElement("span");
    text.textContent = `Your request for "${courseName}" has been sent to the administration for review.`;

    const link = document.createElement("a");
    link.href = "/pages/profile.html#my-course-requests";
    link.textContent = "View My Course Requests";

    requestConfirmationBanner.append(text, link);
    requestConfirmationBanner.hidden = false;
}

if (requestCourseBtn) {
    requestCourseBtn.addEventListener("click", openRequestModal);
}

if (requestModalClose) {
    requestModalClose.addEventListener("click", closeRequestModal);
}

if (requestCancelBtn) {
    requestCancelBtn.addEventListener("click", closeRequestModal);
}

if (requestAuthCancelBtn) {
    requestAuthCancelBtn.addEventListener("click", closeRequestModal);
}

if (requestModal) {
    requestModal.addEventListener("click", (event) => {
        if (event.target === requestModal) {
            closeRequestModal();
        }
    });
}

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && requestModal && !requestModal.hidden) {
        closeRequestModal();
    }
});

if (requestForm) {
    requestForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        clearRequestError();

        const courseName = reqCourseName?.value.trim() ?? "";
        const courseCode = reqCourseCode?.value.trim() ?? "";
        const departmentId = reqDepartment?.value ?? "";
        const description = reqDescription?.value.trim() ?? "";
        const reason = reqReason?.value.trim() ?? "";

        if (courseName.length < 2) {
            showRequestError("Please enter a valid course name (at least 2 characters).");
            reqCourseName?.focus();
            return;
        }
        if (!departmentId) {
            showRequestError("Please select a department.");
            reqDepartment?.focus();
            return;
        }
        if (description.length < 5) {
            showRequestError("Please enter a course description (at least 5 characters).");
            reqDescription?.focus();
            return;
        }

        if (requestSubmitBtn) {
            requestSubmitBtn.disabled = true;
            requestSubmitBtn.textContent = "Submitting...";
        }

        try {
            const response = await fetch(`${API_URL}/course-requests`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    course_name: courseName,
                    course_code: courseCode || null,
                    department_id: Number(departmentId),
                    course_description: description,
                    reason: reason || null,
                }),
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || "Unable to submit your course request.");
            }

            closeRequestModal();
            showConfirmationBanner(data.course_name || courseName);
        } catch (error) {
            showRequestError(error.message || "Unable to submit your course request.");
        } finally {
            if (requestSubmitBtn) {
                requestSubmitBtn.disabled = false;
                requestSubmitBtn.textContent = "Submit Request";
            }
        }
    });
}

// ── Request Professor Modal ──────────────────────────────────────────────────

function showProfRequestError(message) {
    if (!requestProfFormError) return;
    requestProfFormError.textContent = message;
    requestProfFormError.hidden = false;
}

function clearProfRequestError() {
    if (!requestProfFormError) return;
    requestProfFormError.textContent = "";
    requestProfFormError.hidden = true;
}

async function openProfRequestModal() {
    if (!requestProfModal) return;

    clearProfRequestError();
    if (requestProfSubmitBtn) {
        requestProfSubmitBtn.disabled = false;
        requestProfSubmitBtn.textContent = "Submit Request";
    }

    const user = await getCurrentUser();
    if (!user) {
        if (requestProfAuthNotice) requestProfAuthNotice.hidden = false;
        if (requestProfForm) requestProfForm.hidden = true;
    } else {
        if (requestProfAuthNotice) requestProfAuthNotice.hidden = true;
        if (requestProfForm) requestProfForm.hidden = false;
    }

    requestProfModal.hidden = false;
    if (user && reqProfName) {
        reqProfName.focus();
    }
}

function closeProfRequestModal() {
    if (!requestProfModal) return;
    requestProfModal.hidden = true;
    clearProfRequestError();
    if (requestProfForm) {
        requestProfForm.reset();
    }
}

function showProfConfirmationBanner(professorName) {
    if (!requestConfirmationBanner) return;
    requestConfirmationBanner.replaceChildren();

    const text = document.createElement("span");
    text.textContent = `Your request to add Professor "${professorName}" has been sent to the administration for review.`;

    requestConfirmationBanner.append(text);
    requestConfirmationBanner.hidden = false;
}

requestProfBtn?.addEventListener("click", openProfRequestModal);
requestProfModalClose?.addEventListener("click", closeProfRequestModal);
requestProfCancelBtn?.addEventListener("click", closeProfRequestModal);
requestProfAuthCancelBtn?.addEventListener("click", closeProfRequestModal);

requestProfModal?.addEventListener("click", (event) => {
    if (event.target === requestProfModal) {
        closeProfRequestModal();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && requestProfModal && !requestProfModal.hidden) {
        closeProfRequestModal();
    }
});

requestProfForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearProfRequestError();

    const professorName = reqProfName?.value.trim() ?? "";
    const departmentId = reqProfDepartment?.value ?? "";
    const reason = reqProfReason?.value.trim() ?? "";

    if (professorName.length < 2) {
        showProfRequestError("Please enter a valid professor name (at least 2 characters).");
        reqProfName?.focus();
        return;
    }
    if (!departmentId) {
        showProfRequestError("Please select a department.");
        reqProfDepartment?.focus();
        return;
    }

    if (requestProfSubmitBtn) {
        requestProfSubmitBtn.disabled = true;
        requestProfSubmitBtn.textContent = "Submitting...";
    }

    try {
        const response = await fetch(`${API_URL}/professor-requests`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                professor_name: professorName,
                department_id: Number(departmentId),
                reason: reason || null,
            }),
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data.error || "Unable to submit your professor request.");
        }

        closeProfRequestModal();
        showProfConfirmationBanner(data.professor_name || professorName);
    } catch (error) {
        showProfRequestError(error.message || "Unable to submit your professor request.");
    } finally {
        if (requestProfSubmitBtn) {
            requestProfSubmitBtn.disabled = false;
            requestProfSubmitBtn.textContent = "Submit Request";
        }
    }
});

// Load filters and all courses when the page opens
loadFilters();
searchCourses();

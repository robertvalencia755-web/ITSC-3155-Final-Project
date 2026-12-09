
import { API_URL, getCurrentUser } from "./session.js";

const searchForm = document.querySelector("#catalogue-search-form");
const searchInput = document.querySelector("#course-search");
const departmentFilter = document.querySelector("#department-filter");
const professorFilter = document.querySelector("#professor-filter");
const professorSpotlight = document.querySelector("#professor-spotlight");
const resultsHeading = document.querySelector("#results-heading");
const professorResultsSection = document.querySelector("#professor-results-section");
const professorResultsList = document.querySelector("#professor-results-list");
const resultsDivider = document.querySelector("#results-divider");
const courseResultsSection = document.querySelector("#course-results-section");
const coursesSubheading = document.querySelector("#courses-subheading");
const resultsList = document.querySelector("#results-list");
const resultsCount = document.querySelector("#results-count");
const seeAllProfessorsBtn = document.querySelector("#see-all-professors-btn");
const seeAllCoursesBtn = document.querySelector("#see-all-courses-btn");

const INITIAL_DISPLAY_LIMIT = 6;
let showAllProfessors = false;
let showAllCourses = false;
let lastResults = null;

const professorsById = new Map();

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
            professorsById.set(String(professor.professor_id), professor);

            const option = document.createElement("option");
            option.value = professor.professor_id;
            option.textContent = professor.name;
            professorFilter.appendChild(option);
        });

        const initialDeptId = new URLSearchParams(window.location.search).get("department_id");
        if (initialDeptId && departmentFilter.querySelector(`option[value="${CSS.escape(initialDeptId)}"]`)) {
            departmentFilter.value = initialDeptId;
        }

        updateProfessorSpotlight();

    } catch (error) {
        console.error("Failed to load filters:", error);
    }
}

// Show or hide the selected professor's horizontal spotlight banner
function updateProfessorSpotlight() {
    if (!professorSpotlight) return;

    const professorId = professorFilter.value;
    if (!professorId || !/^\d+$/.test(professorId)) {
        professorSpotlight.hidden = true;
        professorSpotlight.href = "#";
        professorSpotlight.replaceChildren();
        return;
    }

    const professor = professorsById.get(String(professorId));
    const selectedOption = professorFilter.options[professorFilter.selectedIndex];
    const nameText = professor?.name || selectedOption?.textContent || "Selected Professor";

    professorSpotlight.href = `/pages/professor.html?id=${encodeURIComponent(professorId)}`;
    professorSpotlight.replaceChildren();

    const info = document.createElement("div");
    info.className = "professor-spotlight-info";

    const avatar = document.createElement("div");
    avatar.className = "professor-spotlight-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = nameText.trim().charAt(0).toUpperCase() || "P";

    const textGroup = document.createElement("div");
    textGroup.className = "professor-spotlight-text";

    if (professor?.department_name) {
        const dept = document.createElement("span");
        dept.className = "professor-spotlight-dept";
        dept.textContent = professor.department_name;
        textGroup.appendChild(dept);
    }

    const name = document.createElement("h3");
    name.className = "professor-spotlight-name";
    name.textContent = nameText;
    textGroup.appendChild(name);

    const meta = document.createElement("span");
    meta.className = "professor-spotlight-meta";
    if (!professor || professor.avg_rating === null || professor.avg_rating === undefined) {
        meta.textContent = "No ratings yet";
    } else {
        const count = Number(professor.review_count || 0);
        const reviewLabel = count === 1 ? "1 review" : `${count} reviews`;
        meta.textContent = `${Number(professor.avg_rating).toFixed(1)} / 5 ★ · ${reviewLabel}`;
    }
    textGroup.appendChild(meta);

    info.append(avatar, textGroup);

    const cta = document.createElement("span");
    cta.className = "professor-spotlight-cta";
    cta.textContent = "View Professor Page →";

    professorSpotlight.append(info, cta);
    professorSpotlight.hidden = false;
}

// Fetch courses and/or professors using the selected search criteria
async function searchCourses() {
    updateProfessorSpotlight();

    const query = searchInput.value.trim();
    const isSearchEmpty = !query;
    const departmentId = departmentFilter.value;
    const professorFilterValue = professorFilter.value;

    showAllProfessors = false;
    showAllCourses = false;

    const isOnlyProfessors = professorFilterValue === "only";
    const isNoProfessors = professorFilterValue === "none";
    const isSpecificProfessor = /^\d+$/.test(professorFilterValue);

    const includeCourses = !isOnlyProfessors;
    const includeProfessors = !isNoProfessors && !isSpecificProfessor;

    const courseParams = new URLSearchParams();
    const professorParams = new URLSearchParams();

    if (query) {
        courseParams.append("q", query);
        professorParams.append("q", query);
    }

    if (departmentId) {
        courseParams.append("department_id", departmentId);
        professorParams.append("department_id", departmentId);
    }

    if (isSpecificProfessor) {
        courseParams.append("professor_id", professorFilterValue);
    }

    resultsCount.textContent = isOnlyProfessors ? "Loading professors..." : "Loading results...";
    resultsList.replaceChildren();
    if (professorResultsList) professorResultsList.replaceChildren();
    if (resultsDivider) resultsDivider.hidden = true;
    if (seeAllProfessorsBtn) seeAllProfessorsBtn.hidden = true;
    if (seeAllCoursesBtn) seeAllCoursesBtn.hidden = true;

    try {
        const [courses, professors] = await Promise.all([
            includeCourses
                ? fetch(`${API_URL}/courses?${courseParams.toString()}`).then((res) => {
                      if (!res.ok) throw new Error("Unable to fetch courses");
                      return res.json();
                  })
                : Promise.resolve([]),
            includeProfessors
                ? fetch(`${API_URL}/professors?${professorParams.toString()}`).then((res) => {
                      if (!res.ok) throw new Error("Unable to fetch professors");
                      return res.json();
                  })
                : Promise.resolve([])
        ]);

        lastResults = {
            courses,
            professors,
            includeCourses,
            includeProfessors,
            isOnlyProfessors,
            isSearchEmpty
        };

        displayResults(lastResults);

    } catch (error) {
        console.error("Catalogue search failed:", error);

        lastResults = null;
        resultsCount.textContent = "Unable to load results.";

        if (professorResultsSection) professorResultsSection.hidden = true;
        if (resultsDivider) resultsDivider.hidden = true;
        if (courseResultsSection) courseResultsSection.hidden = false;
        if (coursesSubheading) coursesSubheading.hidden = true;
        if (seeAllProfessorsBtn) seeAllProfessorsBtn.hidden = true;
        if (seeAllCoursesBtn) seeAllCoursesBtn.hidden = true;

        const message = document.createElement("p");
        message.className = "results-message";
        message.textContent = "Please try again later.";

        resultsList.appendChild(message);
    }
}

// Render a professor card element
function createProfessorCard(professor) {
    const card = document.createElement("a");
    card.className = "professor-card";
    card.href = `/pages/professor.html?id=${encodeURIComponent(professor.professor_id)}`;

    const department = document.createElement("span");
    department.className = "dept";
    department.textContent = professor.department_name;

    const name = document.createElement("h3");
    name.textContent = professor.name;

    const reviews = document.createElement("p");
    reviews.className = "code";
    const count = Number(professor.review_count || 0);
    reviews.textContent = count === 1 ? "1 review" : `${count} reviews`;

    const rating = document.createElement("div");
    rating.className = "rating-pill";
    rating.textContent =
        professor.avg_rating === null || professor.avg_rating === undefined
            ? "No ratings yet"
            : `${Number(professor.avg_rating).toFixed(1)} / 5 ★`;

    card.append(department, name, reviews, rating);
    return card;
}

// Display the matching professors and/or courses
function displayResults({ courses, professors, includeCourses, includeProfessors, isOnlyProfessors, isSearchEmpty }) {
    resultsList.replaceChildren();
    if (professorResultsList) professorResultsList.replaceChildren();
    if (seeAllProfessorsBtn) seeAllProfessorsBtn.hidden = true;
    if (seeAllCoursesBtn) seeAllCoursesBtn.hidden = true;

    const showProfessorSection = includeProfessors && (professors.length > 0 || isOnlyProfessors);
    const showDivider = includeCourses && showProfessorSection;

    if (resultsHeading) {
        if (isOnlyProfessors) {
            resultsHeading.textContent = "Professors";
        } else if (showDivider) {
            resultsHeading.textContent = "Search Results";
        } else {
            resultsHeading.textContent = "Courses";
        }
    }

    if (isOnlyProfessors) {
        resultsCount.textContent = `${professors.length} professor(s) found`;
    } else if (showDivider) {
        resultsCount.textContent = `${professors.length} professor(s), ${courses.length} course(s) found`;
    } else {
        resultsCount.textContent = `${courses.length} course(s) found`;
    }

    if (professorResultsSection && professorResultsList) {
        professorResultsSection.hidden = !showProfessorSection;
        if (showProfessorSection) {
            if (professors.length === 0) {
                const message = document.createElement("p");
                message.className = "results-message";
                message.textContent = "No professors found. Try different search criteria.";
                professorResultsList.appendChild(message);
            } else {
                const shouldLimitProfessors =
                    isSearchEmpty && !showAllProfessors && professors.length > INITIAL_DISPLAY_LIMIT;
                const visibleProfessors = shouldLimitProfessors
                    ? professors.slice(0, INITIAL_DISPLAY_LIMIT)
                    : professors;

                visibleProfessors.forEach((professor) => {
                    professorResultsList.appendChild(createProfessorCard(professor));
                });

                if (seeAllProfessorsBtn) {
                    seeAllProfessorsBtn.hidden = !shouldLimitProfessors;
                    seeAllProfessorsBtn.textContent = `See All Professors (${professors.length})`;
                }
            }
        }
    }

    if (resultsDivider) {
        resultsDivider.hidden = !showDivider;
    }

    if (courseResultsSection) {
        courseResultsSection.hidden = !includeCourses;
    }

    if (coursesSubheading) {
        coursesSubheading.hidden = !showDivider;
    }

    if (!includeCourses) {
        return;
    }

    if (courses.length === 0) {
        const message = document.createElement("p");
        message.className = "results-message";
        message.textContent = "No courses found. Try different search criteria.";

        resultsList.appendChild(message);
        return;
    }

    const shouldLimitCourses =
        isSearchEmpty && !showAllCourses && courses.length > INITIAL_DISPLAY_LIMIT;
    const visibleCourses = shouldLimitCourses
        ? courses.slice(0, INITIAL_DISPLAY_LIMIT)
        : courses;

    visibleCourses.forEach((course) => {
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

    if (seeAllCoursesBtn) {
        seeAllCoursesBtn.hidden = !shouldLimitCourses;
        seeAllCoursesBtn.textContent = `See All Courses (${courses.length})`;
    }
}

seeAllProfessorsBtn?.addEventListener("click", () => {
    showAllProfessors = true;
    if (lastResults) {
        displayResults(lastResults);
    }
});

seeAllCoursesBtn?.addEventListener("click", () => {
    showAllCourses = true;
    if (lastResults) {
        displayResults(lastResults);
    }
});

// Update the professor spotlight and results when the professor filter changes
professorFilter.addEventListener("change", () => {
    updateProfessorSpotlight();
    searchCourses();
});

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
loadFilters().then(() => searchCourses());

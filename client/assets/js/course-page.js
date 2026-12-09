
import { API_URL, clearLegacySavedStorage, getCurrentUser, savedCoursesKey } from "./session.js";
import { showVerifiedBadge } from "./verified-badge.js";
import { attachInlineEdit, createAdminDeleteReviewControl, createEditReviewButton } from "./inline-edit.js";

const courseId = new URLSearchParams(window.location.search).get("id");

const courseName = document.getElementById("course-name");
const courseCode = document.getElementById("course-code");
const courseDepartment = document.getElementById("course-department");
const professorList = document.getElementById("professor-list");
const reviewsList = document.getElementById("reviews-list");
const saveButton = document.getElementById("save-course");
const writeReviewBtn = document.getElementById("write-review-btn");

const reviewModal = document.getElementById("review-modal");
const reviewModalTitle = document.getElementById("review-modal-title");
const reviewModalClose = document.getElementById("review-modal-close");
const reviewCancelBtn = document.getElementById("review-cancel-btn");
const reviewForm = document.getElementById("review-form");
const reviewProfessorSelect = document.getElementById("review-professor");
const reviewSemesterSeason = document.getElementById("review-semester-season");
const reviewSemesterYear = document.getElementById("review-semester-year");
const reviewOverallPicker = document.getElementById("review-overall-picker");
const overallRatingLabel = document.getElementById("overall-rating-label");
const reviewDifficultyPicker = document.getElementById("review-difficulty-picker");
const reviewUsefulnessPicker = document.getElementById("review-usefulness-picker");
const reviewTimeCommitment = document.getElementById("review-time-commitment");
const reviewGrade = document.getElementById("review-grade");
const reviewTextbook = document.getElementById("review-textbook");
const reviewText = document.getElementById("review-text");
const reviewFormStatus = document.getElementById("review-form-status");
const reviewSubmitBtn = document.getElementById("review-submit-btn");

const REQUEST_PROFESSOR_VALUE = "__request_professor__";
const reviewFormFields = document.getElementById("review-form-fields");
const inlineProfRequest = document.getElementById("inline-prof-request");
const inlineProfName = document.getElementById("inline-prof-name");
const inlineProfReason = document.getElementById("inline-prof-reason");
const inlineProfStatus = document.getElementById("inline-prof-status");
const inlineProfBackBtn = document.getElementById("inline-prof-back-btn");
const inlineProfSubmitBtn = document.getElementById("inline-prof-submit-btn");

let loadedCourse = null;
let currentUser = null;
let allDepartments = null;
let allProfessors = [];
let selectedOverall = 0;
let selectedDifficulty = 0;
let selectedUsefulness = 0;
let editingReviewId = null;

// Display a message if the page was opened without a course ID.
if (!courseId || !/^\d+$/.test(courseId)) {
    showPageError("Invalid or missing course ID.");
} else {
    loadCoursePage();
}

function showPageError(message) {
    courseName.textContent = message;
    courseDepartment.textContent = "";
    courseCode.textContent = "";
    professorList.textContent = message;
    reviewsList.textContent = message;

    if (saveButton) {
        saveButton.disabled = true;
    }

    if (writeReviewBtn) {
        writeReviewBtn.disabled = true;
    }
}

// Fetch course information and reviews.
async function loadCoursePage() {
    try {
        const [courseResponse, reviewsResponse, professorsResponse, user] = await Promise.all([
            fetch(`${API_URL}/courses/${courseId}`),
            fetch(`${API_URL}/courses/${courseId}/reviews`),
            fetch(`${API_URL}/professors`),
            getCurrentUser()
        ]);

        currentUser = user;

        if (!courseResponse.ok) {
            throw new Error(
                courseResponse.status === 404
                    ? "Course not found."
                    : "Failed to load course information."
            );
        }

        if (!reviewsResponse.ok) {
            throw new Error("Failed to load course reviews.");
        }

        const course = await courseResponse.json();
        const reviews = await reviewsResponse.json();
        allProfessors = professorsResponse.ok ? await professorsResponse.json() : (course.professors || []);

        loadedCourse = course;

        displayCourseInformation(course);
        if (currentUser?.is_admin) {
            initCourseAdminEditing();
        }
        displayProfessors(course.professors);
        displayReviews(reviews);

        document.title = `CourseLens - ${course.course_code}`;
    } catch (error) {
        console.error("Error loading course page:", error);

        courseName.textContent = "Unable to load course";
        courseDepartment.textContent = "";
        courseCode.textContent = "";
        professorList.textContent = error.message;
        reviewsList.textContent = error.message;
    }
}

async function getDepartmentOptions() {
    if (!allDepartments) {
        const res = await fetch(`${API_URL}/departments`);
        if (!res.ok) {
            throw new Error("Failed to load departments.");
        }
        allDepartments = await res.json();
    }
    return allDepartments.map((dept) => ({
        value: dept.department_id,
        label: dept.department_name,
    }));
}

async function patchCourse(payload) {
    const response = await fetch(`${API_URL}/courses/${courseId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || "Failed to update course.");
    }
    loadedCourse = { ...loadedCourse, ...data };
    displayCourseInformation(loadedCourse);
    document.title = `CourseLens - ${loadedCourse.course_code}`;
}

function initCourseAdminEditing() {
    attachInlineEdit({
        element: courseDepartment,
        type: "select",
        ariaLabel: "Edit course department",
        getValue: () => loadedCourse?.department_id ?? "",
        getOptions: getDepartmentOptions,
        onSave: async (value) => {
            await patchCourse({ department_id: Number(value) });
        },
    });

    attachInlineEdit({
        element: courseName,
        type: "text",
        ariaLabel: "Edit course name",
        placeholder: "Course name",
        maxLength: 200,
        getValue: () => loadedCourse?.course_name ?? "",
        onSave: async (value) => {
            await patchCourse({ course_name: value });
        },
    });

    attachInlineEdit({
        element: courseCode,
        type: "text",
        ariaLabel: "Edit course code",
        placeholder: "e.g. ITSC 3155",
        maxLength: 30,
        getValue: () => loadedCourse?.course_code ?? "",
        onSave: async (value) => {
            await patchCourse({ course_code: value });
        },
    });
}

// Display the course name, code, and department.
function displayCourseInformation(course) {
    courseName.textContent = course.course_name;
    courseCode.textContent = course.course_code;
    courseDepartment.textContent = course.department_name;
}

// Display the professors who teach this course.
function displayProfessors(professors) {
    professorList.replaceChildren();

    if (!professors || professors.length === 0) {
        professorList.textContent = "No professors are listed for this course.";
        return;
    }

    professors.forEach((professor) => {
        const professorElement = document.createElement("div");
        professorElement.className = "professor-info";

        const avatar = document.createElement("div");
        avatar.className = "professor-avatar";
        avatar.textContent = professor.name.charAt(0).toUpperCase();

        const information = document.createElement("div");

        const nameLink = document.createElement("a");
        nameLink.href = `/pages/professor.html?id=${encodeURIComponent(professor.professor_id)}`;
        nameLink.className = "professor-name-link";
        nameLink.textContent = professor.name;

        const name = document.createElement("h3");
        name.appendChild(nameLink);

        const description = document.createElement("p");
        description.textContent = "Course instructor";

        information.append(name, description);
        professorElement.append(avatar, information);

        professorList.appendChild(professorElement);
    });
}

function formatStars(rating) {
    const score = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    return `${"★".repeat(score)}${"☆".repeat(5 - score)}`;
}

// Display student reviews.
function displayReviews(reviews) {
    reviewsList.replaceChildren();

    if (!reviews || reviews.length === 0) {
        reviewsList.textContent = "There are no reviews for this course yet.";
        return;
    }

    reviews.forEach((review) => {
        const reviewElement = document.createElement("div");
        reviewElement.className = "review";

        const header = document.createElement("div");
        header.className = "review-header";

        const heading = document.createElement("h3");
        heading.className = "review-author";

        const authorName = document.createElement("span");
        authorName.textContent = review.username || "Anonymous student";
        heading.appendChild(authorName);
        showVerifiedBadge(authorName, Boolean(review.uncc_verified));

        const starsEl = document.createElement("span");
        starsEl.className = "review-stars";
        starsEl.textContent =
            review.overall_rating == null
                ? "No rating"
                : `${formatStars(review.overall_rating)} (${review.overall_rating}/5)`;

        const isOwner = Boolean(
            currentUser?.user_id != null &&
            review.user_id != null &&
            Number(currentUser.user_id) === Number(review.user_id)
        );
        const canEdit = Boolean(isOwner && review.review_id != null);
        const canDelete = Boolean((currentUser?.is_admin || isOwner) && review.review_id != null);

        let deleteErrorEl = null;
        if (canEdit || canDelete) {
            const headerActions = document.createElement("div");
            headerActions.className = "review-header-actions";
            headerActions.appendChild(starsEl);

            if (canEdit) {
                const editBtn = createEditReviewButton({
                    onClick: () => openReviewModal(review),
                });
                headerActions.appendChild(editBtn);
            }

            if (canDelete) {
                deleteErrorEl = document.createElement("p");
                deleteErrorEl.className = "review-delete-error";
                deleteErrorEl.setAttribute("role", "alert");
                deleteErrorEl.hidden = true;

                const deleteControl = createAdminDeleteReviewControl({
                    onDelete: async () => {
                        deleteErrorEl.hidden = true;
                        const response = await fetch(`${API_URL}/reviews/${review.review_id}`, {
                            method: "DELETE",
                            credentials: "include",
                        });
                        const data = await response.json().catch(() => ({}));
                        if (!response.ok) {
                            throw new Error(data.error || "Failed to delete review.");
                        }
                        await loadCoursePage();
                        window.dispatchEvent(new CustomEvent("course-review-submitted"));
                    },
                    onError: (message) => {
                        deleteErrorEl.textContent = message;
                        deleteErrorEl.hidden = false;
                    },
                });

                headerActions.appendChild(deleteControl);
            }

            header.append(heading, headerActions);
        } else {
            header.append(heading, starsEl);
        }

        const meta = document.createElement("p");
        meta.className = "review-meta";
        const semester = review.semester || "Unknown semester";
        const professor = review.professor_name || "Unknown professor";
        meta.textContent = `${professor} · ${semester}`;

        const metrics = document.createElement("div");
        metrics.className = "review-metrics";

        if (review.difficulty != null) {
            const diffTag = document.createElement("span");
            diffTag.className = "review-metric-tag";
            diffTag.textContent = `Difficulty: ${review.difficulty}/5`;
            metrics.appendChild(diffTag);
        }

        if (review.usefulness != null) {
            const usefulTag = document.createElement("span");
            usefulTag.className = "review-metric-tag";
            usefulTag.textContent = `Usefulness: ${review.usefulness}/5`;
            metrics.appendChild(usefulTag);
        }

        if (review.time_commitment != null) {
            const timeTag = document.createElement("span");
            timeTag.className = "review-metric-tag";
            timeTag.textContent = `Time: ${Number(review.time_commitment)} hrs/wk`;
            metrics.appendChild(timeTag);
        }

        const reviewText = document.createElement("p");
        reviewText.className = "review-comment";
        reviewText.textContent =
            review.review_text || "No written comment provided.";

        reviewElement.append(header, meta, metrics, reviewText);
        if (deleteErrorEl) {
            reviewElement.appendChild(deleteErrorEl);
        }
        reviewsList.appendChild(reviewElement);
    });
}

// Save and unsave the currently displayed course for the signed-in user.
async function initSaveCourseButton() {
    if (!saveButton || !courseId || !/^\d+$/.test(courseId)) return;

    clearLegacySavedStorage();

    const user = await getCurrentUser();
    if (!user || !user.user_id) {
        saveButton.textContent = "☆ Save Course";
        saveButton.classList.remove("saved");
        saveButton.setAttribute("aria-pressed", "false");
        saveButton.addEventListener("click", () => {
            const next = encodeURIComponent(window.location.pathname + window.location.search);
            window.location.assign(`/pages/auth/logIn_page.html?next=${next}`);
        });
        return;
    }

    const currentUserId = String(user.user_id);
    localStorage.setItem("current_user_id", currentUserId);
    const storageKey = savedCoursesKey(currentUserId);

    let savedCourses = [];

    try {
        const storedCourses = JSON.parse(
            localStorage.getItem(storageKey) || "[]"
        );

        if (Array.isArray(storedCourses)) {
            savedCourses = storedCourses.map(String);
        }
    } catch {
        savedCourses = [];
    }

    function updateSaveButton() {
        const isSaved = savedCourses.includes(String(courseId));

        saveButton.textContent = isSaved ? "★ Saved" : "☆ Save Course";
        saveButton.classList.toggle("saved", isSaved);
        saveButton.setAttribute("aria-pressed", String(isSaved));
    }

    updateSaveButton();

    // Sync from the signed-in user's backend saved courses
    fetch(`${API_URL}/users/${currentUserId}/saved-courses`)
        .then((r) => (r.ok ? r.json() : []))
        .then((courses) => {
            if (Array.isArray(courses)) {
                savedCourses = courses.map((c) => String(c.course_id));
                localStorage.setItem(storageKey, JSON.stringify(savedCourses));
                updateSaveButton();
            }
        })
        .catch(() => {});

    saveButton.addEventListener("click", () => {
        const strId = String(courseId);
        const isSaved = savedCourses.includes(strId);
        if (isSaved) {
            savedCourses = savedCourses.filter((id) => id !== strId);
        } else {
            savedCourses.push(strId);
        }

        localStorage.setItem(storageKey, JSON.stringify(savedCourses));

        updateSaveButton();

        // Sync with server in background
        const method = isSaved ? "DELETE" : "POST";
        fetch(`${API_URL}/users/${currentUserId}/saved-courses/${strId}`, {
            method,
        }).catch(() => {});
    });
}

initSaveCourseButton();

function setReviewFormStatus(message, type = "") {
    if (!reviewFormStatus) return;
    reviewFormStatus.textContent = message;
    reviewFormStatus.className = `review-form-status ${type}`.trim();
}

function updateStarPicker(rating) {
    if (!reviewOverallPicker) return;
    const buttons = reviewOverallPicker.querySelectorAll(".star-btn");
    buttons.forEach((btn) => {
        const val = Number(btn.dataset.value);
        btn.classList.toggle("active", val <= rating);
        btn.setAttribute("aria-checked", String(val === rating));
    });
    if (overallRatingLabel) {
        overallRatingLabel.textContent = rating > 0 ? `${rating} / 5 stars` : "Select rating";
    }
}

function updateScalePicker(container, value) {
    if (!container) return;
    container.querySelectorAll(".scale-btn").forEach((btn) => {
        const val = Number(btn.dataset.value);
        btn.classList.toggle("selected", val === value);
        btn.setAttribute("aria-checked", String(val === value));
    });
}

function populateProfessorSelect(professors) {
    if (!reviewProfessorSelect) return;
    reviewProfessorSelect.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent =
        professors && professors.length > 0
            ? "Select a professor..."
            : "No professors available";
    reviewProfessorSelect.appendChild(placeholder);

    (professors || []).forEach((prof) => {
        const option = document.createElement("option");
        option.value = String(prof.professor_id);
        option.textContent = prof.department_name
            ? `${prof.name} (${prof.department_name})`
            : prof.name;
        reviewProfessorSelect.appendChild(option);
    });

    const requestOption = document.createElement("option");
    requestOption.value = REQUEST_PROFESSOR_VALUE;
    requestOption.textContent = "+ Request a missing professor...";
    reviewProfessorSelect.appendChild(requestOption);

    const courseProfs = loadedCourse?.professors || [];
    if (courseProfs.length === 1) {
        reviewProfessorSelect.value = String(courseProfs[0].professor_id);
    }
}

function setInlineProfStatus(message, type = "") {
    if (!inlineProfStatus) return;
    inlineProfStatus.textContent = message;
    inlineProfStatus.className = `review-form-status ${type}`.trim();
}

function toggleInlineProfessorRequest(show) {
    if (inlineProfRequest) inlineProfRequest.hidden = !show;
    if (reviewFormFields) reviewFormFields.hidden = show;
    if (show) {
        setInlineProfStatus("");
        setReviewFormStatus("");
        if (inlineProfSubmitBtn) {
            inlineProfSubmitBtn.disabled = false;
            inlineProfSubmitBtn.textContent = "Submit Professor Request";
        }
        inlineProfName?.focus();
    } else if (reviewProfessorSelect?.value === REQUEST_PROFESSOR_VALUE) {
        reviewProfessorSelect.value = "";
    }
}

function resetReviewForm() {
    if (reviewForm) reviewForm.reset();
    editingReviewId = null;
    selectedOverall = 0;
    selectedDifficulty = 0;
    selectedUsefulness = 0;
    updateStarPicker(0);
    updateScalePicker(reviewDifficultyPicker, 0);
    updateScalePicker(reviewUsefulnessPicker, 0);
    if (reviewSemesterSeason) reviewSemesterSeason.value = "Fall";
    if (reviewSemesterYear) reviewSemesterYear.value = String(new Date().getFullYear());
    setReviewFormStatus("");
    setInlineProfStatus("");
    toggleInlineProfessorRequest(false);
    if (reviewModalTitle) {
        reviewModalTitle.textContent = "Write a Review";
    }
    if (reviewSubmitBtn) {
        reviewSubmitBtn.disabled = false;
        reviewSubmitBtn.textContent = "Submit Review";
    }
}

function openReviewModal(reviewToEdit = null) {
    if (!reviewModal) return;
    resetReviewForm();
    const profOptions = allProfessors.length > 0 ? allProfessors : (loadedCourse?.professors || []);
    populateProfessorSelect(profOptions);
    if (profOptions.length === 0) {
        setReviewFormStatus(
            "No professors exist yet. You can request a missing professor from the Professor dropdown above.",
            "error"
        );
        if (reviewSubmitBtn) reviewSubmitBtn.disabled = true;
    }

    if (reviewToEdit && reviewToEdit.review_id != null) {
        editingReviewId = reviewToEdit.review_id;
        if (reviewModalTitle) {
            reviewModalTitle.textContent = "Edit Review";
        }
        if (reviewSubmitBtn) {
            reviewSubmitBtn.textContent = "Save Changes";
        }
        if (reviewProfessorSelect && reviewToEdit.professor_id != null) {
            reviewProfessorSelect.value = String(reviewToEdit.professor_id);
        }
        if (typeof reviewToEdit.semester === "string") {
            const [season, year] = reviewToEdit.semester.trim().split(/\s+/);
            if (reviewSemesterSeason && season) {
                const normalizedSeason = season.charAt(0).toUpperCase() + season.slice(1).toLowerCase();
                if (["Fall", "Spring", "Summer"].includes(normalizedSeason)) {
                    reviewSemesterSeason.value = normalizedSeason;
                }
            }
            if (reviewSemesterYear && year) {
                reviewSemesterYear.value = year;
            }
        }
        selectedOverall = Number(reviewToEdit.overall_rating) || 0;
        selectedDifficulty = Number(reviewToEdit.difficulty) || 0;
        selectedUsefulness = Number(reviewToEdit.usefulness) || 0;
        updateStarPicker(selectedOverall);
        updateScalePicker(reviewDifficultyPicker, selectedDifficulty);
        updateScalePicker(reviewUsefulnessPicker, selectedUsefulness);
        if (reviewTimeCommitment) {
            reviewTimeCommitment.value =
                reviewToEdit.time_commitment != null ? String(reviewToEdit.time_commitment) : "";
        }
        if (reviewGrade) {
            reviewGrade.value = reviewToEdit.grade || "";
        }
        if (reviewTextbook) {
            reviewTextbook.checked = Boolean(reviewToEdit.textbook_used);
        }
        if (reviewText) {
            reviewText.value = reviewToEdit.review_text || "";
        }
    }

    reviewModal.classList.add("open");
}

function closeReviewModal() {
    if (!reviewModal) return;
    reviewModal.classList.remove("open");
    setReviewFormStatus("");
}

function initReviewModal() {
    if (!writeReviewBtn || !reviewModal || !reviewForm) return;

    writeReviewBtn.addEventListener("click", async () => {
        const user = await getCurrentUser();
        if (!user || !user.user_id) {
            const next = encodeURIComponent(window.location.pathname + window.location.search);
            window.location.assign(`/pages/auth/logIn_page.html?next=${next}`);
            return;
        }
        openReviewModal();
    });

    reviewModalClose?.addEventListener("click", closeReviewModal);
    reviewCancelBtn?.addEventListener("click", closeReviewModal);
    reviewModal.addEventListener("click", (e) => {
        if (e.target === reviewModal) closeReviewModal();
    });

    reviewProfessorSelect?.addEventListener("change", () => {
        const isRequest = reviewProfessorSelect.value === REQUEST_PROFESSOR_VALUE;
        toggleInlineProfessorRequest(isRequest);
    });

    inlineProfBackBtn?.addEventListener("click", () => {
        toggleInlineProfessorRequest(false);
    });

    inlineProfSubmitBtn?.addEventListener("click", async () => {
        setInlineProfStatus("");
        const professorName = inlineProfName?.value.trim() ?? "";
        const reason = inlineProfReason?.value.trim() ?? "";

        if (professorName.length < 2) {
            setInlineProfStatus("Please enter a valid professor name (at least 2 characters).", "error");
            inlineProfName?.focus();
            return;
        }

        if (inlineProfSubmitBtn) {
            inlineProfSubmitBtn.disabled = true;
            inlineProfSubmitBtn.textContent = "Submitting...";
        }

        try {
            const response = await fetch(`${API_URL}/professor-requests`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    professor_name: professorName,
                    department_id: loadedCourse?.department_id ?? null,
                    course_id: Number(courseId),
                    reason: reason || null,
                }),
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || "Unable to submit professor request.");
            }

            if (inlineProfName) inlineProfName.value = "";
            if (inlineProfReason) inlineProfReason.value = "";
            setInlineProfStatus(
                `Request for "${data.professor_name || professorName}" sent to administrators for review!`,
                "success"
            );
        } catch (error) {
            setInlineProfStatus(error.message || "Unable to submit professor request.", "error");
        } finally {
            if (inlineProfSubmitBtn) {
                inlineProfSubmitBtn.disabled = false;
                inlineProfSubmitBtn.textContent = "Submit Professor Request";
            }
        }
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && reviewModal.classList.contains("open")) {
            closeReviewModal();
        }
    });

    reviewOverallPicker?.querySelectorAll(".star-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            selectedOverall = Number(btn.dataset.value);
            updateStarPicker(selectedOverall);
        });
        btn.addEventListener("mouseenter", () => {
            const hoverVal = Number(btn.dataset.value);
            reviewOverallPicker.querySelectorAll(".star-btn").forEach((b) => {
                b.classList.toggle("hover", Number(b.dataset.value) <= hoverVal);
            });
        });
    });

    reviewOverallPicker?.addEventListener("mouseleave", () => {
        reviewOverallPicker.querySelectorAll(".star-btn").forEach((b) => {
            b.classList.remove("hover");
        });
    });

    reviewDifficultyPicker?.querySelectorAll(".scale-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            selectedDifficulty = Number(btn.dataset.value);
            updateScalePicker(reviewDifficultyPicker, selectedDifficulty);
        });
    });

    reviewUsefulnessPicker?.querySelectorAll(".scale-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            selectedUsefulness = Number(btn.dataset.value);
            updateScalePicker(reviewUsefulnessPicker, selectedUsefulness);
        });
    });

    reviewForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        setReviewFormStatus("");

        const professorId = Number(reviewProfessorSelect?.value);
        if (!Number.isInteger(professorId) || professorId <= 0) {
            setReviewFormStatus("Please select a professor.", "error");
            return;
        }

        const season = reviewSemesterSeason?.value || "";
        const year = reviewSemesterYear?.value.trim() || "";
        const semester = `${season} ${year}`;
        if (!/^(Spring|Fall|Summer) [1-9][0-9]{3}$/.test(semester)) {
            setReviewFormStatus("Please enter a valid 4-digit semester year.", "error");
            return;
        }

        if (selectedOverall < 1 || selectedOverall > 5) {
            setReviewFormStatus("Please select an overall star rating (1–5).", "error");
            return;
        }

        if (selectedDifficulty < 1 || selectedDifficulty > 5) {
            setReviewFormStatus("Please select a difficulty score (1–5).", "error");
            return;
        }

        if (selectedUsefulness < 1 || selectedUsefulness > 5) {
            setReviewFormStatus("Please select a usefulness score (1–5).", "error");
            return;
        }

        const rawTime = reviewTimeCommitment?.value.trim() ?? "";
        let timeCommitment = null;
        if (rawTime !== "") {
            const parsedTime = Number(rawTime);
            if (!Number.isFinite(parsedTime) || parsedTime < 0) {
                setReviewFormStatus(
                    "Weekly time commitment must be a valid non-negative number.",
                    "error"
                );
                return;
            }
            timeCommitment = parsedTime;
        }

        const trimmedText = reviewText?.value.trim() ?? "";
        const payload = {
            course_id: Number(courseId),
            professor_id: professorId,
            overall_rating: selectedOverall,
            difficulty: selectedDifficulty,
            usefulness: selectedUsefulness,
            time_commitment: timeCommitment,
            semester,
            textbook_used: Boolean(reviewTextbook?.checked),
            grade: reviewGrade?.value || null,
            review_text: trimmedText.length > 0 ? trimmedText : null,
        };

        const isEditing = editingReviewId != null;
        try {
            if (reviewSubmitBtn) {
                reviewSubmitBtn.disabled = true;
                reviewSubmitBtn.textContent = isEditing ? "Saving..." : "Submitting...";
            }

            const endpoint = isEditing ? `${API_URL}/reviews/${editingReviewId}` : `${API_URL}/reviews`;
            const response = await fetch(endpoint, {
                method: isEditing ? "PATCH" : "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || (isEditing ? "Failed to update review." : "Failed to submit review."));
            }

            closeReviewModal();
            await loadCoursePage();
            window.dispatchEvent(new CustomEvent("course-review-submitted"));
        } catch (error) {
            console.error(isEditing ? "Failed to update review:" : "Failed to submit review:", error);
            setReviewFormStatus(error.message || (isEditing ? "Failed to update review." : "Failed to submit review."), "error");
            if (reviewSubmitBtn) {
                reviewSubmitBtn.disabled = false;
                reviewSubmitBtn.textContent = isEditing ? "Save Changes" : "Submit Review";
            }
        }
    });
}

initReviewModal();

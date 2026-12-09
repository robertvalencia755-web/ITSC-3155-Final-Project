import {
    API_URL,
    clearLegacySavedStorage,
    deleteAccount,
    getCurrentUser,
    savedCoursesKey,
    savedProfessorsKey,
} from "./session.js";

import DEFAULT_AVATAR from "../images/DefaultProfile.jpeg";
import { showVerifiedBadge } from "./verified-badge.js";

let userId = null;

const profileAvatarImg = document.querySelector("#profile-avatar-img");
const avatarContainer = document.querySelector("#avatar-container");
const profileUsername = document.querySelector("#profile-username");
const profileEmail = document.querySelector("#profile-email");
const profileCreated = document.querySelector("#profile-created");
const unccStatusBadge = document.querySelector("#uncc-status-badge");
const unccLinkedText = document.querySelector("#uncc-linked-text");
const unccUnlinkBtn = document.querySelector("#uncc-unlink-btn");
const unccLinkBtn = document.querySelector("#uncc-link-btn");

const changeUsernameBtn = document.querySelector("#change-username-btn");
const changeEmailBtn = document.querySelector("#change-email-btn");

const editFieldModal = document.querySelector("#edit-field-modal");
const editFieldTitle = document.querySelector("#edit-field-title");
const editFieldLabel = document.querySelector("#edit-field-label");
const editFieldInput = document.querySelector("#edit-field-input");
const editFieldStatus = document.querySelector("#edit-field-status");
const editFieldCloseBtn = document.querySelector("#edit-field-close-btn");
const editFieldCancelBtn = document.querySelector("#edit-field-cancel-btn");
const editFieldSaveBtn = document.querySelector("#edit-field-save-btn");
const editFieldForm = document.querySelector("#edit-field-form");

const avatarModal = document.querySelector("#avatar-modal");
const modalCloseBtn = document.querySelector("#modal-close-btn");
const modalCancelBtn = document.querySelector("#modal-cancel-btn");
const modalSaveBtn = document.querySelector("#modal-save-btn");
const avatarFileInput = document.querySelector("#avatar-file-input");
const uploadDropZone = document.querySelector("#upload-drop-zone");
const avatarPreviewImg = document.querySelector("#avatar-preview-img");
const uploadStatus = document.querySelector("#upload-status");

const savedCoursesGrid    = document.querySelector("#saved-courses-grid");
const savedProfessorsGrid = document.querySelector("#saved-professors-grid");
const userReviewsList     = document.querySelector("#user-reviews-list");
const myCourseRequestsSection = document.querySelector("#my-course-requests");
const myCourseRequestsList    = document.querySelector("#my-course-requests-list");

const deleteAccountBtn = document.querySelector("#delete-account-btn");
const deleteAccountModal = document.querySelector("#delete-account-modal");
const deleteModalCloseBtn = document.querySelector("#delete-modal-close-btn");
const deleteModalCancelBtn = document.querySelector("#delete-modal-cancel-btn");
const confirmDeleteBtn = document.querySelector("#confirm-delete-btn");
const deleteAccountForm = document.querySelector("#delete-account-form");
const deletePasswordInput = document.querySelector("#delete-password-input");
const deleteAccountStatus = document.querySelector("#delete-account-status");

const changePasswordBtn = document.querySelector("#change-password-btn");
const changePasswordModal = document.querySelector("#change-password-modal");
const changePasswordCloseBtn = document.querySelector("#change-password-close-btn");
const changePasswordCancelBtn = document.querySelector("#change-password-cancel-btn");
const changePasswordForm = document.querySelector("#change-password-form");
const currentPasswordInput = document.querySelector("#current-password-input");
const newPasswordInput = document.querySelector("#new-password-input");
const confirmPasswordInput = document.querySelector("#confirm-password-input");
const changePasswordStatus = document.querySelector("#change-password-status");
const changePasswordSaveBtn = document.querySelector("#change-password-save-btn");

let pendingAvatarDataUrl = null;

// Fetch and populate profile information for the authenticated user
async function loadUserProfile() {
    try {
        const response = await fetch(`${API_URL}/users/me/account`, {
            credentials: "include",
        });
        if (!response.ok) {
            throw new Error(`Failed to load profile (status ${response.status})`);
        }

        const user = await response.json();

        if (profileUsername && user.username) {
            profileUsername.textContent = user.username;
            showVerifiedBadge(profileUsername, Boolean(user.uncc_verified));
        }

        updateUnccCard(Boolean(user.uncc_verified), user.uncc_email);

        if (profileEmail && user.email) {
            profileEmail.textContent = user.email;
        }

        if (profileCreated && user.created_at) {
            const date = new Date(user.created_at);
            profileCreated.textContent = date.toLocaleDateString(undefined, {
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
            });
        }

        const avatarSrc = user.profile_picture || DEFAULT_AVATAR;
        if (profileAvatarImg) {
            profileAvatarImg.src = avatarSrc;
            profileAvatarImg.onerror = () => {
                profileAvatarImg.src = DEFAULT_AVATAR;
            };
        }
    } catch (error) {
        console.error("Error loading user profile:", error);
    }
}

function openModal() {
    if (!avatarModal) return;
    pendingAvatarDataUrl = null;
    if (avatarPreviewImg && profileAvatarImg) {
        avatarPreviewImg.src = profileAvatarImg.src || DEFAULT_AVATAR;
    }
    if (modalSaveBtn) {
        modalSaveBtn.disabled = true;
        modalSaveBtn.textContent = "Save";
    }
    if (uploadStatus) {
        uploadStatus.textContent = "";
        uploadStatus.className = "upload-status";
    }
    if (avatarFileInput) {
        avatarFileInput.value = "";
    }
    avatarModal.classList.add("open");
}

function closeModal() {
    if (!avatarModal) return;
    avatarModal.classList.remove("open");
    pendingAvatarDataUrl = null;
    if (avatarFileInput) {
        avatarFileInput.value = "";
    }
}

function handleFile(file) {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
        showStatus("Please choose an image file (PNG, JPG, or WebP).", "error");
        return;
    }

    // Limit to 3MB
    const MAX_SIZE = 3 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
        showStatus("Image is too large. Please select a file under 3MB.", "error");
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        pendingAvatarDataUrl = e.target.result;
        if (avatarPreviewImg) {
            avatarPreviewImg.src = pendingAvatarDataUrl;
        }
        if (modalSaveBtn) {
            modalSaveBtn.disabled = false;
        }
        showStatus("Image selected. Click 'Save' to update.", "info");
    };

    reader.onerror = () => {
        showStatus("Could not read the selected image file.", "error");
    };

    reader.readAsDataURL(file);
}

function showStatus(message, type) {
    if (!uploadStatus) return;
    uploadStatus.textContent = message;
    uploadStatus.className = `upload-status ${type || ""}`;
}

async function saveAvatar() {
    if (!pendingAvatarDataUrl) return;

    try {
        if (modalSaveBtn) {
            modalSaveBtn.disabled = true;
            modalSaveBtn.textContent = "Saving...";
        }

        const response = await fetch(`${API_URL}/users/${userId}/avatar`, {
            method: "PATCH",
            credentials: "include",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ profile_picture: pendingAvatarDataUrl }),
        });

        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(data.error || "Failed to update profile picture.");
        }

        const updated = await response.json();

        if (profileAvatarImg) {
            profileAvatarImg.src = updated.profile_picture || pendingAvatarDataUrl;
        }

        showStatus("Profile picture updated successfully!", "success");

        setTimeout(() => {
            closeModal();
        }, 700);
    } catch (error) {
        console.error("Failed to save avatar:", error);
        showStatus(error.message, "error");
        if (modalSaveBtn) {
            modalSaveBtn.disabled = false;
            modalSaveBtn.textContent = "Save";
        }
    }
}

// Event Listeners
if (avatarContainer) {
    avatarContainer.addEventListener("click", openModal);
    avatarContainer.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openModal();
        }
    });
}

if (modalCloseBtn) {
    modalCloseBtn.addEventListener("click", closeModal);
}

if (modalCancelBtn) {
    modalCancelBtn.addEventListener("click", closeModal);
}

if (avatarModal) {
    avatarModal.addEventListener("click", (e) => {
        if (e.target === avatarModal) {
            closeModal();
        }
    });
}

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && avatarModal?.classList.contains("open")) {
        closeModal();
    }
});

if (uploadDropZone && avatarFileInput) {
    uploadDropZone.addEventListener("click", () => {
        avatarFileInput.click();
    });

    uploadDropZone.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            avatarFileInput.click();
        }
    });

    uploadDropZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        uploadDropZone.classList.add("dragover");
    });

    uploadDropZone.addEventListener("dragleave", () => {
        uploadDropZone.classList.remove("dragover");
    });

    uploadDropZone.addEventListener("drop", (e) => {
        e.preventDefault();
        uploadDropZone.classList.remove("dragover");
        if (e.dataTransfer?.files?.length) {
            handleFile(e.dataTransfer.files[0]);
        }
    });

    avatarFileInput.addEventListener("change", (e) => {
        if (e.target.files?.length) {
            handleFile(e.target.files[0]);
        }
    });
}

if (modalSaveBtn) {
    modalSaveBtn.addEventListener("click", saveAvatar);
}

// Edit Field (Username / Email) Modal Logic
let activeEditField = null; // 'username' | 'email'

function openEditFieldModal(field) {
    if (!editFieldModal) return;
    activeEditField = field;

    if (editFieldStatus) {
        editFieldStatus.textContent = "";
        editFieldStatus.className = "upload-status";
    }
    if (editFieldSaveBtn) {
        editFieldSaveBtn.disabled = false;
        editFieldSaveBtn.textContent = "Save";
    }

    if (field === "username") {
        if (editFieldTitle) editFieldTitle.textContent = "Change Username";
        if (editFieldLabel) editFieldLabel.textContent = "New Username";
        if (editFieldInput) {
            editFieldInput.type = "text";
            editFieldInput.value = profileUsername ? profileUsername.textContent.trim() : "";
            editFieldInput.placeholder = "Enter new username (3-50 chars)";
        }
    } else if (field === "email") {
        if (editFieldTitle) editFieldTitle.textContent = "Change Email";
        if (editFieldLabel) editFieldLabel.textContent = "New Email Address";
        if (editFieldInput) {
            editFieldInput.type = "email";
            editFieldInput.value = profileEmail ? profileEmail.textContent.trim() : "";
            editFieldInput.placeholder = "Enter new email address";
        }
    }

    editFieldModal.classList.add("open");
    setTimeout(() => {
        if (editFieldInput) {
            editFieldInput.focus();
            editFieldInput.select();
        }
    }, 60);
}

function closeEditFieldModal() {
    if (!editFieldModal) return;
    editFieldModal.classList.remove("open");
    activeEditField = null;
    if (editFieldInput) editFieldInput.value = "";
    if (editFieldStatus) {
        editFieldStatus.textContent = "";
        editFieldStatus.className = "upload-status";
    }
}

function showEditStatus(message, type) {
    if (!editFieldStatus) return;
    editFieldStatus.textContent = message;
    editFieldStatus.className = `upload-status ${type || ""}`;
}

async function handleEditFieldSubmit(e) {
    e.preventDefault();
    if (!activeEditField || !editFieldInput) return;

    const rawValue = editFieldInput.value.trim();
    if (!rawValue) {
        showEditStatus(`${activeEditField === "username" ? "Username" : "Email"} cannot be blank.`, "error");
        return;
    }

    const payload = {};
    if (activeEditField === "username") {
        if (rawValue.length < 3 || rawValue.length > 50) {
            showEditStatus("Username must be between 3 and 50 characters.", "error");
            return;
        }
        payload.username = rawValue;
    } else if (activeEditField === "email") {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(rawValue)) {
            showEditStatus("Please enter a valid email address.", "error");
            return;
        }
        payload.email = rawValue;
    }

    try {
        if (editFieldSaveBtn) {
            editFieldSaveBtn.disabled = true;
            editFieldSaveBtn.textContent = "Saving...";
        }

        const response = await fetch(`${API_URL}/users/${userId}`, {
            method: "PATCH",
            credentials: "include",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(data.error || "Failed to update profile.");
        }

        if (payload.username && profileUsername) {
            profileUsername.textContent = data.username;
        }
        if (payload.email && profileEmail) {
            profileEmail.textContent = data.email;
        }

        showEditStatus(`${activeEditField === "username" ? "Username" : "Email"} updated successfully!`, "success");

        setTimeout(() => {
            closeEditFieldModal();
        }, 700);
    } catch (error) {
        console.error("Update failed:", error);
        showEditStatus(error.message, "error");
        if (editFieldSaveBtn) {
            editFieldSaveBtn.disabled = false;
            editFieldSaveBtn.textContent = "Save";
        }
    }
}

if (changeUsernameBtn) {
    changeUsernameBtn.addEventListener("click", () => openEditFieldModal("username"));
}

if (changeEmailBtn) {
    changeEmailBtn.addEventListener("click", () => openEditFieldModal("email"));
}

if (editFieldCloseBtn) {
    editFieldCloseBtn.addEventListener("click", closeEditFieldModal);
}

if (editFieldCancelBtn) {
    editFieldCancelBtn.addEventListener("click", closeEditFieldModal);
}

if (editFieldModal) {
    editFieldModal.addEventListener("click", (e) => {
        if (e.target === editFieldModal) {
            closeEditFieldModal();
        }
    });
}

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && editFieldModal?.classList.contains("open")) {
        closeEditFieldModal();
    }
});

if (editFieldForm) {
    editFieldForm.addEventListener("submit", handleEditFieldSubmit);
}

// Delete Account Modal Logic
function openDeleteModal() {
    if (!deleteAccountModal) return;
    if (deletePasswordInput) deletePasswordInput.value = "";
    if (deleteAccountStatus) {
        deleteAccountStatus.textContent = "";
        deleteAccountStatus.className = "upload-status";
    }
    if (confirmDeleteBtn) {
        confirmDeleteBtn.disabled = false;
        confirmDeleteBtn.textContent = "Confirm Delete";
    }
    deleteAccountModal.classList.add("open");
    setTimeout(() => {
        if (deletePasswordInput) {
            deletePasswordInput.focus();
        }
    }, 60);
}

function closeDeleteModal() {
    if (!deleteAccountModal) return;
    deleteAccountModal.classList.remove("open");
    if (deletePasswordInput) deletePasswordInput.value = "";
    if (deleteAccountStatus) {
        deleteAccountStatus.textContent = "";
        deleteAccountStatus.className = "upload-status";
    }
}

function showDeleteStatus(message, type) {
    if (!deleteAccountStatus) return;
    deleteAccountStatus.textContent = message;
    deleteAccountStatus.className = `upload-status ${type || ""}`;
}

async function handleDeleteAccountSubmit(e) {
    e.preventDefault();
    if (!deletePasswordInput) return;

    const password = deletePasswordInput.value;
    if (!password) {
        showDeleteStatus("Please enter your password.", "error");
        return;
    }

    try {
        if (confirmDeleteBtn) {
            confirmDeleteBtn.disabled = true;
            confirmDeleteBtn.textContent = "Deleting...";
        }

        // Determine user ID: check active session first, or fallback to profile userId
        let targetId = userId;
        try {
            const activeUser = await getCurrentUser();
            if (activeUser && activeUser.user_id) {
                targetId = activeUser.user_id;
            }
        } catch {
            // Keep targetId as userId
        }

        await deleteAccount(targetId, password);

        showDeleteStatus("Account deleted successfully! Redirecting...", "success");
        localStorage.removeItem("current_user_id");
        localStorage.removeItem(savedCoursesKey(targetId));
        localStorage.removeItem(savedProfessorsKey(targetId));
        clearLegacySavedStorage();

        setTimeout(() => {
            window.location.assign("/pages/auth/logIn_page.html");
        }, 800);
    } catch (error) {
        console.error("Delete account failed:", error);
        showDeleteStatus(error.message || "Failed to delete account.", "error");
        if (confirmDeleteBtn) {
            confirmDeleteBtn.disabled = false;
            confirmDeleteBtn.textContent = "Confirm Delete";
        }
    }
}

if (deleteAccountBtn) {
    deleteAccountBtn.addEventListener("click", openDeleteModal);
}

if (deleteModalCloseBtn) {
    deleteModalCloseBtn.addEventListener("click", closeDeleteModal);
}

if (deleteModalCancelBtn) {
    deleteModalCancelBtn.addEventListener("click", closeDeleteModal);
}

if (deleteAccountModal) {
    deleteAccountModal.addEventListener("click", (e) => {
        if (e.target === deleteAccountModal) {
            closeDeleteModal();
        }
    });
}

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && deleteAccountModal?.classList.contains("open")) {
        closeDeleteModal();
    }
});

if (deleteAccountForm) {
    deleteAccountForm.addEventListener("submit", handleDeleteAccountSubmit);
}

const PREVIEW_LIMIT = 3;

// Static See All anchor elements (always in the DOM, hidden until needed)
const savedSeeAllLink   = document.querySelector("#saved-see-all-link");
const reviewsSeeAllLink = document.querySelector("#reviews-see-all-link");

// Track per-tab whether the section has items to view
const tabHasMore = { courses: false, professors: false };

function getSeeAllUrl(type) {
    return `/pages/profile-all.html?type=${type}&user_id=${encodeURIComponent(userId)}`;
}

function showSeeAllLink(link, url) {
    if (!link) return;
    link.href = url;
    link.hidden = false;
    link.removeAttribute("hidden");
    link.style.display = "";
}

function hideSeeAllLink(link) {
    if (!link) return;
    link.hidden = true;
    link.setAttribute("hidden", "");
    link.style.display = "none";
}

// Show/hide the saved-section "See All" link based on the active tab
function refreshSavedSeeAll() {
    if (!savedSeeAllLink) return;
    const activeTab = document.querySelector(".tab-btn.active")?.dataset?.tab || "courses";
    if (tabHasMore[activeTab]) {
        showSeeAllLink(savedSeeAllLink, getSeeAllUrl(activeTab));
    } else {
        hideSeeAllLink(savedSeeAllLink);
    }
}

// Fetch all saved courses for the authenticated user from the backend API
async function getSavedCourses() {
    const response = await fetch(`${API_URL}/users/me/saved-courses`, {
        credentials: "include",
    });
    if (!response.ok) {
        throw new Error(`Failed to fetch saved courses (status ${response.status})`);
    }
    const apiCourses = await response.json();
    localStorage.setItem(
        savedCoursesKey(userId),
        JSON.stringify(apiCourses.map((c) => String(c.course_id)))
    );
    return apiCourses;
}

// Fetch and render saved courses
async function loadSavedCourses() {
    if (!savedCoursesGrid) return;

    try {
        const courses = await getSavedCourses();
        savedCoursesGrid.replaceChildren();

        if (courses.length === 0) {
            tabHasMore.courses = false;
            refreshSavedSeeAll();
            const emptyMsg = document.createElement("p");
            emptyMsg.className = "empty-section-message";
            emptyMsg.textContent = "No saved courses yet. Browse the catalogue to save courses for quick access.";
            savedCoursesGrid.appendChild(emptyMsg);
            return;
        }

        // Show at most PREVIEW_LIMIT cards; add "See All" link if items exist
        const preview = courses.slice(0, PREVIEW_LIMIT);
        preview.forEach((course) => {
            const card = document.createElement("a");
            card.className = "course-card";
            card.href = `/pages/course.html?id=${encodeURIComponent(course.course_id)}`;

            const infoDiv = document.createElement("div");

            const dept = document.createElement("span");
            dept.className = "dept";
            dept.textContent = course.department_name;

            const name = document.createElement("h3");
            name.textContent = course.course_name;

            const code = document.createElement("p");
            code.className = "code";
            code.textContent = course.course_code;

            infoDiv.append(dept, name, code);

            const rating = document.createElement("div");
            rating.className = "rating-pill";
            rating.textContent =
                course.avg_rating === null
                    ? "No ratings yet"
                    : `${Number(course.avg_rating).toFixed(1)} / 5 ★`;

            card.append(infoDiv, rating);
            savedCoursesGrid.appendChild(card);
        });

        tabHasMore.courses = courses.length > 0;
        refreshSavedSeeAll();
    } catch (error) {
        console.error("Error loading saved courses:", error);
        tabHasMore.courses = false;
        refreshSavedSeeAll();
        savedCoursesGrid.replaceChildren();
        const errorMsg = document.createElement("p");
        errorMsg.className = "empty-section-message";
        errorMsg.textContent = "Unable to load saved courses at this time.";
        savedCoursesGrid.appendChild(errorMsg);
    }
}

// Fetch and render user's written reviews
async function loadUserReviews() {
    if (!userReviewsList) return;

    try {
        const response = await fetch(`${API_URL}/users/${userId}/reviews`, {
            credentials: "include"
        });
        if (!response.ok) {
            throw new Error(`Failed to load reviews (status ${response.status})`);
        }

        const reviews = await response.json();
        userReviewsList.replaceChildren();

        if (reviews.length === 0) {
            hideSeeAllLink(reviewsSeeAllLink);
            const emptyMsg = document.createElement("p");
            emptyMsg.className = "empty-section-message";
            emptyMsg.textContent = "You have not written any reviews yet.";
            userReviewsList.appendChild(emptyMsg);
            return;
        }

        // Show "See All" link if there are reviews
        if (reviews.length > 0) {
            showSeeAllLink(reviewsSeeAllLink, getSeeAllUrl("reviews"));
        } else {
            hideSeeAllLink(reviewsSeeAllLink);
        }

        const preview = reviews.slice(0, PREVIEW_LIMIT);
        preview.forEach((review) => {
            const reviewCard = document.createElement("div");
            reviewCard.className = "profile-review-card";

            const topRow = document.createElement("div");
            topRow.className = "review-top-row";

            const title = document.createElement("h3");
            title.textContent = `${review.course_code} - ${review.course_name}`;

            const badge = document.createElement("span");
            badge.className = "review-rating-badge";
            badge.textContent = `${review.overall_rating} / 5 ★`;

            topRow.append(title, badge);

            const meta = document.createElement("div");
            meta.className = "review-meta";
            const parts = [
                `Professor: ${review.professor_name || "N/A"}`,
                `Semester: ${review.semester || "N/A"}`,
                review.difficulty != null ? `Difficulty: ${review.difficulty}/5` : null,
                review.usefulness != null ? `Usefulness: ${review.usefulness}/5` : null,
                review.time_commitment != null ? `Time: ${Number(review.time_commitment)} hrs/wk` : null,
            ].filter(Boolean);
            meta.textContent = parts.join(" • ");

            const body = document.createElement("p");
            body.className = "review-body";
            body.textContent = review.review_text || "No review comments provided.";

            reviewCard.append(topRow, meta, body);
            userReviewsList.appendChild(reviewCard);
        });
    } catch (error) {
        console.error("Error loading user reviews:", error);
        hideSeeAllLink(reviewsSeeAllLink);
        userReviewsList.replaceChildren();
        const errorMsg = document.createElement("p");
        errorMsg.className = "empty-section-message";
        errorMsg.textContent = "Unable to load your reviews at this time.";
        userReviewsList.appendChild(errorMsg);
    }
}

// Fetch and render saved professors (IDs from per-user localStorage → API)
async function loadSavedProfessors() {
    if (!savedProfessorsGrid) return;

    const storageKey = savedProfessorsKey(userId);
    let savedIds = [];
    try {
        const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
        savedIds = Array.isArray(stored) ? stored : [];
    } catch {
        savedIds = [];
    }

    savedProfessorsGrid.replaceChildren();

    if (savedIds.length === 0) {
        tabHasMore.professors = false;
        refreshSavedSeeAll();
        const emptyMsg = document.createElement("p");
        emptyMsg.className = "empty-section-message";
        emptyMsg.textContent = "No saved professors yet. Visit a professor's page to save them here.";
        savedProfessorsGrid.appendChild(emptyMsg);
        return;
    }

    try {
        const professors = await Promise.all(
            savedIds.map((id) =>
                fetch(`${API_URL}/professors/${id}`)
                    .then((r) => (r.ok ? r.json() : null))
                    .catch(() => null)
            )
        );

        const valid = professors.filter(Boolean);

        if (valid.length === 0) {
            tabHasMore.professors = false;
            refreshSavedSeeAll();
            const emptyMsg = document.createElement("p");
            emptyMsg.className = "empty-section-message";
            emptyMsg.textContent = "Could not load saved professors. Please try again later.";
            savedProfessorsGrid.appendChild(emptyMsg);
            return;
        }

        const preview = valid.slice(0, PREVIEW_LIMIT);
        preview.forEach((professor) => {
            const card = document.createElement("a");
            card.className = "course-card professor-card";
            card.href = `/pages/professor.html?id=${encodeURIComponent(professor.professor_id)}`;

            const avatar = document.createElement("div");
            avatar.className = "prof-card-avatar";
            avatar.textContent = professor.name.charAt(0).toUpperCase();

            const info = document.createElement("div");
            info.className = "prof-card-info";

            const dept = document.createElement("span");
            dept.className = "dept";
            dept.textContent = professor.department_name || "";

            const name = document.createElement("h3");
            name.textContent = professor.name;

            info.append(dept, name);

            const ratingPill = document.createElement("div");
            ratingPill.className = "rating-pill";
            ratingPill.textContent =
                professor.avg_rating == null
                    ? "No ratings yet"
                    : `${Number(professor.avg_rating).toFixed(1)} / 5 ★`;

            card.append(avatar, info, ratingPill);
            savedProfessorsGrid.appendChild(card);
        });

        tabHasMore.professors = valid.length > 0;
        refreshSavedSeeAll();
    } catch (error) {
        console.error("Error loading saved professors:", error);
        tabHasMore.professors = false;
        refreshSavedSeeAll();
        savedProfessorsGrid.replaceChildren();
        const errorMsg = document.createElement("p");
        errorMsg.className = "empty-section-message";
        errorMsg.textContent = "Unable to load saved professors at this time.";
        savedProfessorsGrid.appendChild(errorMsg);
    }
}

// Fetch and render the logged-in student's course requests
async function loadMyCourseRequests() {
    if (!myCourseRequestsList) return;

    try {
        const activeUser = await getCurrentUser();
        if (!activeUser) {
            if (myCourseRequestsSection) myCourseRequestsSection.hidden = true;
            return;
        }

        const requestedUserParam = new URLSearchParams(window.location.search).get("user_id");
        if (requestedUserParam && String(activeUser.user_id) !== String(requestedUserParam)) {
            if (myCourseRequestsSection) myCourseRequestsSection.hidden = true;
            return;
        }

        const response = await fetch(`${API_URL}/course-requests/mine`, {
            credentials: "include",
        });
        if (!response.ok) {
            throw new Error(`Failed to load course requests (status ${response.status})`);
        }

        const requests = await response.json();
        myCourseRequestsList.replaceChildren();

        if (!Array.isArray(requests) || requests.length === 0) {
            const emptyMsg = document.createElement("p");
            emptyMsg.className = "empty-section-message";
            emptyMsg.textContent = "You have not submitted any course requests yet.";
            myCourseRequestsList.appendChild(emptyMsg);
            return;
        }

        requests.forEach((reqItem) => {
            const card = document.createElement("div");
            card.className = "course-request-card";

            const topRow = document.createElement("div");
            topRow.className = "course-request-top";

            const title = document.createElement("h3");
            title.textContent = reqItem.course_name;
            if (reqItem.course_code) {
                const codeBadge = document.createElement("span");
                codeBadge.className = "course-request-code";
                codeBadge.textContent = reqItem.course_code;
                title.appendChild(codeBadge);
            }

            const statusBadge = document.createElement("span");
            statusBadge.className = `request-status-pill request-status-${reqItem.status.toLowerCase()}`;
            statusBadge.textContent = reqItem.status;

            topRow.append(title, statusBadge);

            const meta = document.createElement("div");
            meta.className = "course-request-meta";

            const deptSpan = document.createElement("span");
            const deptLabel = document.createElement("strong");
            deptLabel.textContent = "Department: ";
            deptSpan.append(deptLabel, document.createTextNode(reqItem.department_name));

            const dateSpan = document.createElement("span");
            const dateLabel = document.createElement("strong");
            dateLabel.textContent = "Submitted: ";
            const formattedDate = reqItem.created_at
                ? new Date(reqItem.created_at).toLocaleDateString(undefined, {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                  })
                : "N/A";
            dateSpan.append(dateLabel, document.createTextNode(formattedDate));

            meta.append(deptSpan, dateSpan);
            card.append(topRow, meta);

            if (reqItem.status === "Rejected" && reqItem.rejection_reason) {
                const rejectionBox = document.createElement("div");
                rejectionBox.className = "course-request-rejection";
                const rejLabel = document.createElement("strong");
                rejLabel.textContent = "Admin Rejection Reason: ";
                rejectionBox.append(rejLabel, document.createTextNode(reqItem.rejection_reason));
                card.appendChild(rejectionBox);
            }

            if (reqItem.status === "Approved" && reqItem.created_course_id) {
                const link = document.createElement("a");
                link.className = "course-request-link";
                link.href = `/pages/course.html?id=${encodeURIComponent(reqItem.created_course_id)}`;
                link.textContent = "View Course in Catalogue →";
                card.appendChild(link);
            }

            myCourseRequestsList.appendChild(card);
        });
    } catch (error) {
        console.error("Error loading course requests:", error);
        myCourseRequestsList.replaceChildren();
        const errorMsg = document.createElement("p");
        errorMsg.className = "empty-section-message";
        errorMsg.textContent = "Unable to load your course requests at this time.";
        myCourseRequestsList.appendChild(errorMsg);
    }
}

// Initialize profile data for the authenticated user
async function initProfilePage() {
    clearLegacySavedStorage();
  
    const activeUser = await getCurrentUser();
    if (!activeUser) {
        return;
    }

    const previousUserId = localStorage.getItem("current_user_id");
    userId = String(activeUser.user_id);
    localStorage.setItem("current_user_id", userId);

    loadUserProfile();
    loadSavedCourses();
    loadSavedProfessors();
    loadUserReviews();
    loadMyCourseRequests();
}

initProfilePage();

// ── Tab switching (Saved Courses / Saved Professors) ─────────────────────────

const tabButtons = document.querySelectorAll(".tab-btn");
const tabPanels  = document.querySelectorAll(".tab-panel");

tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        const target = btn.dataset.tab;

        tabButtons.forEach((b) => b.classList.remove("active"));
        tabPanels.forEach((p) => p.classList.add("hidden"));

        btn.classList.add("active");
        const panel = document.getElementById(`tab-${target}`);
        if (panel) panel.classList.remove("hidden");

        // Update "See All" link type when switching tabs
        refreshSavedSeeAll();
    });
});

// ── Change Password Modal Logic ──────────────────────────────────────────────

function openChangePasswordModal() {
    if (!changePasswordModal) return;
    if (currentPasswordInput) currentPasswordInput.value = "";
    if (newPasswordInput) newPasswordInput.value = "";
    if (confirmPasswordInput) confirmPasswordInput.value = "";
    if (changePasswordStatus) {
        changePasswordStatus.textContent = "";
        changePasswordStatus.className = "upload-status";
    }
    if (changePasswordSaveBtn) {
        changePasswordSaveBtn.disabled = false;
        changePasswordSaveBtn.textContent = "Change Password";
    }
    changePasswordModal.classList.add("open");
    setTimeout(() => {
        if (currentPasswordInput) currentPasswordInput.focus();
    }, 60);
}

function closeChangePasswordModal() {
    if (!changePasswordModal) return;
    changePasswordModal.classList.remove("open");
    if (currentPasswordInput) currentPasswordInput.value = "";
    if (newPasswordInput) newPasswordInput.value = "";
    if (confirmPasswordInput) confirmPasswordInput.value = "";
    if (changePasswordStatus) {
        changePasswordStatus.textContent = "";
        changePasswordStatus.className = "upload-status";
    }
}

function showChangePasswordStatus(message, type) {
    if (!changePasswordStatus) return;
    changePasswordStatus.textContent = message;
    changePasswordStatus.className = `upload-status ${type || ""}`;
}

async function handleChangePasswordSubmit(e) {
    e.preventDefault();

    const currentPw = currentPasswordInput?.value ?? "";
    const newPw = newPasswordInput?.value ?? "";
    const confirmPw = confirmPasswordInput?.value ?? "";

    if (!currentPw) {
        showChangePasswordStatus("Please enter your current password.", "error");
        return;
    }
    if (!newPw) {
        showChangePasswordStatus("Please enter a new password.", "error");
        return;
    }
    if (newPw.length < 8) {
        showChangePasswordStatus("New password must be at least 8 characters.", "error");
        return;
    }
    if (newPw !== confirmPw) {
        showChangePasswordStatus("New passwords do not match.", "error");
        return;
    }
    if (newPw === currentPw) {
        showChangePasswordStatus("New password must differ from your current password.", "error");
        return;
    }

    try {
        if (changePasswordSaveBtn) {
            changePasswordSaveBtn.disabled = true;
            changePasswordSaveBtn.textContent = "Saving...";
        }

        const response = await fetch(`${API_URL}/users/${userId}/password`, {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ current_password: currentPw, new_password: newPw }),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(data.error || "Failed to update password.");
        }

        showChangePasswordStatus("Password updated successfully!", "success");
        setTimeout(() => {
            closeChangePasswordModal();
        }, 800);
    } catch (error) {
        console.error("Change password failed:", error);
        showChangePasswordStatus(error.message, "error");
        if (changePasswordSaveBtn) {
            changePasswordSaveBtn.disabled = false;
            changePasswordSaveBtn.textContent = "Change Password";
        }
    }
}

if (changePasswordBtn) {
    changePasswordBtn.addEventListener("click", openChangePasswordModal);
}

if (changePasswordCloseBtn) {
    changePasswordCloseBtn.addEventListener("click", closeChangePasswordModal);
}

if (changePasswordCancelBtn) {
    changePasswordCancelBtn.addEventListener("click", closeChangePasswordModal);
}

if (changePasswordModal) {
    changePasswordModal.addEventListener("click", (e) => {
        if (e.target === changePasswordModal) {
            closeChangePasswordModal();
        }
    });
}

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && changePasswordModal?.classList.contains("open")) {
        closeChangePasswordModal();
    }
});

if (changePasswordForm) {
    changePasswordForm.addEventListener("submit", handleChangePasswordSubmit);
}

// ── UNCC Verification ────────────────────────────────────────────────────────

function updateUnccCard(verified, unccEmail) {
    if (unccStatusBadge) {
        unccStatusBadge.textContent = verified ? "Linked" : "Unverified";
    }
    if (unccLinkedText) {
        unccLinkedText.replaceChildren();
        const strong = document.createElement("strong");
        strong.textContent = "Linked Account: ";
        unccLinkedText.append(strong, verified && unccEmail ? unccEmail : "Not linked");
    }
    if (unccUnlinkBtn) {
        unccUnlinkBtn.hidden = !verified;
    }
    if (unccLinkBtn) {
        unccLinkBtn.hidden = verified;
    }
}

const unccModal = document.querySelector("#uncc-modal");
const unccModalCloseBtn = document.querySelector("#uncc-modal-close-btn");
const unccModalCancelBtn = document.querySelector("#uncc-modal-cancel-btn");
const unccStartForm = document.querySelector("#uncc-start-form");
const unccEmailInput = document.querySelector("#uncc-email-input");
const unccStartStatus = document.querySelector("#uncc-start-status");
const unccSendCodeBtn = document.querySelector("#uncc-send-code-btn");
const unccConfirmForm = document.querySelector("#uncc-confirm-form");
const unccPendingEmail = document.querySelector("#uncc-pending-email");
const unccCodeInput = document.querySelector("#uncc-code-input");
const unccConfirmStatus = document.querySelector("#uncc-confirm-status");
const unccBackBtn = document.querySelector("#uncc-back-btn");
const unccVerifyBtn = document.querySelector("#uncc-verify-btn");

function openUnccModal() {
    if (!unccModal) return;
    if (unccStartForm) unccStartForm.style.display = "";
    if (unccConfirmForm) unccConfirmForm.style.display = "none";
    if (unccEmailInput) unccEmailInput.value = "";
    if (unccCodeInput) unccCodeInput.value = "";
    if (unccStartStatus) {
        unccStartStatus.textContent = "";
        unccStartStatus.className = "upload-status";
    }
    if (unccConfirmStatus) {
        unccConfirmStatus.textContent = "";
        unccConfirmStatus.className = "upload-status";
    }
    unccModal.classList.add("open");
}

function closeUnccModal() {
    if (!unccModal) return;
    unccModal.classList.remove("open");
}

unccLinkBtn?.addEventListener("click", openUnccModal);
unccModalCloseBtn?.addEventListener("click", closeUnccModal);
unccModalCancelBtn?.addEventListener("click", closeUnccModal);
unccModal?.addEventListener("click", (e) => {
    if (e.target === unccModal) closeUnccModal();
});
unccBackBtn?.addEventListener("click", () => {
    if (unccStartForm) unccStartForm.style.display = "";
    if (unccConfirmForm) unccConfirmForm.style.display = "none";
});

unccStartForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = unccEmailInput?.value.trim() ?? "";
    if (unccStartStatus) {
        unccStartStatus.textContent = "";
        unccStartStatus.className = "upload-status";
    }

    try {
        if (unccSendCodeBtn) {
            unccSendCodeBtn.disabled = true;
            unccSendCodeBtn.textContent = "Sending...";
        }
        const response = await fetch(`${API_URL}/auth/uncc/start`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data.error || "Failed to send verification code.");
        }

        if (unccPendingEmail) unccPendingEmail.textContent = data.sent_to || email;
        if (unccStartForm) unccStartForm.style.display = "none";
        if (unccConfirmForm) unccConfirmForm.style.display = "";
        if (data.dev_code && unccConfirmStatus) {
            unccConfirmStatus.textContent = `Dev mode code: ${data.dev_code}`;
            unccConfirmStatus.className = "upload-status success";
        }
    } catch (error) {
        if (unccStartStatus) {
            unccStartStatus.textContent = error.message;
            unccStartStatus.className = "upload-status error";
        }
    } finally {
        if (unccSendCodeBtn) {
            unccSendCodeBtn.disabled = false;
            unccSendCodeBtn.textContent = "Send Code";
        }
    }
});

unccConfirmForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = unccCodeInput?.value.trim() ?? "";
    if (unccConfirmStatus) {
        unccConfirmStatus.textContent = "";
        unccConfirmStatus.className = "upload-status";
    }

    try {
        if (unccVerifyBtn) {
            unccVerifyBtn.disabled = true;
            unccVerifyBtn.textContent = "Verifying...";
        }
        const response = await fetch(`${API_URL}/auth/uncc/confirm`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data.error || "Invalid verification code.");
        }

        updateUnccCard(true, data.uncc_email);
        if (profileUsername) showVerifiedBadge(profileUsername, true);
        closeUnccModal();
    } catch (error) {
        if (unccConfirmStatus) {
            unccConfirmStatus.textContent = error.message;
            unccConfirmStatus.className = "upload-status error";
        }
    } finally {
        if (unccVerifyBtn) {
            unccVerifyBtn.disabled = false;
            unccVerifyBtn.textContent = "Verify Code";
        }
    }
});

unccUnlinkBtn?.addEventListener("click", async () => {
    try {
        const response = await fetch(`${API_URL}/auth/uncc`, {
            method: "DELETE",
            credentials: "include",
        });
        if (!response.ok) {
            throw new Error("Failed to unlink UNCC account.");
        }
        updateUnccCard(false, null);
        if (profileUsername) showVerifiedBadge(profileUsername, false);
    } catch (error) {
        console.error("Failed to unlink UNCC account:", error);
    }
});
